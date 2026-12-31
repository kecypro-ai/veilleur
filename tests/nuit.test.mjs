// La lecture de nuit, sur de fausses sources : elle rattrape ce qui manque, ne compte rien deux fois, et une panne ne casse rien.
import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { baseEssai, brute, espaceEssai, numero, publier, toutLire } from "./aide.mjs";
import { decouper, etatPile, ranger, reprendre, retenter, viderPile } from "../src/liste.mjs";
import { SOURCES, recalculer, relireTout } from "../src/moteur.mjs";
import { lireNuit, veiller } from "../src/nuit.mjs";
import { matin, fiche as ficheDe } from "../src/selection.mjs";
import { versSociete } from "../src/sources/registre.mjs";
import { ajouterJours, instant, jourLocal } from "../src/outils.mjs";

const vraies = { ...SOURCES },
  hier = (n) => ajouterJours(jourLocal(), -n),
  S = numero(1),
  T = numero(2),
  INCONNUE = numero(70);
let parutions, annoncees, registre, appels;
const fiche = (siren, plus = {}) => ({
  siren,
  nom_complet: `ESSAI ${siren.slice(-3)}`,
  activite_principale: "58.29C",
  nature_juridique: "5710",
  etat_administratif: "A",
  siege: {},
  dirigeants: [],
  ...plus,
});
beforeEach(() => {
  parutions = new Map();
  annoncees = new Map();
  registre = new Map();
  appels = { jours: [], histoires: [], fiches: [] };
  Object.assign(SOURCES, {
    bodacc: {
      joursParus: async (depuis) =>
        [...parutions]
          .filter(([j]) => j >= depuis)
          .sort(([x], [y]) => (x < y ? -1 : 1))
          .map(([jour, l]) => ({ jour, n: annoncees.get(jour) ?? l.length })),
      annoncesDuJour: async function* (jour) {
        appels.jours.push(jour);
        yield* parutions.get(jour);
      },
      histoire: async (lot) => {
        appels.histoires.push(...lot);
        return [];
      },
    },
    ratios: { dateDuFichier: async () => "2026-09-15T09:28:24", comptes: async () => [] },
    registre: {
      univers: async function* () {},
      fiche: async (s) => {
        appels.fiches.push(s);
        return registre.get(s) || null;
      },
      chercher: async () => [],
      nomPublic: async () => "",
    },
    gleif: { groupes: async () => ({ publie: "2026-12-01", lignes: [] }) },
    commande: { dateDuFichier: async () => "2026-12-14T16:16:31", marches: async () => [] },
    travail: { effectifDeclare: async () => null },
    amf: {
      gerants: async () => ({
        publie: "2026-12-25",
        lignes: [{ siren: numero(90), numero: "GP-00000001", nom: "Essai Partners", depuis: "2020-01-01" }],
      }),
    },
    bilans: {
      fichier: async () => ({ version: "v1", publie: "2026-02-10", url: "https://essai.test/f" }),
      blocs: async () => [],
      lireBloc: async () => [],
    },
    extensions: async () => null,
  });
});
after(() => Object.assign(SOURCES, vraies));
const nuit = (b) => lireNuit(b, { sauvegarde: false }),
  compter = (b) => ["annonce", "evenement", "jour", "societe"].map((t) => b.valeur(`SELECT count(*) FROM ${t}`));
const paraitre = (jour, ...l) => parutions.set(jour, [...(parutions.get(jour) || []), ...l]);
const autres = (n) => Array.from({ length: n }, (_, i) => brute(numero(900 + i), hier(1), { famille: "Créations" }));

test("deux nuits de suite : la seconde n'ajoute rien", async () => {
  const b = baseEssai();
  paraitre(hier(9), brute(S, hier(9), { capital: 100_000 }), ...autres(4));
  paraitre(hier(2), brute(S, hier(2), { capital: 80_000 }));
  const un = await nuit(b);
  assert.deepEqual([un.etat, un.erreurs, un.bilan.lues, un.bilan.retenues, un.bilan.jours], ["complete", [], 6, 2, [hier(9), hier(2)]]);
  const avant = compter(b);
  assert.equal(b.valeur("SELECT nature FROM evenement"), "capital_baisse");
  assert.equal(b.etat("bodacc"), hier(2));
  const deux = await nuit(b);
  assert.deepEqual([deux.etat, deux.bilan.lues, deux.bilan.mouvements], ["complete", 0, 0]);
  assert.deepEqual(compter(b), avant);
  assert.equal(appels.jours.length, 2, "aucune journée relue");
});
test("une semaine sans ordinateur : tout est rattrapé, dans l'ordre", async () => {
  const b = baseEssai();
  paraitre(hier(20), brute(S, hier(20), { capital: 100_000 }));
  await nuit(b);
  b.noter("bodacc", hier(20));
  for (const [n, capital] of [
    [12, 90_000],
    [8, 90_000],
    [5, 70_000],
    [1, 120_000],
  ])
    paraitre(hier(n), brute(S, hier(n), { capital }));
  const r = await nuit(b);
  assert.deepEqual(r.bilan.jours, [hier(12), hier(8), hier(5), hier(1)]);
  assert.deepEqual(
    b.tous("SELECT date, nature FROM evenement ORDER BY date").map((e) => `${e.date} ${e.nature}`),
    [`${hier(12)} capital_baisse`, `${hier(5)} capital_baisse`, `${hier(1)} capital_hausse`],
  );
});
test("une journée reçue à moitié n'est pas comptée comme lue", async () => {
  const b = baseEssai();
  paraitre(hier(4), brute(T, hier(4), { capital: 5000 }));
  paraitre(hier(3), brute(S, hier(3), { capital: 100_000 }));
  paraitre(hier(2), brute(S, hier(2), { capital: 90_000 }));
  annoncees.set(hier(3), 7);
  const r = await nuit(b);
  assert.equal(r.etat, "partielle");
  assert.match(r.erreurs[0], /1 annonces reçues sur 7/);
  assert.equal(b.valeur("SELECT count(*) FROM jour WHERE date = ?", hier(3)), 0);
  assert.equal(b.etat("bodacc"), hier(4), "la reprise repart d'avant le trou");
  annoncees.clear();
  const z = await nuit(b);
  assert.equal(z.etat, "complete");
  assert.deepEqual(z.bilan.jours, [hier(3)]);
  assert.equal(b.valeur("SELECT count(*) FROM evenement WHERE nature = 'capital_baisse'"), 1);
});
test("des annonces ajoutées après coup à une journée déjà lue sont vues", async () => {
  const b = baseEssai();
  paraitre(hier(3), brute(S, hier(3), { capital: 100_000 }));
  await nuit(b);
  paraitre(hier(3), brute(T, hier(3), { capital: 50_000 }));
  const r = await nuit(b);
  assert.deepEqual(r.bilan.jours, [hier(3)]);
  assert.equal(r.bilan.retenues, 1);
});
test("une source muette : son nom est dit, les autres sont lues", async () => {
  const b = baseEssai();
  paraitre(hier(2), brute(S, hier(2), { capital: 100_000 }));
  SOURCES.gleif.groupes = async () => {
    throw new Error("api.gleif.org : pas de réponse à temps");
  };
  SOURCES.ratios.dateDuFichier = async () => {
    throw new Error("data.economie.gouv.fr : réponse 503");
  };
  const r = await nuit(b);
  assert.equal(r.etat, "partielle");
  assert.equal(r.erreurs.length, 2);
  assert.match(r.erreurs.join(" "), /gleif.*|503/);
  assert.equal(r.bilan.retenues, 1);
  assert.match(b.source("groupes").erreur, /gleif/);
  assert.equal(b.source("groupes").lu, null);
  assert.ok(b.source("marches").lu);
  assert.equal(b.enLecture(), false, "le verrou est rendu");
  assert.equal(b.valeur("SELECT etat FROM nuit ORDER BY id DESC"), "partielle");
});
test("un seul lecteur à la fois ; celui qui a disparu ne bloque personne", async () => {
  const b = baseEssai();
  b.verrouiller();
  assert.deepEqual(await nuit(b), { occupe: true });
  assert.equal(b.valeur("SELECT count(*) FROM nuit"), 0);
  b.liberer();
  b.noter("verrou", `${instant()} 999999999`);
  assert.equal(b.enLecture(), false, "ce programme n'existe plus");
  b.noter("verrou", `${new Date(Date.now() - 41 * 60e3).toISOString()} ${process.pid}`);
  assert.equal(b.enLecture(), false, "muet depuis plus de 40 minutes");
  b.noter("verrou", "n'importe quoi");
  assert.equal(b.enLecture(), false);
  b.faire("INSERT INTO nuit (debut, etat, declencheur) VALUES (?, 'en cours', 'nuit')", instant());
  assert.equal((await nuit(b)).etat, "complete");
  assert.deepEqual(
    b.tous("SELECT etat FROM nuit ORDER BY id").map((n) => n.etat),
    ["interrompue", "complete"],
  );
});
test("endormi trop longtemps, un lecteur a perdu sa place : il s'arrête, et ne rend pas le verrou de celui qui l'a prise", async () => {
  const b = baseEssai(),
    autre = `${instant()} ${process.pid} autre`;
  let comptes = 0;
  SOURCES.ratios.dateDuFichier = async () => {
    comptes++;
    return "2026-09-15T09:28:24";
  };
  const calendrier = SOURCES.bodacc.joursParus;
  SOURCES.bodacc.joursParus = async (d) => {
    b.noter("verrou", autre);
    return calendrier(d);
  }; // pendant son sommeil, un autre programme a pris la place
  paraitre(hier(2), brute(S, hier(2), { capital: 100_000 }));
  const r = await nuit(b);
  assert.equal(b.etat("verrou"), autre, "le verrou de l'autre est intact");
  assert.equal(b.enLecture(), true);
  assert.equal(r.etat, "interrompue");
  assert.match(r.erreurs.join(" "), /autre lecture/);
  assert.equal(comptes, 0, "il ne continue pas à côté de l'autre");
  assert.deepEqual(await nuit(b), { occupe: true });
  assert.equal(b.valeur("SELECT etat FROM nuit ORDER BY id"), "interrompue");
  b.noter("verrou", `${new Date(Date.now() - 41 * 60e3).toISOString()} ${process.pid} autre`);
  SOURCES.bodacc.joursParus = calendrier;
  assert.equal((await nuit(b)).etat, "complete");
  assert.equal(b.enLecture(), false);
});
test("endormi, mais personne n'a pris la place : il reprend où il en était", async () => {
  const b = baseEssai(),
    calendrier = SOURCES.bodacc.joursParus;
  SOURCES.bodacc.joursParus = async (d) => {
    b.faire(
      "UPDATE etat SET valeur = replace(valeur, substr(valeur, 1, 24), ?) WHERE cle = 'verrou'",
      new Date(Date.now() - 300 * 60e3).toISOString(),
    );
    assert.equal(b.enLecture(), false);
    return calendrier(d);
  };
  assert.equal((await nuit(b)).etat, "complete");
  assert.equal(b.etat("verrou"), undefined);
});
test("une société inconnue dont le capital bouge entre si elle est rentable et de nos métiers", async () => {
  const b = baseEssai(),
    B = numero(71),
    C = numero(72);
  for (const s of [INCONNUE, B, C]) paraitre(hier(2), brute(s, hier(2), { capital: 60_000 }));
  SOURCES.ratios.comptes = async (lot) =>
    [
      [INCONNUE, 2e6],
      [B, 2e6],
      [C, 1000],
    ]
      .filter(([s]) => lot.includes(s))
      .map(([siren, rn]) => ({ siren, cloture: "2025-12-31", bilan: "C", ca: 9e6, ebit: rn, rn }));
  registre.set(INCONNUE, fiche(INCONNUE));
  registre.set(B, fiche(B, { activite_principale: "56.10A" }));
  registre.set(C, fiche(C));
  const r = await nuit(b);
  assert.equal(r.bilan.nouvelles, 1);
  assert.deepEqual(
    b.tous("SELECT siren, origine FROM societe WHERE origine <> 'essai'").map((x) => ({ ...x })),
    [{ siren: INCONNUE, origine: "annonce" }],
  );
  assert.deepEqual(appels.histoires, [INCONNUE], "tout son passé est lu");
  assert.ok(b.valeur("SELECT complete FROM societe WHERE siren = ?", INCONNUE), "les autres sources aussi");
});
test("aucun nom de personne n'entre dans la base", async () => {
  const b = baseEssai(),
    admin =
      "Président : DURANDAL Hippolyte ; Directeur général partant : MARCHENOIR Zélie ; Commissaire aux comptes titulaire : ESSAI AUDIT";
  paraitre(
    hier(3),
    brute(S, hier(3), { capital: 100_000, admin }),
    brute(S, hier(3), { capital: 90_000, texte: "Nomination de Monsieur DURANDAL Hippolyte en qualité de président", admin }),
    brute(T, hier(3), { personne: "pp", nom: "MARCHENOIR Zélie", capital: 1000 }),
  );
  registre.set(
    S,
    fiche(S, {
      dirigeants: [
        { type_dirigeant: "personne physique", nom: "DURANDAL", prenoms: "HIPPOLYTE", qualite: "Président de SAS" },
        { type_dirigeant: "personne morale", denomination: "ESSAI HOLDING", siren: numero(80), qualite: "Président de SAS" },
      ],
    }),
  );
  assert.equal((await nuit(b)).etat, "complete");
  const tout = toutLire(b);
  assert.match(tout, /Essai Holding/i);
  assert.match(tout, /ESSAI AUDIT/i);
  for (const nom of ["durandal", "hippolyte", "marchenoir", "zélie"]) assert.ok(!tout.toLowerCase().includes(nom), nom);
});
test("relire tout : la nouvelle lecture remplace l'ancienne, rien n'est vidé, et une relecture coupée se termine la nuit suivante", async () => {
  const b = baseEssai(2),
    vieux = "2026-01-02T03:00:00.000Z",
    a = brute(S, hier(300), { capital: 100_000 }),
    c = brute(S, hier(200), { capital: 90_000 }),
    d = brute(T, hier(100), { capital: 50_000, admin: "Président : ESSAI HOLDING" }),
    source = [a, c, d];
  publier(b, ...source);
  b.faire("UPDATE annonce SET lu = ?", vieux);
  b.faire("UPDATE evenement SET lu = ?", vieux);
  // l'ancienne lecture avait laissé passer une personne, et gardé une annonce que la source a retirée depuis
  b.faire("UPDATE annonce SET faits = replace(faits, 'ESSAI HOLDING', 'MARCHENOIR Zélie') WHERE id = ?", d.id);
  recalculer(b, T);
  assert.match(toutLire(b), /MARCHENOIR/i);
  b.faire(
    "INSERT INTO annonce (id, siren, date, famille, type, faits, lu) VALUES ('RETIREE', ?, ?, 'Modifications diverses', 'annonce', '{}', ?)",
    S,
    hier(50),
    vieux,
  );
  const lire = async (lot) => source.filter((x) => lot.includes(x.registre[0]));
  SOURCES.bodacc.histoire = async () => {
    throw new Error("le journal officiel ne répond pas");
  };
  const avant = compter(b),
    un = await relireTout(b);
  assert.equal(un.erreurs.length, 1);
  assert.deepEqual(compter(b), avant, "une panne ne vide rien");
  SOURCES.bodacc.histoire = lire;
  assert.equal((await nuit(b)).etat, "complete");
  assert.ok(!/MARCHENOIR/i.test(toutLire(b)), "la nuit suivante a fini la relecture");
  assert.equal(b.valeur("SELECT count(*) FROM societe WHERE histoire IS NULL"), 0);
  assert.equal(b.valeur("SELECT count(*) FROM annonce WHERE id = 'RETIREE'"), 0);
  assert.equal(b.valeur("SELECT count(*) FROM annonce WHERE lu <> ?", vieux), 0, "une annonce relue n'est pas une annonce nouvelle");
  const deux = await relireTout(b);
  assert.deepEqual(deux.erreurs, []);
  assert.equal(b.valeur("SELECT count(*) FROM annonce"), 3);
  assert.equal(b.valeur("SELECT lu FROM evenement WHERE nature = 'capital_baisse'"), vieux);
});
test("relire tout : ce qui était déjà rangé repasse par le filtre des noms, et la nuit suivante ne crée pas de double", async () => {
  const b = baseEssai(2),
    N = numero(81),
    poser = (cle, nom, numero, role) =>
      b.faire(
        "INSERT INTO organe (siren, cle, nom, siren_organe, qualite, role, vu) VALUES (?, ?, ?, ?, 'Président de SAS', ?, ?)",
        S,
        cle,
        nom,
        numero,
        role,
        hier(5),
      );
  poser("DURANDALPAUL", "SELARL Paul Durandal", N, "president");
  poser("MARCHENOIRPAUL", "Paul Marchenoir", null, "conseil");
  poser("ESSAIAUDIT", "Essai Audit", null, "commissaire");
  for (const [cle, objet] of [
    ["m1", "Mission confiée à Madame Marchenoir"],
    ["m2", "Maintenance du logiciel de paie"],
  ])
    b.faire("INSERT INTO marche VALUES (?, ?, '2025-01-01', NULL, '12345678901234', ?, 1, 1, 0, 0)", cle, S, objet);
  SOURCES.bodacc.histoire = async () => [];
  await relireTout(b);
  const organes = () => b.tous("SELECT cle, nom, siren_organe, parti FROM organe WHERE siren = ? ORDER BY nom", S).map((x) => ({ ...x }));
  assert.deepEqual(organes(), [
    { cle: "ESSAIAUDIT", nom: "Essai Audit", siren_organe: null, parti: null },
    { cle: N, nom: `Société ${N}`, siren_organe: N, parti: null },
  ]);
  assert.deepEqual(
    b.tous("SELECT objet FROM marche ORDER BY cle").map((x) => x.objet),
    ["", "Maintenance du logiciel de paie"],
  );
  // le registre rend encore le nom de quelqu'un : la même ligne neutre est retrouvée
  const lu = versSociete(
    fiche(S, {
      dirigeants: [{ type_dirigeant: "personne morale", denomination: "SELARL PAUL DURANDAL", siren: N, qualite: "Président de SAS" }],
    }),
  ).organes;
  assert.deepEqual(
    lu.map((o) => [o.cle, o.nom, o.siren_organe]),
    [[N, `Société ${N}`, N]],
  );
});
test("la source oublie une société du lot, ou presque tout son passé : rien d'elle n'est effacé, et elle sera relue", async () => {
  const b = baseEssai(),
    U = numero(3),
    passe = (s) => [300, 200, 100, 50].map((n, i) => brute(s, hier(n), { capital: 100_000 - i * 5000 })),
    source = [S, T, U].flatMap(passe);
  publier(b, ...source);
  const combien = (s) => b.valeur("SELECT count(*) FROM annonce WHERE siren = ?", s),
    dire = (s) => b.valeur("SELECT histoire FROM societe WHERE siren = ?", s);
  let oublie = (x) => x.registre[0] === T || (x.registre[0] === U && x.dateparution < hier(60));
  SOURCES.bodacc.histoire = async (lot) => source.filter((x) => lot.includes(x.registre[0]) && !oublie(x));
  assert.deepEqual((await relireTout(b)).erreurs, []);
  assert.deepEqual([S, T, U].map(combien), [4, 4, 4]);
  assert.deepEqual(
    [S, T, U].map((s) => !!dire(s)),
    [true, false, false],
    "les deux oubliées restent à relire",
  );
  assert.equal(b.valeur("SELECT count(*) FROM evenement WHERE siren = ? AND nature = 'capital_baisse'", T), 3);
  oublie = (x) => x.registre[0] === U && x.dateparution === hier(300);
  assert.equal((await nuit(b)).etat, "complete");
  assert.deepEqual([S, T, U].map(combien), [4, 4, 3], "une annonce retirée, seule, s'en va");
  assert.ok([S, T, U].every(dire));
  // la source rend tout, mais notre lecture n'en garde plus rien : ce n'est pas un oubli, l'ancien s'en va
  for (const x of source)
    if (x.registre[0] === T) x.listepersonnes = x.listepersonnes.replace('"typePersonne":"pm"', '"typePersonne":"pp"');
  oublie = () => false;
  await relireTout(b);
  assert.equal(combien(T), 0);
  assert.ok(dire(T));
});
test("le mot du matin s'écrit une fois, seulement s'il y a quelque chose à dire", async () => {
  const b = baseEssai(),
    u = espaceEssai(b, "Fonds", "boutique"),
    rien = espaceEssai(b, "Rien");
  b.faire("INSERT INTO suivi (espace, siren, statut, depuis, maj) VALUES (?,?, 'a_regarder', ?, ?)", u.espace, S, instant(), instant());
  paraitre(hier(3), brute(S, hier(3), { capital: 100_000 }));
  paraitre(hier(1), brute(S, hier(1), { capital: 80_000 }));
  await nuit(b);
  const mots = b.tous("SELECT * FROM courrier");
  assert.equal(mots.length, 1);
  assert.equal(mots[0].espace, u.espace);
  assert.equal(mots[0].objet, "Essai 1 a bougé");
  assert.equal(mots[0].etat, "prêt", "écrit, pas envoyé : aucune clé de mail");
  await nuit(b);
  assert.equal(b.valeur("SELECT count(*) FROM courrier"), 1);
  assert.equal(b.valeur("SELECT count(*) FROM courrier WHERE espace = ?", rien.espace), 0);
});

/* ---------- La liste collée ---------- */
test("une liste collée : numéros, noms, titres de colonnes et doublons", () => {
  const w = "403262082";
  const r = decouper(
    [
      "Société;SIREN;CA",
      `Planisware\t${w}\t180 000 000`,
      "403 262 082 00025",
      "FR 39 403262082",
      "Asobo Studio ; Bordeaux",
      "ASOBO STUDIO SAS",
      "",
      "12345",
      "123 456 789",
      "Good Brands | 78 M€",
    ].join("\r\n"),
  );
  assert.deepEqual(r.sirens, [w]);
  assert.deepEqual(r.noms, ["Asobo Studio", "Good Brands"]);
});
test("les sociétés connues sont rangées tout de suite, les autres attendent, une décision prise ne bouge pas", async () => {
  const b = baseEssai(),
    u = espaceEssai(b),
    P = numero(73),
    Q = numero(74),
    R = numero(75),
    consigne = { vers: "ecartee", motif: "chere", ecartee: hier(400), par: "Essai" };
  b.faire("INSERT INTO suivi (espace, siren, statut, depuis, maj) VALUES (?,?, 'loi', ?, ?)", u.espace, T, instant(), instant());
  assert.deepEqual(ranger(b, u.espace, [S, T, INCONNUE, P, Q, R], consigne), { rangees: 1, deja: 1, attente: 4 });
  assert.equal(b.valeur("SELECT statut FROM suivi WHERE siren = ?", T), "loi");
  assert.equal(b.valeur("SELECT ecartee FROM suivi WHERE siren = ?", S), hier(400));
  assert.equal(etatPile(b, u.espace).attente, 4);
  registre.set(INCONNUE, fiche(INCONNUE));
  registre.set(P, fiche(P, { nature_juridique: "1000", nom_complet: "ZÉLIE MARCHENOIR" }));
  const vraie = SOURCES.registre.fiche;
  SOURCES.registre.fiche = async (s) => {
    if (s === R) throw new Error("le registre ne répond pas");
    return vraie(s);
  };
  assert.equal(await viderPile(b), 1);
  const etat = (s) => b.valeur("SELECT etat FROM pile WHERE siren = ?", s);
  assert.deepEqual([INCONNUE, P, Q, R].map(etat), ["rangee", "personne", "introuvable", "echec"]);
  assert.ok(!toutLire(b).toLowerCase().includes("marchenoir"));
  assert.equal(b.valeur("SELECT source FROM suivi WHERE siren = ?", INCONNUE), "liste");
  registre.set(R, fiche(R));
  SOURCES.registre.fiche = vraie;
  assert.equal(await viderPile(b), 0, "un échec attend la nuit");
  assert.equal(retenter(b), 1);
  assert.equal(await viderPile(b), 1);
  assert.equal(etat(R), "rangee");
  assert.equal(etatPile(b, espaceEssai(b, "Autre").espace).total, 0);
});
test("une lecture coupée en route reprend au bout de cinq minutes, jamais deux fois en même temps", async () => {
  const b = baseEssai(),
    u = espaceEssai(b);
  registre.set(INCONNUE, fiche(INCONNUE));
  ranger(b, u.espace, [INCONNUE], { vers: "a_contacter", par: "Essai" });
  b.faire("UPDATE pile SET etat = 'lecture', fait = ?", instant());
  assert.equal(reprendre(b), 0, "quelqu'un la lit");
  assert.equal(await viderPile(b), 0);
  b.faire("UPDATE pile SET fait = ?", new Date(Date.now() - 6 * 60e3).toISOString());
  assert.equal(reprendre(b), 1);
  const [x, y] = await Promise.all([viderPile(b), viderPile(b)]);
  assert.equal(x + y, 1);
  assert.equal(b.valeur("SELECT count(*) FROM suivi WHERE siren = ?", INCONNUE), 1);
});

/* ---------- L'ordinateur qui se réveille ---------- */
const faux = (etats, plus = {}) => {
  const vu = { pauses: [], lectures: [], dits: [] };
  return [
    vu,
    {
      dire: (t) => vu.dits.push(t),
      pause: async (ms) => {
        vu.pauses.push(ms / 60e3);
      },
      enLigne: async () => true,
      lire: async (_, o) => {
        vu.lectures.push(o.courriers);
        const etat = etats[Math.min(vu.lectures.length, etats.length) - 1];
        return { etat, erreurs: etat === "complete" ? [] : ["panne"], bilan: {} };
      },
      ...plus,
    },
  ];
};
test("au réveil, la lecture attend internet avant de commencer", async () => {
  let n = 0;
  const [vu, o] = faux(["complete"], { enLigne: async () => ++n > 3 });
  await veiller(null, o);
  assert.deepEqual([vu.pauses, vu.lectures.length], [[1, 1, 1], 1]);
  assert.match(vu.dits.join(" "), /attend.*Internet est là/);
});
test("sans internet pendant une heure, elle se fait quand même, et s'arrête", async () => {
  const [vu, o] = faux(["partielle"], { enLigne: async () => false });
  const r = await veiller(null, o);
  assert.equal(r.etat, "partielle");
  assert.equal(vu.lectures.length, 4);
  assert.ok(vu.pauses.filter((p) => p === 1).length === 55);
  assert.equal(
    vu.pauses.reduce((a, x) => a + x, 0),
    110,
    "moins de deux heures en tout",
  );
});
test("s'il manque une source, elle recommence dans l'heure, et le mot du matin attend la lecture complète", async () => {
  const [vu, o] = faux(["partielle", "partielle", "complete"]);
  const r = await veiller(null, o);
  assert.equal(r.etat, "complete");
  assert.deepEqual(vu.pauses, [10, 20]);
  assert.deepEqual(vu.lectures, ["complete", "complete", "complete"]);
  const [tout, p] = faux(["partielle"]);
  await veiller(null, p);
  assert.deepEqual(tout.lectures, ["complete", "complete", "complete", true], "au dernier essai, le mot part avec ce qu'on a");
  assert.ok(tout.pauses.reduce((a, x) => a + x, 0) < 60);
});
test("endormi au milieu d'une lecture : une nouvelle commence aussitôt", async () => {
  const jours = ["2026-12-27", "2026-12-28", "2026-12-28", "2026-12-28"];
  const [vu, o] = faux(["complete"], { aujourdhui: () => jours.shift() });
  await veiller(null, o);
  assert.equal(vu.lectures.length, 2);
  assert.deepEqual(vu.pauses, []);
});
test("la vraie lecture, coupée puis reprise : le mot du matin ne s'écrit pas sur une lecture à moitié faite", async () => {
  const b = baseEssai(),
    { espace } = espaceEssai(b);
  b.faire("INSERT INTO suivi (espace, siren, statut, depuis, maj) VALUES (?,?,'a_regarder',?,?)", espace, S, instant(), instant());
  const calendrier = SOURCES.bodacc.joursParus;
  let coupe = true;
  SOURCES.bodacc.joursParus = async (d) => {
    if (coupe) throw new Error("ENOTFOUND");
    return calendrier(d);
  };
  paraitre(hier(3), brute(S, hier(3), { capital: 100_000 }));
  paraitre(hier(1), brute(S, hier(1), { capital: 80_000 }));
  const mots = [];
  const r = await veiller(b, {
    sauvegarde: false,
    enLigne: async () => true,
    pause: async () => {
      mots.push(b.valeur("SELECT count(*) FROM courrier"));
      coupe = false;
    },
  });
  assert.equal(r.etat, "complete");
  assert.deepEqual(mots, [0]);
  assert.equal(b.valeur("SELECT count(*) FROM courrier"), 1);
});

/* ---------- Celles qui président ---------- */
const H = numero(500),
  presider = (b, fille, chef = H, nom = "Holding Essai") =>
    b.faire(
      "INSERT INTO organe (siren, cle, nom, siren_organe, qualite, role, vu) VALUES (?,?,?,?,'Président de SAS','president','2026-01-01')",
      fille,
      nom,
      nom,
      chef,
    );
test("la holding qui préside : son passé est lu, son capital seul est gardé, puis elle est suivie chaque nuit", async () => {
  const b = baseEssai();
  presider(b, S);
  SOURCES.bodacc.histoire = async (lot) =>
    lot.includes(H)
      ? [
          brute(H, hier(900), { capital: 100_000, nom: "MARCHENOIR HOLDING" }),
          brute(H, hier(20), { capital: 90_000, nom: "MARCHENOIR HOLDING", admin: "Président : MARCHENOIR Jean" }),
        ]
      : [];
  assert.equal((await nuit(b)).etat, "complete");
  assert.ok(!/MARCHENOIR/i.test(toutLire(b)), "ni nom, ni dirigeant");
  const f = ficheDe(b, 0, S),
    r = f.raisons.find((x) => x.cle === "tete");
  assert.equal(r.titre, "Holding Essai, la société qui la préside : le capital baisse de 10,0\u00a0%");
  assert.match(r.suite, /au-dessus d'elle/);
  assert.equal(f.evenements.length, 0, "rien dans les faits de la société");
  assert.deepEqual([f.s.baisse_date, f.s.inv_depuis, f.s.double_signe], [null, null, 0]);
  assert.equal(b.valeur("SELECT count(*) FROM societe"), 3);
  paraitre(hier(1), brute(H, hier(1), { capital: 72_000 }));
  await nuit(b);
  assert.equal(ficheDe(b, 0, S).tete.length, 2);
  assert.equal(b.valeur("SELECT count(*) FROM annonce_tete"), 3);
});
test("une hausse ancienne chez la holding ne fait pas un investisseur, une hausse récente ne se dit pas", async () => {
  const b = baseEssai();
  presider(b, S);
  SOURCES.bodacc.histoire = async (lot) =>
    lot.includes(H)
      ? [
          [3650, 100_000],
          [3000, 120_000],
          [30, 108_000],
          [10, 130_000],
        ].map(([n, capital]) => brute(H, hier(n), { capital }))
      : [];
  await nuit(b);
  const f = ficheDe(b, 0, S);
  assert.equal(f.tete.length, 1);
  assert.equal(f.tete[0].detail.investisseur, undefined);
  assert.ok(!/nvestisseur/.test(JSON.stringify(f.raisons)));
});
test("une holding qui préside plusieurs sociétés : dit une fois le matin, et chez celles que l'équipe suit", async () => {
  const b = baseEssai(),
    u = espaceEssai(b, "Essai", "vide");
  for (const [i, s] of [S, T, numero(3)].entries()) {
    presider(b, s);
    b.faire(
      "INSERT INTO exercice (siren, cloture, bilan, ca, ebit, rn) VALUES (?,?,?,?,?,?)",
      s,
      "2025-12-31",
      "C",
      (i + 1) * 1e7,
      2e6,
      1e6,
    );
  }
  SOURCES.bodacc.histoire = async (lot) =>
    lot.includes(H) ? [brute(H, hier(900), { capital: 100_000 }), brute(H, hier(5), { capital: 90_000 })] : [];
  await nuit(b);
  const c = { ...u, criteres: JSON.stringify({ ...JSON.parse(u.criteres), ca_min: 1e6, mouvements: ["baisse"] }) },
    m = matin(b, c);
  assert.deepEqual(
    m.dans.map((g) => g.s.siren),
    [numero(3)],
    "la plus grosse",
  );
  assert.equal(m.bouge, 0);
  const petites = { ...c, criteres: JSON.stringify({ ...JSON.parse(c.criteres), ca_max: 2.5e7 }) };
  assert.deepEqual(
    matin(b, petites).dans.map((g) => g.s.siren),
    [T],
    "la plus grosse de celles qui remplissent les critères",
  );
  b.faire("INSERT INTO suivi (espace, siren, statut, depuis, maj) VALUES (?,?,'a_regarder',?,?)", u.espace, S, instant(), instant());
  assert.deepEqual(
    matin(b, c).suivies.map((g) => g.s.siren),
    [S],
  );
});
test("une présidente déjà suivie n'est pas lue deux fois ; une présidente partie s'oublie ; un changement de présidence en amène une autre", async () => {
  const b = baseEssai();
  presider(b, S, T, "Essai 2");
  paraitre(hier(9), brute(T, hier(9), { capital: 100_000 }));
  paraitre(hier(2), brute(T, hier(2), { capital: 80_000 }));
  await nuit(b);
  assert.equal(b.valeur("SELECT count(*) FROM tete"), 0);
  assert.equal(ficheDe(b, 0, S).tete.length, 1);
  presider(b, numero(3));
  await nuit(b);
  assert.equal(b.valeur("SELECT siren FROM tete"), H);
  b.faire("UPDATE organe SET parti = '2026-12-01' WHERE siren_organe = ?", H);
  await nuit(b);
  assert.equal(b.valeur("SELECT count(*) FROM tete"), 0);
});
