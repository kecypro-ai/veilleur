// Trois équipes sur les mêmes sociétés. Ce que voit l'une ne change pas d'une lettre quand l'autre travaille, et rien de ce qu'elle fait ne touche l'autre.
// Une nouvelle table rattachée à une équipe entre toute seule dans l'essai : il échoue tant qu'elle n'est pas remplie ici.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { baseEssai, brute, numero, pdfEssai, publier } from "./aide.mjs";
import { creerEspace, creerUtilisateur, inviter, jetonFormulaire, ouvrirSession } from "../src/acces.mjs";
import { commencer, deposer, enregistrer, lireActe, nettoyer, valider } from "../src/actes.mjs";
import { composer } from "../src/courrier.mjs";
import { SOURCES } from "../src/moteur.mjs";
import { ajouterJours, instant, jourLocal } from "../src/outils.mjs";
import { demarrer } from "../src/serveur.mjs";
import { changerEtape, prevoir } from "../src/suivi.mjs";

const b = baseEssai(11),
  S = Array.from({ length: 11 }, (_, i) => numero(i + 1)),
  J = jourLocal(),
  hier = (n) => ajouterJours(J, -n),
  ilYA = (n) => new Date(Date.now() - n * 864e5).toISOString(),
  MDP = "une phrase assez longue 7";
let site, A, B, C, E, bea, cleo, edith;
const demander = (cookie, methode, chemin, corps) =>
  new Promise((ok, non) => {
    const r = http.request(
      {
        host: "127.0.0.1",
        port: site.port,
        method: methode,
        path: chemin,
        headers: {
          Host: `localhost:${site.port}`,
          Origin: `http://localhost:${site.port}`,
          Cookie: cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
      },
      (x) => {
        const m = [];
        x.on("data", (d) => m.push(d));
        x.on("end", () => ok({ statut: x.statusCode, vers: x.headers.location || "", corps: Buffer.concat(m).toString() }));
      },
    );
    r.on("error", non);
    r.end(corps);
  });
const entrer = (id) => {
  const { jeton: j } = ouvrirSession(b, id),
    cookie = `veilleur=${j}`,
    jeton = jetonFormulaire(j);
  return {
    id,
    voir: (p) => demander(cookie, "GET", p),
    faire: (p, champs = {}) => demander(cookie, "POST", p, new URLSearchParams({ jeton, ...champs }).toString()),
  };
};

// Un mot qu'on reconnaît partout distingue chaque équipe : zza, zzb, zzc.
const membre = (espace, m, role) =>
  creerUtilisateur(b, { espace, nom: `${m} ${role}`, courriel: `${m}-${role}@essai.test`, mdp: MDP, role });
async function ouvrirEquipe(m) {
  const espace = creerEspace(b, `${m} Fonds`, "boutique");
  return { espace, m, qui: await membre(espace, m, "responsable") };
}
// Les deux travaillent sur S0, S1, S2, S9 et S10. S5 et S6 ne sont qu'à A, S3 et S4 qu'à B. S9 et S10 n'ont jamais bougé, mais A les relie à S7, qui bouge.
async function travailler({ espace, qui, m }) {
  const deA = m === "zza",
    seule = deA ? S[5] : S[3],
    par = `${m} Chef`,
    g = { espace, qui, par, aujourdhui: J },
    etape = (siren, vers, plus) => changerEtape(b, { ...g, siren, vers, ...plus });
  etape(S[0], "discussion");
  prevoir(b, { ...g, siren: S[0], suite: `${m} suite`, echeance: hier(2), provenance: "reseau" });
  etape(S[9], "a_contacter");
  etape(seule, "a_contacter");
  etape(deA ? S[6] : S[4], "loi");
  etape(S[1], "ecartee", { motif: "autre", precision: `${m} raison` });
  etape(S[2], "ecartee", { motif: "pas_vendeur", precision: `${m} ancien motif`, ecartee: hier(200) });
  etape(S[10], "ecartee", { motif: "fonds", ecartee: hier(200) });
  for (const s of [S[0], S[2], seule]) {
    b.faire("INSERT INTO note (espace, siren, auteur, texte, cree) VALUES (?,?,?,?,?)", espace, s, par, `${m} note`, instant());
    b.faire("INSERT INTO controle VALUES (?,?,?,?,?,?,?)", espace, s, "proces", "probleme", `${m} contrôle`, instant(), par);
  }
  for (const s of deA ? [S[0], S[2], S[9], S[10]] : [S[0], S[2]])
    b.faire("INSERT INTO lien VALUES (?,?,?,?)", espace, s, deA ? S[7] : S[8], instant());
  for (const s of [S[0], seule])
    b.faire(
      "INSERT INTO dossier (espace, siren, contenu, ecrit, maj) VALUES (?,?,?,?,?)",
      espace,
      s,
      JSON.stringify({
        verdict: `${m} verdict`,
        resume: `${m} résumé`,
        detient: [],
        sources: [],
        pourquoi: [],
        cloche: [],
        verifie: [],
        reste: [],
      }),
      J,
      instant(),
    );
  // un acte validé sur la société commune, un PDF qui attend sur l'autre
  const acte = lireActe(b, espace, S[0], commencer(b, { espace, siren: S[0], par }));
  enregistrer(
    b,
    acte,
    nettoyer({
      operations: [
        {
          sens: "souscription",
          actions: 2000,
          prix: deA ? 30 : 20,
          capital_avant: 80_000,
          capital_apres: 100_000,
          nominal: 10,
          lignes: [{ nom: `${m} Capital`, actions: 2000 }],
        },
      ],
      clauses: [{ type: "agrement", resume: `${m} clause` }],
    }).contenu,
    hier(60),
  );
  valider(b, acte, par, false);
  deposer(b, { espace, siren: seule, par, corps: pdfEssai([[`${m} pdf`]]) });
  // A a déjà eu son mot hier, retour de S2 compris ; le dernier de B date d'un mois
  for (const n of deA ? [1, 0] : [30, 0])
    b.faire(
      "INSERT INTO courrier (espace, jour, objet, contenu, etat, cree) VALUES (?,?,?,?,'prêt',?)",
      espace,
      hier(n),
      `${m} objet`,
      JSON.stringify({
        objet: `${m} objet`,
        jour: hier(n),
        lues: "",
        revenues: deA ? [S[2]] : [],
        sections: [{ titre: `${m} titre`, societes: [] }],
      }),
      ilYA(n),
    );
  b.faire(
    "INSERT INTO pile (espace, siren, nom, consigne, etat, cree) VALUES (?,?,?,?,?,?)",
    espace,
    numero(deA ? 71 : 72),
    `${m} pile`,
    JSON.stringify({ vers: "a_regarder" }),
    "introuvable",
    instant(),
  );
  inviter(b, espace, `${m}@invite.test`);
  await membre(espace, m, "membre");
}
const PAGES = [
  "/matin",
  "/lundi",
  "/lundi?semaines=4",
  "/lundi.csv",
  "/societes",
  "/societes?chez=suivies",
  "/societes?chez=ecartees",
  "/societes?chez=neuves",
  "/societes.csv",
  ...S.map((s) => `/societe/${s}`),
  ...[0, 2, 5, 9, 10].flatMap((i) => ["appel", "ecarter", "prevoir", "bilan.csv"].map((x) => `/societe/${S[i]}/${x}`)),
  ...[0, 2, 5].map((i) => `/societe/${S[i]}/actes`),
  "/liste",
  "/liste/etat",
  "/criteres",
  "/nuits",
  "/mot",
  "/equipe",
  "/equipe/export",
  "/ajouter",
  `/ajouter?pour=${S[0]}`,
  `/ajouter?pour=${S[2]}`,
];
const photographier = async (qui, pages = PAGES) => {
  b.faire("DELETE FROM essai");
  const l = [];
  for (const p of pages) {
    const r = await qui.voir(p);
    l.push([p, r.statut, r.vers, r.corps]);
  }
  return l;
};
const motDe = (x) => JSON.stringify(composer(b, b.un("SELECT * FROM espace WHERE id = ?", x.espace), J));
// Tout ce qui appartient à une équipe, dans toutes les tables qui portent un numéro d'espace.
const TABLES = b
  .tous("SELECT name FROM sqlite_master WHERE type = 'table'")
  .map((t) => t.name)
  .filter((t) => b.tous(`PRAGMA table_info("${t}")`).some((c) => c.name === "espace"));
const possessions = (espace) => ({
  espace: b.un("SELECT * FROM espace WHERE id = ?", espace),
  ...Object.fromEntries(
    TABLES.map((t) => [
      t,
      b.tous(`SELECT rowid AS rang, * FROM "${t}" WHERE espace = ?`, espace).map(({ activite, visite_precedente, ...x }) => x),
    ]),
  ),
});

// Quelqu'un qui passe, sans compte : ce qu'il voit ne dépend d'aucune équipe.
const passant = { voir: (p) => demander("", "GET", p) },
  VISITE = PAGES.filter((p) => !/^\/(liste|mot|equipe)|\/(actes|ecarter|prevoir)$|[?&]pour=/.test(p));
let vide, vuB, motB, motC, pagesEditeur, vuEditeur, vuPassant;
before(async () => {
  SOURCES.registre = { chercher: async () => [], fiche: async () => null };
  for (const s of S.slice(0, 9)) publier(b, brute(s, hier(40), { capital: 100_000 }), brute(s, hier(5), { capital: 80_000 }));
  b.faire("UPDATE evenement SET lu = ?", ilYA(3));
  b.faire(
    "INSERT INTO organe (siren, cle, nom, siren_organe, qualite, role, vu) VALUES (?, 'essai 8', 'Essai 8', ?, 'Président de SAS', 'president', ?)",
    S[0],
    S[7],
    J,
  );
  A = await ouvrirEquipe("zza");
  B = await ouvrirEquipe("zzb");
  C = await ouvrirEquipe("zzc");
  E = await ouvrirEquipe("zze");
  b.faire("UPDATE utilisateur SET editeur = 1 WHERE id = ?", E.qui);
  site = await demarrer({
    b,
    port: 0,
    dire: () => {},
    planifier: false,
    programme: () => ({
      once() {
        return this;
      },
    }),
  });
  bea = entrer(B.qui);
  cleo = entrer(C.qui);
  edith = entrer(E.qui);
  await photographier(cleo);
  vide = await photographier(cleo);
  motC = motDe(C);
  vuPassant = await photographier(passant, VISITE); // C n'a rien fait, et ne fera rien
  await travailler(B);
  await photographier(bea);
  vuB = await photographier(bea);
  motB = motDe(B);
  pagesEditeur = [`/admin/${B.espace}`, `/admin/${B.espace}/dossier/${S[4]}`];
  vuEditeur = await photographier(edith, pagesEditeur);
  await travailler(A);
});
after(() => site.fermer());
const pareil = (apres, avant, etranger) => {
  for (const [i, [p, ...x]] of apres.entries()) {
    assert.deepEqual(x, avant[i].slice(1), p);
    assert.ok(!etranger.test(x[2]), p);
  }
};

test("chaque table rattachée à une équipe est remplie des deux côtés", () => {
  assert.ok(TABLES.length >= 9);
  for (const x of [A, B])
    for (const [t, l] of Object.entries(possessions(x.espace)))
      assert.ok(t === "espace" ? l : l.length, `${t} : rien chez ${x.m}, l'essai ne prouverait rien`);
});
test("les pages, les exports et le mot du matin d'une équipe ne changent pas quand une autre travaille", async () => {
  assert.ok(vuB.filter(([, , , c]) => /zzb/i.test(c)).length > 20, "ses propres données se voient bien");
  assert.ok([...vuB, ...vide, ...vuEditeur].every(([p, s]) => s === 200 || (s === 303 && p.endsWith("/prevoir"))));
  assert.match(motB, /Vous les suivez/);
  assert.match(motB, /revien/);
  pareil(await photographier(bea), vuB, /zz[ac]/i);
  pareil(await photographier(cleo), vide, /zz[ab]/i);
  pareil(await photographier(edith, pagesEditeur), vuEditeur, /zz[ac]/i);
  assert.ok(vuPassant.length > 20 && vuPassant.every(([, s]) => s === 200));
  pareil(await photographier(passant, VISITE), vuPassant, /zz[a-e]/i);
  assert.equal(motDe(B), motB);
  assert.equal(motDe(C), motC);
});
test("l'éditeur qui prépare le dossier d'une équipe ne tombe pas sur celui d'une autre", async () => {
  const page = (await edith.voir(`/admin/${B.espace}/dossier/${S[5]}`)).corps;
  assert.match(page, /zza Fonds/, "il sait qu'un dossier existe ailleurs");
  assert.ok(!/zza (verdict|résumé)/.test(page), "mais n'en lit pas une ligne ici");
});
test("la première personne d'une nouvelle équipe choisit son métier, même si d'autres équipes existent", async () => {
  const D = creerEspace(b, "zzd Fonds", "reprise"),
    lire = async (espace, m) => (await demander("", "GET", `/invitation/${inviter(b, espace, `${m}@invite.test`, "responsable")}`)).corps;
  assert.match(await lire(D, "zzd"), /value="reprise" checked/);
  assert.ok(!/name="modele"/.test(await lire(C.espace, "zzc-bis")), "les suivantes gardent les critères déjà posés");
});
test("rien de ce que fait une équipe, même avec les numéros de l'autre, ne change une ligne chez elle", async () => {
  const note = b.valeur("SELECT id FROM note WHERE espace = ?", A.espace),
    garde = JSON.stringify(possessions(A.espace)),
    intact = (quoi) => assert.equal(JSON.stringify(possessions(A.espace)), garde, quoi),
    deB = (t, siren) => b.un(`SELECT * FROM ${t} WHERE espace = ? AND siren = ?`, B.espace, siren);
  const faire = async (p, c) => {
    const r = await bea.faire(p, c);
    assert.ok([303, 400].includes(r.statut), `${p} : ${r.statut}`);
    intact(`${p} ${JSON.stringify(c)}`);
  };
  await faire("/liste", { texte: `${S[5]}\n${S[6]}\n${S[7]}`, vers: "a_regarder" });
  for (const i of [5, 6, 7]) assert.equal(deB("suivi", S[i])?.statut, "a_regarder", "suivie ailleurs, la société reste libre ici");
  await faire(`/societe/${S[5]}/controles`, { etat_proces: "probleme", note_proces: "zza contrôle" });
  assert.equal(deB("controle", S[5])?.note, "zza contrôle", "deux équipes peuvent noter la même chose");
  await faire(`/societe/${S[5]}/controles`, { etat_proces: "", note_proces: "" });
  assert.equal(deB("controle", S[5]), undefined);
  const gestes = [
    [S[0], "suivre", { etape: "nda" }],
    [S[0], "suivre", { motif: "chere" }],
    [S[0], "suivre", { annuler: "1" }],
    [S[0], "suivre", { annuler: "1" }],
    [S[0], "suivre", { annuler: "1" }],
    [S[0], "suivre", { annuler: "1" }],
    [S[2], "suivre", { etape: "retirer" }],
    [S[1], "suivre", { etape: "a_regarder" }],
    [S[5], "suivre", { annuler: "1" }],
    [S[5], "suivre", { etape: "retirer" }],
    [S[5], "prevoir", { suite: "zzb", qui: A.qui }],
    [S[6], "suivre", { etape: "a_regarder" }],
    [S[6], "prevoir", { suite: "zzb", qui: A.qui, echeance: J }],
    [S[0], "note", { texte: "zzb autre note" }],
    [S[0], "note-supprimer", { note }],
    [S[0], "controles", { etat_proces: "", note_proces: "" }],
    [S[2], "controles", { etat_proces: "rien", note_proces: "zzb" }],
    [S[0], "delier", { lie: S[7] }],
    [S[0], "delier", { lie: S[8] }],
  ];
  for (const [s, quoi, c] of gestes) await faire(`/societe/${s}/${quoi}`, c);
  assert.equal(deB("suivi", S[6]).suite, "zzb");
  assert.equal(deB("suivi", S[6]).qui, null, "une société ne se confie pas à quelqu'un d'une autre équipe");
  // les actes de A, demandés par leur numéro : ils n'existent pas pour B
  for (const { id, siren } of b.tous("SELECT id, siren FROM acte WHERE espace = ?", A.espace)) {
    const la = `/societe/${siren}/acte/${id}`;
    for (const x of ["", ".pdf"]) assert.equal((await bea.voir(la + x)).statut, 404, la + x);
    for (const [x, c] of [
      ["", { geste: "enregistrer", o0_sens: "rachat" }],
      ["", { geste: "valider" }],
      ["", { geste: "rouvrir" }],
      ["/lire", {}],
      ["/effacer", {}],
    ]) {
      assert.equal((await bea.faire(la + x, c)).statut, 404, la + x);
      intact(la + x);
    }
  }
  for (const [p, c] of [
    ["/criteres", { ca_min: "12" }],
    ["/criteres/modele", { modele: "vide" }],
    ["/equipe/nom", { nom: "zzb Bea" }],
    ["/equipe/invitation-annuler", { courriel: "zza@invite.test" }],
    ["/equipe/inviter", { courriel: "zza@invite.test" }],
    ["/equipe/retirer", { membre: A.qui }],
  ])
    await faire(p, c);
  assert.equal((await edith.faire(`/admin/${B.espace}/acces`, { membre: A.qui })).statut, 404);
  await edith.faire(`/admin/${B.espace}/dossier/${S[0]}`, { effacer: "1" });
  assert.equal(deB("dossier", S[0]), undefined);
  await edith.faire(`/admin/${B.espace}/suspendre`, { etat: "1" });
  await edith.faire(`/admin/${B.espace}/suspendre`, { etat: "0" });
  intact("les gestes de l'éditeur sur B");
  assert.equal((await bea.faire("/equipe/supprimer", { confirme: "zzb Fonds" })).vers, "/");
  assert.equal(b.un("SELECT 1 FROM espace WHERE id = ?", B.espace), undefined);
  for (const t of TABLES) assert.equal(b.valeur(`SELECT count(*) FROM "${t}" WHERE espace = ?`, B.espace), 0, t);
  intact("B efface son espace");
});
