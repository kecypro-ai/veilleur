// Fabrique prix.json depuis la base locale : les bilans qui encadrent quelques hausses de capital, tels que publiés.
// Pour les six premières, le vrai prix est public : c'est lui qui juge le calcul. node tests/fixtures/extraire-prix.mjs [dossier de la base]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ouvrir } from "../../src/base.mjs";
import { deriver } from "../../src/calculs.mjs";
import { sourcesComptes } from "../../src/serie.mjs";

const VOULUES = [
  {
    siren: "439685850",
    date: "2018-11-22",
    annees: /^201[78]/,
    connu: 105.9e6,
    source: "Voluntis, introduction en bourse du 30 mai 2018, capitalisation donnée par la banque Bryan Garnier",
  },
  {
    siren: "433977980",
    date: "2024-10-17",
    annees: /^202[34]/,
    connu: 29_746_194 * 16.1,
    source: "74Software, augmentation de capital de 2024 : 29 746 194 actions à 16,10 €",
  },
  {
    siren: "537530255",
    date: "2018-10-16",
    annees: /^201[78]/,
    connu: 141.5e6,
    source: "Inventiva, placement d'avril 2018 : prix publié × nombre d'actions après l'opération",
  },
  {
    siren: "379668809",
    date: "2018-06-30",
    annees: /^201[78]/,
    connu: 17.8e6 * 3.8,
    source: "Cast, placement privé de 2018 : 3,80 € l'action, environ 17,8 millions d'actions après l'opération",
  },
  {
    siren: "839009842",
    date: "2023-01-06",
    annees: /^202[0-3]/,
    connu: 232.84e6,
    source: "Good Brands, levée du 4 janvier 2023 : valeur donnée par la page publique de Preqin",
  },
  {
    siren: "422497560",
    date: "2018-10-26",
    annees: /^201[5-8]/,
    connu: 92_106_952 * 3.75,
    source: "Valneva, placement privé de septembre 2018 : 3,75 € l'action, 92 106 952 actions au 1er octobre 2018",
  },
  { siren: "822276986", date: "2021-12-28", annees: /^202[01]/ },
];
const b = ouvrir(path.join(process.argv[2] || fileURLToPath(new URL("../../data", import.meta.url)), "veilleur.sqlite"));
const societes = VOULUES.map(({ siren, date, annees, connu, source }) => {
  const { exercices, liasses, capitaux } = sourcesComptes(b, siren),
    annonces = b
      .tous("SELECT id, date, famille, type, precedente, faits FROM annonce WHERE siren = ?", siren)
      .map((a) => ({ ...a, faits: JSON.parse(a.faits) })),
    { evenements, mouvements } = deriver(annonces);
  return {
    siren,
    nom: b.valeur("SELECT nom FROM societe WHERE siren = ?", siren),
    date,
    ...(connu ? { connu: Math.round(connu), source } : {}),
    liasses: liasses.filter((l) => annees.test(l.cloture)),
    exercices: exercices
      .filter((e) => annees.test(e.cloture))
      .map(({ cloture, bilan, ca, rn }) => ({ cloture, bilan, ...(bilan === "K" ? { ca } : {}), rn })),
    capitaux,
    mouvements,
    evenements: evenements.filter((e) => ["fusion", "capital_croise"].includes(e.nature)).map(({ date, nature }) => ({ date, nature })),
  };
});
fs.writeFileSync(
  new URL("prix.json", import.meta.url),
  `{\n"extrait": "${new Date().toISOString().slice(0, 10)}",\n"societes": [\n${societes.map((x) => JSON.stringify(x)).join(",\n")}\n]}\n`,
);
console.log(societes.map((s) => `${s.nom} : ${s.liasses.length} bilans, ${s.mouvements.length} mouvements`).join("\n"));
b.fermer();
