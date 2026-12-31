// Quels métiers le logiciel surveille d'office, et comment on les nomme.
// Les codes d'activité français changent le 1er janvier 2027 (NAF 2025) : on lit l'ancien code, puis le nouveau.
export const METIERS = [
  {
    cle: "logiciel",
    nom: "Logiciel",
    coeur: true,
    codes: ["58.21Z", "58.29A", "58.29B", "58.29C", "62.01Z"],
    nouveaux: ["58.21", "58.29", "62.10"],
  },
  {
    cle: "informatique",
    nom: "Services informatiques",
    coeur: true,
    codes: ["62.02A", "62.02B", "62.03Z", "62.09Z"],
    nouveaux: ["62.20", "62.90"],
  },
  {
    cle: "donnees",
    nom: "Données et plateformes web",
    coeur: true,
    codes: ["63.11Z", "63.12Z", "63.99Z"],
    nouveaux: ["63.10", "63.91", "63.92"],
  },
  { cle: "commerce", nom: "Vente en ligne", codes: ["47.91A", "47.91B"], nouveaux: [] },
  {
    cle: "marketing",
    nom: "Publicité et marketing",
    codes: ["73.11Z", "73.12Z", "73.20Z"],
    nouveaux: ["73.11", "73.12", "73.20", "73.30"],
  },
  { cle: "telecoms", nom: "Télécoms", codes: ["61.10Z", "61.20Z", "61.30Z", "61.90Z"], nouveaux: ["61.10", "61.20", "61.90"] },
  { cle: "finance", nom: "Services financiers", codes: ["66.19B"], nouveaux: ["66.19"] },
  {
    cle: "materiel",
    nom: "Matériel électronique",
    codes: ["26.11Z", "26.12Z", "26.20Z", "26.30Z", "26.51A", "26.51B"],
    nouveaux: ["26.11", "26.12", "26.20", "26.30", "26.51"],
  },
  { cle: "voyage", nom: "Voyage", codes: ["79.11Z", "79.12Z", "79.90Z"], nouveaux: ["79.11", "79.12", "79.90"] },
  { cle: "formation", nom: "Formation", codes: ["85.59A", "85.59B"], nouveaux: ["85.59"] },
  {
    cle: "image",
    nom: "Image, son et presse",
    codes: ["58.13Z", "58.14Z", "59.11A", "59.11B", "59.11C", "59.13B", "59.20Z", "63.91Z"],
    nouveaux: ["58.12", "58.13", "59.11", "59.13", "59.20"],
  },
  { cle: "recherche", nom: "Recherche et ingénierie", codes: ["72.11Z", "72.19Z", "74.90B"], nouveaux: ["72.10", "74.99"] },
  { cle: "services", nom: "Services aux entreprises", codes: ["82.99Z", "78.10Z"], nouveaux: ["82.99", "78.10"] },
];
export const AUTRE = { cle: "autre", nom: "Autre métier" };
const PAR_CODE = new Map(METIERS.flatMap((m) => m.codes.map((c) => [c, m])));
const PAR_NOUVEAU = METIERS.flatMap((m) => m.nouveaux.map((c) => [c, m]));
export const PAR_CLE = new Map([...METIERS, AUTRE].map((m) => [m.cle, m]));

export function metier(naf, naf25) {
  const m = PAR_CODE.get(naf);
  if (m) return m;
  for (const code of [naf25, naf]) {
    const n = code && PAR_NOUVEAU.find(([c]) => code.startsWith(c));
    if (n) return n[1];
  }
  return AUTRE;
}

// Pour une société d'un autre métier, le nom de sa branche vaut mieux que son code.
const BRANCHES = new Map(
  `01 Agriculture|02 Sylviculture|03 Pêche|05 Mines|06 Pétrole et gaz|07 Mines|08 Carrières|09 Mines|10 Alimentaire|11 Boissons|12 Tabac|13 Textile|14 Habillement|15 Cuir et chaussure|16 Bois|17 Papier et carton|18 Imprimerie|19 Raffinage|20 Chimie|21 Pharmacie|22 Caoutchouc et plastique|23 Verre, céramique et béton|24 Métallurgie|25 Produits métalliques|26 Électronique et optique|27 Équipements électriques|28 Machines|29 Automobile|30 Matériel de transport|31 Meubles|32 Industries diverses|33 Réparation de machines|35 Énergie|36 Eau|37 Eaux usées|38 Déchets|39 Dépollution|41 Construction|42 Génie civil|43 Travaux du bâtiment|45 Commerce automobile|46 Commerce de gros|47 Commerce de détail|49 Transport terrestre|50 Transport maritime|51 Transport aérien|52 Logistique|53 Courrier|55 Hôtellerie|56 Restauration|58 Édition|59 Cinéma et musique|60 Radio et télévision|61 Télécoms|62 Informatique|63 Services d'information|64 Services financiers|65 Assurance|66 Services financiers|68 Immobilier|69 Droit et comptabilité|70 Conseil de gestion|71 Architecture et ingénierie|72 Recherche|73 Publicité et études|74 Services spécialisés|75 Vétérinaires|77 Location|78 Intérim et recrutement|79 Voyage|80 Sécurité|81 Services aux bâtiments|82 Services aux entreprises|84 Administration publique|85 Enseignement|86 Santé|87 Médico-social|88 Action sociale|90 Spectacle|91 Musées|92 Jeux d'argent|93 Sport et loisirs|94 Associations|95 Réparation|96 Services à la personne`
    .split("|")
    .map((x) => [x.slice(0, 2), x.slice(3)]),
);
export const branche = (naf) =>
  /^64\.2/.test(naf || "") ? "Holding" : /^70\.10/.test(naf || "") ? "Siège de groupe" : BRANCHES.get((naf || "").slice(0, 2)) || "";
// Un des métiers surveillés, sinon la branche.
export const nomMetier = (s) => (s.metier && s.metier !== AUTRE.cle ? PAR_CLE.get(s.metier)?.nom : branche(s.naf) || AUTRE.nom) || "";

export const REGIONS = {
  11: "Île-de-France",
  24: "Centre-Val de Loire",
  27: "Bourgogne-Franche-Comté",
  28: "Normandie",
  32: "Hauts-de-France",
  44: "Grand Est",
  52: "Pays de la Loire",
  53: "Bretagne",
  75: "Nouvelle-Aquitaine",
  76: "Occitanie",
  84: "Auvergne-Rhône-Alpes",
  93: "Provence-Alpes-Côte d'Azur",
  94: "Corse",
  "01": "Guadeloupe",
  "02": "Martinique",
  "03": "Guyane",
  "04": "La Réunion",
  "06": "Mayotte",
};
const EFFECTIFS = {
  "00": "aucun salarié",
  "01": "1 ou 2 salariés",
  "02": "3 à 5 salariés",
  "03": "6 à 9 salariés",
  11: "10 à 19 salariés",
  12: "20 à 49 salariés",
  21: "50 à 99 salariés",
  22: "100 à 199 salariés",
  31: "200 à 249 salariés",
  32: "250 à 499 salariés",
  41: "500 à 999 salariés",
  42: "1 000 à 1 999 salariés",
  51: "2 000 à 4 999 salariés",
  52: "5 000 à 9 999 salariés",
  53: "10 000 salariés et plus",
};
export const effectif = (c) => EFFECTIFS[c] || "";
// Le registre ne donne qu'une tranche : « 20 à 49 », jamais un nombre exact.
const TRANCHES = {
  "00": [0, 0],
  "01": [1, 2],
  "02": [3, 5],
  "03": [6, 9],
  11: [10, 19],
  12: [20, 49],
  21: [50, 99],
  22: [100, 199],
  31: [200, 249],
  32: [250, 499],
  41: [500, 999],
  42: [1000, 1999],
  51: [2000, 4999],
  52: [5000, 9999],
  53: [10000, null],
};
export const tranche = (c) => {
  const t = TRANCHES[c];
  return t
    ? {
        min: t[0],
        max: t[1],
        court: t[1] == null ? "10 000 et plus" : t[1] === 0 ? "aucun" : `${t[0].toLocaleString("fr-FR")} à ${t[1].toLocaleString("fr-FR")}`,
      }
    : null;
};
export const BORNES = { min: [1, 3, 6, 10, 20, 50, 100, 200, 250, 500, 1000], max: [9, 19, 49, 99, 199, 249, 499, 999, 1999, 4999] };
const FORMES = [
  ["57", "SAS"],
  ["54", "SARL"],
  ["55", "SA"],
  ["56", "SA"],
  ["58", "SE"],
  ["52", "SNC"],
  ["53", "SCA"],
  ["6", "Groupement ou société civile"],
  ["31", "Société étrangère"],
  ["32", "Société étrangère"],
];
export const forme = (c) =>
  c === "5710" ? "SAS" : c === "5720" ? "SASU" : c === "5498" ? "EURL" : FORMES.find(([p]) => (c || "").startsWith(p))?.[1] || "";
