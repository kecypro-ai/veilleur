// Fabrique liasses.json depuis la base locale : les comptes ligne par ligne de quelques sociétés, tels que publiés, et leur capital dans les annonces légales.
// node tests/fixtures/extraire-liasses.mjs [dossier de la base]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ouvrir } from "../../src/base.mjs";
import { sourcesComptes } from "../../src/serie.mjs";

const VOULUES = {
  399551282: /^202[1-5]/, // D.I.M.O Software : de l'argent sorti vers les actionnaires
  802734178: /^2024/, // Cyber Test Systems : endettée
  478041064: /^202[34]/,
};
const PAR_NOM = [
  ["Sportfive EMEA", /^201[78]/],
  ["IT Link France", /^202[34]/],
  ["Eliis", /^202[34]/],
  ["Criteo Technology", /^202[34]/],
  ["Infotel", /^202[345]/],
];
const b = ouvrir(path.join(process.argv[2] || fileURLToPath(new URL("../../data", import.meta.url)), "veilleur.sqlite"));
for (const [nom, annees] of PAR_NOM) {
  const s = b.valeur("SELECT siren FROM societe WHERE nom = ?", nom);
  if (!s) throw new Error(`${nom} absente de la base`);
  VOULUES[s] = annees;
}
const societes = Object.entries(VOULUES).map(([siren, annees]) => {
  const s = sourcesComptes(b, siren);
  return {
    siren,
    nom: b.valeur("SELECT nom FROM societe WHERE siren = ?", siren),
    exercices: s.exercices.filter((e) => annees.test(e.cloture)).map(({ siren: _, confidentialite, ...e }) => e),
    liasses: s.liasses.filter((l) => annees.test(l.cloture)),
    capitaux: s.capitaux,
  };
});
fs.writeFileSync(
  new URL("liasses.json", import.meta.url),
  `{\n"extrait": "${new Date().toISOString().slice(0, 10)}",\n"societes": [\n${societes.map((x) => JSON.stringify(x)).join(",\n")}\n]}\n`,
);
console.log(societes.map((s) => `${s.nom} : ${s.liasses.length} bilans, ${s.capitaux.length} capitaux`).join("\n"));
b.fermer();
