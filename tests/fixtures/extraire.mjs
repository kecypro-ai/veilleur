// Fabrique temoins.json depuis la base locale : des faits publics sur des sociétés, aucun nom de personne.
// node tests/fixtures/extraire.mjs [chemin de la base]
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

// Suivies de bout en bout : capital, comptes, présidence. Leurs chiffres ont été vérifiés à la main dans les annonces.
const COMPLETES = ["839009842", "807712690", "443752795", "802734178", "399551282", "823475082", "478041064", "352800296"];
// Comptes déposés en milliers d'euros, montants absurdes, et cas qu'il ne faut surtout pas corriger.
const COMPTES = [
  "403262082",
  "399856277",
  "403561137",
  "304327133",
  "408024578",
  "437582927",
  "425100294",
  "393376801",
  "422551176",
  "411309198",
  "424691368",
  "433034782",
  "501326771",
  "387762586",
  "439980111",
  "433220514",
  "520513334",
  "901528869",
];

const b = new DatabaseSync(process.argv[2] || fileURLToPath(new URL("../../data/veilleur.sqlite", import.meta.url)), { readOnly: true });
const tous = (sql, ...p) =>
  b
    .prepare(sql)
    .all(...p)
    .map((x) => ({ ...x }));
const societes = [...COMPLETES, ...COMPTES].map((siren) => {
  const s = tous("SELECT siren, nom, finances FROM societe WHERE siren = ?", siren)[0];
  if (!s) throw new Error(`${siren} absente de la base`);
  const x = {
    siren,
    nom: s.nom,
    finances: JSON.parse(s.finances || "null"),
    exercices: tous(
      "SELECT cloture, bilan, ca, ebe, ebit, rn, autonomie, endettement, clients_jours FROM exercice WHERE siren = ? ORDER BY cloture, bilan",
      siren,
    ),
  };
  if (COMPLETES.includes(siren)) {
    x.annonces = tous("SELECT id, date, famille, type, precedente, faits FROM annonce WHERE siren = ? ORDER BY date, id", siren).map(
      (a) => ({ ...a, faits: JSON.parse(a.faits) }),
    );
    x.organes = tous("SELECT cle, nom, siren_organe, qualite, role, investisseur, parti FROM organe WHERE siren = ?", siren);
  }
  return x;
});
fs.writeFileSync(
  new URL("temoins.json", import.meta.url),
  `{\n"extrait": "${new Date().toISOString().slice(0, 10)}",\n"societes": [\n${societes.map((x) => JSON.stringify(x)).join(",\n")}\n]}\n`,
);
console.log(`${societes.length} sociétés`);
