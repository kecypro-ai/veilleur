// Ce que Veilleur déduit des annonces : une procédure en cours ou finie, un capital qui bouge, qui arrive et qui part. Des sociétés inventées.
import test from "node:test";
import assert from "node:assert/strict";
import { baseEssai, numero } from "./aide.mjs";
import { deriver, synthetiser } from "../src/calculs.mjs";
import { criteresDe, examiner } from "../src/criteres.mjs";
import { recalculer } from "../src/moteur.mjs";
import { jourEcrit } from "../src/outils.mjs";
import { direCloche, direEvenement } from "../src/phrases.mjs";

const S = numero(1),
  AUJ = "2026-12-31";
let rang = 0;
const annonce = (date, faits, famille = "Modifications diverses", plus = {}) => ({
  id: `C${String(++rang).padStart(4, "0")}`,
  siren: S,
  date,
  famille,
  type: "annonce",
  precedente: null,
  faits,
  ...plus,
});
const calculer = (annonces, plus = {}) => {
  const { evenements, mouvements } = deriver(annonces);
  return { evenements, mouvements, s: synthetiser({ exercices: [], evenements, mouvements, organes: [], aujourdhui: AUJ, ...plus }) };
};

/* ---------- Une procédure : ouverte, tenue par un plan, finie, ou une simple étape ---------- */
const jugement = (date, nature, famille = "Procédures collectives") =>
  annonce(date, { jugement: { famille: "", nature, date: null, type: "initial" } }, famille);
// Tous les titres rencontrés dans la base le 31 décembre 2026, plus un inventé : finir la période d'observation n'est pas finir la procédure.
const TITRES = {
  ouverture: [
    "Jugement d'ouverture d'une procédure de redressement judiciaire",
    "Jugement d'ouverture d'une procédure de sauvegarde",
    "Jugement d'ouverture d'une procédure de sauvegarde financière accélérée",
    "Jugement d'ouverture de liquidation judiciaire",
    "Autre jugement d'ouverture",
    "Jugement de conversion en liquidation judiciaire",
    "Jugement de conversion en redressement judiciaire de la procédure de sauvegarde",
    "Jugement prononçant la résolution du plan de redressement et la liquidation judiciaire",
  ],
  plan: [
    "Jugement de plan de redressement",
    "Jugement arrêtant le plan de sauvegarde",
    "Jugement arrêtant le plan de sauvegarde financière accélérée",
  ],
  fin: [
    "Jugement mettant fin à la procédure de sauvegarde",
    "Jugement mettant fin à la procédure de redressement judiciaire",
    "Jugement de clôture de la procédure de sauvegarde",
    "Jugement de clôture pour insuffisance d'actif",
    "Rétractation de jugement d'ouverture sur tierce opposition",
    "Arrêt de la cour d'appel infirmant une décision soumise à publicité",
  ],
  rien: [
    "Dépôt de l'état des créances",
    "Liste des créances nées après le jugement d'ouverture d'une procédure de liquidation judiciaire",
    "Liste des créances nées après le jugement d'ouverture d'une procédure de redressement judiciaire",
    "Jugement arrêtant un plan de cession",
    "Jugement modifiant le plan de sauvegarde",
    "Jugement modifiant le plan de redressement",
    "Jugement modifiant le plan de continuation",
    "Jugement d'homologation de l'accord",
    "Jugement mettant fin à la période d'observation",
    "Autre jugement et ordonnance",
    "Autre jugement prononçant",
    "Autre arrêt de la Cour d'Appel",
  ],
};
test("chaque titre de jugement est lu dans le bon sens", () => {
  for (const [sens, titres] of Object.entries(TITRES))
    for (const t of titres) {
      const { ouverture, plan, fin } = deriver([jugement("2025-03-01", t)]).evenements[0].detail;
      assert.deepEqual({ ouverture, plan, fin }, { ouverture: sens === "ouverture", plan: sens === "plan", fin: sens === "fin" }, t);
    }
});
test("la date d'une décision se dit si elle se lit, sinon elle se tait", () => {
  const dire = (date) => {
    const a = jugement("2011-06-01", TITRES.ouverture[0]);
    a.faits.jugement.date = date;
    return direEvenement(deriver([a]).evenements[0]).suite;
  };
  assert.equal(dire("2011-05-16"), "Décision du 16 mai 2011.");
  for (const date of ["16 mai 201", "6 janvier ", null]) assert.equal(dire(date), "", String(date)); // les anciennes annonces l'écrivent en lettres, coupée à dix signes
});
const etat = (...l) => {
  const { s } = calculer(
      l.map(([date, titre, famille]) => (titre === "radiation" ? annonce(date, {}, "Radiations") : jugement(date, titre, famille))),
    ),
    c = JSON.parse(s.cloche).find((x) => /^procedure/.test(x.code));
  return {
    procedure: s.procedure,
    fermee: s.fermee,
    grave: s.grave,
    dit: c && direCloche(c),
    critere: examiner(s, criteresDe(""), AUJ).details[0].etat,
  };
};
const RJ = "Jugement d'ouverture d'une procédure de redressement judiciaire",
  SV = "Jugement d'ouverture d'une procédure de sauvegarde",
  LJ = "Jugement de conversion en liquidation judiciaire",
  CIA = "Jugement de clôture pour insuffisance d'actif";
test("une liquidation close faute d'actif n'est pas une bonne nouvelle : l'alerte reste jusqu'à la radiation", () => {
  const morte = etat(["2024-02-01", RJ], ["2024-06-01", LJ], ["2026-04-30", CIA]);
  assert.deepEqual(morte, {
    procedure: 1,
    fermee: 0,
    grave: 1,
    dit: "Jugement de clôture pour insuffisance d'actif, annonce du 30 avril 2026.",
    critere: "non",
  });
  assert.equal(etat(["2026-04-30", CIA]).procedure, 1, "même quand l'ouverture n'est pas connue");
  const radiee = etat(["2024-06-01", LJ], ["2026-04-30", CIA], ["2026-06-01", "radiation"]);
  assert.deepEqual([radiee.procedure, radiee.fermee, radiee.critere], [0, 1, "non"], "radiée : c'est ce qui se dit");
});
test("une procédure qui finit vraiment ne reste pas ouverte dix ans", () => {
  for (const fin of ["Jugement mettant fin à la procédure de sauvegarde", "Rétractation de jugement d'ouverture sur tierce opposition"]) {
    const x = etat(["2019-10-30", SV], ["2021-03-11", fin]);
    assert.deepEqual([x.procedure, x.grave, x.critere], [0, 0, "oui"], fin);
    assert.match(x.dit, /^Une procédure dans son passé/);
  }
  assert.equal(
    etat(["2025-01-10", "Jugement mettant fin à la procédure de sauvegarde"], ["2025-01-10", LJ]).procedure,
    1,
    "le même jour, celle qui s'ouvre compte",
  );
  assert.equal(
    etat(["2025-01-10", RJ], ["2026-01-10", "Jugement d'homologation de l'accord", "Procédures de conciliation"]).procedure,
    1,
    "un accord de conciliation ne finit pas un redressement",
  );
});
test("un plan tient la société dix ans au plus, à compter du jour où il est arrêté ; le modifier n'y ajoute rien", () => {
  assert.match(
    etat(["2016-07-22", RJ], ["2018-03-16", "Jugement de plan de redressement"]).dit,
    /^Jugement de plan de redressement, annonce du 16 mars 2018/,
  );
  assert.equal(
    etat(
      ["2010-09-05", SV],
      ["2011-03-03", "Jugement arrêtant le plan de sauvegarde"],
      ["2017-05-30", "Jugement modifiant le plan de sauvegarde"],
    ).procedure,
    0,
  );
  assert.match(
    etat(
      ["2023-03-12", LJ],
      ["2025-06-18", "Liste des créances nées après le jugement d'ouverture d'une procédure de liquidation judiciaire"],
    ).dit,
    /^Jugement de conversion en liquidation judiciaire, annonce du 12 mars 2023/,
    "on dit le jugement, pas la liste qui le suit",
  );
});

/* ---------- Un capital qui part très loin et revient : un vrai aller et retour, ou une faute de frappe ? ---------- */
const capital = (date, montant, dit = true) => annonce(date, { capital: montant, objet: [dit ? "capital" : "administration"] }),
  vente = (date, montant) => annonce(date, { capital: montant, acte: { role: "vend" } }, "Ventes et cessions");
const bouge = (...l) =>
  deriver(l)
    .evenements.filter((e) => /^capital/.test(e.nature))
    .map((e) => [e.date, e.nature, Math.round(e.detail.variation * 1000) / 10])
    .reverse();
test("un aller et retour du capital que les annonces déclarent est un vrai mouvement, pas une faute de frappe", () => {
  assert.deepEqual(bouge(capital("2015-05-20", 90_000), capital("2017-01-10", 2_790_000), capital("2017-11-15", 90_000)), [
    ["2017-01-10", "capital_hausse", 3000],
    ["2017-11-15", "capital_baisse", -96.8],
  ]);
  assert.deepEqual(
    bouge(capital("2020-10-05", 25_000), capital("2021-08-20", 2600), capital("2024-01-12", 25_000)),
    [
      ["2021-08-20", "capital_baisse", -89.6],
      ["2024-01-12", "capital_hausse", 861.5],
    ],
    "presque à zéro, puis remis comme avant",
  );
});
test("un montant absurde qu'aucun changement n'annonce, ou une virgule mal placée, reste une faute de frappe", () => {
  assert.deepEqual(bouge(capital("2017-04-25", 100_000), vente("2017-12-17", 10_000), vente("2018-01-24", 100_000)), []);
  assert.deepEqual(
    bouge(capital("2024-10-20", 12_350_000), capital("2026-02-10", 12_345.67), capital("2026-02-12", 12_345_670)),
    [],
    "12 345,67 écrit pour 12 345 670",
  );
  assert.deepEqual(
    bouge(
      capital("2019-01-10", 3_100_000),
      capital("2020-02-05", 23_100_000),
      vente("2020-06-15", 3_100_000),
      vente("2021-04-10", 23_100_000),
    ),
    [["2020-02-05", "capital_hausse", 645.2]],
    "la vente recopie l'ancien capital : la hausse garde sa vraie date",
  );
});

/* ---------- Partir, puis revenir ---------- */
const admin = (date, ...l) => annonce(date, { objet: ["administration"], admin: l.map(([sens, role, nom]) => ({ sens, role, nom })) });
const arrivees = (nature, ...l) =>
  deriver(l)
    .evenements.filter((e) => e.nature === nature)
    .map((e) => [e.date, e.detail.nom])
    .reverse();
test("celle qui préside ou siège, partie puis nommée à nouveau, arrive une seconde fois", () => {
  assert.deepEqual(
    arrivees(
      "presidence_societe",
      admin("2020-01-10", ["est", "president", "ALPHA TEST"]),
      admin("2022-01-30", ["part", "president", "ALPHA TEST"], ["arrive", "president", "BETA TEST"]),
      admin("2023-05-19", ["part", "president", "BETA TEST"], ["arrive", "president", "ALPHA TEST"]),
    ),
    [
      ["2022-01-30", "BETA TEST"],
      ["2023-05-19", "ALPHA TEST"],
    ],
  );
  assert.deepEqual(
    arrivees(
      "conseil_entree",
      admin("2018-01-10", ["est", "conseil", "GAMMA TEST"]),
      admin("2019-08-09", ["part", "conseil", "GAMMA TEST"]),
      admin("2022-09-16", ["arrive", "conseil", "GAMMA TEST"]),
    ),
    [["2022-09-16", "GAMMA TEST"]],
  );
  assert.deepEqual(
    arrivees(
      "presidence_societe",
      admin("2020-01-10", ["est", "president", "ALPHA TEST"]),
      admin("2022-01-30", ["part", "president", "ALPHA TEST"]),
      admin("2022-03-01", ["est", "president", "ALPHA TEST"]),
    ),
    [],
    "une liste recopiée ne suffit pas",
  );
  assert.deepEqual(
    arrivees(
      "presidence_societe",
      admin("2020-01-10", ["est", "president", "ALPHA TEST"]),
      admin("2022-01-30", ["part", "president", "ALPHA TEST"], ["arrive", "president", "ALPHA TEST"]),
      admin("2023-01-30", ["arrive", "president", "ALPHA TEST"]),
    ),
    [],
    "renouvelée le jour même : elle n'est jamais partie",
  );
});
test("un commissaire aux comptes qui revient des années plus tard est nouveau ; reconduit dans l'année, non", () => {
  assert.deepEqual(
    arrivees(
      "commissaire",
      admin("2014-01-10", ["est", "commissaire", "DELTA AUDIT"]),
      admin("2017-11-03", ["part", "commissaire", "DELTA AUDIT"], ["arrive", "commissaire", "OMEGA AUDIT"]),
      admin("2023-10-10", ["part", "commissaire", "OMEGA AUDIT"], ["arrive", "commissaire", "DELTA AUDIT"]),
    ),
    [
      ["2017-11-03", "OMEGA AUDIT"],
      ["2023-10-10", "DELTA AUDIT"],
    ],
  );
  assert.deepEqual(
    arrivees(
      "commissaire",
      admin("2023-02-26", ["est", "commissaire", "DELTA AUDIT"]),
      admin("2023-09-03", ["part", "commissaire", "DELTA AUDIT"]),
      admin("2024-03-20", ["arrive", "commissaire", "DELTA AUDIT"]),
    ),
    [],
  );
});

/* ---------- Depuis quand un investisseur ? ---------- */
test("l'investisseur supposé date de la première hausse où quelqu'un a pu payer, pas d'une hausse sans prime", () => {
  const bilan = (an, DA, DB) => {
    const l = { DA, DB, DG: 500_000, DI: 200_000, HN: 200_000, FL: 4_000_000 };
    return { cloture: `${an}-12-31`, bilan: "C", lignes: { ...l, DL: DA + DB + l.DG + l.DI } };
  };
  const annonces = [capital("2014-01-10", 100_000), capital("2016-06-10", 120_000), capital("2022-06-10", 132_000)],
    dire = (liasses) => {
      const { s } = calculer(annonces, { liasses });
      return [s.inv_depuis, Math.round(s.inv_hausse * 100), s.inv_preuve, s.inv_nombre];
    };
  assert.deepEqual(dire([bilan(2015, 100_000, 0), bilan(2016, 120_000, 0), bilan(2021, 120_000, 0), bilan(2022, 132_000, 988_000)]), [
    "2022-06-10",
    10,
    "prime",
    2,
  ]);
  assert.deepEqual(
    dire([bilan(2015, 100_000, 0), bilan(2016, 120_000, 0), bilan(2021, 120_000, 0), bilan(2022, 132_000, 0)]),
    ["2016-06-10", 20, "aucune", 2],
    "jamais de prime : la première, dite « peut-être »",
  );
  assert.deepEqual(dire([]), ["2016-06-10", 20, null, 2], "sans bilan, rien ne change");
});

/* ---------- Filiale d'un groupe étranger ? ---------- */
test("une maison mère française déclarée au registre mondial passe avant une ressemblance de nom", () => {
  const b = baseEssai(1),
    voir = (nom, directe, ultime) => {
      b.faire("UPDATE societe SET nom = ? WHERE siren = ?", nom, S);
      b.faire("DELETE FROM groupe");
      if (directe)
        b.faire("INSERT INTO groupe VALUES (?, 'L', 1, NULL, ?, ?)", S, JSON.stringify(directe), JSON.stringify(ultime ?? directe));
      recalculer(b, S);
      return b.valeur("SELECT filiale FROM synthese");
    };
  const mere = (pays) => ({ nom: "Alpha Test", pays, siren: null, lei: "X" });
  assert.equal(voir("Alpha France"), "nom");
  assert.equal(voir("Alpha France", mere("FR")), null);
  assert.equal(voir("Alpha France", mere("DE")), "nom");
  assert.equal(voir("Alpha France", mere("FR"), mere("US")), "nom", "une holding française sous un groupe étranger");
  assert.equal(voir("Alpha France", mere("FR"), { raison: "NON_PUBLIC" }), null);
  assert.equal(voir("Alpha France", { raison: "NO_LEI" }), "nom", "rien de déclaré : la ressemblance suffit");
});

test("une date écrite en lettres se lit, une date coupée ou impossible est tue", () => {
  assert.deepEqual(["2011-05-16", "16 mai 2011", "1er décembre 2009", "3 Août 2010"].map(jourEcrit), [
    "2011-05-16",
    "2011-05-16",
    "2009-12-01",
    "2010-08-03",
  ]);
  assert.deepEqual(["16 mai 201", "2020-02-31", "", null].map(jourEcrit), [null, null, null, null]);
});
