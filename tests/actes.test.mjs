// Les actes déposés au greffe : le PDF reçu, le tableau relu, les calculs, la validation, et la lecture par une fausse IA sur cet ordinateur.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import zlib from "node:zlib";
import { baseEssai, brute, numero, pdfEssai, publier, toutLire } from "./aide.mjs";
import { raisons } from "../src/raisons.mjs";
import { semerEspace } from "../src/semer.mjs";
import * as A from "../src/actes.mjs";
import { creerEspace, creerUtilisateur, jetonFormulaire, ouvrirSession } from "../src/acces.mjs";
import { LECTEUR } from "../src/config.mjs";
import { CONSIGNES, lecturesFinies, reprendreActes, SCHEMAS } from "../src/lecteur.mjs";
import { emballer } from "../src/liasse.mjs";
import { recalculer } from "../src/moteur.mjs";
import { ajouterJours, instant, jourLocal } from "../src/outils.mjs";
import { direDettes, direEvenement } from "../src/phrases.mjs";
import { fiche } from "../src/selection.mjs";
import { demarrer } from "../src/serveur.mjs";

/* ---------- Les règles, sans serveur ---------- */
test("un nombre tapé à la française se lit, un texte ne devient jamais un nombre", () => {
  for (const [t, n] of [
    ["5 045 872,17 €", 5045872.17],
    ["5\u202f045\u00a0872", 5045872],
    ["1.389", 1389],
    ["1.389.000", 1389000],
    ["917.43", 917.43],
    ["0.010", 0.01],
    ["0,01", 0.01],
    ["1,389,000.5", 1389000.5],
    ["1.389.000,50", 1389000.5],
    ["12,5", 12.5],
    ["1 389 euros", 1389],
    [42, 42],
  ])
    assert.equal(A.lireNombre(t), n, String(t));
  for (const t of ["", "abc", "-5", "1e5", "12 actions", "1,2,3 sur 4", null, NaN, Infinity])
    assert.equal(A.lireNombre(t), null, String(t));
});
// Trois opérations dans un même acte, avec les chiffres d'un extrait réellement déposé en 2021 : il ne donnait ni prix ni souscripteurs.
const TROIS = {
  siren: null,
  clauses: [],
  operations: [
    { sens: "autre", nominal: 0.01, capital_avant: 1070.4, capital_apres: 1070.4, total: 107_040, lignes: [] },
    {
      sens: "incorporation",
      actions: 10_596_960,
      nominal: 0.01,
      capital_avant: 1070.4,
      capital_apres: 107_040,
      total: 10_704_000,
      lignes: [],
    },
    {
      sens: "souscription",
      actions: 3_210_404,
      nominal: 0.01,
      capital_avant: 107_040,
      capital_apres: 139_144.04,
      total: 13_914_404,
      categorie: "Actions A",
      preference: true,
      date: "2021-06-10",
      lignes: [],
    },
  ],
};
const F = (plus = {}) => ({ s: { siren: numero(1), nom: "Essai 1", entrees: [] }, evenements: [], actes: [], ...plus }),
  acte = (contenu, plus = {}) => ({
    id: 1,
    siren: numero(1),
    pages: null,
    depot: null,
    contenu: A.nettoyer(contenu).contenu,
    lu: null,
    accepte: 0,
    ...plus,
  });
test("plusieurs opérations dans un acte : chaque calcul tombe au centime, et le prix manquant reste manquant", () => {
  const a = acte(TROIS),
    x = A.controler(a, F());
  assert.equal(x.faux, 0);
  assert.equal(x.operations.flat().filter((c) => c.etat === "oui").length, 5);
  assert.equal(x.ensemble.filter((c) => /part du capital/.test(c.texte)).length, 2, "les opérations s'enchaînent");
  assert.match(x.operations[2][0].texte, /3\s210\s404\sactions de 0,01\s€ font 32\s104,04\s€/);
  const o = A.appris(a);
  assert.equal(o[2].valeur, null);
  assert.equal(Math.round(o[2].part * 1000), 231);
  assert.match(A.direOperation(o[2]).suite, /23,1\s% d'actions nouvelles, l'acte ne donne pas le prix/);
  assert.match(A.direOperation(o[1]).suite, /sans argent/);
  for (const [i, k, v] of [
    [2, "actions", 3_210_440],
    [2, "capital_apres", 139_414.04],
    [1, "total", 10_740_000],
    [1, "nominal", 0.1],
  ]) {
    const y = structuredClone(TROIS);
    y.operations[i][k] = v;
    assert.ok(A.controler(acte(y), F()).faux > 0, `${k} mal lu : vu`);
  }
  const y = structuredClone(TROIS);
  y.operations[1].capital_avant = 999;
  assert.ok(
    A.controler(acte(y), F()).ensemble.some((c) => c.etat === "non" && /précédente/.test(c.texte)),
    "une opération qui ne part pas d'où finit l'autre",
  );
});
const ACHAT = {
  sens: "souscription",
  date: "2022-03-01",
  actions: 5500,
  prix: 917.72,
  montant: 5_047_460,
  capital_avant: 1389,
  capital_apres: 1444,
  nominal: 0.01,
  total: 144_400,
  categorie: "Actions P",
  preference: true,
  page: 3,
  lignes: [
    { qui: "societe", nom: "FONDS ESSAI CROISSANCE", actions: 5000, page: 4 },
    { qui: "personnes", combien: 3, actions: 500, page: 4 },
  ],
  extrait: "émission de 5 500 actions nouvelles au prix de 917,72 euros",
};
test("le prix de toute la société se déduit du prix d'une action, sauf si un chiffre ne colle pas", () => {
  const un = (o) => acte({ operations: [{ ...ACHAT, ...o }], clauses: [] }),
    [o] = A.appris(un({})),
    d = A.direOperation(o);
  assert.equal(Math.round(o.valeur), 132_518_768);
  assert.equal(Math.round(o.part * 1e4), 381);
  assert.match(d.prix, /132,5\sM€ pour toute la société, au prix de l'acte/);
  assert.match(d.qui, /Fonds Essai Croissance \(91\s%\) et 3\spersonnes physiques \(9\s%\)/);
  assert.match(d.note, /droits en plus/);
  assert.match(d.titre, /mars 2022/);
  assert.equal(A.controler(un({}), F()).faux, 0);
  assert.equal(A.appris(un({ montant: null }))[0].valeur, o.valeur, "montant déduit");
  assert.equal(Math.round(A.appris(un({ prix: null }))[0].valeur), Math.round(o.valeur), "prix déduit du montant");
  assert.equal(Math.round(A.appris(un({ total: null }))[0].valeur), Math.round(o.valeur), "nombre d'actions déduit du capital");
  assert.equal(A.appris(un({ capital_apres: 1454 }))[0].valeur, null, "le capital ne colle pas : pas de prix");
  assert.equal(A.appris(un({ montant: 5_474_460 }))[0].valeur, null);
  assert.equal(A.appris(un({ sens: "exercice" }))[0].valeur, null, "un prix fixé d'avance ne dit rien de la valeur");
  assert.equal(A.appris(un({ sens: "apport" }))[0].valeur, null);
  const [r] = A.appris(
    acte({
      operations: [
        {
          sens: "rachat",
          actions: 30_000,
          prix: 1000,
          capital_avant: 1500,
          capital_apres: 1200,
          nominal: 0.01,
          total: 120_000,
          lignes: [],
        },
      ],
    }),
  );
  assert.equal(r.part, 0.2);
  assert.equal(r.valeur, 120e6);
  assert.match(A.direOperation(r).suite, /30,0\sM€ versés pour 20,0\s% des actions/);
  assert.ok(
    A.controler(acte({ operations: [{ sens: "rachat", actions: 10, capital_avant: 100, capital_apres: 110, lignes: [] }] }), F()).faux,
    "un rachat ne fait pas monter le capital",
  );
  assert.ok(
    A.controler(un({ lignes: [{ nom: "FONDS ESSAI", actions: 5000 }] }), F()).operations[0].some(
      (c) => c.etat === "non" && /5\s000/.test(c.texte),
    ),
    "les souscripteurs ne font pas le compte",
  );
  assert.ok(
    A.controler(acte({ operations: [{ ...ACHAT, page: 9 }] }, { pages: 4 }), F()).operations[0].some((c) => /n'existe pas/.test(c.texte)),
  );
});
test("un prix rond n'excuse pas un écart : il se dit, et un gros écart est une erreur", () => {
  const lire = (o) =>
      A.controler(acte({ operations: [{ sens: "souscription", lignes: [], ...o }] }), F()).operations[0].find((c) =>
        /le montant écrit|l'acte dit/.test(c.texte),
      ),
    dix = { actions: 10_000_000, prix: 1 };
  assert.equal(lire({ ...dix, montant: 10_000_000 }).etat, "oui");
  const doute = lire({ ...dix, montant: 10_050_000 });
  assert.equal(doute.etat, "inconnu", "50 000 € d'écart ne sont pas justes");
  assert.match(doute.texte, /à 50\s000\s€ près/);
  assert.equal(lire({ ...dix, montant: 10_060_000 }).etat, "non");
  assert.equal(lire({ actions: 10_000_000, prix: 0.01, montant: 149_000 }).etat, "non", "la moitié en plus n'est pas un arrondi");
  assert.equal(lire({ actions: 5500, prix: 917.72, montant: 5_047_478.7 }).etat, "inconnu", "un vrai arrondi au centime ne bloque rien");
});
test("des actions gratuites créées le même jour ne multiplient pas la valeur de la société", () => {
  const J1 = "2022-03-01",
    levee = {
      sens: "souscription",
      date: J1,
      actions: 1000,
      prix: 1000,
      montant: 1_000_000,
      capital_avant: 10_000,
      capital_apres: 11_000,
      nominal: 1,
      total: 11_000,
    },
    gratuites = {
      sens: "incorporation",
      date: J1,
      actions: 99_000,
      capital_avant: 11_000,
      capital_apres: 110_000,
      nominal: 1,
      total: 110_000,
    },
    valeur = (...operations) => A.appris(acte({ operations }))[0].valeur;
  assert.equal(valeur(levee), 11e6);
  assert.equal(valeur(levee, gratuites), 11e6);
  assert.equal(valeur(levee, { ...gratuites, actions: null }), 11e6, "le total suffit à les voir");
  assert.equal(
    valeur(levee, { ...gratuites, actions: null, nominal: 10, total: 11_000 }),
    11e6,
    "la valeur nominale monte, le nombre d'actions non",
  );
  assert.equal(
    valeur(
      levee,
      { sens: "exercice", date: J1, actions: 100, capital_avant: 11_000, capital_apres: 11_100, nominal: 1, total: 11_100 },
      { ...gratuites, capital_avant: 11_100, capital_apres: 111_000, actions: 99_900, total: 111_000 },
    ),
    11.1e6,
    "les bons exercés avant elles comptent",
  );
});
test("l'acte est comparé aux annonces et aux bilans, sans jamais inventer un accord", () => {
  const hausse = (date, apres) => ({
      nature: "capital_hausse",
      date,
      annonce: `X${apres}`,
      poids: 3,
      detail: { avant: 1389, apres, variation: 0.04 },
    }),
    a = acte({ operations: [ACHAT] }),
    dire = (f, x = a) => A.controler(x, F(f)).ensemble;
  const bon = dire({
    evenements: [hausse("2022-03-29", 1444)],
    s: { siren: numero(1), nom: "Essai 1", entrees: [{ date: "2022-03-29", annonce: "X1444", argent: 5_047_460, prix: 132.5e6 }] },
  });
  assert.deepEqual(
    bon.map((c) => c.etat),
    ["oui", "oui"],
  );
  assert.equal(bon[0].annonce, "X1444");
  assert.match(bon[1].texte, /5,0\sM€ entrés, l'acte 5,0\sM€/);
  assert.equal(dire({ evenements: [hausse("2022-03-29", 1600)] })[0].etat, "non");
  assert.equal(dire({ evenements: [hausse("2024-03-29", 1444)] })[0].etat, "inconnu", "une annonce deux ans plus tard parle d'autre chose");
  assert.equal(dire({})[0].etat, "inconnu");
  const f = F({
    evenements: [hausse("2022-03-29", 1444)],
    s: { siren: numero(1), nom: "Essai 1", entrees: [{ date: "2022-03-29", annonce: "X1444", argent: 2e6, prix: 50e6 }] },
  });
  assert.equal(A.controler(a, f).ensemble[1].etat, "non", "deux fois moins d'argent au bilan");
  assert.equal(A.appris(a, f)[0].hausse.annonce, "X1444");
  assert.equal(A.appris(acte({ operations: [{ ...ACHAT, capital_apres: 1500 }] }), f)[0].hausse, null);
  // le prix de l'acte remplace celui des bilans quand il parle de la même opération, ou d'une plus récente
  const G = (s, ...actes) => ({ ...f, s: { ...f.s, ...s }, actes: actes.map((x) => ({ ...x, etat: "valide" })) }),
    vieux = acte({ operations: [{ ...ACHAT, date: "2015-03-01", capital_avant: 945, capital_apres: 1000, total: 100_000, lignes: [] }] });
  assert.equal(Math.round(A.prixLu(G({ prix: 50e6, prix_le: "2022-03-29" }, a)).valeur), 132_518_768);
  assert.equal(A.prixLu(G({ prix: 90e6, prix_le: "2020-01-01" }, vieux)), null, "un vieil acte n'efface pas une estimation plus récente");
  assert.ok(A.prixLu(G({}, vieux)));
  assert.equal(A.prixLu({ ...G({}, a), actes: [{ ...a, etat: "a_relire" }] }), null, "tant que personne n'a validé, rien");
  assert.equal(A.lus(G({}, vieux, a))[0].jour, "2022-03-01", "la plus récente d'abord");
  assert.equal(dire({}, acte({ siren: numero(2), operations: [ACHAT] }))[0].etat, "non", "l'acte d'une autre société");
  // une hausse voisine sans montant ne cache pas la sienne, et la sienne se reconnaît à son capital
  const sienne = { date: "2022-03-29", annonce: "X1444", argent: 15e6 },
    voisine = { date: "2022-06-01", annonce: "X1600", argent: null, raison: "bilan" },
    deux = (...entrees) =>
      dire({ evenements: [hausse("2022-03-29", 1444), hausse("2022-06-01", 1600)], s: { siren: numero(1), nom: "Essai 1", entrees } }).at(
        -1,
      );
  assert.equal(deux(voisine, sienne).etat, "non");
  assert.match(deux(voisine, sienne).texte, /15,0\sM€ entrés/);
  assert.equal(
    deux({ ...voisine, argent: 5e6 }, { ...sienne, argent: null, raison: "bilan" }).etat,
    "inconnu",
    "l'argent d'une autre hausse ne prouve rien",
  );
});
test("aucun nom de personne n'est gardé, d'où qu'il vienne", () => {
  const { contenu, tus } = A.nettoyer({
    operations: [
      {
        ...ACHAT,
        categorie: "Jean Dupont",
        extrait: "Monsieur Dupont souscrit 10 actions",
        lignes: [
          { nom: "Jean DUPONT", actions: 10 },
          { nom: "Mme Durand Claire", actions: 5 },
          { qui: "personnes", nom: "MARTIN Paul", actions: 3 },
          { nom: "3 personnes", actions: 7 },
          { nom: "SAS HOLDING ESSAI", actions: 1 },
          { nom: "personnes physiques", actions: 2 },
        ],
      },
    ],
    clauses: [
      { type: "agrement", resume: "Toute cession est soumise à l'accord de Madame Durand", page: 2 },
      { type: "sortie_forcee", resume: "Au-delà de 75 %, tous vendent", page: 5 },
    ],
  });
  assert.equal(tus, 3);
  const [o] = contenu.operations;
  assert.deepEqual(
    o.lignes.map((l) => A.direLigne(l)),
    [
      "1\u00a0personne physique",
      "1\u00a0personne physique",
      "1\u00a0personne physique",
      "3\u00a0personnes physiques",
      "HOLDING ESSAI",
      "personnes physiques",
    ],
  );
  assert.equal(o.extrait, null);
  assert.equal(o.categorie, null);
  assert.equal(contenu.clauses.length, 1);
  assert.ok(!/dupont|durand|martin/i.test(JSON.stringify(contenu)));
  const encore = A.nettoyer(contenu);
  assert.deepEqual(
    encore.contenu.operations[0].lignes.map((l) => [l.qui, l.actions]),
    o.lignes.map((l) => [l.qui, l.actions]),
    "relire ce qui est gardé ne le change pas",
  );
});
test("un souscripteur au nom étranger n'est pas pris pour une société, que l'IA ou la saisie le dise", () => {
  const lignes = ["Tuncayhan BOZKIRAN", "Tuncayhan DE LA TOURNELLE", "BOZKIRAN Tuncayhan", "T. Bozkiran", "WEIWEI DURANDEL"].flatMap(
      (nom) => [
        { qui: "societe", nom, actions: 10 },
        { nom, actions: 10 },
      ],
    ),
    { contenu, tus } = A.nettoyer({
      operations: [{ ...ACHAT, extrait: "Tuncayhan BOZKIRAN souscrit 10 actions", lignes }],
      clauses: [{ type: "autre", resume: "Les actions de Tuncayhan BOZKIRAN sont bloquées" }],
    });
  assert.equal(tus, 10);
  assert.ok(contenu.operations[0].lignes.every((l) => l.qui === "personnes"));
  assert.ok(!/bozkiran|durandel/i.test(JSON.stringify(contenu)));
  const L = ["FONDS ESSAI CROISSANCE", "KAPPA NOVA", "Kappa Nova", "OMEGA 2", "KAPPA"];
  assert.deepEqual(
    A.nettoyer({ operations: [{ ...ACHAT, lignes: L.map((nom) => ({ nom, actions: 10 })) }] }).contenu.operations[0].lignes.map(
      (l) => l.nom,
    ),
    L,
  );
  // dans la liste des actionnaires, un numéro SIREN dit que c'est une société
  const detenteurs = A.nettoyer({
    genre: "comptes",
    actionnaires: {
      total: 100,
      lignes: [
        { nom: "KAPPA LINE", siren: numero(5), actions: 40 },
        { nom: "Tuncayhan BOZKIRAN", actions: 60 },
      ],
    },
  });
  assert.equal(detenteurs.tus, 1);
  assert.deepEqual(
    detenteurs.contenu.actionnaires.lignes.map((l) => l.nom),
    ["KAPPA LINE"],
  );
});
test("ce qui entre est borné, quel que soit l'envoi", () => {
  const n = A.nettoyer({
    siren: "abc",
    operations: [
      ...Array(40).fill({ ...ACHAT, sens: "souscription", actions: -3, nominal: "0,0", prix: 1e15, page: 1.5, date: "2022-13-45" }),
      { sens: "inconnu" },
      null,
      "x",
    ],
    clauses: "x",
  }).contenu;
  assert.equal(n.operations.length, A.OPERATIONS_MAX);
  const [o] = n.operations;
  assert.deepEqual([o.actions, o.nominal, o.prix, o.page, o.date], [null, null, null, null, null]);
  assert.deepEqual(n.clauses, []);
  assert.equal(n.siren, null);
  for (const x of [null, undefined, 3, "x", [], { operations: { length: 9 } }])
    assert.deepEqual(A.nettoyer(x).contenu, { genre: "acte", siren: null, operations: [], clauses: [], dettes: null, actionnaires: null });
});
// Une société rachetée : 36,7 M€ dans la case « divers » du bilan public, que ses comptes complets détaillent.
const DETTE = {
  cloture: "2024-12-31",
  groupe: 35_200_000,
  divers: 1_504_000,
  autres: 156_000,
  total: 57_639_000,
  personnes: null,
  prete: 2_100_000,
  page: 21,
};
const RACHETEE = {
  BZ: 3_000_000,
  CF: 8_700_000,
  CJ: 11_700_000,
  DA: 1_370_000,
  DB: 11_930_000,
  DH: 3_715_000,
  DU: 264_000,
  DV: 36_704_000,
  DX: 20_515_000,
  EA: 156_000,
  EC: 57_639_000,
  DL: 17_015_000,
  EE: 74_654_000,
  "CO-1A": 74_654_000,
  FL: 50_000_000,
};
const publics = (l) => ({ exercices: [], liasses: [{ cloture: "2024-12-31", bilan: "C", lignes: l }], capitaux: [], finances: null });
test("les comptes complets disent à qui la société doit, et leurs lignes doivent redonner les cases du bilan public", () => {
  const f = F({ comptes: publics(RACHETEE) }),
    lire = (d) => A.controler(acte({ genre: "comptes", dettes: { ...DETTE, ...d } }), f).dettes,
    etats = (d) => lire(d).map((c) => c.etat);
  assert.deepEqual(etats({}), ["oui", "oui", "oui"]);
  assert.match(lire({})[1].texte, /36\s860\s000\s€, comme les cases « divers » et « autres dettes » du bilan public/);
  assert.match(
    lire({})[2].texte,
    /2\s100\s000\s€ que le groupe lui doit tiennent dans les « autres créances » du bilan public, 3\s000\s000\s€/,
  );
  assert.deepEqual(etats({ groupe: 32_500_000 }), ["oui", "non", "oui"], "un chiffre inversé se voit");
  assert.deepEqual(etats({ total: 57_693_000 }), ["non", "oui", "oui"]);
  assert.deepEqual(etats({ autres: null }), ["oui", "inconnu", "oui"]);
  assert.deepEqual(etats({ prete: 9_000_000 }), ["oui", "oui", "non"], "plus que toutes les autres créances");
  assert.deepEqual(etats({ cloture: "2022-12-31" }), ["inconnu"]);
  assert.deepEqual(etats({ cloture: null }), ["non"], "sans date, ces montants n'iraient nulle part");
  // les personnes physiques : le renvoi de l'imprimé peut porter sur les deux lignes, donc on ne le compare qu'aux deux réunies
  assert.deepEqual(etats({ personnes: 36_000_000 }), ["oui", "oui", "oui"]);
  assert.deepEqual(etats({ personnes: 40_000_000 }), ["oui", "oui", "non", "oui"]);
  assert.equal(
    direDettes({ ...DETTE, personnes: 1_000_000 })
      .join(". ")
      .replace(/\s/g, " "),
    "elle doit 35,2 M€ au groupe et aux associés. 1,5 M€ sont d'autres emprunts, ou des dépôts reçus. En tout, 1,0 M€ sont dus à des associés, personnes physiques. Le groupe et les associés lui doivent 2,1 M€",
  );
  assert.deepEqual(direDettes({ groupe: 0 }), ["elle ne doit rien au groupe ni aux associés"]);
  assert.deepEqual(direDettes({ total: 5 }), []);
  // des comptes en milliers d'euros : chaque ligne est arrondie, la somme peut s'écarter de quelques centaines d'euros
  const g = F({
      comptes: publics({
        DU: 1_000,
        DV: 401_400,
        EA: 20_400,
        EC: 700_300,
        DX: 277_500,
        DA: 10_000,
        DL: 10_000,
        EE: 710_300,
        "CO-1A": 710_300,
        CJ: 710_300,
        CF: 710_300,
        FL: 1_000_000,
      }),
    }),
    petit = (d) => A.controler(acte({ genre: "comptes", dettes: { ...DETTE, prete: null, ...d } }), g).dettes.map((c) => c.etat);
  assert.deepEqual(petit({ groupe: 380_000, divers: 21_000, autres: 20_000, total: 700_000 }), ["oui", "oui"]);
  assert.deepEqual(
    petit({ groupe: 380_000, divers: 21_001, autres: 20_000, total: 700_000 }),
    ["non", "non"],
    "à l'euro près quand les chiffres ne sont pas ronds",
  );
});
test("une lecture des comptes ne vaut que ce que dit sa comparaison au bilan public", () => {
  const lue = (d, plus) => ({ id: 1, etat: "valide", valide: "2026-12-26T10:00:00Z", contenu: { dettes: { ...DETTE, ...d } }, ...plus }),
    vaut = (d) => {
      const [l] = A.dettesLues([lue(d)], publics(RACHETEE));
      return [l.accord, l.prete_accord, l.public];
    };
  assert.deepEqual(vaut({}), ["juste", "juste", true]);
  assert.deepEqual(vaut({ groupe: 32_500_000 }), ["faux", "juste", true], "un écart accepté reste un écart");
  assert.deepEqual(vaut({ total: 1 }), ["faux", "juste", true]);
  assert.deepEqual(vaut({ autres: null, prete: null }), ["libre", "libre", true]);
  assert.deepEqual(vaut({ prete: 9e6 }), ["juste", "faux", true]);
  assert.deepEqual(vaut({ cloture: "2025-12-31" }), ["libre", "libre", false]);
  assert.equal(A.dettesLues([lue()], null)[0].accord, "libre");
  assert.deepEqual(
    A.dettesLues(
      [
        lue({}, { id: 1 }),
        lue({ cloture: "2025-12-31" }, { id: 2 }),
        lue({}, { id: 3, etat: "a_relire" }),
        lue({ cloture: null }, { id: 4 }),
        lue({}, { id: 5, valide: "2026-12-27T10:00:00Z" }),
      ],
      publics(RACHETEE),
    ).map((l) => l.acte),
    [2, 5, 1],
    "la dernière clôture d'abord, puis la dernière validée",
  );
  const n = A.nettoyer({
    genre: "comptes",
    operations: [{ sens: "souscription", actions: 5 }],
    clauses: [{ type: "agrement", resume: "x" }],
    dettes: { ...DETTE, groupe: "35 200 000", divers: -5, autres: "abc", page: 1.5 },
  }).contenu;
  assert.deepEqual([n.operations, n.clauses], [[], []], "des comptes n'ont ni opération ni clause");
  assert.equal(A.nettoyer({ dettes: DETTE }).contenu.dettes, null, "un acte n'a pas de dettes");
  assert.deepEqual([n.genre, n.dettes.groupe, n.dettes.divers, n.dettes.autres, n.dettes.page], ["comptes", 35_200_000, null, null, null]);
  assert.equal(
    A.nettoyer({ genre: "comptes", dettes: { cloture: "2024-12-31", page: 3 } }).contenu.dettes,
    null,
    "une date seule n'apprend rien",
  );
  assert.equal(A.nettoyer({ genre: "comptes", dettes: { groupe: 0 } }).contenu.dettes.groupe, 0, "zéro est une réponse");
  assert.ok(A.estVide(A.nettoyer({ genre: "comptes" }).contenu));
  assert.ok(!A.estVide(n));
});
// Les modèles d'avant Opus 5.6 refusent plus de seize champs qui peuvent être vides : l'administrateur peut en choisir un.
test("les deux tableaux demandés à l'IA tiennent dans les limites de tous les modèles", () => {
  for (const [g, s] of Object.entries(SCHEMAS)) {
    let vides = 0;
    const voir = (x) => {
      if (Array.isArray(x.type)) vides++;
      if (x.type === "object") {
        assert.equal(x.additionalProperties, false);
        assert.deepEqual(x.required, Object.keys(x.properties), "tout est demandé, quitte à être vide");
      }
      for (const y of Object.values(x.properties || {})) voir(y);
      if (x.items) voir(x.items);
    };
    voir(s);
    assert.ok(vides <= 16, `${g} : ${vides} champs peuvent être vides`);
  }
});
test("les pages d'un PDF se comptent, même compressé, et un fichier piégé ne bloque rien", () => {
  assert.equal(A.pagesPdf(pdfEssai([["a"], ["b"], ["c"]])), 3);
  assert.equal(A.pagesPdf(pdfEssai([["a"], ["b"]], { compresse: true })), 2);
  assert.equal(A.pagesPdf(Buffer.from("%PDF-1.4\nrien\n%%EOF")), null);
  const bloc = (t) => {
      const z = zlib.deflateSync(Buffer.from(t));
      return Buffer.concat([Buffer.from("/Type /ObjStm stream\n"), z, Buffer.from("\nendstream\n")]);
    },
    plein = (m, n = 14e6) => Buffer.concat([Buffer.from("%PDF-1.4\n"), ...Array(Math.ceil(n / m.length)).fill(Buffer.from(m))]);
  for (const [nom, pdf] of Object.entries({
    arbres: plein("/Type /Pages "),
    "blocs jamais fermés": plein("/Type/ObjStm stream\n"),
    "blocs sans contenu": plein("/Type /ObjStm "),
    espaces: plein("/Type" + " ".repeat(500)),
    clé: plein("/Encrypt 1 1 "),
    chiffres: plein("/Encrypt " + "1".repeat(5000)),
    bombes: plein(bloc("0".repeat(30e6)), 2e6),
    "arbres compressés": plein(bloc("/Type /Pages ".repeat(2000)), 1e6),
  })) {
    const t = Date.now();
    A.pagesPdf(pdf);
    const ms = Date.now() - t;
    assert.ok(ms < 2500, `${nom} : ${ms} ms`);
  }
});

/* ---------- Le serveur, et une fausse IA qui tourne ici ---------- */
const b = baseEssai(3),
  S = numero(1),
  T = numero(2),
  J = jourLocal(),
  PDF = pdfEssai([["ACTE D'ESSAI", "Société Essai 1"], ["Deuxième page"], ["Émission de 5 500 actions nouvelles"], ["Souscripteurs"]]);
let site,
  ia,
  chef,
  autre,
  espace,
  espaceB,
  scene = [],
  recues = [];
const traces = [];
const sse = (l) => l.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
// Une réponse telle que le service l'envoie : au fil de l'eau, en morceaux.
const reponse = (texte, { arret = "end_turn", entree = 20_000, sortie = 1500, coupe = false, avant = [] } = {}) => ({
  flux: [
    sse([
      { type: "message_start", message: { model: "modele-essai", usage: { input_tokens: entree, output_tokens: 1 } } },
      ...avant,
      { type: "ping" },
      { type: "content_block_start", index: 5, content_block: { type: "text", text: "" } },
    ]),
    ...(texte.match(/[\s\S]{1,90}/g) || []).map((m) =>
      sse([{ type: "content_block_delta", index: 5, delta: { type: "text_delta", text: m } }]),
    ),
    ...(coupe
      ? []
      : [
          sse([
            { type: "content_block_stop", index: 5 },
            { type: "message_delta", delta: { stop_reason: arret }, usage: { output_tokens: sortie } },
            { type: "message_stop" },
          ]),
        ]),
  ],
});
const refus = (statut, type, message, entetes = {}) => ({
  statut,
  entetes,
  corps: JSON.stringify({ type: "error", error: { type, message }, request_id: "req_essai" }),
});
const VIDE = {
  date: null,
  actions: null,
  prix: null,
  montant: null,
  capital_avant: null,
  capital_apres: null,
  nominal: null,
  total: null,
  categorie: null,
  preference: null,
  page: null,
  extrait: null,
  lignes: [],
};
const BONNE = JSON.stringify({
  siren: S,
  operations: [{ ...VIDE, ...ACHAT }],
  clauses: [
    { type: "agrement", resume: "Toute vente à un tiers est soumise à l'accord des associés à la majorité des deux tiers", page: 4 },
  ],
});
// une connexion neuve à chaque demande : sur un ordinateur chargé, le serveur avait déjà fermé l'ancienne (ECONNRESET)
const demander = (qui, methode, chemin, corps, entetes = {}) =>
  new Promise((ok, non) => {
    const r = http.request(
      {
        agent: false,
        host: "127.0.0.1",
        port: site.port,
        method: methode,
        path: chemin,
        headers: { Host: `localhost:${site.port}`, Origin: `http://localhost:${site.port}`, Cookie: qui?.cookie || "", ...entetes },
      },
      (x) => {
        const m = [];
        x.on("data", (d) => m.push(d));
        x.on("end", () => {
          const brut = Buffer.concat(m);
          ok({ statut: x.statusCode, entetes: x.headers, vers: x.headers.location || "", brut, corps: brut.toString() });
        });
      },
    );
    r.on("error", non);
    r.end(corps);
  });
const voir = (qui, p) => demander(qui, "GET", p),
  faire = (qui, p, champs = {}) =>
    demander(qui, "POST", p, new URLSearchParams({ jeton: qui.jeton, ...champs }).toString(), {
      "Content-Type": "application/x-www-form-urlencoded",
    });
const BORNE = "----essai123",
  partie = (nom, valeur, fichier) =>
    Buffer.concat([
      Buffer.from(
        `--${BORNE}\r\nContent-Disposition: form-data; name="${nom}"${fichier ? `; filename="${fichier}"\r\nContent-Type: application/pdf` : ""}\r\n\r\n`,
      ),
      Buffer.from(valeur),
      Buffer.from("\r\n"),
    ]);
const deposer = (qui, siren, pdf, champs = {}, type = `multipart/form-data; boundary=${BORNE}`) => {
  b.faire("DELETE FROM essai");
  return demander(
    qui,
    "POST",
    `/societe/${siren}/actes`,
    Buffer.concat([
      ...Object.entries({ jeton: qui.jeton, ...champs }).map(([k, v]) => partie(k, v)),
      ...(pdf ? [partie("pdf", pdf, "../../nom dangereux.pdf")] : []),
      Buffer.from(`--${BORNE}--\r\n`),
    ]),
    { "Content-Type": type },
  );
};
const idDe = (r) => Number(/\/acte\/(\d+)/.exec(r.vers)[1]),
  ligne = (id) => b.un("SELECT * FROM acte WHERE id = ?", id),
  garde = (id) => b.valeur("SELECT count(*) FROM acte_pdf WHERE acte = ?", id);
// Le formulaire tel que la page le montre, avec ce qu'on y change.
const champsDe = (page, plus = {}) => {
  const f = {},
    z = page.slice(page.indexOf('class="acte-tableau"'), page.indexOf("</form>", page.indexOf('class="acte-tableau"'))),
    net = (t) =>
      t
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&");
  for (const [, , nom, valeur] of z.matchAll(/<input(?=[^>]*\sname="([^"]+)")(?=[^>]*\sname="([^"]+)")[^>]*?\svalue="([^"]*)"/g))
    if (nom !== "accepte") f[nom] = net(valeur);
  for (const [, nom, options] of z.matchAll(/<select[^>]*\sname="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g))
    f[nom] = /value="([^"]*)" selected/.exec(options)?.[1] ?? /value="([^"]*)"/.exec(options)[1];
  for (const [, nom, texte] of z.matchAll(/<textarea[^>]*\sname="([^"]+)"[^>]*>([^<]*)<\/textarea>/g)) f[nom] = net(texte);
  return { ...f, ...plus };
};
before(async () => {
  ia = http.createServer((req, res) => {
    const m = [];
    req.on("data", (d) => m.push(d));
    req.on("end", async () => {
      recues.push({ entetes: req.headers, chemin: req.url, corps: JSON.parse(Buffer.concat(m).toString()) });
      const x = scene.shift() || refus(500, "api_error", "rien de prévu");
      res.writeHead(x.statut || 200, { "Content-Type": x.flux ? "text/event-stream" : "application/json", ...x.entetes });
      for (const f of x.flux || []) {
        res.write(f);
        await new Promise((r) => setTimeout(r, 1));
      }
      if (x.detruire) res.destroy();
      else res.end(x.corps);
    });
  });
  await new Promise((ok) => ia.listen(0, "127.0.0.1", ok));
  Object.assign(LECTEUR, { cle: "", local: false, url: `http://127.0.0.1:${ia.address().port}`, patience: 5, max: 40 });
  espace = creerEspace(b, "Fonds A", "boutique");
  espaceB = creerEspace(b, "Fonds B", "boutique");
  const qui = async (e, nom, plus) => {
    const id = await creerUtilisateur(b, {
        espace: e,
        nom,
        courriel: `${nom.replace(" ", "")}@essai.test`,
        mdp: "une phrase assez longue 7",
        role: "responsable",
        ...plus,
      }),
      { jeton } = ouvrirSession(b, id);
    return { cookie: `veilleur=${jeton}`, jeton: jetonFormulaire(jeton) };
  };
  chef = await qui(espace, "Chef A", { editeur: 1 });
  autre = await qui(espaceB, "Client B");
  site = await demarrer({
    b,
    port: 0,
    dire: (t) => traces.push(t),
    planifier: false,
    programme: () => ({
      once() {
        return this;
      },
    }),
  });
});
after(async () => {
  await site.fermer();
  ia.close();
  assert.ok(!traces.some((t) => t.includes("cle-d-essai")), "la clé n'entre jamais dans le journal");
});

test("déposer un PDF : reçu une seule fois, sans son nom, visible de la seule équipe", async () => {
  const r = await deposer(chef, S, PDF, { depot: "2022-03-10" }),
    id = idDe(r);
  assert.equal(r.statut, 303);
  const a = ligne(id);
  assert.deepEqual([a.etat, a.pages, a.taille, a.depot, a.protege], ["a_lire", 4, PDF.length, "2022-03-10", 0]);
  assert.ok(!toutLire(b).includes("nom dangereux"));
  assert.equal(idDe(await deposer(chef, S, PDF)), id, "le même document ne s'ajoute pas deux fois");
  const p = await voir(chef, `/societe/${S}/acte/${id}.pdf`);
  assert.equal(p.statut, 200);
  assert.ok(p.brut.equals(PDF));
  assert.equal(p.entetes["content-type"], "application/pdf");
  assert.match(p.entetes["content-disposition"], /^inline; filename="acte-\d+-\d+\.pdf"$/);
  assert.match(p.entetes["content-security-policy"], /frame-ancestors 'self'/);
  assert.equal(p.entetes["x-content-type-options"], "nosniff");
  assert.equal(p.entetes["cache-control"], "no-store");
  for (const x of ["", ".pdf"]) {
    assert.equal((await voir(autre, `/societe/${S}/acte/${id}${x}`)).statut, 404);
    assert.equal((await voir(chef, `/societe/${T}/acte/${id}${x}`)).statut, 404, "pas sous une autre société");
    assert.equal((await voir(null, `/societe/${S}/acte/${id}${x}`)).statut, 303);
  }
  for (const x of ["", "/lire", "/effacer"])
    assert.equal((await faire(autre, `/societe/${S}/acte/${id}${x}`, { geste: "valider" })).statut, 404);
  assert.equal(garde(id), 1);
  assert.ok(!(await voir(autre, `/societe/${S}/actes`)).corps.includes("Déjà là"));
  assert.notEqual(idDe(await deposer(autre, S, PDF)), id, "le même PDF, chez une autre équipe, est un autre acte");
  const page = await voir(chef, `/societe/${S}/acte/${id}`);
  assert.equal(page.statut, 200);
  assert.match(page.entetes["content-security-policy"], /default-src 'none'.*script-src 'self'.*frame-ancestors 'none'; frame-src 'self'$/);
  assert.match(page.corps, /<iframe name="pdf-acte"/);
  assert.match(page.corps, /lecture par l(?:'|&#39;)IA est éteinte/);
  assert.match(page.corps, /VEILLEUR_LECTEUR_CLE/);
  assert.ok(!/undefined|\[object |NaN/.test(page.corps));
  assert.doesNotMatch(
    (await voir(autre, `/societe/${S}/acte/${b.valeur("SELECT id FROM acte WHERE espace = ?", espaceB)}`)).corps,
    /VEILLEUR_LECTEUR_CLE/,
    "un client ne lit pas la consigne de l'éditeur",
  );
});
test("ce qui n'est pas un PDF entier est refusé, avec une phrase qui dit pourquoi", async () => {
  const dit = async (r) => {
      assert.equal(r.statut, 303);
      return (await voir(chef, r.vers)).corps;
    },
    n = b.valeur("SELECT count(*) FROM acte");
  assert.match(await dit(await deposer(chef, S, null)), /Choisissez un PDF/);
  assert.match(await dit(await deposer(chef, S, Buffer.alloc(0))), /Choisissez un PDF/);
  assert.match(await dit(await deposer(chef, S, Buffer.from("<html>%PDF-</html>"))), /pas un PDF/);
  assert.match(await dit(await deposer(chef, S, PDF.subarray(0, 700))), /incomplet/);
  assert.match(await dit(await deposer(chef, S, Buffer.concat([PDF, Buffer.alloc(A.TAILLE_MAX)]))), /trop lourd/);
  const gros = await deposer(chef, S, Buffer.concat([PDF, Buffer.alloc(A.TAILLE_MAX + 50_000)]));
  assert.equal(gros.statut, 413);
  assert.match(gros.corps, /trop lourd/);
  assert.equal((await deposer(chef, S, PDF, {}, "application/x-www-form-urlencoded")).statut, 415);
  assert.equal((await deposer(chef, S, PDF, {}, "multipart/form-data; boundary=autre")).statut, 400);
  assert.equal((await deposer(chef, S, PDF, {}, "multipart/form-data")).statut, 415);
  assert.equal((await deposer({ ...chef, jeton: autre.jeton }, S, PDF)).statut, 403);
  assert.equal(
    (await deposer(chef, S, PDF, Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`c${i}`, "x"])))).statut,
    400,
    "trop de parties",
  );
  assert.equal((await deposer(chef, numero(99), PDF)).statut, 404);
  assert.equal(b.valeur("SELECT count(*) FROM acte"), n, "rien de tout ça n'est entré");
  const p = Buffer.from(PDF.toString("latin1").replace("/Root 1 0 R", "/Root 1 0 R /Encrypt 9 0 R"), "latin1"),
    id = idDe(await deposer(chef, S, p));
  assert.equal(ligne(id).protege, 1);
  await faire(chef, `/societe/${S}/acte/${id}/effacer`);
  assert.equal(ligne(id), undefined);
  assert.equal(garde(id), 0);
});
test("à la main : on tape, Veilleur recalcule, dit ce qu'il n'a pas compris, et ne valide pas un écart en silence", async () => {
  const r = await faire(chef, `/societe/${S}/actes/main`),
    la = r.vers,
    id = idDe(r);
  assert.equal(r.statut, 303);
  let page = (await voir(chef, la)).corps;
  assert.ok(!page.includes("<iframe"));
  assert.match(
    (await voir(chef, (await faire(chef, la, champsDe(page, { geste: "valider" }))).vers)).corps,
    /Remplissez au moins une ligne/,
  );
  assert.equal(ligne(id).etat, "a_relire");
  const saisie = {
    o0_sens: "souscription",
    o0_date: "2022-03-01",
    o0_actions: "5 500",
    o0_prix: "917,72 €",
    o0_capital_avant: "1 389",
    o0_capital_apres: "1 454",
    o0_nominal: "0,01",
    o0_l0_nom: "Jean Dupont",
    o0_l0_actions: "500",
    o0_l1_nom: "FONDS ESSAI CROISSANCE",
    o0_l1_actions: "5.000",
  };
  let e = await faire(chef, la, champsDe(page, { ...saisie, geste: "enregistrer" }));
  page = (await voir(chef, e.vers)).corps;
  assert.match(page, /ne garde aucun nom de personne/);
  assert.ok(!/dupont/i.test(toutLire(b) + page));
  assert.match(page, /value="5\s500"/);
  assert.match(page, /value="917,72"/);
  assert.match(page, /value="1\s?personne physique"/);
  assert.match(page, /alors que le capital change de 65\s€/);
  e = await faire(chef, la, champsDe(page, { geste: "valider" }));
  assert.match(e.vers, /erreur=acte_ecart/);
  assert.equal(ligne(id).etat, "a_relire");
  e = await faire(chef, la, champsDe(page, { geste: "valider", accepte: "1", marque: "autre" }));
  assert.match(e.vers, /erreur=acte_ecart/, "accepter un écart qu'on n'a pas vu ne vaut rien");
  const mal = await faire(chef, la, champsDe(page, { o0_montant: "cinq millions", o0_page: "p3", o0_l1_actions: "douze" }));
  assert.equal(mal.statut, 200);
  assert.match(
    mal.corps,
    /Pas compris, donc pas gardé\s: Montant payé en tout\s: «\scinq millions\s», Page du PDF\s: «\sp3\s», Actions, ligne 2\s: «\sdouze\s»/,
  );
  e = await faire(chef, la, champsDe(page, { o0_capital_apres: "1 444", o0_montant: "", geste: "operation" }));
  assert.match(e.vers, /#o1$/);
  page = (await voir(chef, la)).corps;
  assert.equal((page.match(/<fieldset class="operation"/g) || []).length, 2);
  assert.match(page, /132,5\sM€ pour toute la société/);
  await faire(chef, la, champsDe(page, { geste: "retirer-1" }));
  assert.equal(JSON.parse(ligne(id).contenu).operations.length, 1);
  page = (await voir(chef, la)).corps;
  e = await faire(chef, la, champsDe(page, { geste: "valider" }));
  assert.match(e.vers, /ok=acte_valide/);
  assert.deepEqual([ligne(id).etat, ligne(id).valide_par, ligne(id).accepte], ["valide", "Chef A", 0]);
  const f = (await voir(chef, `/societe/${S}`)).corps;
  assert.match(f, /Lu dans les actes/);
  assert.match(f, /132,5\sM€ pour toute la société, au prix de l(?:'|&#39;)acte/);
  const appel = (await voir(chef, `/societe/${S}/appel`)).corps;
  assert.match(
    appel,
    /soit 132,5\sM€ pour toute la société, au prix de l(?:'|&#39;)acte\. Qui souscrit\s: 1\spersonne physique \(9\s%\) et Fonds Essai Croissance \(91\s%\)/,
  );
  assert.ok(!(await voir(autre, `/societe/${S}`)).corps.includes("Lu dans les actes"));
  assert.match(
    (await faire(chef, la, { geste: "enregistrer", o0_sens: "rachat" })).vers,
    /erreur=acte_valide/,
    "un acte validé ne change plus sans être rouvert",
  );
  await faire(chef, la, { geste: "rouvrir" });
  assert.equal(ligne(id).etat, "a_relire");
  assert.ok(!(await voir(chef, `/societe/${S}`)).corps.includes("Lu dans les actes"));
  const x = JSON.parse((await voir(chef, "/equipe/export")).corps);
  assert.ok(x.actes.length >= 1);
  assert.equal(x.actes.at(-1).contenu.operations[0].actions, 5500);
  assert.ok(!JSON.stringify(x).includes("%PDF"));
});
const attendreLecture = async (id) => {
  for (let i = 0; i < 400 && ligne(id).etat === "lecture"; i++) await new Promise((r) => setTimeout(r, 10));
  await lecturesFinies();
  return ligne(id);
};
async function neuf(pdf = pdfEssai([["Essai", String(Math.random())]])) {
  const id = idDe(await deposer(chef, S, pdf)),
    la = `/societe/${S}/acte/${id}`;
  return {
    id,
    la,
    lire: async (...x) => {
      scene = x;
      recues = [];
      b.faire("DELETE FROM essai");
      const r = await faire(chef, `${la}/lire`);
      return { r, a: await attendreLecture(id) };
    },
  };
}
test("sans clé, rien ne part ; avec une clé, l'IA remplit le tableau et une personne valide", async () => {
  const x = await neuf(),
    eteinte = await x.lire(reponse(BONNE));
  assert.match(eteinte.r.vers, /erreur=acte_eteinte/);
  assert.equal(recues.length, 0);
  LECTEUR.cle = "cle-d-essai";
  const page = (await voir(chef, x.la)).corps;
  assert.match(page, /Faire lire par l(?:'|&#39;)IA/);
  assert.match(page, /part chez Anthropic/);
  assert.match(page, /Coût estimé/);
  assert.match(page, /Relisez quand même chaque ligne/);
  const { a } = await x.lire(reponse(BONNE));
  assert.equal(a.etat, "a_relire");
  assert.equal(a.erreur, null);
  assert.equal(recues.length, 1);
  const { entetes, corps, chemin } = recues[0];
  assert.equal(chemin, "/v1/messages");
  assert.equal(entetes["x-api-key"], "cle-d-essai");
  assert.equal(entetes["anthropic-version"], "2026-10-21");
  assert.equal(entetes["user-agent"], "Veilleur/1.0");
  assert.equal(corps.stream, true);
  assert.equal(corps.fallbacks, "default");
  assert.equal(corps.system, CONSIGNES.acte);
  assert.deepEqual(corps.output_config.format.schema, JSON.parse(JSON.stringify(SCHEMAS.acte)));
  const [doc, dit] = corps.messages[0].content;
  assert.equal(doc.type, "document");
  assert.equal(doc.source.media_type, "application/pdf");
  assert.ok(Buffer.from(doc.source.data, "base64").subarray(0, 5).equals(Buffer.from("%PDF-")));
  assert.match(dit.text, /Essai 1/);
  assert.ok(!/Chef A|Fonds A|essai\.test/.test(JSON.stringify(corps)), "rien sur l'équipe ne part");
  assert.ok(Math.abs(a.cout - (20_000 * 4 + 1500 * 20) / 1e6) < 1e-9);
  assert.equal(b.valeur("SELECT lectures FROM espace WHERE id = ?", espace), 1);
  let p = (await voir(chef, x.la)).corps;
  assert.match(p, /L(?:'|&#39;)IA a rempli ce tableau/);
  assert.match(p, /émission de 5 500 actions nouvelles/i);
  assert.match(p, /Le numéro écrit dans le document est bien celui/);
  assert.match(p, /Toute vente à un tiers/);
  assert.ok(!(await voir(chef, `/societe/${S}`)).corps.includes("Lu dans les actes"), "rien sur la fiche avant la validation");
  assert.match(p, /page 3 n(?:'|&#39;)existe pas/);
  await faire(chef, x.la, champsDe(p, { o0_page: "1", o0_l0_page: "1", o0_l1_page: "1", c0_page: "1", o0_categorie: "Actions P2" }));
  p = (await voir(chef, x.la)).corps;
  assert.match(p, /2\svaleurs lues par l(?:'|&#39;)IA corrigées/);
  assert.match((await faire(chef, x.la, champsDe(p, { geste: "valider" }))).vers, /ok=acte_valide/);
  assert.equal(garde(x.id), 0, "le PDF est effacé");
  assert.equal((await voir(chef, `${x.la}.pdf`)).statut, 404);
  const fin = (await voir(chef, x.la)).corps;
  assert.match(fin, /2\svaleurs lues par l(?:'|&#39;)IA ont été corrigées/);
  assert.ok(!fin.includes("<iframe"));
  await faire(chef, `${x.la}/effacer`);
  assert.equal(ligne(x.id), undefined);
});
test("ce que l'IA rend est nettoyé comme le reste, et une réponse vide se dit", async () => {
  const x = await neuf(),
    sale = JSON.parse(BONNE);
  sale.operations[0].lignes = [{ qui: "societe", nom: "Jean DUPONT", combien: null, actions: 5500, page: 1 }];
  sale.operations[0].extrait = "Monsieur DUPONT souscrit";
  const { a } = await x.lire(reponse(JSON.stringify(sale)));
  assert.ok(!/dupont/i.test(a.lu + a.contenu));
  assert.match(a.erreur, /1\snom ressemblait à ceux de personnes/);
  const y = await neuf(),
    vide = await y.lire(reponse(JSON.stringify({ siren: null, operations: [], clauses: [] })));
  assert.match(vide.a.erreur, /aucune opération/);
  assert.equal(vide.a.etat, "a_relire");
});
test("chaque panne du service a sa phrase, et ne coûte une lecture que si elle a coûté", async () => {
  const x = await neuf(),
    compte = () => b.valeur("SELECT lectures FROM espace WHERE id = ?", espace),
    dit = async (motif, appels, ...l) => {
      const { a } = await x.lire(...l);
      assert.match(a.erreur || "", motif, `${motif}`);
      assert.equal(recues.length, appels, `${motif} : ${recues.length} appels`);
      assert.equal(a.etat, "a_lire");
      assert.equal(garde(x.id), 1);
      return a;
    },
    avant = compte();
  await dit(/refuse la clé/, 1, refus(401, "authentication_error", "invalid x-api-key"));
  await dit(/n'a plus de crédit/, 1, refus(400, "invalid_request_error", "Your credit balance is too low to access the API"));
  await dit(/plafond de dépense/, 1, refus(429, "rate_limit_error", "enforced_spend_limit_reached"));
  await dit(/trop long/, 1, refus(413, "request_too_large", "Request exceeds the maximum size"));
  await dit(/pas pu ouvrir ce PDF/, 1, refus(400, "invalid_request_error", "Could not process PDF"));
  await dit(/protégé/, 1, refus(400, "invalid_request_error", "PDF is password protected"));
  await dit(
    /débordé/,
    3,
    refus(529, "overloaded_error", "Overloaded"),
    refus(529, "overloaded_error", "Overloaded"),
    refus(429, "rate_limit_error", "slow down", { "retry-after": "0" }),
  );
  await dit(/débordé/, 1, refus(529, "overloaded_error", "Overloaded", { "x-should-retry": "false" }));
  assert.equal(compte(), avant, "aucun jeton lu, aucune lecture comptée");
  const cher = await dit(/refusé de lire/, 1, reponse("", { arret: "refusal" }));
  assert.ok(cher.cout > 0);
  await dit(/trop long pour une seule lecture/, 1, reponse('{"siren":', { arret: "max_tokens" }));
  await dit(
    /pas donné un tableau complet/,
    2,
    reponse("{", { arret: "schema_enforcement_failed" }),
    reponse("{", { arret: "schema_enforcement_failed" }),
  );
  await dit(/pas donné un tableau complet/, 1, reponse("pas du JSON"));
  assert.equal(compte(), avant + 4, "celles-ci ont coûté");
  const deja = ligne(x.id).cout,
    coupee = await dit(/ne répond pas/, 3, ...Array(3).fill({ ...reponse(BONNE.slice(0, 200), { coupe: true }), detruire: true }));
  assert.ok(Math.abs(coupee.cout - deja - (3 * (20_000 * 4 + 20)) / 1e6) < 1e-9, "trois envois coupés en route, trois fois le document lu");
  assert.equal(compte(), avant + 5, "elle a été facturée : elle compte");
  await dit(
    /ne répond pas/,
    3,
    ...Array(3).fill({ flux: [sse([{ type: "message_start", message: { usage: { input_tokens: 20_000 } } }]), "data: {pas du JSON\n\n"] }),
  );
  assert.equal(compte(), avant + 6, "illisible, elle a été facturée aussi");
});
test("une panne passagère se rattrape toute seule, et un second modèle peut prendre le relais", async () => {
  const x = await neuf(),
    { a } = await x.lire(
      refus(529, "overloaded_error", "Overloaded"),
      {
        flux: [
          sse([
            { type: "message_start", message: { usage: { input_tokens: 10 } } },
            { type: "error", error: { type: "overloaded_error", message: "Overloaded" } },
          ]),
        ],
      },
      reponse(BONNE, {
        avant: [
          { type: "content_block_start", index: 0, content_block: { type: "thinking" } },
          { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "…" } },
          { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
          { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: '{"début abandonné' } },
          { type: "content_block_start", index: 2, content_block: { type: "fallback" } },
          { type: "evenement_inconnu" },
        ],
      }),
    );
  assert.equal(recues.length, 3);
  assert.equal(a.erreur, null);
  assert.equal(JSON.parse(a.contenu).operations[0].actions, 5500);
  const y = await neuf(),
    r = await y.lire(reponse("{", { arret: "schema_enforcement_failed" }), reponse(BONNE));
  assert.equal(r.a.erreur, null);
  assert.ok(r.a.cout > 0.2, "les deux envois comptent");
});
test("le plafond du mois, la lecture coupée par un arrêt, l'acte effacé pendant qu'il est lu", async () => {
  const x = await neuf();
  LECTEUR.max = b.valeur("SELECT lectures FROM espace WHERE id = ?", espace);
  assert.match((await x.lire(reponse(BONNE))).r.vers, /erreur=acte_plafond/);
  assert.equal(recues.length, 0);
  assert.match((await voir(chef, x.la)).corps, /toutes faites/);
  b.faire("UPDATE espace SET lectures_mois = '2020-01' WHERE id = ?", espace);
  assert.equal((await x.lire(reponse(BONNE))).a.etat, "a_relire", "un nouveau mois remet le compte à zéro");
  assert.equal(b.valeur("SELECT lectures FROM espace WHERE id = ?", espace), 1);
  LECTEUR.max = 40;
  const y = await neuf();
  b.faire("UPDATE acte SET etat = 'lecture', lance = ? WHERE id = ?", instant(), y.id);
  const p = (await voir(chef, y.la)).corps;
  assert.match(p, /data-encours/);
  assert.ok(!p.includes("acte-tableau"));
  assert.match((await faire(chef, y.la, { geste: "enregistrer" })).vers, /erreur=acte_lecture/);
  b.faire("DELETE FROM essai");
  assert.match((await faire(chef, `${y.la}/lire`)).vers, /erreur=acte_en_cours/);
  assert.equal(reprendreActes(b), 1);
  assert.match(ligne(y.id).erreur, /interrompue/);
  assert.equal(ligne(y.id).etat, "a_lire");
  scene = [reponse(BONNE)];
  b.faire("DELETE FROM essai");
  await faire(chef, `${y.la}/lire`);
  await faire(chef, `${y.la}/effacer`);
  await lecturesFinies();
  assert.equal(ligne(y.id), undefined, "rien ne revient");
});
/* ---------- Une société inventée, de la levée au rachat : ce qu'un relevé apprend, et ce que reçoit un espace tout neuf ---------- */
const X = numero(8001),
  releve = (n, pages, depot, contenu) => ({
    siren: X,
    empreinte: `releve-${n}`,
    pages,
    depot,
    releve: "2026-12-29",
    contenu: { siren: X, ...contenu },
  }),
  ORDINAIRES = { nominal: 0.01, categorie: "Actions ordinaires", preference: false };
const RELEVES = [
  releve(1, 48, "2022-03-10", {
    genre: "acte",
    operations: [
      {
        ...ORDINAIRES,
        sens: "souscription",
        date: "2022-02-25",
        actions: 5000,
        prix: 1000,
        montant: 5_000_000,
        capital_avant: 1000,
        capital_apres: 1050,
        total: 105_000,
        page: 28,
        lignes: [{ qui: "societe", nom: "ALPHA CROISSANCE FPCI", actions: 5000, page: 28 }],
      },
      {
        ...ORDINAIRES,
        sens: "exercice",
        date: "2022-02-25",
        actions: 1000,
        capital_avant: 1050,
        capital_apres: 1060,
        total: 106_000,
        page: 29,
        lignes: [{ qui: "personnes", combien: 1, actions: 1000, page: 29 }],
      },
    ],
  }),
  releve(2, 4, null, {
    genre: "acte",
    operations: [
      {
        ...ORDINAIRES,
        sens: "exercice",
        date: "2026-10-16",
        actions: 500,
        capital_avant: 1060,
        capital_apres: 1065,
        total: 106_500,
        page: 2,
      },
      {
        ...ORDINAIRES,
        sens: "rachat",
        date: "2026-10-16",
        actions: 21_300,
        prix: 1500,
        montant: 31_950_000,
        capital_avant: 1065,
        capital_apres: 852,
        total: 85_200,
        page: 3,
      },
    ],
  }),
  releve(3, 90, null, {
    genre: "comptes",
    actionnaires: {
      cloture: "2024-12-31",
      morales: 3,
      actions_morales: 50_000,
      physiques: 5,
      actions_physiques: 56_000,
      total: 106_000,
      nominal: 0.01,
      page: 77,
      lignes: [
        { nom: "ALPHA CROISSANCE FPCI", siren: numero(8002), actions: 30_000, part: 28.3 },
        { nom: "EXEMPLE HOLDING", siren: numero(8003), actions: 14_000, part: 13.21 },
      ],
    },
  }),
];
// Ses bilans disent 5 040 060 € entrés pour 5,7 % d'actions nouvelles : 89 M€. L'acte dit 106 M€.
const exemple = (actes = RELEVES) => {
  const x = baseEssai(0),
    espace = creerEspace(x, "Essai", "vide");
  x.faire(
    "INSERT INTO societe (siren, nom, recherche, metier, origine, ajout) VALUES (?, 'Exemple', 'EXEMPLE', 'logiciel', 'essai', ?)",
    X,
    instant(),
  );
  for (const [an, l] of [
    [2021, { DA: 1000, DB: 400_000, DG: 4_000_000, DI: 3_000_000 }],
    [2022, { DA: 1060, DB: 5_440_000, DG: 7_000_000, DI: 1_500_000 }],
    [2024, { DA: 1060, DB: 5_440_000, DG: 16_000_000, DI: 9_000_000 }],
  ])
    x.faire(
      "INSERT INTO liasse VALUES (?,?,?,?,?)",
      X,
      `${an}-12-31`,
      "C",
      "Public",
      emballer({ ...l, HN: l.DI, DL: l.DA + l.DB + l.DG + l.DI, FL: 20_000_000 }),
    );
  publier(
    x,
    brute(X, "2020-01-01", { capital: 1000 }),
    brute(X, "2022-03-13", { capital: 1060 }),
    brute(X, "2026-11-12", { capital: 852 }),
  );
  semerEspace(x, espace, { actes });
  return { x, espace, f: fiche(x, espace, X, "2026-12-29") };
};
const acteDe = (f, pages) => f.actes.find((a) => a.pages === pages),
  clair = (t) => t.replace(/[\u00a0\u202f]/g, " ");
test("trois relevés d'une même société : tous les calculs tombent juste", () => {
  const { f } = exemple();
  assert.equal(f.actes.length, 3);
  for (const a of f.actes) {
    const c = A.controler(a, f);
    assert.equal(c.faux, 0, clair(JSON.stringify(c)));
    assert.ok(c.justes >= 3, `${a.pages} pages : ${c.justes}`);
  }
  assert.ok(A.controler(acteDe(f, 48), f).justes >= 9);
  assert.ok(A.controler(acteDe(f, 4), f).justes >= 6);
});
test("une levée : le prix se compte avec les bons exercés le même jour, et le calcul des bilans reste à côté", () => {
  const { f } = exemple(),
    a = acteDe(f, 48),
    [o, bons] = A.appris(a, f);
  assert.equal(o.valeur, 106e6);
  assert.equal(bons.valeur, null);
  assert.equal(
    clair(A.direOperation(o).avant),
    "Calculé avec les bilans : au moins 89 M€. Lu dans l'acte : 106,0 M€. Le calcul était 16 % en dessous.",
  );
  const seul = structuredClone(a);
  seul.contenu.operations[1].date = "2022-06-25";
  assert.equal(A.appris(seul, f)[0].valeur, 105e6, "un autre jour : le total de ce jour-là");
  const faux = structuredClone(a);
  faux.contenu.operations[1].total = 160_000;
  assert.equal(A.appris(faux, f)[0].valeur, null, "un chiffre faux dans la suite du jour : pas de prix");
});
test("un rachat : la valeur avant et après, et le fait passe devant la supposition", () => {
  const { f } = exemple(),
    o = A.appris(acteDe(f, 4), f)[1];
  assert.deepEqual([o.valeur_avant, o.valeur], [159.75e6, 127.8e6]);
  assert.match(A.direOperation(o).prix, /159,8\sM€ pour toute la société avant le rachat, 127,8\sM€ après/);
  assert.equal(o.baisse.date, "2026-11-12");
  const L = raisons(f.s, f.evenements, "2026-12-29", A.resumerActes(f));
  assert.equal(clair(L[0].titre), "Exemple a racheté 21 300 de ses actions à 1 500 €, soit 32,0 M€");
  assert.match(L[0].suite, /20,0\s% de la société, d'après l'acte/);
  assert.ok(!L.some((r) => /a pu (vendre|être racheté)/.test(r.suite || "")));
  const vu = A.eclairer(f.evenements, f.actes, f.s).find((e) => e.date === "2026-11-12");
  assert.match(clair(direEvenement(vu).suite), /^21 300 actions rachetées à 1 500 €, soit 32,0 M€, d'après l'acte\.$/);
  assert.equal(A.eclairer(f.evenements, [], f.s), f.evenements);
  assert.match(
    raisons(f.s, f.evenements, "2026-12-29", {})[0].suite,
    /a pu (vendre|être racheté)/,
    "sans acte, la supposition reste une supposition",
  );
});
test("qui la détient, lu dans les comptes : les sociétés nommées, le reste compté, jamais une personne", () => {
  const { f } = exemple(),
    a90 = acteDe(f, 90),
    d = A.detention(f);
  assert.equal(d.cloture, "2024-12-31");
  assert.deepEqual(
    d.lignes.map((l) => [clair(l.nom), l.actions, Math.round(l.part * 1000)]),
    [
      ["Alpha Croissance FPCI", 30_000, 283],
      ["Exemple Holding", 14_000, 132],
      ["1 autre société, non nommée", 6000, 57],
      ["5 personnes physiques", 56_000, 528],
    ],
  );
  assert.equal(d.depuis[0].date, "2026-11-12");
  const essai = (plus) => {
    const a = structuredClone(a90);
    Object.assign(a.contenu.actionnaires, plus);
    return A.controler(a, f);
  };
  for (const [k, v] of [
    ["actions_physiques", 65_000],
    ["total", 160_000],
    ["nominal", 0.1],
    ["nominal", 10],
    ["morales", 2],
    ["page", 91],
  ])
    assert.ok(essai({ [k]: v }).faux > 0, `${k} mal lu : vu`);
  assert.ok(
    essai({ lignes: [{ nom: "EXEMPLE HOLDING", siren: null, actions: 14_000, part: 31.2 }] }).faux > 0,
    "une part qui ne va pas avec ses actions",
  );
  const { contenu, tus } = A.nettoyer({
    genre: "comptes",
    actionnaires: {
      cloture: "2024-12-31",
      total: 100,
      lignes: [
        { nom: "DUPONT Jean", actions: 60 },
        { nom: "ALPHA HOLDING", siren: "123", actions: 40 },
      ],
    },
  });
  assert.equal(tus, 1);
  assert.deepEqual(contenu.actionnaires.lignes, [{ nom: "ALPHA HOLDING", siren: null, actions: 40, part: null }]);
  assert.equal(A.nettoyer({ genre: "acte", actionnaires: { total: 5 } }).contenu.actionnaires, null);
});
test("le premier compte reçoit des faits relevés, sans dossier ni suivi décidé d'avance", () => {
  const { x, espace } = exemple([]),
    semence = { actes: RELEVES },
    vide = baseEssai(1);
  assert.equal(semerEspace(vide, creerEspace(vide, "Essai", "vide"), semence), 0, "société absente : rien");
  assert.equal(semerEspace(x, espace, null), 0, "rien n'a été relevé : rien");
  assert.equal(semerEspace(x, espace, semence), 3);
  assert.equal(semerEspace(x, espace, semence), 0, "deux fois ne change rien");
  for (const t of ["suivi", "dossier", "note", "lien"]) assert.equal(x.valeur(`SELECT count(*) FROM ${t}`), 0, t);
  assert.equal(fiche(x, espace, X).actes.length, 3);
  assert.equal(fiche(x, 0, X).actes.length, 0);
});
test("la liste des actionnaires se remplit à la main, se relit, et arrive sur la fiche", async () => {
  b.faire("DELETE FROM essai");
  const r = await faire(chef, `/societe/${S}/actes/main`, { genre: "comptes" });
  let page = (await voir(chef, r.vers)).corps;
  assert.match(page, /Composition du capital social/);
  assert.match(page, /pappers\.fr|Vous avez les comptes/);
  const saisie = {
    a_cloture: "2024-12-31",
    a_morales: "2",
    a_actions_morales: "600",
    a_physiques: "4",
    a_actions_physiques: "400",
    a_total: "1 000",
    a_page: "9",
    a_l0_nom: "ALPHA HOLDING",
    a_l0_actions: "550",
    a_l0_part: "55,00 %",
    a_l1_nom: "Jean DUPONT",
    a_l1_actions: "50",
  };
  const e = await faire(chef, r.vers, champsDe(page, { ...saisie, geste: "enregistrer" }));
  page = (await voir(chef, e.vers)).corps;
  assert.match(page, /ne garde aucun nom de personne/);
  assert.ok(!/dupont/i.test(toutLire(b)));
  assert.match(page, /600 actions aux sociétés et 400 aux personnes font bien 1\s000/);
  assert.match((await faire(chef, r.vers, champsDe(page, { geste: "valider" }))).vers, /#actionnaires|ok=acte_valide/);
  const f = (await voir(chef, `/societe/${S}`)).corps;
  assert.match(f, /Lu dans ses comptes au 31\sdécembre\s2024/);
  assert.match(f, /Alpha Holding<\/th><td class="num">550<\/td><td class="num">55,0\s%/);
  assert.match(f, /1\sautre société, non nommée/);
  assert.match(f, /4\spersonnes physiques/);
  await faire(chef, `${r.vers}/effacer`);
});
test("un PDF ne reste pas : effacé au bout d'un mois, avec l'espace, et absent des sauvegardes", async () => {
  const x = await neuf(),
    y = await neuf();
  b.faire("UPDATE acte_pdf SET depuis = ? WHERE acte = ?", `${ajouterJours(J, -A.JOURS_GARDE - 1)}T10:00:00.000Z`, x.id);
  assert.equal(A.oublierVieux(b, J), 1);
  assert.equal(garde(x.id), 0);
  assert.equal(garde(y.id), 1);
  assert.match((await voir(chef, x.la)).corps, /Le PDF a été effacé\. Le tableau, lui, reste/);
  assert.equal(b.valeur("PRAGMA secure_delete"), 0, "le réglage est remis");
  const id = idDe(await deposer(autre, T, PDF));
  assert.equal(garde(id), 1);
  await faire(autre, "/equipe/supprimer", { confirme: "Fonds B" });
  assert.equal(garde(id), 0);
  assert.equal(ligne(id), undefined);
});
test("des comptes complets : déposés, relus, puis la fiche dit à qui la société doit", async () => {
  const Q = numero(2),
    an = Number(J.slice(0, 4)) - 2,
    C = `${an}-12-31`,
    D = { ...DETTE, cloture: C };
  b.faire("INSERT INTO liasse VALUES (?,?,?,?,?)", Q, C, "C", "Public", emballer(RACHETEE));
  recalculer(b, Q);
  const fiche2 = async () => (await voir(chef, `/societe/${Q}`)).corps,
    appel = async () => (await voir(chef, `/societe/${Q}/appel`)).corps;
  assert.match(await fiche2(), /href="\/societe\/\d+\/actes\?genre=comptes"/);
  const p = (await voir(chef, `/societe/${Q}/actes?genre=comptes`)).corps;
  assert.match(p, /value="comptes" selected/);
  assert.match(p, new RegExp(`Les comptes clos le 31\\sdécembre\\s${an}`));
  assert.match(p, /à qui sont dus les 36,7\sM€/);
  // déposé sous le mauvais nom, il change de tableau ; rempli, il n'en change plus, et rien n'est perdu
  const r = await deposer(chef, Q, PDF),
    id = idDe(r),
    la = `/societe/${Q}/acte/${id}`;
  let page = (await voir(chef, la)).corps;
  assert.match(page, /name="o0_sens"/);
  assert.match(page, /Ce n(?:'|&#39;)est pas un acte\s\?/);
  assert.match((await faire(chef, la, champsDe(page, { o0_actions: "5500", geste: "genre" }))).vers, /erreur=acte_rempli/);
  assert.equal(JSON.parse(ligne(id).contenu).genre, "acte");
  await faire(chef, la, champsDe(page, { geste: "genre" }));
  page = (await voir(chef, la)).corps;
  assert.match(page, /C(?:'|&#39;)est un acte<\/button>/);
  assert.match(page, /<legend>À qui elle doit<\/legend>/);
  assert.ok(!page.includes('name="o0_sens"'), "pas de tableau d'opération pour des comptes");
  scene = [reponse(JSON.stringify({ siren: null, ...Object.fromEntries(Object.keys(DETTE).map((k) => [k, k === "page" ? 0 : null])) }))];
  recues = [];
  LECTEUR.cle = "cle-d-essai";
  b.faire("DELETE FROM essai");
  await faire(chef, `${la}/lire`);
  assert.match((await attendreLecture(id)).erreur, /ni l'état des échéances ni la composition du capital/);
  assert.equal(recues[0].corps.system, CONSIGNES.comptes);
  assert.deepEqual(recues[0].corps.output_config.format.schema, JSON.parse(JSON.stringify(SCHEMAS.comptes)));
  assert.match(recues[0].corps.messages[0].content[1].text, /état des échéances/);
  scene = [reponse(JSON.stringify({ siren: Q, ...D, groupe: 32_500_000, page: 2 }))];
  b.faire("DELETE FROM essai");
  await faire(chef, `${la}/lire`);
  assert.equal((await attendreLecture(id)).erreur, null);
  page = (await voir(chef, la)).corps;
  assert.match(page, /alors que les cases «\sdivers\s» et «\sautres dettes\s» du bilan public font 36\s860\s000\s€/);
  assert.match((await faire(chef, la, champsDe(page, { geste: "valider" }))).vers, /erreur=acte_ecart#dettes$/);
  await faire(chef, la, champsDe(page, { geste: "enregistrer", genre: "acte" }));
  assert.equal(JSON.parse(ligne(id).contenu).dettes.groupe, 32_500_000, "un envoi trafiqué ne change pas le genre du document");
  assert.match((await faire(chef, la, champsDe(page, { geste: "genre" }))).vers, /erreur=acte_rempli/);
  // l'écart accepté : la lecture se montre avec sa réserve, et la question reste posée
  page = (await voir(chef, la)).corps;
  assert.match((await faire(chef, la, champsDe(page, { geste: "valider", accepte: "1" }))).vers, /ok=acte_valide#bilan$|#bilan/);
  let f = await fiche2();
  assert.match(f, /elle doit 32,5\sM€ au groupe et aux associés<\/strong>/);
  assert.match(f, /ne redonnent pas le bilan public/);
  assert.match(f, /36,7\sM€ de dettes sans nom de prêteur/);
  assert.match(f, /Votre équipe a lu 32,5\sM€ dus au groupe et aux associés/);
  assert.match(f, /Relever cette page/);
  assert.match(await appel(), /Qui a prêté les 36,7\sM€/);
  // corrigé : la lecture redonne le bilan, elle remplace la question
  await faire(chef, la, { geste: "rouvrir" });
  page = (await voir(chef, la)).corps;
  const mal = await faire(chef, la, champsDe(page, { d_total: "beaucoup" }));
  assert.match(mal.corps, /Total des dettes\s: «\sbeaucoup\s»/);
  page = (await voir(chef, la)).corps;
  assert.match(
    (await faire(chef, la, champsDe(page, { d_groupe: "35 200 000", d_total: "57 639 000", geste: "valider" }))).vers,
    /ok=acte_valide/,
  );
  f = await fiche2();
  assert.match(
    f,
    /lus par votre équipe, <strong>elle doit 35,2\sM€ au groupe et aux associés<\/strong>\. 1,5\sM€ sont d(?:'|&#39;)autres emprunts/,
  );
  assert.ok(!/sans nom de prêteur|Relever cette page|ne redonnent pas/.test(f), "la question a sa réponse");
  assert.match(await appel(), /Les 35,2\sM€ dus au groupe et aux associés\s: à quel taux/);
  assert.match((await voir(chef, la)).corps, /1\svaleur lue par l(?:'|&#39;)IA a été corrigée/);
  assert.match((await voir(chef, `/societe/${Q}/actes`)).corps, new RegExp(`Comptes clos le 31\\sdécembre\\s${an}`));
  assert.equal(garde(id), 0);
  LECTEUR.cle = "";
  // des comptes plus récents que le bilan public, recopiés à la main : ils s'ajoutent, sans faire taire l'année que le bilan public montre
  await faire(chef, `${la}/effacer`);
  const m = await faire(chef, `/societe/${Q}/actes/main`, { genre: "comptes" });
  page = (await voir(chef, m.vers)).corps;
  assert.match(page, /Vous avez les comptes sous les yeux/);
  assert.match(
    (
      await faire(
        chef,
        m.vers,
        champsDe(page, { d_cloture: `${an + 1}-12-31`, d_groupe: "30 000 000", d_divers: "0", d_autres: "100 000", geste: "valider" }),
      )
    ).vers,
    /ok=acte_valide/,
  );
  f = await fiche2();
  assert.match(f, /elle doit 30,0\sM€ au groupe et aux associés<\/strong>/);
  assert.match(f, /pas encore de bilan public à cette date/);
  assert.match(f, /36,7\sM€ de dettes sans nom de prêteur/);
  assert.match(await appel(), /Votre équipe a lu 30,0\sM€ dus au groupe/);
  // sans aucun bilan public, la lecture est le seul chiffre qu'on ait : elle se voit quand même
  b.faire("DELETE FROM liasse WHERE siren = ?", Q);
  recalculer(b, Q);
  f = await fiche2();
  assert.match(f, /elle doit 30,0\sM€ au groupe et aux associés<\/strong>/);
  assert.match(f, /pas encore de bilan public à cette date/);
});
test("un acte validé remplace ce que les bilans laissaient supposer, et les deux prix se comparent", async () => {
  const P = numero(3),
    an = Number(J.slice(0, 4)) - 2,
    poser = (a, l) =>
      b.faire(
        "INSERT INTO liasse VALUES (?,?,?,?,?)",
        P,
        `${a}-12-31`,
        "C",
        "Public",
        emballer({ ...l, HN: l.DI, DL: l.DA + (l.DB || 0) + l.DG + l.DI, FL: 4_000_000 }),
      );
  poser(an - 1, { DA: 100_000, DG: 500_000, DI: 200_000 });
  poser(an, { DA: 110_000, DB: 990_000, DG: 700_000, DI: 300_000 });
  publier(b, brute(P, `${an - 3}-03-02`, { capital: 100_000 }), brute(P, `${an}-06-10`, { capital: 110_000 }));
  recalculer(b, P);
  assert.match((await voir(chef, `/societe/${P}`)).corps, /Au moins 11,0\sM€ pour toute la société/);
  b.faire("DELETE FROM essai");
  const r = await faire(chef, `/societe/${P}/actes/main`),
    page = (await voir(chef, r.vers)).corps,
    e = await faire(
      chef,
      r.vers,
      champsDe(page, {
        o0_sens: "souscription",
        o0_date: `${an}-05-20`,
        o0_actions: "1 000",
        o0_prix: "1 100",
        o0_capital_avant: "100 000",
        o0_capital_apres: "110 000",
        o0_nominal: "10",
        geste: "valider",
      }),
    );
  assert.match(e.vers, /ok=acte_valide/, "l'argent du bilan, 1 M€, et celui de l'acte, 1,1 M€, collent à 12 % près");
  const f = (await voir(chef, `/societe/${P}`)).corps;
  assert.match(f, /12,1\sM€ pour toute la société, au prix de l(?:'|&#39;)acte/);
  assert.match(f, /Calculé avec les bilans\s: au moins 11,0\sM€\. Lu dans l(?:'|&#39;)acte\s: 12,1\sM€\. Le calcul était 9\s% en dessous/);
  assert.doesNotMatch(f, /Au moins 11,0\sM€ pour toute la société/);
  assert.match(f, /Rien d(?:'|&#39;)autre que ce que disent les actes/);
  const appel = (await voir(chef, `/societe/${P}/appel`)).corps;
  assert.match(appel, /12,1\sM€/);
  assert.doesNotMatch(appel, /Au moins 11,0/);
  assert.match(appel, /Un investisseur, probablement/, "l'acte ne dit pas qui : la supposition reste");
  await faire(chef, r.vers, { geste: "rouvrir" });
  await faire(
    chef,
    r.vers,
    champsDe((await voir(chef, r.vers)).corps, { o0_l0_nom: "FONDS D'ESSAI CROISSANCE", o0_l0_actions: "1 000", geste: "valider" }),
  );
  const nomme = (await voir(chef, `/societe/${P}/appel`)).corps,
    page2 = (await voir(chef, `/societe/${P}`)).corps;
  for (const t of [nomme, page2]) {
    assert.match(t, /Fonds d(?:'|&#39;)Essai Croissance a souscrit en mai \d{4}/);
    assert.doesNotMatch(t, /Un investisseur(?: est|,) probablement/);
  }
  assert.match(nomme, /pas ce qui s(?:'|&#39;)est vendu depuis/);
  assert.equal(fiche(b, espaceB, P)?.actes.length, 0);
});
