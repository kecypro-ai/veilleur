// Ce que tous les essais partagent. Aucun essai n'ouvre la vraie base ni n'appelle internet.
import fs from "node:fs";
import zlib from "node:zlib";
import { deriver, synthetiser } from "../src/calculs.mjs";
import { serieComptes } from "../src/exercices.mjs";
import { creerEspace } from "../src/acces.mjs";
import { ouvrir } from "../src/base.mjs";
import { enregistrerAnnonces, recalculer } from "../src/moteur.mjs";
import { instant, jourLocal, sirenValide } from "../src/outils.mjs";

process.env.TZ ||= "Europe/Paris";
// Aucun essai ne sort de cet ordinateur : une adresse d'internet est une faute, pas une attente.
const vraiFetch = globalThis.fetch;
globalThis.fetch = (u, o) =>
  /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(String(u)) ? vraiFetch(u, o) : Promise.reject(new Error(`un essai a voulu sortir : ${u}`));
export const LE_JOUR = "2026-12-25"; // la date à laquelle les chiffres témoins ont été vérifiés
const temoins = new Map(
  JSON.parse(fs.readFileSync(new URL("fixtures/temoins.json", import.meta.url), "utf8")).societes.map((s) => [s.siren, s]),
);
export const ajouterTemoins = (liste) => {
  for (const s of liste) temoins.set(s.siren, s);
};
export const temoin = (siren) => structuredClone(temoins.get(siren));
export const serieDe = (siren) => {
  const t = temoin(siren);
  return serieComptes(t.exercices, t.finances);
};
export function resume(siren, aujourdhui = LE_JOUR) {
  const t = temoin(siren),
    { evenements, mouvements } = deriver(t.annonces || []);
  return {
    ...synthetiser({
      nom: t.nom,
      exercices: t.exercices,
      finances: t.finances,
      evenements,
      mouvements,
      organes: t.organes || [],
      aujourdhui,
    }),
    evenements,
    mouvements,
  };
}
export const M = (v) => Math.round(v / 1e5) / 10; // en millions, une décimale
export const P = (v) => Math.round(v * 1000) / 10; // en pour cent, une décimale

/* ---------- Des sociétés inventées ---------- */
// Leur numéro est bien formé mais commence par des zéros : il n'appartient à personne.
export const numero = (n) => {
  const d = String(n).padStart(8, "0");
  return d + [..."0123456789"].find((c) => sirenValide(d + c));
};
export function baseEssai(n = 3) {
  const b = ouvrir(":memory:"),
    jour = jourLocal();
  for (let i = 1; i <= n; i++) {
    b.faire(
      "INSERT INTO societe (siren, nom, recherche, metier, origine, ajout, maj, histoire, comptes, complete) VALUES (?,?,?,'logiciel','essai',?,?,?,?,?)",
      numero(i),
      `Essai ${i}`,
      `ESSAI ${i} ${numero(i)}`,
      instant(),
      instant(),
      jour,
      jour,
      jour,
    );
    recalculer(b, numero(i));
  }
  return b;
}
export const espaceEssai = (b, nom = "Essai", modele = "vide") => {
  const espace = creerEspace(b, nom, modele);
  return { espace, criteres: b.valeur("SELECT criteres FROM espace WHERE id = ?", espace), id: null, nom: null };
};
// Une annonce légale telle que le journal officiel la publie, avec juste ce qu'il faut.
let compteur = 0;
export const brute = (
  siren,
  date,
  {
    capital,
    admin,
    texte = "modification survenue sur le capital",
    famille = "Modifications diverses",
    type = "avis initial",
    nom = "ESSAI",
    personne = "pm",
    ...plus
  } = {},
) => ({
  id: `E${++compteur}`,
  dateparution: date,
  familleavis_lib: famille,
  typeavis: type,
  registre: [siren],
  modificationsgenerales: JSON.stringify({ descriptif: texte }),
  listepersonnes: JSON.stringify({
    personne: {
      typePersonne: personne,
      denomination: nom,
      formeJuridique: "Société par actions simplifiée",
      numeroImmatriculation: { numeroIdentification: siren },
      ...(capital ? { capital: { montantCapital: String(capital), devise: "EUR" } } : {}),
      ...(admin ? { administration: admin } : {}),
    },
  }),
  ...plus,
});
export function publier(b, ...annonces) {
  const { touchees } = enregistrerAnnonces(b, annonces, new Set(b.tous("SELECT siren FROM societe").map((x) => x.siren)));
  for (const s of touchees) recalculer(b, s);
}
// Tout ce que la base contient, en un seul texte : sert à vérifier qu'un nom de personne n'y est jamais entré.
export const toutLire = (b) =>
  b
    .tous("SELECT name FROM sqlite_master WHERE type = 'table'")
    .map((t) => JSON.stringify(b.db.prepare(`SELECT * FROM "${t.name}"`).all()))
    .join("\n");
// Un vrai petit PDF, fabriqué ici : une page par liste de lignes.
export function pdfEssai(pages, { compresse = false } = {}) {
  const lettres = (t) =>
      t
        .replace(/€/g, "\x80")
        .replace(/’/g, "\x92")
        .replace(/œ/g, "\x9c")
        .replace(/[\\()]/g, "\\$&"),
    id = (i) => 4 + 2 * i;
  const objets = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${id(i)} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>",
  ];
  for (const [i, lignes] of pages.entries()) {
    const flux = `BT /F1 11 Tf 64 780 Td 17 TL ${lignes.map((l) => `(${lettres(l)}) Tj T*`).join("\n")} ET`;
    objets.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id(i) + 1} 0 R >>`,
      `<< /Length ${flux.length} >>\nstream\n${flux}\nendstream`,
    );
  }
  if (compresse) {
    // les objets rangés dans un bloc compressé, comme le font les logiciels récents
    const corps = zlib.deflateSync(Buffer.from(`1 0 2 40 ${objets[0]} ${objets[1]}`, "latin1"));
    return Buffer.concat([
      Buffer.from(`%PDF-1.7\n9 0 obj\n<< /Type /ObjStm /N 2 /First 9 /Filter /FlateDecode /Length ${corps.length} >>\nstream\n`, "latin1"),
      corps,
      Buffer.from("\nendstream\nendobj\nstartxref\n0\n%%EOF\n", "latin1"),
    ]);
  }
  let t = "%PDF-1.4\n";
  const places = objets.map((o, i) => {
      const ou = t.length;
      t += `${i + 1} 0 obj\n${o}\nendobj\n`;
      return ou;
    }),
    table = t.length;
  t += `xref\n0 ${objets.length + 1}\n0000000000 65535 f \n${places.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objets.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return Buffer.from(t, "latin1");
}
