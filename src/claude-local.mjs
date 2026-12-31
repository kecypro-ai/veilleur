// La lecture d'un PDF par le Claude Code déjà installé et connecté sur cet ordinateur : aucune clé, rien à payer en plus de l'abonnement.
// Usage personnel, et rien d'autre : seulement quand Veilleur tourne sur l'ordinateur de son propriétaire, pour lui seul. Des clients passent par une clé (lecteur.mjs).
// Le PDF vient d'un inconnu : Claude démarre sans aucun outil, sans réglage ni mémoire, dans un dossier vide. Il ne peut que répondre.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { LECTEUR } from "./config.mjs";

const NOM = process.platform === "win32" ? "claude.exe" : "claude",
  MAX_SORTIE = 20e6;
const LIEUX = () =>
  [
    process.env.APPDATA && path.join(process.env.APPDATA, "npm", "node_modules", "@anthropic-ai", "claude-code", "bin", NOM),
    path.join(os.homedir(), ".local", "bin", NOM),
    ...(process.platform === "win32"
      ? []
      : (process.env.PATH || "")
          .split(path.delimiter)
          .filter(Boolean)
          .map((d) => path.join(d, NOM))),
  ].filter(Boolean);
let vu = { quand: 0, ou: null };
// Le programme, cherché une fois par minute. `programme` : [chemin, arguments d'avant], pour les essais.
export function programme() {
  if (LECTEUR.programme) return LECTEUR.programme;
  if (Date.now() - vu.quand > 60_000) {
    const ou = LIEUX().find((f) => {
      try {
        return fs.statSync(f).isFile();
      } catch {
        return false;
      }
    });
    vu = { quand: Date.now(), ou: ou ? [ou, []] : null };
  }
  return vu.ou;
}
export const claudePossible = () => !!LECTEUR.local && !!programme();

// Une clé oubliée dans l'environnement ferait payer la lecture : on n'en laisse passer aucune.
const environnement = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC|CLAUDE|VEILLEUR)/i.test(k)));

export const CONNECTER = "Claude n'est pas connecté sur cet ordinateur. Dans un terminal, lancez « claude auth login », puis réessayez.";
const PHRASES = [
  [/not logged in|\/login|auth login|authenticat|oauth|\b401\b/i, CONNECTER],
  [
    /usage limit|session limit|weekly limit|hit your|limit reached|out of (?:extra )?usage/i,
    "La limite de votre abonnement Claude est atteinte. Réessayez plus tard, ou remplissez le tableau à la main.",
  ],
  [/password|encrypt/i, "Ce PDF est protégé : l'IA ne peut pas l'ouvrir. Remplissez le tableau à la main."],
  [
    /too (?:long|large|many)|exceed|maximum/i,
    "Ce document est trop long pour une seule lecture. Gardez les pages utiles, ou remplissez le tableau à la main.",
  ],
  [/overloaded|rate.?limit|\b(?:429|5\d\d)\b/i, "Le service de lecture est débordé. Réessayez dans quelques minutes."],
];
export const direPanne = (t) =>
  PHRASES.find(([r]) => r.test(t))?.[1] || "Claude n'a pas pu lire ce PDF. Réessayez, ou remplissez le tableau à la main.";

// Rend { lu, modele }, ou une erreur dont `message` se lit et `detail` va au journal.
export function lireParClaude({ corps, consigne, demande, schema, duree }) {
  const [prog, avant] = programme(),
    vide = fs.mkdtempSync(path.join(os.tmpdir(), "veilleur-lecture-")),
    rate = (message, detail) =>
      Object.assign(new Error(message), {
        detail: String(detail || "")
          .replace(/\s+/g, " ")
          .slice(0, 200),
      });
  const ranger = () => {
      try {
        fs.rmSync(vide, { recursive: true, force: true });
      } catch {
        /* un dossier vide en trop ne gêne personne */
      }
    },
    muet = (e) => rate("Claude ne démarre pas sur cet ordinateur. Remplissez le tableau à la main.", e.code || e.message);
  const args = [
    ...avant,
    "-p",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--verbose",
    "--model",
    LECTEUR.modele,
    "--tools",
    "",
    "--strict-mcp-config",
    "--setting-sources",
    "",
    "--permission-mode",
    "dontAsk",
    "--no-session-persistence",
    "--system-prompt",
    consigne,
    "--json-schema",
    JSON.stringify(schema),
  ];
  return new Promise((ok, non) => {
    let p;
    try {
      p = spawn(prog, args, { cwd: vide, env: environnement(), stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    } catch (e) {
      ranger();
      return non(muet(e));
    } // un programme abîmé échoue ici, sans passer par « close »
    let reste = "",
      taille = 0,
      erreur = "",
      tard = false,
      modele = "",
      fin = null;
    const lire = (l) => {
      let m;
      try {
        m = JSON.parse(l);
      } catch {
        return;
      }
      if (m.type === "system" && m.subtype === "init") modele = m.model || "";
      else if (m.type === "result") fin = m;
    };
    const horloge = setTimeout(() => {
      tard = true;
      p.kill();
    }, duree);
    p.stdout.setEncoding("utf8").on("data", (d) => {
      taille += d.length;
      if (taille > MAX_SORTIE) return p.kill();
      reste += d;
      const L = reste.split("\n");
      reste = L.pop();
      L.forEach(lire);
    });
    p.stderr.setEncoding("utf8").on("data", (d) => {
      if (erreur.length < 2000) erreur += d;
    });
    p.stdin.on("error", () => {
      /* il s'est arrêté avant d'avoir tout reçu : son code de sortie dira pourquoi */
    });
    p.on("error", (e) => {
      clearTimeout(horloge);
      non(muet(e));
    });
    p.on("close", (code) => {
      clearTimeout(horloge);
      lire(reste);
      ranger();
      if (tard) return non(rate("La lecture a pris trop de temps. Réessayez, ou remplissez le tableau à la main.", "délai dépassé"));
      if (!fin || fin.is_error) {
        const t = `${fin?.result || ""} ${erreur}`.trim();
        return non(rate(direPanne(t), t || `arrêt ${code}`));
      }
      if (fin.stop_reason === "refusal")
        return non(rate("Le service a refusé de lire ce document. Remplissez le tableau à la main.", "refus"));
      if (!fin.structured_output)
        return non(rate("La lecture n'a pas donné un tableau complet. Réessayez, ou remplissez-le à la main.", fin.subtype));
      ok({ lu: fin.structured_output, modele });
    });
    p.stdin.end(
      `${JSON.stringify({
        type: "user",
        message: {
          role: "user",
          content: [
            { type: "document", source: { type: "base64", media_type: "application/pdf", data: corps.toString("base64") } },
            { type: "text", text: demande },
          ],
        },
        parent_tool_use_id: null,
      })}\n`,
    );
  });
}
