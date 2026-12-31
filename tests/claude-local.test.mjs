// La lecture par le Claude connecté sur l'ordinateur. Un faux programme répond à sa place : rien ne part sur internet, l'abonnement n'est pas touché.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { claudePossible, CONNECTER, direPanne, lireParClaude } from "../src/claude-local.mjs";
import { LECTEUR } from "../src/config.mjs";
import { CONSIGNES, lectureBranchee, lireActePdf, SCHEMAS } from "../src/lecteur.mjs";

const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "veilleur-faux-claude-")),
  faux = path.join(dossier, "faux.mjs"),
  trace = path.join(dossier, "trace.json"),
  avant = { ...LECTEUR },
  PDF = Buffer.from("%PDF-1.4 essai %%EOF");
const LU = { siren: "111111111", operations: [], clauses: [] };
before(() => {
  fs.writeFileSync(
    faux,
    `import fs from "node:fs"; let s = ""; process.stdin.on("data", d => (s += d)).on("end", () => {
    fs.writeFileSync(${JSON.stringify(trace)}, JSON.stringify({ args: process.argv.slice(2), env: Object.keys(process.env), ici: process.cwd(), contenu: fs.readdirSync("."), recu: JSON.parse(s) }));
    const scene = fs.readFileSync(${JSON.stringify(path.join(dossier, "scene.json"))}, "utf8"); if (scene === "muet") return setInterval(() => {}, 1000);
    process.stdout.write(JSON.stringify({ type: "system", subtype: "init", model: "modele-essai" }) + "\\nligne qui n'est pas du JSON\\n" + scene); });`,
  );
  Object.assign(LECTEUR, { cle: "", local: true, programme: [process.execPath, [faux]] });
});
after(() => {
  Object.assign(LECTEUR, avant);
  if (!("programme" in avant)) delete LECTEUR.programme;
  fs.rmSync(dossier, { recursive: true, force: true });
});
const jouer = (x) =>
    fs.writeFileSync(
      path.join(dossier, "scene.json"),
      typeof x === "string" ? x : `${JSON.stringify({ type: "result", subtype: "success", is_error: false, ...x })}\n`,
    ),
  vu = () => JSON.parse(fs.readFileSync(trace, "utf8"));
const lire = (plus = {}) =>
  lireParClaude({ corps: PDF, consigne: "consigne", demande: "demande", schema: { type: "object" }, duree: 20_000, ...plus });

test("qui peut s'en servir : le propriétaire, chez lui, et personne d'autre", () => {
  assert.equal(lectureBranchee({ editeur: 1 }), "ici");
  assert.equal(lectureBranchee({ editeur: 0 }), null, "un compte invité n'use pas l'abonnement d'un autre");
  assert.equal(lectureBranchee(null), null);
  LECTEUR.local = false;
  assert.equal(claudePossible(), false, "jamais en ligne");
  assert.equal(lectureBranchee({ editeur: 1 }), null);
  LECTEUR.local = true;
  LECTEUR.cle = "cle-d-essai";
  assert.equal(lectureBranchee({ editeur: 0 }), "cle", "une clé passe devant");
  LECTEUR.cle = "";
});
test("Claude démarre sans outil, sans réglage, sans clé, dans un dossier vide, et reçoit le PDF entier", async () => {
  process.env.ANTHROPIC_API_KEY = "cle-oubliee";
  jouer({ structured_output: LU });
  const r = await lireActePdf({ corps: PDF, nom: "Essai 1", genre: "acte" });
  delete process.env.ANTHROPIC_API_KEY;
  assert.deepEqual(r.lu, LU);
  assert.equal(r.cout, 0);
  assert.equal(r.modele, "modele-essai");
  const { args, env, ici, contenu, recu } = vu(),
    apres = (n) => args[args.indexOf(n) + 1];
  assert.equal(apres("--tools"), "");
  assert.equal(apres("--setting-sources"), "");
  assert.ok(args.includes("--strict-mcp-config") && args.includes("--no-session-persistence") && args.includes("-p"));
  assert.equal(apres("--permission-mode"), "dontAsk");
  assert.equal(apres("--model"), LECTEUR.modele);
  assert.equal(apres("--system-prompt"), CONSIGNES.acte);
  assert.deepEqual(JSON.parse(apres("--json-schema")), JSON.parse(JSON.stringify(SCHEMAS.acte)));
  assert.ok(!env.some((k) => /^(ANTHROPIC|CLAUDE|VEILLEUR)/i.test(k)), "aucune clé ne passe");
  assert.deepEqual(contenu, []);
  assert.ok(!fs.existsSync(ici), "le dossier vide est retiré");
  const [doc, dit] = recu.message.content;
  assert.equal(doc.source.media_type, "application/pdf");
  assert.ok(Buffer.from(doc.source.data, "base64").equals(PDF));
  assert.match(dit.text, /Essai 1/);
});
test("chaque panne se dit avec une phrase utile", async () => {
  jouer({ is_error: true, result: "Failed to authenticate: OAuth session expired and could not be refreshed" });
  await assert.rejects(lire(), (e) => e.message === CONNECTER && /OAuth/.test(e.detail));
  jouer({ is_error: true, result: "Not logged in · Please run /login" });
  await assert.rejects(
    lireActePdf({ corps: PDF, nom: "Essai 1", genre: "comptes" }),
    (e) => e.constructor.name === "EchecLecture" && e.message === CONNECTER && e.cout === 0,
  );
  for (const [t, r] of [
    ["You've hit your 5-hour limit · resets 11:50pm", /limite de votre abonnement/],
    ["Claude usage limit reached", /limite de votre abonnement/],
    ["API Error: 529 Overloaded", /débordé/],
    ["Prompt is too long", /trop long/],
    ["The PDF is password protected", /protégé/],
    ["autre chose", /n'a pas pu lire/],
  ])
    assert.match(direPanne(t), r, t);
  jouer({ structured_output: undefined });
  await assert.rejects(lire(), /tableau complet/);
  jouer({ structured_output: LU, stop_reason: "refusal" });
  await assert.rejects(lire(), /refusé/);
  jouer("rien\n");
  await assert.rejects(lire(), /n'a pas pu lire/);
  jouer("muet");
  await assert.rejects(lire({ duree: 700 }), /trop de temps/);
  LECTEUR.programme = [path.join(dossier, "absent.exe"), []];
  await assert.rejects(lire(), /ne démarre pas/);
  LECTEUR.programme = [process.execPath, [faux]];
});
test("un programme absent ou abîmé se dit avec une phrase, et ne laisse aucun dossier derrière lui", async () => {
  const abime = path.join(dossier, "abime.exe"),
    coin = fs.mkdtempSync(path.join(dossier, "coin-")),
    CLES = ["TEMP", "TMP", "TMPDIR"],
    env = CLES.map((k) => process.env[k]);
  fs.writeFileSync(abime, "pas un programme", { mode: 0o755 });
  for (const k of CLES) process.env[k] = coin;
  try {
    for (const prog of [abime, path.join(dossier, "absent.exe")]) {
      LECTEUR.programme = [prog, []];
      await assert.rejects(lire(), (e) => /ne démarre pas/.test(e.message) && !!e.detail, prog);
      await new Promise((r) => setTimeout(r, 200));
      assert.deepEqual(fs.readdirSync(coin), [], prog);
    }
  } finally {
    LECTEUR.programme = [process.execPath, [faux]];
    CLES.forEach((k, i) => {
      if (env[i] === undefined) delete process.env[k];
      else process.env[k] = env[i];
    });
  }
});
