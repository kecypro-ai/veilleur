// Le strict nécessaire pour répondre à un navigateur, sans bibliothèque.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { EN_LIGNE, RACINE } from "./config.mjs";

/* ---------- HTML : tout ce qui est inséré est échappé, sauf ce qui sort déjà de h ---------- */
export class Html {
  constructor(t) {
    this.t = t;
  }
  toString() {
    return this.t;
  }
}
const ECHAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const echapper = (t) => String(t).replace(/[&<>"']/g, (c) => ECHAP[c]);
const rendre = (v) =>
  v == null || v === false || v === true ? "" : v instanceof Html ? v.t : Array.isArray(v) ? v.map(rendre).join("") : echapper(v);
export function h(textes, ...valeurs) {
  let t = textes[0];
  for (let i = 0; i < valeurs.length; i++) t += rendre(valeurs[i]) + textes[i + 1];
  return new Html(t);
}

export class Reponse {
  constructor(statut, corps, entetes = {}) {
    Object.assign(this, { statut, corps, entetes });
  }
  cookie(nom, valeur, secondes) {
    const c = `${nom}=${valeur}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${secondes}${EN_LIGNE ? "; Secure" : ""}`;
    (this.entetes["Set-Cookie"] ??= []).push(c);
    return this;
  }
}
export const page = (html, statut = 200) => new Reponse(statut, String(html), { "Content-Type": "text/html; charset=utf-8" });
export const json = (x, statut = 200) => new Reponse(statut, JSON.stringify(x), { "Content-Type": "application/json; charset=utf-8" });
export const vers = (lieu) => new Reponse(303, "", { Location: lieu });
export const telecharger = (nom, type, corps) =>
  new Reponse(200, corps, { "Content-Type": type, "Content-Disposition": `attachment; filename="${nom}"` });
export class Refus extends Error {
  constructor(statut, message) {
    super(message);
    this.statut = statut;
  }
}

export const SECURITE = {
  "Content-Security-Policy":
    "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  ...(EN_LIGNE ? { "Strict-Transport-Security": "max-age=31536000" } : {}),
};
export function lireCookies(req) {
  const c = {};
  for (const m of (req.headers.cookie || "").split(";")) {
    const i = m.indexOf("=");
    if (i > 0) c[m.slice(0, i).trim()] ??= m.slice(i + 1).trim();
  }
  return c;
}
// Le corps d'une demande, jamais plus gros que prévu, et jamais attendu sans fin.
// Un peu trop gros : on le laisse finir sans le garder, sinon le navigateur montre une panne au lieu du message.
async function lireCorps(req, max, secondes, trop) {
  if (Number(req.headers["content-length"]) > 5 * max) throw new Refus(413, trop);
  const morceaux = [],
    fin = setTimeout(() => req.destroy(), secondes * 1000);
  let n = 0;
  try {
    for await (const m of req) {
      n += m.length;
      if (n > 5 * max) break;
      if (n > max) morceaux.length = 0;
      else morceaux.push(m);
    }
  } finally {
    clearTimeout(fin);
  }
  if (n > max) throw new Refus(413, trop);
  return Buffer.concat(morceaux);
}
export async function lireFormulaire(req, max = 200_000) {
  if (!(req.headers["content-type"] || "").startsWith("application/x-www-form-urlencoded"))
    throw new Refus(415, "Format de formulaire inattendu");
  return new URLSearchParams((await lireCorps(req, max, 30, "Le texte envoyé est trop long")).toString("utf8"));
}
// Un formulaire qui porte un fichier (multipart). Le nom du fichier n'est jamais lu : il ne servirait qu'à se tromper.
const BORNE = /^multipart\/form-data;\s*boundary=(?:"([^"\r\n]{1,70})"|([^\s;"]{1,70}))\s*$/i,
  PARTIES_MAX = 10;
export async function lireEnvoi(req, max) {
  const m = BORNE.exec(req.headers["content-type"] || "");
  if (!m) throw new Refus(415, "Format de formulaire inattendu");
  const corps = await lireCorps(req, max + 20_000, 120, "Ce fichier est trop lourd."),
    borne = Buffer.from(`--${m[1] || m[2]}`),
    form = new URLSearchParams(),
    fichiers = new Map(),
    mauvais = () => new Refus(400, "Cet envoi est illisible. Réessayez.");
  if (!corps.subarray(0, borne.length).equals(borne)) throw mauvais();
  for (let i = borne.length, n = 0; ; n++) {
    const suite = corps.toString("latin1", i, i + 2);
    if (suite === "--") return { form, fichiers };
    const tete = corps.indexOf("\r\n\r\n", i),
      fin = tete < 0 ? -1 : corps.indexOf(Buffer.concat([Buffer.from("\r\n"), borne]), tete + 2);
    if (suite !== "\r\n" || n >= PARTIES_MAX || fin < 0 || tete - i > 2000) throw mauvais();
    const lu = /^content-disposition:\s*form-data;\s*name="([\w-]{1,40})"(;\s*filename)?/im.exec(corps.toString("utf8", i, tete));
    if (!lu) throw mauvais();
    const valeur = corps.subarray(tete + 4, Math.max(tete + 4, fin));
    if (lu[2]) fichiers.set(lu[1], valeur);
    else form.append(lu[1], valeur.toString("utf8"));
    i = fin + 2 + borne.length;
  }
}

/* ---------- Fichiers fixes : lus une fois, servis avec une empreinte ---------- */
const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};
const DOSSIER = path.join(RACINE, "public"),
  fixes = new Map();
export function chargerFichiers() {
  fixes.clear();
  // la feuille de style en dernier : elle cite les polices avec leur empreinte, sinon le navigateur les charge deux fois
  for (const f of fs.readdirSync(DOSSIER).sort((a, b) => a.endsWith(".css") - b.endsWith(".css"))) {
    const type = TYPES[path.extname(f)];
    if (type) {
      let corps = fs.readFileSync(path.join(DOSSIER, f));
      if (f.endsWith(".css"))
        corps = Buffer.from(corps.toString("utf8").replace(/url\("([\w-]+\.woff2)"\)/g, (_, n) => `url("${fichier(n)}")`));
      fixes.set(f, { corps, type, marque: crypto.createHash("sha256").update(corps).digest("base64url").slice(0, 12) });
    }
  }
}
export const fichier = (nom) => `/f/${nom}?v=${fixes.get(nom)?.marque || "0"}`;
export const servir = (nom) => {
  const f = fixes.get(nom);
  return f
    ? new Reponse(200, f.corps, { "Content-Type": f.type, "Cache-Control": "public, max-age=31536000, immutable", ETag: `"${f.marque}"` })
    : null;
};

// Un tableur exécute ce qui commence par =, +, - ou @ : on neutralise.
export const cellule = (v) => {
  let t = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+([.,]\d+)?$/.test(t)) t = "'" + t;
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
export const csv = (lignes) => "\uFEFF" + lignes.map((l) => l.map(cellule).join(";")).join("\r\n");
