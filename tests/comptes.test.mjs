// Le fichier public des comptes contient des fautes : ce qu'on corrige, ce qu'on tait, ce qu'on laisse.
import test from "node:test";
import assert from "node:assert/strict";
import { rachatsDe, synthetiser } from "../src/calculs.mjs";
import { criteresDe, examiner } from "../src/criteres.mjs";
import { moisDe, serieComptes } from "../src/exercices.mjs";
import { direCloche, direRetour } from "../src/phrases.mjs";
import { retour } from "../src/retour.mjs";
import { M, serieDe, temoin } from "./aide.mjs";

const an = (serie, cloture) => serie.find((e) => e.cloture.startsWith(cloture));
const annee = (cloture, ca, plus = {}) => ({
  cloture: `${cloture}-12-31`,
  bilan: "C",
  ca,
  ebe: null,
  ebit: null,
  rn: null,
  autonomie: null,
  endettement: null,
  clients_jours: null,
  ...plus,
});

test("années déposées en milliers d'euros : remises en euros, et signalées", () => {
  for (const [siren, cloture, ca] of [
    ["403262082", "2016", 53.1],
    ["403262082", "2017", 58.2],
    ["403262082", "2018", 67.4],
    ["408024578", "2016", 74.3],
    ["433034782", "2022", 57.2],
    ["422551176", "2015", 1532],
  ]) {
    const e = an(serieDe(siren), cloture);
    assert.ok(e, `${siren} ${cloture} absente`);
    assert.ok(e.corrige, `${siren} ${cloture} non corrigée : ${e.ca}`);
    assert.ok(Math.abs(M(e.ca) - ca) < 1, `${siren} ${cloture} : ${M(e.ca)} au lieu de ${ca}`);
  }
});
test("un groupe qui ne publie plus ses comptes laisse la place à ceux de la société seule", () => {
  // Ateq : comptes de groupe de 2016 à 2020 (l'année 2016 en milliers), comptes de la société jusqu'en 2025
  const t = temoin("304327133"),
    complete = serieComptes(t.exercices, null),
    avant = serieComptes(
      t.exercices.filter((e) => e.cloture < "2022"),
      null,
    );
  assert.equal(complete.at(-1).cloture, "2025-12-31");
  assert.equal(M(complete.at(-1).ca), 38.3);
  assert.ok(
    complete.every((e) => !e.consolide),
    "jamais les deux périmètres dans la même série",
  );
  // un an de retard seulement : le groupe reste la meilleure image, et son année en milliers est remise en euros
  assert.equal(avant.at(-1).cloture, "2020-12-31");
  assert.ok(avant.every((e) => e.consolide));
  assert.equal(M(avant[0].ca), 66.6);
  assert.ok(avant[0].corrige);
});
test("sans CA, l'EBE du fichier ne veut rien dire : il est tu", () => {
  const [e] = serieComptes([annee(2024, 0, { ebe: -9.8e6, ebit: 6e5 })], null);
  assert.equal(e.ebe, null);
  assert.equal(e.ebit, 6e5);
});
test("un résultat déjà en euros n'est pas multiplié une deuxième fois", () => {
  assert.equal(M(an(serieDe("433034782"), "2022").rn), -11.3);
});
test("de vraies chutes, de longs trous et de petites sociétés restent tels quels", () => {
  for (const siren of ["387762586", "439980111", "433220514", "520513334"])
    assert.ok(
      serieDe(siren).every((e) => !e.corrige),
      siren,
    );
});
test("un montant absurde disparaît, avec l'année entière", () => {
  const s = serieDe("901528869"),
    e = s.find((e) => e.illisible);
  assert.ok(e);
  assert.equal(e.ca, null);
  assert.equal(e.ebit, null);
  assert.ok(s.every((e) => !(e.ca > 3e9)));
});
test("un zéro exact à côté de vrais chiffres veut dire « non renseigné »", () => {
  const [e] = serieComptes([annee(2024, 5e6, { bilan: "C", ebit: 1e6, rn: 0 })], null);
  assert.equal(e.rn, null);
  assert.equal(e.ebit, 1e6);
  const [k] = serieComptes([annee(2023, 9e6, { bilan: "K", ebit: 0 }), annee(2024, 9e6, { bilan: "K", ebit: 0 })], null);
  assert.equal(k.ebit, null);
  const [s] = serieComptes([annee(2024, 0, { ebit: 1e6 })], null);
  assert.equal(s.ca, null);
  assert.equal(s.masque, false);
});
test("EBE impossible, fonds propres et délais aberrants : tus plutôt que faux", () => {
  const [e] = serieComptes([annee(2024, 10e6, { ebe: 10e6, ebit: 1e6, autonomie: 0.297, clients_jours: 51_649 })], null);
  assert.equal(e.ebe, null);
  assert.ok(e.ebe_illisible);
  assert.equal(e.autonomie, null);
  assert.equal(e.clients_jours, null);
  const [n] = serieComptes([annee(2024, 10e6, { ebe: 1.4e6, ebit: 1e6, autonomie: -12, clients_jours: 60 })], null);
  assert.equal(n.ebe, 1.4e6);
  assert.equal(n.autonomie, -12);
  assert.equal(n.clients_jours, 60);
});
test("une croissance ne compare que ce qui se compare", () => {
  assert.equal(serieComptes([annee(2023, 9e4), annee(2024, 9e6)], null)[1].croissance, null); // on part de presque rien
  assert.equal(serieComptes([annee(2023, 5e6)], { 2024: { ca: 390e6, resultat_net: 1e6 } })[1].croissance, null); // registre et fichier : pas le même périmètre
  assert.ok(Math.abs(serieComptes([annee(2023, 5e6), annee(2024, 6e6)], null)[1].croissance - 0.2) < 1e-9);
  assert.equal(serieComptes([annee(2024, 5e6, { ebit: 9e6 })], null)[0].marge, null); // un EBIT plus gros que le CA : une holding
});
test("un CA multiplié par quatre ou plus n'est pas appelé une croissance", () => {
  const S = serieComptes([annee(2022, 10e6), annee(2023, 2e6), annee(2024, 9e6), annee(2025, 12e6)], null),
    s = synthetiser({
      exercices: [annee(2019, 1.9e6), annee(2020, 35.5e6)],
      evenements: [],
      mouvements: [],
      organes: [],
      aujourdhui: "2021-10-01",
    });
  assert.deepEqual(
    S.map((e) => [e.croissance == null ? null : Math.round(e.croissance * 100), e.saut]),
    [
      [null, null],
      [-80, null],
      [null, 2e6],
      [33, null],
    ],
  );
  assert.equal(s.croissance, null);
  const c = JSON.parse(s.cloche).find((x) => x.code === "perimetre");
  assert.match(direCloche(c), /^Le CA passe de 1,9\sM€ à 35,5\sM€ sur l'exercice 2020\. .*Ce n'est pas un rythme de croissance\.$/);
  // un saut au milieu fausse aussi le rythme sur trois ans ; une vraie croissance forte, elle, reste
  const trois = (L) => synthetiser({ exercices: L, evenements: [], mouvements: [], organes: [], aujourdhui: "2026-10-01" }).croissance3;
  assert.equal(trois([annee(2022, 1e6), annee(2023, 9e6), annee(2024, 10e6), annee(2025, 11e6)]), null);
  assert.equal(Math.round(trois([annee(2022, 1e6), annee(2023, 1.8e6), annee(2024, 3.2e6), annee(2025, 5.8e6)]) * 100), 80);
});
test("croissance interne ou par rachat : ce que les annonces de l'exercice en disent", () => {
  const fusion = (date, role, ...noms) => ({ date, nature: "fusion", detail: { role, autres: noms.map((nom) => ({ nom })) } }),
    fonds = (date, nom, prix) => ({ date, nature: "cession", detail: { role: "achete", autre: { nom }, prix } }),
    noms = (...E) => rachatsDe(E, "2024-12-31", 5e6, "ALPHA TEST").map((r) => r.nom);
  assert.deepEqual(noms(fusion("2024-11-20", "absorbe", "IOTA LOGICIEL")), ["IOTA LOGICIEL"]);
  assert.deepEqual(noms(fusion("2023-11-20", "absorbe", "IOTA LOGICIEL")), ["IOTA LOGICIEL"], "annoncée en novembre, faite en janvier");
  assert.deepEqual(
    noms(fusion("2023-09-20", "absorbe", "IOTA LOGICIEL"), fusion("2025-01-10", "absorbe", "KAPPA")),
    [],
    "l'exercice d'avant, celui d'après",
  );
  assert.deepEqual(
    noms(fusion("2024-05-20", "est_absorbee", "KAPPA"), fusion("2024-05-20", "apporte", "KAPPA")),
    [],
    "elle disparaît ou elle donne : pas un rachat",
  );
  assert.deepEqual(noms(fonds("2024-03-01", "KAPPA", 2e6)), ["KAPPA"]);
  assert.deepEqual(noms(fonds("2024-03-01", "KAPPA", 2e5)), [], "un fonds à 200 000 € n'explique pas 5 M€ de CA en plus");
  assert.deepEqual(
    noms(fonds("2024-03-01", "KAPPA", 2e6), fusion("2024-06-01", "absorbe", "IOTA LOGICIEL")),
    ["IOTA LOGICIEL"],
    "le plus fort d'abord",
  );
  const dire = (E) => {
    const s = synthetiser({
      nom: "ALPHA TEST",
      exercices: [annee(2023, 10e6), annee(2024, 14e6)],
      evenements: E,
      mouvements: [],
      organes: [],
      aujourdhui: "2025-10-01",
    });
    return JSON.parse(s.cloche)
      .filter((c) => c.code === "rachat")
      .map(direCloche)[0]
      ?.replace(/\s/g, " ");
  };
  assert.equal(
    dire([fusion("2024-11-20", "absorbe", "IOTA LOGICIEL")]),
    "Absorption d'Iota Logiciel annoncée en novembre 2024 : une part de la hausse de 40,0 % du CA peut venir de là.",
  );
  assert.equal(dire([]), undefined);
  assert.equal(
    dire([fusion("2024-02-20", "absorbe", "KAPPA"), fusion("2024-11-20", "absorbe", "ALPHA TEST")]),
    "Absorptions de Kappa et d'une société du même nom annoncées depuis février 2024 : une part de la hausse de 40,0 % du CA peut venir de là.",
  );
  assert.match(dire([fonds("2024-03-01", "KAPPA", 2e6)]), /^Achat de fonds à Kappa annoncé en mars 2024/);
  assert.match(dire([fusion("2024-03-01", "recoit", "OMEGA")]), /^Apport d'activité d'Omega annoncé en mars 2024/);
});

/* ---------- La durée d'un exercice, déduite des clôtures ---------- */
const clos = (cloture, ca, plus = {}) => ({ ...annee("2000", ca, plus), cloture });
test("la durée d'un exercice se déduit de la clôture d'avant, et se tait quand on ne peut pas savoir", () => {
  const d = (cloture, memes, autres, creation) => moisDe(cloture, memes, autres, creation);
  assert.equal(d("2024-12-31", ["2023-12-31"]), null, "une année");
  assert.equal(d("2023-12-31", ["2022-06-30", "2023-06-30"]), 6);
  assert.equal(d("2024-06-30", ["2022-12-31"]), 18);
  assert.equal(d("2024-01-28", ["2023-01-29"]), null, "52 semaines");
  assert.equal(d("2024-02-03", ["2023-01-28"]), null, "53 semaines");
  assert.equal(d("2024-12-31", ["2022-12-31"]), null, "une année jamais déposée n'est pas un exercice de deux ans");
  assert.equal(d("2024-12-31", ["2015-09-30"]), null, "trop loin pour savoir");
  assert.equal(d("2024-12-31", ["2023-12-31", "2024-12-30"]), null, "la même clôture, à un jour près");
  assert.equal(d("2024-12-31", ["2023-06-30"], ["2023-12-31"]), null, "l'annonce du dépôt donne la clôture qui manque");
  assert.equal(d("2024-12-31", ["2023-06-30"], ["2024-06-30"]), 6, "ou dit qu'elle a changé");
  assert.equal(d("2025-07-31", ["2024-07-31"], ["2024-12-31"]), null, "une annonce isolée ne coupe pas une année pleine en deux");
  assert.equal(d("2024-03-31", ["2020-03-31"], ["2023-12-31"]), null, "ni ne fait un exercice de trois mois");
  assert.equal(d("2016-12-31", [], [], "2016-04-01"), 9, "le premier exercice part de la création");
  assert.equal(d("2016-12-31", [], [], "1990-04-01"), null);
  assert.equal(d("2016-12-31", [], [], null), null);
  assert.equal(d("2016-12-31", ["2015-12-31"], [], "2015-11-01"), null);
});
test("six mois à côté de douze : pas de croissance, mais un rythme par an, et la raison écrite", () => {
  // une vraie série : la clôture passe de juin à décembre, et le CA semblait plus que doubler
  const L = [
      clos("2022-06-30", 39.9e6, { ebit: 7.9e6 }),
      clos("2023-06-30", 42.3e6, { ebit: 8.3e6 }),
      clos("2023-12-31", 25.5e6, { ebit: 4.8e6, clients_jours: 140 }),
      clos("2024-12-31", 53.2e6, { ebit: 10.4e6 }),
    ],
    S = serieComptes(L, null);
  assert.deepEqual(
    S.map((e) => e.mois),
    [null, null, 6, null],
  );
  assert.deepEqual(
    S.map((e) => e.croissance != null),
    [false, true, false, false],
  );
  assert.deepEqual(
    S.map((e) => e.heurt),
    [null, null, 6, 6],
  );
  assert.ok(S.every((e) => !e.saut));
  assert.equal(S[2].clients_jours, null);
  assert.equal(S[3].rythme.depuis, "2023-06-30");
  assert.equal(Math.round(S[3].rythme.taux * 1000), 164, "+16,4 % par an : 550 jours entre les deux clôtures");
  const s = synthetiser({ exercices: L, evenements: [], mouvements: [], organes: [], aujourdhui: "2025-09-01" }),
    c = JSON.parse(s.cloche).find((x) => x.code === "duree");
  assert.deepEqual([s.croissance, s.mois, s.mois_avant], [null, null, 6]);
  assert.match(
    direCloche(c),
    /^L'exercice 2023 dure 6 mois\. La croissance de l'exercice 2024 n'est pas calculée\. De juin 2023 à décembre 2024, le CA monte de 16,4\s% par an\.$/,
  );
  assert.ok(!/"ebit"/.test(s.cloche + s.verifie), "l'EBIT non plus ne se compare pas");
  const c1 = { ...criteresDe(""), croissance_min: 0.3, ebit_min: 10e6 },
    x = examiner({ ...s, metier: "logiciel" }, c1, "2025-09-01");
  assert.deepEqual(
    x.details.slice(0, 2).map((d) => [d.etat, d.valeur]),
    [
      ["oui", "10,4\u00a0M€"],
      ["inconnu", "exercice de 6 mois"],
    ],
  );
  assert.equal(
    serieComptes([...L.slice(0, 2), clos("2024-06-30", 50e6)], null)[2].croissance > 0.18,
    true,
    "sans changement de clôture, rien ne change",
  );
});
test("le dernier exercice ne fait pas une année : un seuil n'est passé que si les deux lectures sont d'accord", () => {
  const long = synthetiser({
      exercices: [
        clos("2022-06-30", 20e6, { ebit: 6e6 }),
        clos("2023-06-30", 21e6, { ebit: 6.2e6 }),
        clos("2024-12-31", 36e6, { ebit: 11e6 }),
      ],
      evenements: [],
      mouvements: [],
      organes: [],
      aujourdhui: "2025-09-01",
    }),
    c = { ...criteresDe(""), ebit_min: 10e6 };
  assert.deepEqual(
    [long.ca, long.mois, long.croissance, long.croissance3],
    [36e6, 18, null, null],
    "le chiffre déposé reste affiché tel quel",
  );
  const [d] = examiner({ ...long, metier: "logiciel" }, c, "2025-09-01").details;
  assert.equal(d.etat, "inconnu", "11 M€ en dix-huit mois ne font pas 10 M€ par an, mais les dix-huit mois ne sont pas sûrs");
  assert.match(d.valeur, /^11,0\sM€ sur 18 mois$/);
  assert.deepEqual(
    [5e6, 8e6].map((ebit_min) => examiner({ ...long, metier: "logiciel" }, { ...c, ebit_min }, "2025-09-01").details[0].etat),
    ["oui", "inconnu"],
  );
  assert.equal(examiner({ ...long, metier: "logiciel" }, { ...c, ebit_min: 12e6 }, "2025-09-01").details[0].etat, "non");
  assert.match(
    direCloche(JSON.parse(long.cloche).find((x) => x.code === "duree")),
    /^18 mois séparent l'exercice 2024 de la clôture d'avant : un exercice plus long, ou une année jamais déposée\. Ses montants/,
  );
  const ecartee = {
    statut: "ecartee",
    motif: "petite",
    ecartee: "2024-01-01",
    repere: { cle: "ebit", seuil: 9e6, cloture: "2022-06-30", valeur: 6e6 },
  };
  assert.equal(retour(ecartee, long, [], "2025-09-01"), null, "elle ne revient pas pour un exercice plus long");
  assert.equal(retour(ecartee, { ...long, cloture: "2025-09-30", mois: 9, ebit: 7.5e6 }, [], "2026-01-01"), null);
  const r = retour(ecartee, { ...long, cloture: "2025-09-30", mois: 9, ebit: 9.5e6 }, [], "2026-01-01");
  assert.equal(r.valeur, 9.5e6);
  assert.match(direRetour({ ...ecartee }, r).titre, /9,5\sM€ d'EBIT sur 9 mois/);
});

/* ---------- Une seule année de comptes de groupe ---------- */
{
  const ligne = (cloture, bilan, ca, ebit, rn) => ({ cloture, bilan, ca, ebe: ebit, ebit, rn }),
    seule = [
      ligne("2023-12-31", "C", 1.0e6, 1e5, 2e6),
      ligne("2024-12-31", "C", 1.1e6, 1e5, 2e6),
      ligne("2025-12-31", "C", 1.2e6, -4e5, 2e6),
    ];
  const voir = (exercices) => synthetiser({ exercices, evenements: [], mouvements: [], organes: [], aujourdhui: "2026-12-29" });
  test("un groupe qui n'a publié qu'une année : elle se montre à côté, les comptes de la société seule ne bougent pas", () => {
    const x = voir([...seule, ligne("2025-12-31", "K", 150.3e6, 11.6e6, 2.3e6)]),
      sans = voir(seule);
    assert.deepEqual([x.groupe_le, x.groupe_ca, x.groupe_ebit, x.groupe_rn], ["2025-12-31", 150.3e6, 11.6e6, 2.3e6]);
    for (const k of ["ca", "ebit", "rn", "croissance", "consolide", "cloture"]) assert.equal(x[k], sans[k], k);
    assert.equal(voir([...seule, ligne("2024-12-31", "K", 56e6, 19e6, 15e6)]).groupe_ca, 56e6, "un an de retard reste utile");
  });
  test("le groupe se tait quand il est ancien, pareil que la société, ou déjà montré", () => {
    for (const k of [
      ligne("2016-12-31", "K", 40e6, 2e6, 1e6),
      ligne("2025-12-31", "K", 1.3e6, 1e5, 1e6),
      ligne("2025-12-31", "K", 0, 1e6, 1e6),
    ])
      assert.equal(voir([...seule, k]).groupe_le, null);
    const x = voir([...seule, ligne("2024-12-31", "K", 140e6, 11e6, 2e6), ligne("2025-12-31", "K", 150e6, 11e6, 2e6)]);
    assert.deepEqual([x.groupe_le, x.consolide, x.ca], [null, 1, 150e6]);
  });
  test("aucun compte propre lisible : le groupe se montre quand même", () =>
    assert.equal(voir([ligne("2025-12-31", "C", 0, 0, 1e6), ligne("2025-12-31", "K", 43e6, -2e5, 2.6e6)]).groupe_ca, 43e6));
}
