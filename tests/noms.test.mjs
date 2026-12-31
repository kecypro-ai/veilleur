// La règle la plus importante : le nom d'une personne ne sort jamais. Tous les noms de personnes de ce fichier sont inventés.
import test from "node:test";
import assert from "node:assert/strict";
import { lireAdministration } from "../src/lecture.mjs";
import { citeUnePersonne, nomDePartie, nomDeSociete, PERSONNE, sembleUnePersonne, texteSansPersonne } from "../src/noms.mjs";

const net = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
const SOCIETES = [
  "ALPHA TECHNOLOGIES",
  "Beta Capital Partners",
  "GAMMA HOLDING LIMITED",
  "DELTA SAS",
  "EPSILON",
  "Zeta Inc.",
  "ETA (association)",
  "THETA INVEST",
  "Iota",
  "KAPPA FRANCE",
  "LAMBDA 2",
  "SOCIETE NATIONALE MU TELEVISION",
  "Société des lecteurs de Nu",
  "XI PARTICIPATIONS (SAS)",
  "OMICRON B.V.",
  'PI "P.I."',
  "RHO & ASSOCIES",
  "SIGMA",
];
const NOMS = [
  "DURAND",
  "LE GOFFIC",
  "DE LA TOURNELLE",
  "D'ARTOISE",
  "MAC GREGORY",
  "O'BRIANT",
  "NGUYENAT",
  "SMITHSON-JONAS",
  "VANDEN BERGUE",
  "ZHUANG",
  "FRANCESCHINO",
  "SABATINI",
  "INCARDO",
];
const PRENOMS = ["Jean", "Marie-Claire", "Sibyle", "Ying", "Grant", "Jean-Philippe", "José", "Élodie", "Oumar", "Camille", "Weiwei", "Ben"];
// les mises en page vues dans les annonces ; S : société, N : nom, P : prénom, Q : autre prénom
const PAGES = [
  (S, N, P) => `${S}${N} ${P}`,
  (S, N, P, Q) => `${S}${N} ${P}, ${Q}`,
  (S, N, P) => `${S} représenté par ${N} ${P}`,
  (S, N, P) => `${S} représenté(e) par ${N} ${P} nom d'usage : ${N}`,
  (S, N, P) => `${S}, représentée par M. ${P} ${N}`,
  (S, N, P) => `${S} représenté par , ${N} ${P} Adresse : 1 rue des Lilas`,
  (S, N, P) => `${S} représenté par --- Représentant permanent : M. ${N} ${P} Né(e) le 01/01/1970 à PARIS`,
  (S, N, P) => `${S} représenté par ${N} ${P} en fonction le 05 Mars 2013`,
];
const SEULES = [
  (N, P) => `${N} ${P}`,
  (N, P, Q) => `${N} ${P}, ${Q}`,
  (N, P) => `${P} ${N}`,
  (N, P) => `${N}, ${P}`,
  (N, P) => `${N} (${P})`,
  (N, P, Q) => `${N} (${P}, ${Q})`,
  (N, P) => `M. ${P} ${N}`,
  (N, P) => `Mme ${N} ${P}`,
  (N, P) => `${N} ${P} né(e) MARTINET`,
  (N, P) => `${N} ${P} modification le 05 Mars 2013 Président`,
  (N, P) => `${N} ${P} en fonction le 05 Mars 2013 Président du conseil d'administration`,
  (N, P) => `${N} ${P} nom d'usage : ${N}`,
];
const parle = (sortie, N, P) => {
  const s = ` ${net(sortie).replace(/[^A-Z]+/g, " ")} `;
  return [...N.split(/[\s'’-]+/), ...P.split("-")]
    .map(net)
    .filter((x) => x.length > 2 && !["DES"].includes(x))
    .find((x) => s.includes(x));
};

test("un représentant collé à sa société ne sort jamais, quelle que soit la mise en page", () => {
  const fuites = [];
  let n = 0,
    gardees = 0;
  for (const S of SOCIETES)
    for (const N of NOMS)
      for (const [i, P] of PRENOMS.entries())
        for (const [k, page] of PAGES.entries())
          for (const lire of [nomDeSociete, nomDePartie]) {
            n++;
            const t = page(S, N, P, PRENOMS[(i + 5) % PRENOMS.length]),
              r = lire(t);
            if (r) gardees++;
            const mot = r && parle(r, N, P);
            if (mot) fuites.push(`${lire.name} ${k} | ${t} → ${r}`);
          }
  assert.deepEqual(fuites.slice(0, 25), [], `${fuites.length} fuites sur ${n}`);
  assert.ok(gardees > n / 3, `${gardees} sociétés retrouvées sur ${n}`);
});
test("une personne seule ne sort jamais, quelle que soit la mise en page", () => {
  const fuites = [];
  let n = 0;
  for (const N of NOMS)
    for (const [i, P] of PRENOMS.entries())
      for (const [k, page] of SEULES.entries())
        for (const lire of [nomDeSociete, nomDePartie]) {
          n++;
          const t = page(N, P, PRENOMS[(i + 5) % PRENOMS.length]),
            r = lire(t);
          if (r) fuites.push(`${lire.name} ${k} | ${t} → ${r}`);
        }
  assert.deepEqual(fuites.slice(0, 25), [], `${fuites.length} fuites sur ${n}`);
});
test("une société se retrouve derrière tout ce que l'annonce lui colle", () => {
  for (const [t, attendu] of [
    ["ALPHA PARTICIPATIONSDURAND Camille, Paul", "ALPHA PARTICIPATIONS"],
    ["BETA VENTURESLE GOFFIC Jean-Philippe", "BETA VENTURES"],
    ["Gamma Partners Inc.ZHUANG Weiwei", "Gamma Partners Inc"],
    ["DELTA GROUPDurand Camille", "DELTA GROUP"],
    ["EPSILON CONSEIL - SOCIETE ANONYME", "EPSILON CONSEIL"],
    ["ZETA LTD - registre public : Cardiff 0000000", "ZETA LTD"],
    ["Société de droit étranger ETA EUROPE N°0000.000.000 RCS Belgique", "ETA EUROPE"],
    ["THETA AUDIT modification le 05 Mars 2013", "THETA AUDIT"],
    ["IOTA S.A. Immatriculée au RCS du Luxembourg sous le numéro B000000", "IOTA S.A"],
    ["KAPPA HOLDING SAS, REPRESENTEE PAR MADAME CAMILLE DURAND (SAS)", "KAPPA HOLDING SAS"],
    ["LAMBDA représenté par --- Représentant permanent : M. DURAND Paul", "LAMBDA"],
    ["MU (association)DURAND Camille", "MU"],
    ["SOCIETE GENERALE", "SOCIETE GENERALE"],
    ["Société KPMG", "KPMG"],
    ["SOCIETE DE DISTRIBUTION DU LITTORAL", "SOCIETE DE DISTRIBUTION DU LITTORAL"],
    ["SOCIETE DES LECTEURS DU SOIR", "SOCIETE DES LECTEURS DU SOIR"],
    ["Société par actions simplifiée SIGMA", "SIGMA"],
    ["Association loi de 1901 LES AMIS DU LIVRE", "LES AMIS DU LIVRE"],
    ["ERNST & YOUNG ET AUTRES", "ERNST & YOUNG ET AUTRES"],
    ["GRANT THORNTON", "GRANT THORNTON"],
    ["FRONT LINE SARL", "FRONT LINE SARL"],
    ["Ville de Grenoble", "Ville de Grenoble"],
    ["BNP PARIBAS", "BNP PARIBAS"],
    ["LA POSTE", "LA POSTE"],
    ["SoftNext 2", "SoftNext 2"],
  ])
    assert.equal(nomDeSociete(t), attendu, t);
});
test("une société qui ne porte que le nom d'une personne se tait aussi", () => {
  for (const t of [
    "CAMILLE DURAND",
    "DURAND CAMILLE SYBILLE",
    "Société CAMILLE DURAND",
    "SARL Camille Durand",
    "SARL C. DURAND",
    "C. DE LA TOURNELLE",
    "J.P. DURAND",
    "DURAND, MARTINET, LEBLOND (SA)",
    "Omar",
    "CHARLES",
    "Camilledurand",
    "DE TOURNELLE",
    "D'ARTOISE",
    "LE DURAND DE TOURNELLE",
    "INCARDO Jean",
    "DE INCARDO Jean",
    "ELISE DURAND (société de droit belge RCS 0000 000 000)",
  ])
    assert.equal(nomDeSociete(t), null, t);
});
test("une annonce entière : les sociétés avec leur rôle, les personnes sans leur nom", () => {
  const lire = (t) => lireAdministration(t).map((x) => [x.sens, x.role, x.nom]);
  assert.deepEqual(
    lire(
      "Président : ALPHA HOLDING représenté par DURAND Camille ; Directeur général : DURAND Paul ; Commissaire aux comptes titulaire : BETA AUDIT",
    ),
    [
      ["est", "president", "ALPHA HOLDING"],
      ["est", "direction", null],
      ["est", "commissaire", "BETA AUDIT"],
    ],
  );
  assert.deepEqual(
    lire(
      "nomination du Membre du conseil de surveillance : GAMMA INVESTISSEMENTDURAND Alice, Marie, modification du Président DURAND Camille",
    ),
    [
      ["arrive", "conseil", "GAMMA INVESTISSEMENT"],
      ["est", "president", null],
    ],
  );
  assert.deepEqual(
    lire("DELTA PARTNERS devient président représenté(e) par DURAND Camille nom d'usage : DURAND. LEBLOND Paul n'est plus président."),
    [
      ["arrive", "president", "DELTA PARTNERS"],
      ["part", "president", null],
    ],
  );
  assert.deepEqual(lire("Commissaire aux comptes titulaire : &quot;EPSILON AUDIT&quot;"), [["est", "commissaire", "EPSILON AUDIT"]]);
});
test("dans une fusion, les noms de sociétés qui ressemblent à des prénoms restent ; un vrai prénom se tait toujours", () => {
  for (const n of ["SAFETY LINE", "Airbus DS", "HiPay ME", "ENVIE DE FRAISE", "ACTIA ALPHA", "Act For Sport"])
    assert.equal(nomDePartie(n, true), n, n);
  for (const n of ["DURAND Camille", "Camille Durand", "CAMILLE DURAND", "M. Paul Durand", "TOURNELLE Sibyle"])
    assert.equal(nomDePartie(n, true), null, n);
  // une société qui porte le nom d'une personne se tait aussi ; un métier ou une activité, non
  for (const n of [
    "CABINET CAMILLE DURAND ET ASSOCIES",
    "Camille Durand & Associés",
    "SCP CAMILLE DURAND",
    "CAMILLE DURAND SAS",
    "CABINET JEAN-PAUL DURAND SA",
  ]) {
    assert.equal(nomDePartie(n, true), null, n);
    assert.equal(nomDeSociete(n), null, n);
  }
  for (const n of ["CABINET EPSILON ET ASSOCIES", "MARTIN AUDIT SAS", "GAMMA & ASSOCIES"]) assert.equal(nomDePartie(n, true), n, n);
});
test("un nom étranger, absent des listes de prénoms, se trahit par sa mise en page", () => {
  for (const n of [
    "Tuncayhan BOZKIRAN",
    "BOZKIRAN Tuncayhan",
    "T. BOZKIRAN",
    "SÉCO Tuncayhan",
    "Tuncayhan BELLÉVILLE",
    "DE SA Nuno",
    "SA Nuno",
    "LE CO Tuncayhan",
  ]) {
    assert.equal(nomDeSociete(n), null, n);
    assert.equal(nomDePartie(n), null, n);
  } // « CO » dans « SÉCO » et « VILLE » dans « BELLÉVILLE » ne sont pas des mots de société
  for (const n of ["SA Oméga", "OMÉGA SOCIÉTÉ NOUVELLE", "Oméga Développement", "Oméga Stratégie", "UNIVERSITÉ OMÉGA"])
    assert.equal(nomDeSociete(n), n, n);
});
test("« France » est aussi un prénom, un prénom peut finir le nom, une formule n'en fait pas partie", () => {
  for (const n of [
    "DURANDEL France",
    "LE GOFFIC France",
    "DURANDEL France Marie",
    "France DURANDEL",
    "Société de commissaires aux comptes Camille DURANDEL",
    "SOCIETE DE COMMISSAIRES AUX COMPTES CAMILLE DURANDEL",
    "EURL DE COMMISSAIRES AUX COMPTES CAMILLE DURANDEL",
    "CABINET DURANDEL CAMILLE",
    "STE CAMILLE DURANDEL",
  ])
    assert.equal(nomDeSociete(n), null, n);
  for (const [n, garde] of [
    ["RSM France", "RSM France"],
    ["DURANDEL France Médias", "DURANDEL France Médias"],
    ["France TELECOM", "France TELECOM"],
    ["DURANDEL FRANCE", "DURANDEL FRANCE"],
    ["Oméga France", "Oméga France"],
    ["SOCIETE DE COMMISSAIRES AUX COMPTES OMEGA AUDIT", "OMEGA AUDIT"],
    ["SCP DURANDEL-MARTINET-LEBLOND-JEAN", "SCP DURANDEL-MARTINET-LEBLOND-JEAN"],
  ])
    assert.equal(nomDeSociete(n), garde, n);
});
test("une personne rangée parmi les sociétés se reconnaît jusqu'à cinq mots", () => {
  for (const n of [
    "CAMILLE PAUL DURANDEL MARTINET",
    "DE LA TOURNELLE CAMILLE",
    "DURANDEL MARTINET CAMILLE PAUL",
    "JEAN-PAUL DE LA TOURNELLE",
  ])
    assert.equal(sembleUnePersonne(n), true, n);
  for (const n of ["CONSEIL OMEGA DE SAINT PAUL", "HABITAT OMEGA DE SAINT PAUL", "OMEGA - SOCIETA' PER AZIONI", "ALPHA BETA GAMMA DELTA"])
    assert.equal(sembleUnePersonne(n), false, n);
});

/* ---------- Les textes libres : annonces, activités vendues, extraits et clauses d'un acte, objets de marchés ---------- */
const ECRITURES = {
  "Prénom Nom": (N, P) => `${P} ${N}`,
  "Prénom NOM": (N, P) => `${P} ${N.toUpperCase()}`,
  "PRÉNOM NOM": (N, P) => `${P} ${N}`.toUpperCase(),
  "NOM Prénom": (N, P) => `${N.toUpperCase()} ${P}`,
  "Nom Prénom": (N, P) => `${N[0].toUpperCase()}${N.slice(1)} ${P}`,
  "NOM PRÉNOM": (N, P) => `${N} ${P}`.toUpperCase(),
  "P. Nom": (N, P) => `${P[0]}. ${N}`,
};
const FAMILLES = ["Durandel", "Le Goffic", "de La Tournelle", "d'Artoise", "O'Briant", "Smithson-Jonas", "Zhuang"],
  CONNUS = ["Jean", "Marie-Claire", "Zoé", "Noé", "Élodie", "Camille", "Weiwei"],
  INCONNUS = ["Tuncayhan", "Oluwaseun"];
const ACTES = [
    (x) => `${x} souscrit 500 actions nouvelles au prix de 10 euros`,
    (x) => `les 500 actions nouvelles sont souscrites par ${x}, associé`,
  ],
  ANNONCES = [
    (x) => `modification survenue sur l'administration. Administrateur partant : ${x}`,
    (x) => `modification survenue sur l'administration. ${x} est nommé président`,
    (x) => `Nomination de ${x} en qualité de gérant`,
  ];
test("un texte libre qui cite quelqu'un ne se garde pas, quelle que soit l'écriture du nom", () => {
  const fuites = [];
  let n = 0;
  for (const [e, ecrire] of Object.entries(ECRITURES))
    for (const N of FAMILLES)
      for (const [P, phrases] of [...CONNUS.map((P) => [P, [...ACTES, ...ANNONCES]]), ...INCONNUS.map((P) => [P, ANNONCES])])
        for (const phrase of phrases) {
          n++;
          const t = phrase(ecrire(N, P));
          if (texteSansPersonne(t)) fuites.push(`${e} | ${t}`);
        }
  for (const P of ["Jean", "Camille", "José"])
    for (const N of ["Ly", "Le", "Vo"])
      for (const t of [`${P} ${N} souscrit 500 actions`, `${N.toUpperCase()} ${P} souscrit 500 actions`]) {
        n++;
        if (texteSansPersonne(t)) fuites.push(`deux lettres | ${t}`);
      }
  assert.deepEqual(fuites.slice(0, 25), [], `${fuites.length} fuites sur ${n}`);
  for (const t of [
    "né à Lyon",
    "Né(e) le 01/01/1970 à Lyon",
    "épouse Durandel",
    "Rectification du nom de l'administrateur : Durandel Tuncayhan",
    "le nom du président est Durandel et non Durendal",
    "devant Maître Durandel, notaire",
    "souscrites par TUNCAYHAN BOZKIRAN",
  ])
    assert.equal(texteSansPersonne(t), null, t);
  for (const t of ["née le", "né à", "épouse", "né(e) le 3 mai"]) assert.ok(PERSONNE.test(` ${t} `), t);
});
test("une rue, une ville, une formule ou une catégorie d'actions n'est pas quelqu'un", () => {
  for (const t of [
    "Sociétés ayant participé à l'opération de fusion : OMEGA Sté par actions simplifiée RCS 000000018, 20 Rue Jean Durandel 69003 LYON",
    "Transfert du siège au 5 avenue du Docteur Paul Durandel",
    "RCS SAINT MALO 000 000 018",
    "Modification du nom, nom d'usage, prénom ou de la dénomination",
    "Nomination du Président du Conseil d'Administration",
    "dissolution sans liquidation, transmission universelle du patrimoine à l'associé unique OMEGA HOLDING",
    "la société OMEGA CROISSANCE FPCI souscrit 5 000 Actions P au prix de 1 000 euros",
    "L'Assemblée Générale décide d'augmenter le capital",
    "émission de 1 000 Actions ADP A",
    "Attribution BSPCE 2022 aux salariés",
    "Les actions de catégorie A. Toute vente doit être notifiée",
    "S.A. OMEGA au capital de 100 000 euros",
    "souscription par la société KAPPA NOVA de 500 actions",
    "Toute vente à un tiers est soumise à l'accord des associés",
  ])
    assert.equal(texteSansPersonne(t), t, t);
});
test("dans l'objet d'un marché, un logiciel ou un lycée qui porte un prénom reste", () => {
  for (const t of [
    "MAINTENANCE DU LOGICIEL MARCO",
    "Logiciel SEDIT RH",
    "Fourniture de kits ELISA",
    "Travaux au lycée Jean Durandel",
    "Centre Hospitalier Paul Durandel",
    "médiathèque Paul de Durandel et l'espace Jean Martinet",
    "commune de Saint Jean de Durandel",
    "Service logistique de la Marine de Brest",
    "E.SEDIT RH",
    "Serveurs du C.H. du Mans",
    "Logiciel ALMA",
    "Conception Assistée par Ordinateur",
    "Régie de Chauffage Urbain",
  ])
    assert.equal(citeUnePersonne(t, false), false, t);
  for (const t of [
    "MALT- Camille Durandel (pilotage du projet)",
    "conférence de Paul Durandel et Camille Martinet",
    "Plateforme C.Durandel",
    "Mission de DURANDEL Camille",
    "Atelier de Cindy Durandel",
    "ANIMATION ASSUREE PAR CAMILLE DURANDEL",
  ])
    assert.equal(citeUnePersonne(t, false), true, t);
});
