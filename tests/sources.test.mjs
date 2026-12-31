// Les lecteurs des sources publiques, sur de petites réponses enregistrées. Rien ne part sur internet.
import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { baseEssai } from "./aide.mjs";
import { ouvrir } from "../src/base.mjs";
import {
  SOURCES,
  completer,
  lireBilans,
  lireEffectifs,
  lireGerants,
  lireGroupes,
  lireMarches,
  organesDe,
  recalculer,
} from "../src/moteur.mjs";
import { liassesDe } from "../src/serie.mjs";
import { gerants, lireCsv } from "../src/sources/amf.mjs";
import * as bilans from "../src/sources/bilans.mjs";
import { groupes } from "../src/sources/gleif.mjs";
import { snappy } from "../src/sources/parquet.mjs";
import { intitule, marches } from "../src/sources/marches.mjs";
import { lireTout } from "../src/sources/opendatasoft.mjs";
import { accentuer, versSociete } from "../src/sources/registre.mjs";
import { effectifDeclare } from "../src/sources/travail.mjs";

// Un faux réseau : chaque essai dit ce que répond chaque adresse. Les attentes entre deux tentatives sont supprimées.
const vraiFetch = globalThis.fetch,
  vraiMinuteur = globalThis.setTimeout;
let routes = [],
  appels = [];
globalThis.setTimeout = (f, _ms, ...a) => vraiMinuteur(f, 0, ...a);
globalThis.fetch = async (url, options = {}) => {
  appels.push(decodeURIComponent(String(url)));
  const r = routes.find(([motif]) => String(url).includes(motif));
  if (!r) throw new Error(`adresse imprévue : ${url}`);
  return r[1](new URL(url), options);
};
after(() => {
  globalThis.fetch = vraiFetch;
  globalThis.setTimeout = vraiMinuteur;
});
beforeEach(() => {
  routes = [];
  appels = [];
});
const json = (o) => () => Response.json(o),
  panne = (statut) => () => new Response("non", { status: statut });
const morceaux = (nom) => {
  const f = fs.readFileSync(new URL(`fixtures/${nom}`, import.meta.url));
  return (_, { headers }) => {
    const [, a, z] = /bytes=(\d*)-(\d+)/.exec(headers.Range),
      d = a === "" ? f.length - Number(z) : Number(a),
      fin = a === "" ? f.length - 1 : Number(z);
    return new Response(f.subarray(d, fin + 1), { status: 206, headers: { "content-range": `bytes ${d}-${fin}/${f.length}` } });
  };
};
const FICHIER = "https://static.data.gouv.fr/bilans.parquet",
  resource = { resource: { url: FICHIER, checksum: { value: "v1" }, last_modified: "2026-02-10T08:00:00", filesize: 5211 } };

function base(...sirens) {
  const b = ouvrir(":memory:");
  for (const s of sirens)
    b.faire(
      "INSERT INTO societe (siren, nom, recherche, metier, origine, ajout, finances) VALUES (?, ?, ?, 'edition', 'essai', '2026-01-01', NULL)",
      s,
      `Société ${s}`,
      s,
    );
  return b;
}

/* ---------- Le fichier des bilans, lu par morceaux ---------- */
for (const nom of ["bilans.parquet", "bilans-facultatif.parquet"])
  test(`${nom} : seules les lignes voulues, exactement`, async () => {
    routes = [[FICHIER, morceaux(nom)]];
    const B = await bilans.blocs(FICHIER);
    assert.equal(B.length, 3);
    assert.ok(B.every((b) => b.min <= b.max));
    const voulus = new Set(["300000007", "300000015"]),
      L = [];
    for (const bloc of B) L.push(...(await bilans.lireBloc(FICHIER, bloc, voulus)));
    const deux = L.filter((l) => l.siren === "300000007").map((l) => `${l.cloture} ${l.bilan}`);
    assert.deepEqual(
      deux,
      ["2022-12-31 C", "2023-12-31 C", "2024-12-31 C", "2024-12-31 K"],
      "une forme de comptes inconnue est laissée de côté",
    );
    assert.deepEqual(L.find((l) => l.cloture === "2023-12-31").lignes, { FL: 2_023_000_000, CF: 2023, DI: -2023, HN: -2023 });
    assert.deepEqual(L.find((l) => l.siren === "300000015").lignes, {});
    assert.equal(L.find((l) => l.siren === "300000015").confidentialite, "Partiellement confidentiel");
  });
test("un fichier qui n'est pas un Parquet, ou un morceau coupé, s'arrête avec un message", async () => {
  routes = [[FICHIER, () => new Response(Buffer.from("bonjour!"), { status: 206, headers: { "content-range": "bytes 0-7/8" } })]];
  await assert.rejects(bilans.blocs(FICHIER), /pas un fichier Parquet/);
  const bon = morceaux("bilans.parquet");
  routes = [[FICHIER, bon]];
  const [bloc] = await bilans.blocs(FICHIER);
  routes = [[FICHIER, async (u, o) => new Response((await (await bon(u, o)).arrayBuffer()).slice(5), { status: 206 })]];
  await assert.rejects(bilans.lireBloc(FICHIER, bloc, new Set(["300000007"])), /morceau incomplet/);
  routes = [[FICHIER, () => new Response("tout", { status: 200 })]];
  await assert.rejects(
    bilans.lireBloc(FICHIER, bloc, new Set(["300000007"])),
    /morceau incomplet/,
    "un serveur qui renvoie tout le fichier n'est pas accepté",
  );
});
// Une page « snappy » : sa taille une fois ouverte, puis des octets à recopier (littéral) et des retours en arrière (recul).
test("une page abîmée s'arrête avec un message : jamais un octet inventé, jamais une boucle sans fin", () => {
  const lire = (...o) => snappy(Buffer.from(o)).toString("latin1"),
    copier = (...o) => [(o.length - 1) << 2, ...o],
    A = 65,
    B = 66;
  assert.equal(lire(6, ...copier(A, B), 1, 2), "ABABAB");
  assert.equal(lire(0), "");
  for (const [quoi, o] of Object.entries({
    rien: [],
    "taille sans fin": [128, 128],
    "taille absurde": [255, 255, 255, 255, 255, 255, 127, 0, A],
    "littéral coupé": [10, 9 << 2, A, B],
    "littéral trop long": [1, ...copier(A, B)],
    "recul nul": [6, ...copier(A, B), 1, 0],
    "recul d'avant le début": [6, ...copier(A, B), 1, 3],
    "recul très loin": [6, ...copier(A, B), 1, 200],
    "copie trop longue": [3, ...copier(A, B), 1, 2],
    "recul coupé": [6, ...copier(A, B), 1],
    "recul de deux octets coupé": [6, ...copier(A, B), 14, 2],
    "recul de quatre octets coupé": [6, ...copier(A, B), 15, 2],
    "page trop courte": [6, ...copier(A, B)],
  }))
    assert.throws(() => lire(...o), /page abîmée/, quoi);
});
test("une adresse de fichier qui sort de data.gouv.fr est refusée", async () => {
  routes = [["api/2/datasets", json({ resource: { ...resource.resource, url: "https://ailleurs.example/x.parquet" } })]];
  await assert.rejects(bilans.fichier(), /introuvable/);
});

test("lecture des bilans : une fois par fichier, reprise où elle s'est arrêtée", async () => {
  const b = base("300000007", "300000015", "999999999");
  routes = [
    ["api/2/datasets", json(resource)],
    [FICHIER, morceaux("bilans.parquet")],
  ];
  assert.equal((await lireBilans(b, { minutes: 0 })).restants, 3, "sans temps, rien n'est lu et c'est dit");
  assert.equal(appels.length, 1);
  const r = await lireBilans(b, { minutes: 1 });
  assert.deepEqual(r.touchees.sort(), ["300000007", "300000015", "999999999"]);
  assert.equal(r.restants, 0);
  assert.deepEqual(r.erreurs, []);
  assert.equal(liassesDe(b, "300000007").length, 4);
  assert.equal(b.source("bilans").publie, "2026-02-10");
  assert.equal(b.source("bilans").societes, 2);
  assert.equal(b.source("bilans").detail.restants, 0);
  appels = [];
  await lireBilans(b, { minutes: 1 });
  assert.equal(appels.length, 1, "même fichier : on ne relit rien");
  routes[0] = ["api/2/datasets", json({ resource: { ...resource.resource, checksum: { value: "v2" } } })];
  assert.equal((await lireBilans(b, { minutes: 1 })).touchees.length, 3, "nouveau fichier : tout est relu");
  assert.equal(liassesDe(b, "300000007").length, 4);
  // le compte des bilans justes suit les contrôles : un contrôle de plus, ou la nuit, et il se refait
  const compte = b.source("bilans").detail,
    fausser = (plus) => b.faire("UPDATE source SET detail = ? WHERE cle = 'bilans'", JSON.stringify({ ...compte, justes: 999, ...plus })),
    justes = () => b.source("bilans").detail.justes;
  assert.ok(compte.bilans > 0 && compte.justes <= compte.bilans);
  fausser({});
  await lireBilans(b, { minutes: 1 });
  assert.equal(justes(), 999, "rien n'a changé : le compte est gardé");
  fausser({ controles: "equilibre" });
  await lireBilans(b, { minutes: 1 });
  assert.equal(justes(), compte.justes);
  fausser({});
  await lireBilans(b, { minutes: 1, recompter: true });
  assert.equal(justes(), compte.justes);
  fausser({});
  await lireBilans(b, { sirens: ["300000007"], minutes: 1 });
  assert.deepEqual(b.source("bilans").detail, { ...compte, justes: 999 }, "l'ajout d'une société ne refait pas tout le compte");
});
test("un bloc illisible : les autres sociétés sont lues, celle-là attend la nuit suivante", async () => {
  const b = base("100000000", "300000007"),
    bon = morceaux("bilans.parquet");
  routes = [
    ["api/2/datasets", json(resource)],
    [FICHIER, bon],
  ];
  const [premier] = await bilans.blocs(FICHIER);
  assert.ok(premier.max < "300000007");
  routes[1] = [
    FICHIER,
    (u, o) =>
      Number(/bytes=(\d+)-/.exec(o.headers.Range)?.[1]) < premier.colonnes["liasse.key_value.value"].debut + 1 &&
      !/bytes=-/.test(o.headers.Range)
        ? panne(503)()
        : bon(u, o),
  ];
  const r = await lireBilans(b, { minutes: 1 });
  assert.deepEqual(r.touchees, ["300000007"]);
  assert.equal(r.restants, 1);
  assert.match(r.erreurs[0], /503/);
  assert.match(b.source("bilans").erreur, /503/);
  assert.equal(b.source("bilans").lu, null, "pas notée comme lue");
  routes[1] = [FICHIER, bon];
  const z = await lireBilans(b, { minutes: 1 });
  assert.deepEqual(z.touchees, ["100000000"]);
  assert.equal(b.source("bilans").erreur, null);
});

/* ---------- Le registre mondial ---------- */
const lei = (id, siren, plus = {}) => ({
  type: "lei-records",
  id,
  attributes: {
    entity: {
      legalName: { name: plus.nom || `SOCIETE ${id}` },
      legalAddress: { country: plus.pays || "FR" },
      registeredAs: siren,
      category: plus.categorie || "GENERAL",
    },
    registration: { status: plus.statut || "ISSUED", lastUpdateDate: plus.maj || "2026-03-01T00:00:00Z" },
  },
  relationships: plus.liens || {},
});
const vers = (type, id) => ({ data: { type, id } });
test("maison mère : nommée, étrangère, personne physique ou inconnue", async () => {
  const fiches = [
    lei("A", "111111111", { liens: { "direct-parent": vers("lei-records", "M"), "ultimate-parent": vers("lei-records", "T") } }),
    lei("B", "222222222", { liens: { "direct-parent": vers("reporting-exceptions", "x1") } }),
    lei("C", "333333333", { liens: { "direct-parent": vers("lei-records", "P") } }),
    lei("V", "444444444", { statut: "RETIRED", maj: "2026-09-01T00:00:00Z" }),
    lei("W", "444444444", { statut: "LAPSED", maj: "2024-01-01T00:00:00Z" }),
    lei("Z", "999999999"),
  ];
  const inclus = [
    { type: "lei-records", id: "M" },
    { type: "lei-records", id: "T" },
    { type: "lei-records", id: "P" },
    { type: "reporting-exceptions", id: "x1", attributes: { reason: "NATURAL_PERSONS" } },
  ];
  routes = [
    [
      "filter%5Blei%5D",
      json({
        data: [
          lei("M", "555555555", { nom: "MERE HOLDING" }),
          lei("T", "HRB 1", { nom: "Dach GmbH", pays: "DE" }),
          lei("P", "777777777", { nom: "Jean Dupont", categorie: "SOLE_PROPRIETOR" }),
        ],
      }),
    ],
    ["registeredAs", json({ data: fiches, included: inclus, meta: { goldenCopy: { publishDate: "2026-12-25T08:00:00Z" } } })],
  ];
  const { publie, lignes } = await groupes(["111111111", "222222222", "333333333", "444444444"]),
    de = (s) => lignes.find((l) => l.siren === s);
  assert.equal(publie, "2026-12-25");
  assert.equal(lignes.length, 4, "une société non demandée n'entre pas");
  assert.deepEqual(de("111111111").directe, { nom: "Mere Holding", pays: "FR", siren: "555555555", lei: "M" });
  assert.equal(de("111111111").ultime.siren, null, "un numéro allemand n'est pas un SIREN");
  assert.equal(de("111111111").ultime.pays, "DE");
  assert.deepEqual(de("222222222").directe, { raison: "NATURAL_PERSONS" });
  assert.deepEqual(
    de("333333333").directe,
    { raison: "NATURAL_PERSONS" },
    "un entrepreneur individuel porte le nom de quelqu'un : il n'est jamais écrit",
  );
  assert.equal(de("444444444").lei, "W", "un numéro retiré ne remplace pas celui qui reste");
  assert.equal(de("444444444").a_jour, 0);
  assert.ok(!JSON.stringify(lignes).includes("Dupont"));
});
test("une source qui oublie soudain tout ne vide pas la base", async () => {
  const S = Array.from({ length: 50 }, (_, i) => String(100000000 + i)),
    b = base(...S);
  for (const s of S) b.faire("INSERT INTO groupe VALUES (?, 'L', 1, NULL, NULL, NULL)", s);
  routes = [["gleif.org", json({ data: [] })]];
  await assert.rejects(lireGroupes(b), /incomplète/);
  assert.equal(b.valeur("SELECT count(*) FROM groupe"), 50);
  for (const s of S) b.faire("INSERT INTO marche VALUES (?, ?, '2025-01-01', NULL, '12345678901234', 'x', 1, 1, 0, 0)", `m${s}`, s);
  routes = [
    ["/records", json({ total_count: 0, results: [] })],
    ["decp", json({ metas: { default: { data_processed: "2026-12-14T16:16:31+00:00" } } })],
  ];
  assert.match((await lireMarches(b))[0], /incomplète/);
  assert.equal(b.valeur("SELECT count(*) FROM marche"), 50);
  assert.equal(b.source("marches").detail.version, null, "elle sera relue la nuit suivante");
});

test("un effectif que la source ne rend plus reste, avec son année ; un nouveau le remplace", async () => {
  const b = baseEssai(1),
    vraie = SOURCES.travail,
    lu = () => ({ ...b.tous("SELECT annee, min, max FROM effectif_declare")[0] });
  b.faire("UPDATE societe SET declare_index = 1");
  let rendu = { annee: "2025", min: 50, max: 250 };
  SOURCES.travail = { effectifDeclare: async () => rendu };
  await lireEffectifs(b);
  rendu = null;
  await lireEffectifs(b);
  assert.deepEqual(lu(), { annee: "2025", min: 50, max: 250 });
  rendu = { annee: "2026", min: 251, max: 999 };
  await lireEffectifs(b);
  assert.deepEqual(lu(), rendu);
  SOURCES.travail = vraie;
});
test("un fichier des bilans amputé n'efface aucun bilan, et la nuit le dit", async () => {
  const S = Array.from({ length: 50 }, (_, i) => String(100000000 + i)),
    b = base(...S),
    vrai = SOURCES.bilans,
    ligne = (siren, an, FL = 1000) => ({ siren, cloture: `${an}-12-31`, bilan: "C", confidentialite: "Public", lignes: { FL } }),
    bloc = { min: S[0], max: S.at(-1) };
  let version = "v1",
    lignes = S.flatMap((s) => [2022, 2023, 2024].map((an) => ligne(s, an)));
  SOURCES.bilans = {
    fichier: async () => ({ version, publie: "2027-02-10", url: "x" }),
    blocs: async () => (lignes ? [bloc] : []),
    lireBloc: async (_, __, voulus) => lignes.filter((l) => voulus.has(l.siren)),
  };
  const lire = async (v, l) => {
      version = v;
      lignes = l;
      return lireBilans(b, { minutes: 1 });
    },
    combien = () => b.valeur("SELECT count(*) FROM liasse");
  try {
    assert.deepEqual((await lire("v1", lignes)).erreurs, []);
    assert.equal(combien(), 150);
    const vide = await lire("v2", null);
    assert.equal(combien(), 150, "aucune des sociétés n'est dans le fichier");
    assert.match(vide.erreurs[0], /incomplet/);
    assert.match(b.source("bilans").erreur, /incomplet/);
    const court = await lire(
      "v3",
      S.map((s) => ligne(s, 2025)),
    );
    assert.equal(combien(), 200, "une seule année par société : elle s'ajoute aux anciennes");
    assert.match(court.erreurs[0], /incomplet/);
    const bon = await lire(
      "v4",
      S.flatMap((s) => [2023, 2024, 2025].map((an) => ligne(s, an, 2000))),
    );
    assert.deepEqual(bon.erreurs, []);
    assert.equal(combien(), 150, "un fichier entier remplace, comme avant");
    assert.equal(liassesDe(b, S[7])[0].lignes.FL, 2000);
  } finally {
    SOURCES.bilans = vrai;
  }
});

/* ---------- Les marchés publics ---------- */
const marche = (plus = {}) => ({
  id: "M1",
  objet: "Maintenance du logiciel de paie",
  datenotification: "2026-02-01",
  datepublicationdonnees: "2026-02-10",
  montant: 90_000,
  dureemois: 48,
  acheteur_id: "21750001600019",
  titulaire_id_1: "11111111100012",
  titulaire_typeidentifiant_1: "SIRET",
  ...plus,
});
test("marchés publics : doublons réunis, colonnes vides comprises, noms de personnes effacés", async () => {
  const L = [
    marche(),
    marche({ datepublicationdonnees: "2026-03-10", montant: 95_000 }),
    marche({ id: "M2", titulaire_id_2: "22222222200015", titulaire_typeidentifiant_2: "SIRET", montant: 0, dureemois: 9999 }),
    marche({ id: "M3", objet: "Formation assurée par Madame Durand" }),
    marche({ id: "M4", titulaire_typeidentifiant_1: "TVA" }),
    marche({ id: "M5", acheteur_id: "CDL" }),
    marche({ id: "M6", datenotification: "CDL" }),
    marche({ id: "M7", titulaire_id_1: "99999999900011" }),
  ];
  routes = [["/records", json({ total_count: L.length, results: L })]];
  const R = await marches(["111111111", "222222222"]),
    de = (n) => R.filter((m) => m.cle.endsWith(`/${n}`));
  assert.deepEqual(R.map((m) => m.cle.split("/")[2]).sort(), ["M1", "M2", "M2", "M3"]);
  assert.equal(de("M1")[0].montant, 95_000, "la dernière publication gagne");
  assert.ok(de("M2").every((m) => m.a_plusieurs === 1 && m.montant === null && m.mois === null));
  assert.equal(de("M3")[0].objet, "");
  assert.match(appels[0], /startswith\(titulaire_id_3,"222222222"\)/);
});
test("marchés publics : un objet qui cite quelqu'un se tait, un logiciel ou un lycée au même prénom reste", async () => {
  const O = [
      "MALT- Camille Durandel (pilotage du projet)",
      "Conférence de Paul Durandel, journaliste",
      "Plateforme C.Durandel",
      "MAINTENANCE DU LOGICIEL MARCO",
      "Travaux au lycée Paul Durandel",
      "Logiciel SEDIT RH",
    ],
    L = O.map((objet, i) => marche({ id: `P${i}`, objet }));
  routes = [["/records", json({ total_count: L.length, results: L })]];
  assert.deepEqual(
    (await marches(["111111111"])).map((m) => m.objet),
    ["", "", "", ...O.slice(3)],
  );
});
test("marchés publics : l'objet se lit, sans les traces des logiciels", () => {
  for (const [avant, apres] of [
    ["Renouvellement du contrat <br />", "Renouvellement du contrat"],
    ["ACQUISITION D&#8217;UN SYSTEME &amp; SUIVI", "ACQUISITION D’UN SYSTEME & SUIVI"],
    ["INX Banc spécialisé\\nEquipement scientifique\\r\\n", "Banc spécialisé Equipement scientifique"],
    ["Lot 1 - Service d¿alerte presse écrite@R2C5001", "Lot 1 - Service d’alerte presse écrite"],
    ["Maintenance <b>logicielle</b> , support", "Maintenance logicielle, support"],
    ["Prix < 40 000 € et délai > 3 mois", "Prix < 40 000 € et délai > 3 mois"],
    ["Certificats RGS** et R&D", "Certificats RGS** et R&D"],
    ["SystÃšme d'Information OpÃ©rationnel, 5Â° lot", "Système d'Information Opérationnel, 5° lot"],
    ["contrÃ’le", "contr?le"],
    ["\u200bmise en \u009cuvre \u0096 usage de l\u0092outil", "mise en œuvre – usage de l’outil"],
    ["rï¿¿actifs", "r?actifs"],
    ["Mise en ?uvre d?une solution, jusqu?à 9 postes", "Mise en œuvre d’une solution, jusqu’à 9 postes"],
    ["MISE EN ?UVRE", "MISE EN ŒUVRE"],
    ["SAP?Business Objects : pour quoi faire ? Rien", "SAP?Business Objects : pour quoi faire ? Rien"],
    ["Âge et Ã l'école", "Âge et Ã l'école"],
  ])
    assert.equal(intitule(avant), apres);
});
test("marchés publics : une page manquante est une erreur, jamais une liste raccourcie", async () => {
  routes = [["/records", json({ total_count: 300, results: [] })]];
  await assert.rejects(marches(["111111111"]), /0 marchés reçus sur 300/);
});

/* ---------- Annonces légales et comptes déposés : quand l'export du portail tombe en panne ---------- */
test("l'export en panne : on lit par pages, sans rien perdre, et on ne le redemande pas tout de suite", async () => {
  const P = "https://essai-un.opendatasoft.com/api",
    L = Array.from({ length: 230 }, (_, i) => ({ id: i })),
    page = (u) => {
      const o = Number(u.searchParams.get("offset"));
      return Response.json({ total_count: L.length, results: L.slice(o, o + 100) });
    };
  routes = [
    ["/exports/json", panne(503)],
    ["/records", page],
  ];
  assert.deepEqual(await lireTout(P, { select: "id", where: "x", ordre: "id" }), L);
  assert.deepEqual(
    appels.map((a) => (a.includes("exports") ? "export" : /offset=(\d+)/.exec(a)[1])),
    ["export", "0", "100", "200"],
  );
  appels = [];
  await lireTout(P, { select: "id", where: "x", ordre: "id" });
  assert.ok(!appels.some((a) => a.includes("exports")), "pendant une demi-heure, directement par pages");
  appels = [];
  routes = [["/exports/json", json(L)]];
  assert.equal(
    (await lireTout("https://essai-deux.opendatasoft.com/api", { select: "id", where: "x", ordre: "id" })).length,
    230,
    "l'autre portail n'est pas en panne",
  );
  assert.equal(appels.length, 1);
});
test("une page qui manque, ou trop de résultats : une erreur, jamais une liste raccourcie", async () => {
  routes = [
    ["/exports/json", panne(503)],
    [
      "/records",
      (u) =>
        Response.json({
          total_count: 230,
          results: Number(u.searchParams.get("offset")) ? [] : Array.from({ length: 100 }, (_, i) => ({ id: i })),
        }),
    ],
  ];
  await assert.rejects(
    lireTout("https://essai-trois.opendatasoft.com/api", { select: "id", where: "x", ordre: "id" }),
    /100 résultats reçus sur 230/,
  );
  routes = [
    ["/exports/json", panne(503)],
    ["/records", () => Response.json({ total_count: 50_000, results: Array.from({ length: 100 }, (_, i) => ({ id: i })) })],
  ];
  await assert.rejects(lireTout("https://essai-quatre.opendatasoft.com/api", { select: "id", where: "x", ordre: "id" }), /plus de 10000/);
});

/* ---------- L'effectif déclaré, et le registre national ---------- */
test("index Egapro : la dernière année, jamais le chiffre d'un groupe", async () => {
  const x = (plus = {}) => ({
    data: [
      { entreprise: { siren: "999999999" }, notes: { 2024: 90 } },
      { entreprise: { siren: "111111111", effectif: { tranche: "50:250" }, ...plus }, notes: { 2023: 80, 2025: null, 2024: 88 } },
    ],
  });
  routes = [["egapro", json(x())]];
  assert.deepEqual(await effectifDeclare("111111111"), { annee: "2025", min: 50, max: 250 });
  assert.equal(await effectifDeclare("222222222"), null);
  routes = [["egapro", json(x({ ues: { nom: "UES" } }))]];
  assert.equal(await effectifDeclare("111111111"), null);
  routes = [["egapro", json(x({ effectif: { tranche: "inconnue" } }))]];
  assert.equal(await effectifDeclare("111111111"), null);
});
test("registre : des sociétés, jamais des personnes", () => {
  const { societe, organes } = versSociete({
    siren: "111111111",
    nom_complet: "ESSAI LOGICIEL (ESSAI)",
    activite_principale: "58.29C",
    nature_juridique: "5710",
    tranche_effectif_salarie: "21",
    annee_tranche_effectif_salarie: "2023",
    siege: { libelle_commune: "GRENOBLE" },
    complements: { liste_idcc: ["1486", "9999", "abc", 44], egapro_renseignee: true },
    dirigeants: [
      { type_dirigeant: "personne physique", nom: "DURAND", prenoms: "ALICE", qualite: "Président de SAS" },
      { type_dirigeant: "personne morale", denomination: "ESSAI HOLDING", siren: "222222222", qualite: "Président de SAS" },
      { type_dirigeant: "personne morale", denomination: "ISAI EXPANSION III", siren: "", qualite: "Membre du conseil de surveillance" },
    ],
  });
  assert.deepEqual(
    [societe.effectif, societe.effectif_annee, societe.conventions, societe.declare_index],
    ["21", "2023", '["1486","0044"]', 1],
  );
  assert.ok(!JSON.stringify([societe, organes]).toLowerCase().includes("durand"));
  assert.deepEqual(
    organes.map((o) => [o.role, o.siren_organe]),
    [
      ["president", "222222222"],
      ["conseil", null],
    ],
  );
});
test("registre : une société au nom de quelqu'un garde son numéro, pas ce nom", () => {
  const d = (denomination, siren, qualite = "Commissaire aux comptes titulaire") => ({
      type_dirigeant: "personne morale",
      denomination,
      siren,
      qualite,
    }),
    lire = (...dirigeants) =>
      versSociete({ siren: "111111111", nom_complet: "ESSAI LOGICIEL", dirigeants }).organes.map((o) => [o.nom, o.siren_organe, o.role]);
  assert.deepEqual(
    lire(
      d("CABINET CAMILLE DURANDEL", "222222222"),
      d("CAMILLE DURANDEL & ASSOCIES", "333333333"),
      d("EURL DE COMMISSAIRES AUX COMPTES CAMILLE DURANDEL", "666666666"),
      d("CABINET CAMILLE DURANDEL SOCIETE D'EXPERTISE COMPTABLE", "777777777"),
      d("CAMILLE DURANDEL", "444444444", "Directeur Général"),
      d("SARL CAMILLE DURANDEL", "555555555", "Président de SAS"),
    ),
    [
      ["Société 222222222", "222222222", "commissaire"],
      ["Société 333333333", "333333333", "commissaire"],
      ["Société 666666666", "666666666", "commissaire"],
      ["Société 777777777", "777777777", "commissaire"],
      ["Société 444444444", "444444444", "direction"],
      ["Société 555555555", "555555555", "president"],
    ],
  );
  assert.deepEqual(
    lire(d("CAMILLE PAUL DURANDEL MARTINET", ""), d("DE LA TOURNELLE CAMILLE", ""), d("CABINET CAMILLE DURANDEL", "")),
    [],
    "sans numéro, rien ne reste",
  );
  assert.deepEqual(
    lire(d("DURANDEL CONSEIL", "222222222"), d("EVA KZ", "333333333"), d("CAMILLE & LOLA", "444444444"), d("OMEGA AB", "")).map(
      (o) => o[0],
    ),
    ["Durandel Conseil", "EVA KZ", "Camille & Lola", "Omega AB"],
  );
  assert.ok(
    !/durandel/i.test(
      JSON.stringify(versSociete({ siren: "111111111", nom_complet: "ESSAI", dirigeants: [d("CABINET CAMILLE DURANDEL", "222222222")] })),
    ),
    "ni dans la clé",
  );
});
/* ---------- Les sociétés de gestion agréées ---------- */
const TETE =
  "no_amf;entite_nom;forme_juridique;pays_siege;site_internet;telephone;siret;no_registre_national;lei;date_debut_autorisation;nature_autorisation;statut;libelle_type_activite;libelle_activite;libelle_sous_activite;date_de_publication";
const gerant = (n, nom, siren, { statut = "Vivant", rcs = siren, activite = '"Gestion' + "\n" + 'collective; et ""mandats"""' } = {}) =>
  `"GP-${n}";"${nom}";"SAS";"FRANCE";"https://exemple.test";"0102030405";"${siren}00012";"${rcs}";"";"2024-07-04";"Agrément";"${statut}";${activite};"x";"y";"2026-12-24"`;
test("liste de l'AMF : les guillemets et les retours à la ligne, sans téléphone ni société fermée", async () => {
  assert.deepEqual(lireCsv('a;"b;c";"d\n""e"""\r\n1;;"3"'), [
    ["a", "b;c", 'd\n"e"'],
    ["1", "", "3"],
  ]);
  const csv = `\uFEFF${TETE}\n${[gerant("01", "EXEMPLE PARTNERS", "111111111"), gerant("01", "EXEMPLE PARTNERS", "111111111"), gerant("02", "AUTRE GESTION", "222222222", { rcs: "" }), gerant("03", "FERMEE", "333333333", { statut: "Retiré" })].join("\n")}\n`;
  routes = [["2220f808", () => new Response(csv)]];
  const { publie, lignes } = await gerants();
  assert.equal(publie, "2026-12-24");
  assert.deepEqual(
    lignes.map((l) => [l.siren, l.numero, l.nom, l.depuis]),
    [
      ["111111111", "GP-01", "Exemple Partners", "2024-07-04"],
      ["222222222", "GP-02", "Autre Gestion", "2024-07-04"],
    ],
  );
  assert.ok(!JSON.stringify(lignes).includes("0102030405"));
  const b = base("300000007");
  b.faire(
    "INSERT INTO organe (siren, cle, nom, siren_organe, qualite, role, vu) VALUES ('300000007', 'AUTRE', 'Autre Gestion', '222222222', 'Membre du conseil', 'conseil', '2026-12-01')",
  );
  await lireGerants(b);
  assert.deepEqual(
    organesDe(b, "300000007").map((o) => [o.nom, o.agrement, o.agree_depuis]),
    [["Autre Gestion", "GP-02", "2024-07-04"]],
  );
  recalculer(b, "300000007");
  assert.deepEqual({ ...b.un("SELECT investisseur, inv_agree FROM synthese") }, { investisseur: "Autre Gestion", inv_agree: 1 });
  assert.equal(b.source("gerants").societes, 1);
  routes = [["2220f808", () => new Response("un;autre;fichier\n1;2;3")]];
  await assert.rejects(lireGerants(b), /changé de forme/);
  assert.equal(b.valeur("SELECT count(*) FROM gestion"), 2, "l'ancienne liste est gardée");
});
test("les accents que le registre oublie", () => {
  assert.equal(accentuer("Departement de la Loire"), "Département de la Loire");
  assert.equal(accentuer("SANTE"), "SANTE");
});

test("une source muette n'empêche pas les autres, et la société sera refaite", async () => {
  const b = base("300000007");
  routes = [
    ["api/2/datasets", json(resource)],
    [FICHIER, morceaux("bilans.parquet")],
    ["gleif.org", panne(500)],
    ["decp", json({ total_count: 0, results: [] })],
  ];
  const e = await completer(b, ["300000007"]);
  assert.equal(e.length, 1);
  assert.match(e[0], /gleif/);
  assert.equal(liassesDe(b, "300000007").length, 4);
  assert.equal(b.valeur("SELECT complete FROM societe"), null);
  routes[2] = ["gleif.org", json({ data: [] })];
  assert.deepEqual(await completer(b, ["300000007"]), []);
  assert.ok(b.valeur("SELECT complete FROM societe"));
  recalculer(b, "300000007");
  assert.equal(b.valeur("SELECT cloture FROM synthese"), "2024-12-31");
});
test("les sources du moteur sont remplaçables", () =>
  assert.deepEqual(Object.keys(SOURCES).sort(), [
    "amf",
    "bilans",
    "bodacc",
    "commande",
    "extensions",
    "gleif",
    "ratios",
    "registre",
    "travail",
  ]));
