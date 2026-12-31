// Le prix payé, lu dans deux bilans. D'abord face à des prix connus, puis une société inventée par raison de se taire.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { estInvestisseur, groupeDepuis } from "../src/calculs.mjs";
import { direEntree } from "../src/phrases.mjs";
import { entreesAuCapital, preuveDe } from "../src/prix.mjs";

const vraies = JSON.parse(fs.readFileSync(new URL("fixtures/prix.json", import.meta.url), "utf8")).societes,
  JOUR = "2026-12-26";
const lue = (nom) => {
  const s = vraies.find((x) => x.nom.startsWith(nom));
  return { ...s, e: entreesAuCapital({ ...s, aujourdhui: JOUR }).find((e) => e.date === s.date) };
};

/* ---------- Face à la réalité ---------- */
test("six prix connus : le calcul tombe toujours en dessous, de 3 à 17 %", () => {
  const ecarts = vraies
    .filter((s) => s.connu)
    .map((s) => {
      const { e } = lue(s.nom);
      assert.ok(e?.prix, s.nom);
      return 1 - e.prix / s.connu;
    })
    .sort((a, b) => a - b);
  assert.equal(ecarts.length, 6);
  assert.deepEqual(
    ecarts.map((x) => Math.round(x * 100)),
    [3, 5, 6, 10, 12, 17],
  );
});
test("un groupe : le prix se rapporte au CA du groupe, jamais à celui de la maison mère seule", () => {
  const { e } = lue("74SOFTWARE");
  assert.equal(Math.round(e.ca / 1e5), 4619);
  assert.equal(direEntree(e).calcul, "Soit 1 fois le CA du groupe, exercice 2024.");
  const [seule] = jouer({ exercices: [{ cloture: "2021-12-31", bilan: "K", ca: 9e6, rn: 1 }] });
  assert.equal(seule.prix, 11_000_000);
  assert.equal(seule.ca, undefined, "des comptes de groupe d'une autre année : pas de rapport");
  assert.equal(direEntree(seule).calcul, "");
});
test("Good Brands 2023 : deux bilans manquent entre les deux, le prix le dit", () => {
  const { e } = lue("Good Brands");
  assert.equal(e.reserve, true);
  assert.ok(Math.abs(e.argent - 15.02e6) < 0.02 * 15.02e6, "l'argent entré est celui de la levée, à 2 % près");
  assert.match(direEntree(e).calcul, /n'a pas pu être vérifié/);
});

/* ---------- Des sociétés inventées ---------- */
const bilan = (cloture, { DA, DB = 0, DG = 0, DI = 0, ...plus }, unite = 1) => ({
  cloture,
  bilan: "C",
  confidentialite: "Public",
  lignes: Object.fromEntries(
    Object.entries({ DA, DB, DG, DI, HN: DI, DL: DA + DB + DG + DI, FL: 4_000_000, ...plus }).map(([k, v]) => [k, Math.round(v / unite)]),
  ),
});
// Dix pour cent d'actions nouvelles payées 1 000 000 € : 10 000 € de capital et 990 000 € de prime.
const AVANT = { DA: 100_000, DG: 500_000, DI: 200_000 },
  APRES = { DA: 110_000, DB: 990_000, DG: 700_000, DI: 300_000 };
const hausse = (date, avant, apres) => ({ date, avant, apres, variation: apres / avant - 1, annonce: `A${date}` });
const jouer = ({ avant = AVANT, apres = APRES, mouvements = [hausse("2022-06-10", 100_000, 110_000)], liasses, unite, ...plus } = {}) =>
  entreesAuCapital({
    liasses: liasses || [bilan("2021-12-31", avant), bilan("2022-12-31", apres, unite)],
    mouvements,
    capitaux: [{ date: "2015-01-01", capital: 100_000 }, ...mouvements.map((m) => ({ date: m.date, capital: m.apres }))],
    aujourdhui: JOUR,
    ...plus,
  });
const raison = (options, attendue, preuve) => {
  const [e] = jouer(options);
  assert.deepEqual([e.raison, e.preuve, e.prix], [attendue, preuve, undefined]);
  assert.ok(direEntree(e).calcul, `« ${attendue} » s'explique en toutes lettres`);
};

test("un cas propre : l'argent, la part, le prix, et le CA du même exercice", () => {
  const [e] = jouer();
  assert.deepEqual([e.argent, e.prix, e.ca, e.preuve, e.raison], [1_000_000, 11_000_000, 4_000_000, "prime", undefined]);
  assert.equal(e.part, 10_000 / 110_000);
  assert.match(direEntree(e).calcul, /^Soit 2,8 fois le CA .*2022\.$/);
});
test("un bilan déposé en milliers donne le même prix", () => {
  const [e] = jouer({ unite: 1000 });
  assert.equal(e.prix, 11_000_000);
});
test("le premier bilan en milliers, le second en euros : l'arrondi du capital ne gonfle pas le prix", () => {
  const avant = { ...AVANT, DA: 99_600 },
    apres = { ...APRES, DA: 103_000, DB: 996_600 },
    prix = (unite) =>
      jouer({
        liasses: [bilan("2021-12-31", avant, unite), bilan("2022-12-31", apres)],
        mouvements: [hausse("2022-06-10", 99_600, 103_000)],
      })[0].prix;
  assert.equal(prix(1), 30_294_118);
  assert.equal(prix(1000), 30_294_118);
});
test("un bilan manque", () => {
  raison({ liasses: [bilan("2022-12-31", APRES)] }, "avant", "prime");
  raison({ liasses: [bilan("2021-12-31", AVANT)] }, "bilan");
  raison({ liasses: [] }, "avant");
  raison({ liasses: [bilan("2025-12-31", AVANT)], mouvements: [hausse("2026-10-05", 100_000, 110_000)] }, "a_venir");
});
test("personne n'a payé de prime, ou elle a déjà servi", () => {
  raison({ apres: { DA: 110_000, DG: 690_000, DI: 300_000 } }, "aucune_prime", "aucune");
  raison({ avant: { ...AVANT, DB: 900_000 }, apres: { ...APRES, DB: 200_000 } }, "prime_utilisee");
});
test("autre chose est arrivé la même année", () => {
  raison({ evenements: [{ date: "2022-09-01", nature: "fusion" }] }, "operation");
  raison({ apres: { ...APRES, CU: 800_000 } }, "titres");
  raison({ avant: { ...AVANT, DV: 700_000 } }, "dette", "prime");
  raison({ apres: { ...APRES, DG: 300_000 } }, "propres", "prime");
  raison({ mouvements: [hausse("2022-03-10", 100_000, 104_000), hausse("2022-06-10", 104_000, 110_000)] }, "plusieurs", "prime");
  raison({ mouvements: [hausse("2022-03-10", 100_000, 112_000), { ...hausse("2022-06-10", 112_000, 110_000) }] }, "operation");
});
test("ce n'est pas un prix : la maison mère, des salariés, ou trop peu d'argent", () => {
  raison({ groupe: "" }, "filiale", "prime");
  raison({ groupe: "2020-05-01" }, "filiale", "prime");
  assert.ok(jouer({ groupe: "2024-05-01" })[0].prix, "achetée deux ans plus tard : le prix d'avant reste vrai");
  raison({ apres: { ...APRES, DB: 90_000 } }, "preferentiel");
  raison({ avant: { DA: 100_000 }, apres: { DA: 110_000, DB: 60_000 } }, "petit", "prime");
  raison(
    { avant: { DA: 100_000 }, apres: { DA: 200_000, DB: 900_000 }, mouvements: [hausse("2022-06-10", 100_000, 200_000)] },
    "forte",
    "prime",
  );
});
test("un résultat manque entre les deux bilans : une réserve jusqu'à trois ans, puis rien", () => {
  const de = (annee, exercices = []) => jouer({ liasses: [bilan("2021-12-31", AVANT), bilan(`${annee}-12-31`, APRES)], exercices })[0];
  assert.equal(de(2023).reserve, true);
  const an = de(2023, [
    { cloture: "2022-12-31", bilan: "C", rn: 0 },
    { cloture: "2022-12-31", bilan: "K", rn: 9e6 },
  ]);
  assert.equal(an.reserve, true, "les comptes du groupe ne comptent pas");
  const [su] = jouer({
    liasses: [bilan("2021-12-31", AVANT), bilan("2023-12-31", { ...APRES, DG: 900_000 })],
    exercices: [{ cloture: "2022-12-31", bilan: "C", rn: 200_000 }],
  });
  assert.deepEqual([su.prix, su.reserve], [11_000_000, undefined], "le résultat de l'année manquante est connu par ailleurs");
  assert.deepEqual([de(2024).reserve, de(2025).raison], [true, "bilan"]);
});
test("une hausse de moins de 3 % n'est pas une entrée", () =>
  assert.deepEqual(jouer({ mouvements: [hausse("2022-06-10", 100_000, 102_000)] }), []));
test("ce que l'ensemble des hausses laisse penser", () => {
  assert.equal(preuveDe([{ preuve: "aucune" }, { preuve: "prime" }]), "prime");
  assert.equal(preuveDe([{ preuve: "aucune" }, {}]), null, "une seule inconnue suffit à se taire");
  assert.equal(preuveDe([{ preuve: "aucune" }]), "aucune");
  assert.equal(preuveDe([]), null);
});
test("qui est un investisseur : un agrément, ou un nom qui le dit, au conseil seulement", () => {
  const de = (nom, role = "conseil", agrement = null) => estInvestisseur({ nom, role, agrement });
  assert.ok(de("Exemple Ventures"));
  assert.ok(de("Crédit Exemple Equity SCR"));
  assert.ok(de("Exemple", "president", "GP-00000000"), "agréée : quel que soit son nom ou son rôle");
  assert.ok(!de("Exemple Capital", "president"));
  assert.ok(!de("Exemple Capital", "direction"), "le plus souvent, la holding du dirigeant");
  assert.ok(!de("Exemple Gestion"));
  assert.ok(!de("Société Civile à Capital Variable"));
  assert.ok(!de("Exemple Conseil"));
});
test("depuis quand elle appartient à une autre", () => {
  const de = (nom, chef, arrivees = [], mere = null) =>
    groupeDepuis({
      nom,
      organes: chef ? [{ nom: chef, role: "president", parti: null }] : [],
      evenements: arrivees.map(([date, n]) => ({ date, nature: "presidence_societe", detail: { nom: n } })),
      mere,
    });
  assert.equal(de("Exemple", null), null);
  assert.equal(de("Exemple", "Dupond Conseil"), null, "la holding du dirigeant n'est pas un groupe");
  assert.equal(de("Exemple", null, [], { nom: "Grande Maison AG" }), "");
  assert.equal(de("Exemple", "Exemple Group"), "");
  assert.equal(de("Exemple", "Exemple Group", [["2025-10-24", "Aperture Bidco SAS"]]), "2025-10-24", "elle a changé de nom depuis");
  assert.equal(
    de("Exemple", "Financière Exemple", [
      ["2022-01-01", "Conseil Divers"],
      ["2017-05-04", "FINANCIERE EXEMPLE"],
    ]),
    "2017-05-04",
  );
});
