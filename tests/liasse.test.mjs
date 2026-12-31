// Le bilan ligne par ligne : des chiffres vérifiables, et rien quand une somme ne tombe pas juste.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { deballer, detteDiverse, emballer, jugerUnite, lireLiasse, tableauDetaille, unitesDe } from "../src/liasse.mjs";
import { capitauxDe, serieComplete } from "../src/serie.mjs";

const reelles = new Map(
  JSON.parse(fs.readFileSync(new URL("fixtures/liasses.json", import.meta.url), "utf8")).societes.map((s) => [s.nom, s]),
);
const serie = (nom) => serieComplete(structuredClone(reelles.get(nom))),
  le = (nom, cloture) => serie(nom).find((e) => e.cloture === cloture);

test("CA confidentiel : la trésorerie et le résultat net se lisent quand même", () => {
  const { FL, FJ, FK, FR, FW, FY, GF, GG, ...lignes } = bilan(),
    [e] = serieComplete({
      exercices: [{ cloture: "2022-12-31", bilan: "C", ca: 0, ebe: 0, ebit: 0, rn: 80 }],
      liasses: [{ cloture: "2022-12-31", bilan: "C", confidentialite: "Partiellement confidentiel", lignes }],
    });
  assert.deepEqual([e.ca, e.rn, e.detail.tresorerie], [null, 80, 600]);
});
test("comptes simplifiés : les dettes oui, la trésorerie non, et c'est dit", () => {
  const d = lireLiasse(
    {
      "110-112": 1000,
      120: 100,
      136: 80,
      142: 600,
      156: 150,
      166: 50,
      172: 200,
      176: 400,
      180: 1000,
      218: 2000,
      232: 2000,
      264: 1700,
      270: 300,
      310: 80,
    },
    "S",
  );
  assert.deepEqual([d.tresorerie, d.nette, d.dettes, d.propres, d.ebit], [null, null, 150, 600, 300]);
});
test("de l'argent sorti vers les actionnaires : ce que le résultat n'explique pas dans les fonds propres", () => {
  const f = Object.fromEntries(serie("D.I.M.O Software").map((e) => [e.cloture.slice(0, 4), e.detail.flux]));
  assert.equal(f[2021], null, "rien avant : rien à comparer");
  assert.equal(f[2023], -45_621_845);
  assert.equal(f[2025], -12_463_174);
});
test("le facturé : le CA plus la hausse des abonnements déjà payés, et rien sans abonnements", () => {
  const deux = (fin, EB) =>
    serieComplete({
      liasses: [
        { cloture: "2023-12-31", bilan: "C", lignes: bilan({ EB: 100, DX: 150 }) },
        { cloture: fin, bilan: "C", lignes: bilan({ EB, DX: 250 - EB }) },
      ],
    }).at(-1).detail.facture;
  assert.equal(deux("2024-12-31", 200), 2100);
  assert.equal(deux("2024-12-31", 20), null, "trop peu d'abonnements pour en parler");
  assert.equal(deux("2025-12-31", 200), null, "une année manque entre les deux");
});
test("un résultat noté zéro alors qu'il est déposé est repris du bilan", () => {
  assert.equal(reelles.get("Eliis").exercices.find((e) => e.cloture === "2024-06-30").rn, 0);
  assert.equal(le("Eliis", "2024-06-30").rn, 3_761_280);
});

/* Euros ou milliers : le capital du bilan, comparé à celui des annonces légales. */
test("déposés en milliers d'euros : le capital publié le prouve, tout est remis en euros", () => {
  const e = le("Sportfive EMEA", "2017-12-31");
  assert.equal(e.ca, 148_803_000);
  assert.equal(e.rn, 9_233_000);
  assert.equal(e.detail.nette, 3_020_000);
  assert.ok(e.corrige);
});
test("bilan en milliers et compte de résultat en euros, dans le même dépôt : chacun son unité", () => {
  const e = le("IT Link France", "2023-12-31");
  assert.equal(e.ca, 62_768_000);
  assert.ok(!e.corrige);
  assert.deepEqual(e.detail.unites, { bilan: 1000, resultat: 1 });
  assert.equal(e.detail.dettes, 1_103_000);
  assert.equal(e.detail.propres, 18_924_000);
});
test("une année en milliers, la suivante en euros : la même société, la même échelle", () => {
  const [a, z] = serie("Criteo Technology");
  assert.equal(a.detail.unites.bilan, 1000);
  assert.equal(z.detail.unites.bilan, 1);
  assert.equal(a.detail.nette, -104_306_000);
  assert.equal(z.detail.nette, -157_819_000);
});
test("un bilan en euros où le capital et la prime sont seuls en milliers : rien n'est multiplié par mille", () => {
  const lire = (lignes) =>
      serieComplete({
        exercices: [{ cloture: "2024-12-31", bilan: "C", ca: lignes.FL, ebit: lignes.GG, rn: lignes.HN }],
        liasses: [{ cloture: "2024-12-31", bilan: "C", lignes }],
        capitaux: [{ date: "2020-01-01", capital: 100_000 }],
      })[0],
    fonds = { DB: 100, DG: 320 };
  const e = lire({ ...Object.fromEntries(Object.entries(bilan(fonds)).map(([k, v]) => [k, v * 1000])), DA: 100, DB: 100 });
  assert.deepEqual([e.ca, e.ebit, e.rn, e.detail.total, e.corrige], [2e6, 3e5, 80_000, 1e6, undefined]);
  assert.deepEqual(
    e.detail.controles.filter((c) => !c.ok).map((c) => c.cle),
    ["propres", "capital"],
    "les deux cases fausses restent signalées",
  );
  const m = lire(bilan(fonds));
  assert.deepEqual([m.ca, m.rn, m.detail.total, m.corrige], [2e6, 80_000, 1e6, true], "tout en milliers : tout est multiplié");
});
test("bilan arrondi au millier, compte de résultat en euros : l'arrondi du bilan n'est pas une faute", () => {
  const faux = (plus) =>
    lireLiasse(bilan({ CJ: 902, HN: 80_432, FL: 2_000_000, FR: 2_000_000, GF: 1_699_900, GG: 300_100, ...plus }), "C", {
      bilan: 1000,
      resultat: 1,
    })
      .controles.filter((c) => !c.ok)
      .map((c) => c.cle);
  assert.deepEqual(faux(), []);
  assert.deepEqual(faux({ CJ: 910, HN: 95_000 }), ["circulant", "net"], "un vrai écart se voit toujours");
});
test("sans capital publié, ou quand il ne colle pas, aucune unité n'est inventée", () => {
  const l = { bilan: "C", cloture: "2024-12-31", lignes: { DA: 50, FR: 900, EE: 1000 } };
  assert.deepEqual(jugerUnite(l, []), { ub: 1, ur: 1, sure: false, capital: null });
  assert.equal(jugerUnite(l, [{ date: "2020-01-01", capital: 73_000 }]).ub, 1);
  assert.equal(jugerUnite(l, [{ date: "2020-01-01", capital: 73_000 }]).capital.ok, false);
  assert.equal(jugerUnite(l, [{ date: "2020-01-01", capital: 50_000 }]).ub, 1000);
  assert.equal(jugerUnite(l, [{ date: "2025-01-15", capital: 50_000 }]).ub, 1, "un capital publié après la clôture ne juge pas seul");
  assert.equal(
    jugerUnite(l, [
      { date: "2020-01-01", capital: 40 },
      { date: "2025-01-15", capital: 50 },
    ]).capital.ok,
    true,
    "décidé avant la clôture, publié après",
  );
  assert.equal(
    jugerUnite({ ...l, lignes: { DA: 3, FR: 900, EE: 1000 } }, [{ date: "2020-01-01", capital: 3_000 }]).ub,
    1,
    "trop petit pour décider",
  );
});

/* Une somme fausse ne donne pas de chiffre. */
const bilan = (plus = {}) => ({
  BX: 300,
  CF: 500,
  CD: 100,
  CJ: 900,
  "CO-1A": 1000,
  DA: 100,
  DL: 600,
  DU: 150,
  DX: 250,
  EC: 400,
  EE: 1000,
  DI: 80,
  DG: 420,
  HN: 80,
  FL: 2000,
  FJ: 1500,
  FK: 500,
  FR: 2000,
  FW: 1200,
  FY: 500,
  GF: 1700,
  GG: 300,
  ...plus,
});
test("tout tombe juste : trésorerie, dettes, net", () => {
  const d = lireLiasse(bilan(), "C");
  assert.deepEqual([d.tresorerie, d.dettes, d.nette, d.propres, d.ebit, d.ebe, d.export], [600, 150, 450, 600, 300, 300, 0.25]);
  assert.ok(d.controles.every((c) => c.ok));
});
test("une dette de banque et un prêt du groupe ne se confondent pas", () => {
  const banque = lireLiasse(bilan(), "C"),
    groupe = lireLiasse(bilan({ DU: 10, DV: 140, CU: 400 }), "C"),
    melange = lireLiasse(bilan({ DS: 20, DT: 30, DU: 60, DV: 40 }), "C");
  assert.deepEqual(
    [banque, groupe, melange].map((d) => [d.dettes, d.banques, d.obligations, d.divers, detteDiverse(d)]),
    [
      [150, 150, 0, 0, false],
      [150, 10, 0, 140, true],
      [150, 60, 50, 40, false],
    ],
  );
  assert.equal(groupe.titres, 400);
  assert.deepEqual(
    [lireLiasse(bilan({ EC: 900 }), "C")].map((d) => [d.dettes, d.banques, d.divers]),
    [[null, null, null]],
    "si les dettes ne tombent pas juste, leur détail est tu aussi",
  );
  assert.equal(detteDiverse(null), false);
  assert.equal(detteDiverse(lireLiasse(bilan({ DU: 0 }), "C")), false);
  const g = lireLiasse(bilan({ DU: 10, DV: 140, EI: 900, BB: 30, BF: 5, "BZ-CA": 70 }), "C");
  assert.deepEqual(
    [g.participatifs, g.prets, g.creances],
    [140, 35, 70],
    "la part participative ne dépasse jamais la case qui la contient",
  );
  assert.equal(lireLiasse(bilan({ BX: 200, BZ: 100, CA: 0 }), "C").creances, 100);
});
test("ce que la société compte déjà comme perdu ne gonfle ni la trésorerie, ni les prêts, ni les titres", () => {
  const de = (plus) => {
    const d = lireLiasse(bilan({ BB: 30, BF: 5, CU: 400, ...plus }), "C");
    return [d.tresorerie, d.nette, d.prets, d.titres, d.titres_nets];
  };
  assert.deepEqual(de(), [600, 450, 35, 400, 400]);
  assert.deepEqual(
    de({ CE: 40, "CD-CE": 60, BC: 20, "BB-BC": 10, CV: 390, "CU-CV": 10 }),
    [560, 410, 15, 400, 10],
    "le prix payé reste, pour dater un achat",
  );
  assert.deepEqual(de({ CE: 100, BG: 5, CV: 400 }), [500, 350, 30, 400, 0], "tout est perdu : le fichier ne donne pas de case nette");
  assert.equal(de({ CE: -40, "CD-CE": 60 })[0], 560, "une perte parfois écrite avec un signe moins : la case nette tranche");
});
test("l'actif circulant ne donne pas son total : pas de trésorerie, et l'écart est dit", () => {
  const d = lireLiasse(bilan({ BX: 900 }), "C");
  assert.equal(d.tresorerie, null);
  assert.equal(d.nette, null);
  assert.equal(d.dettes, 150);
  assert.equal(d.controles.find((c) => c.cle === "circulant").ecart, 600);
});
test("l'actif n'égale pas le passif : aucun chiffre du bilan n'est montré", () => {
  const d = lireLiasse(bilan({ "CO-1A": 1400 }), "C");
  assert.equal(d.solide, false);
  assert.deepEqual([d.tresorerie, d.dettes, d.propres, d.total, d.avance], [null, null, null, null, null]);
});
test("les lignes des fonds propres ne donnent pas leur total : le capital et les primes sont tus, pas le reste", () => {
  const d = lireLiasse(bilan({ DG: 100 }), "C"),
    c = d.controles.find((x) => x.cle === "propres");
  assert.deepEqual([c.ok, d.apports, d.propres, d.nette], [false, null, 600, 450]);
  assert.equal(lireLiasse(bilan(), "C").apports, 100);
});
test("produits moins charges ne donnent pas l'EBIT : l'EBIT est tu", () => assert.equal(lireLiasse(bilan({ GG: 900 }), "C").ebit, null));
test("deux résultats nets différents : aucun des deux", () => assert.equal(lireLiasse(bilan({ DI: 900 }), "C").rn, null));
test("un montant coupé par le fichier public est inconnu, jamais 2,1 milliards", () => {
  const l = bilan({ CF: 2_147_483_647 }),
    d = lireLiasse(l, "C");
  assert.equal(d.tresorerie, null);
  assert.ok(d.coupe);
  const T = tableauDetaille([{ cloture: "2024-12-31", bilan: "C", lignes: l }]);
  assert.equal(
    T.parties.flatMap(([, p]) => p).find((p) => p.code === "CF"),
    undefined,
  );
});
test("arrondi au millier : quelques milliers d'écart ne sont pas une faute", () => {
  const l = Object.fromEntries(Object.entries(bilan()).map(([k, v]) => [k, v * 1000]));
  assert.ok(lireLiasse({ ...l, CJ: 902_000 }, "C").controles.find((c) => c.cle === "circulant").ok);
  assert.ok(!lireLiasse({ ...l, CJ: 902_001 }, "C").controles.find((c) => c.cle === "circulant").ok);
});

test("un exercice absent du fichier des chiffres clés est repris du bilan, s'il s'équilibre", () => {
  const l = [
      { cloture: "2024-12-31", bilan: "C", lignes: bilan() },
      { cloture: "2023-12-31", bilan: "C", lignes: bilan({ "CO-1A": 5000 }) },
    ],
    s = serieComplete({ liasses: l });
  assert.deepEqual(
    s.map((e) => [e.cloture, e.ca, e.ebit, e.rn, e.du_bilan]),
    [["2024-12-31", 2000, 300, 80, true]],
  );
});
test("le bilan d'une autre société, ou d'un autre périmètre, n'est jamais collé à un exercice", () => {
  const [e] = serieComplete({
    exercices: [{ cloture: "2024-12-31", bilan: "C", ca: 7e6, ebit: 1e6, rn: 1e6 }],
    liasses: [{ cloture: "2024-12-31", bilan: "C", lignes: bilan() }],
  });
  assert.equal(e.ca, 7e6);
  assert.equal(e.detail, null);
});
test("le détail exporté reprend les cases, remises en euros", () => {
  const s = serie("Sportfive EMEA"),
    T = tableauDetaille(reelles.get("Sportfive EMEA").liasses, unitesDe(s)),
    ca = T.parties[0][1].find((p) => p.code === "FL");
  assert.deepEqual(ca.valeurs, [148_803_000, 128_008_000]);
});
test("série du groupe : dans le détail, le bilan de la société seule garde son unité à lui", () => {
  const seule = (u) => Object.fromEntries(Object.entries(bilan()).map(([k, v]) => [k, (v * 1000) / u])),
    groupe = (u) => ({ DA: 100_000 / u, CON: 5e6 / u, EE: 5e6 / u, FL: 9e6 / u, FR: 9e6 / u, GF: 8e6 / u, GG: 1e6 / u });
  const total = (uSeule, uGroupe) => {
    const L = ["2023-12-31", "2024-12-31"].flatMap((cloture) =>
        [
          ["K", groupe(uGroupe)],
          ["C", seule(uSeule)],
        ].map(([bilan, lignes]) => ({ cloture, bilan, lignes })),
      ),
      s = serieComplete({
        exercices: L.map(({ cloture, bilan, lignes }) => ({ cloture, bilan, ca: lignes.FL, ebit: lignes.GG, rn: lignes.GG })),
        liasses: L,
        capitaux: [{ date: "2020-01-01", capital: 100_000 }],
      });
    assert.deepEqual(
      s.map((e) => [e.consolide, e.ca, e.detail.total]),
      [
        [true, 9e6, 5e6],
        [true, 9e6, 5e6],
      ],
    );
    return tableauDetaille(L, unitesDe(s))
      .parties.flatMap(([, p]) => p)
      .find((p) => p.code === "EE").valeurs;
  };
  assert.deepEqual([total(1, 1), total(1, 1000), total(1000, 1), total(1000, 1000)], Array(4).fill([1e6, 1e6]));
});
test("emballer puis déballer rend les mêmes lignes, sans les zéros", () =>
  assert.deepEqual(deballer(emballer({ FL: 12, HN: -3, CF: 0 })), { FL: 12, HN: -3 }));
test("capital des annonces : ni capital variable, ni annonce annulée", () => {
  const a = (date, faits, type = "annonce") => ({ date, type, faits });
  assert.deepEqual(
    capitauxDe([
      a("2024-02-01", { capital: 9 }),
      a("2020-01-01", { capital: 5 }),
      a("2021-01-01", { capital: 7, variable: true }),
      a("2022-01-01", { capital: 8 }, "annulation"),
      a("2023-01-01", {}),
    ]),
    [
      { date: "2020-01-01", capital: 5 },
      { date: "2024-02-01", capital: 9 },
    ],
  );
});
