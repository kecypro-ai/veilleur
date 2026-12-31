// Le serveur : qui a le droit de voir quoi. Une vraie base jetable, un vrai serveur, de vraies demandes ; aucun programme lancé, aucun appel dehors.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { baseEssai, brute, numero, publier, toutLire } from "./aide.mjs";
import { connecter, creerEspace, creerUtilisateur, inviter, jetonFormulaire } from "../src/acces.mjs";
import { emballer } from "../src/liasse.mjs";
import { SOURCES, recalculer } from "../src/moteur.mjs";
import { ajouterJours, instant, jourLocal } from "../src/outils.mjs";
import { demarrer } from "../src/serveur.mjs";
import { ENTETE_CSV, ligneCsv } from "../src/vues/societes.mjs";

const b = baseEssai(4),
  S = numero(1),
  T = numero(2),
  MDP = "une phrase assez longue 7",
  hier = (n) => ajouterJours(jourLocal(), -n),
  lances = [],
  traces = [];
let site, chef, membre, client, A, B;
const demander = ({ methode = "GET", chemin = "/", entetes = {}, corps } = {}) =>
  new Promise((ok, non) => {
    const r = http.request(
      { host: "127.0.0.1", port: site.port, method: methode, path: chemin, headers: { Host: `localhost:${site.port}`, ...entetes } },
      (x) => {
        const m = [];
        x.on("data", (d) => m.push(d));
        x.on("end", () =>
          ok({ statut: x.statusCode, entetes: x.headers, vers: x.headers.location, corps: Buffer.concat(m).toString("utf8") }),
        );
      },
    );
    r.on("error", non);
    r.end(corps);
  });
const FORM = "application/x-www-form-urlencoded",
  origine = () => `http://localhost:${site.port}`;
const envoyer = (chemin, champs = {}, entetes = {}) =>
  demander({
    methode: "POST",
    chemin,
    corps: new URLSearchParams(champs).toString(),
    entetes: { Origin: origine(), "Content-Type": FORM, ...entetes },
  });
// Une personne connectée : son cookie, et le jeton que ses formulaires portent.
async function entrer(courriel, mdp = MDP) {
  const r = await envoyer("/connexion", { courriel, mdp }),
    cookie = r.entetes["set-cookie"]?.[0].split(";")[0];
  if (!cookie) return { refus: r };
  const jeton = jetonFormulaire(cookie.split("=")[1]);
  return {
    cookie,
    jeton,
    reponse: r,
    voir: (chemin, e = {}) => demander({ chemin, entetes: { Cookie: cookie, ...e } }),
    faire: (chemin, champs = {}, e = {}) => envoyer(chemin, { jeton, ...champs }, { Cookie: cookie, ...e }),
  };
}
before(async () => {
  SOURCES.registre = { chercher: async () => [], fiche: async () => null };
  A = creerEspace(b, "Fonds A", "boutique");
  B = creerEspace(b, "Fonds B", "boutique");
  await creerUtilisateur(b, { espace: A, nom: "Chef A", courriel: "chef@a.test", mdp: MDP, role: "responsable", editeur: 1 });
  await creerUtilisateur(b, { espace: A, nom: "Membre A", courriel: "membre@a.test", mdp: MDP });
  await creerUtilisateur(b, { espace: B, nom: "Client B", courriel: "client@b.test", mdp: MDP, role: "responsable" });
  publier(b, brute(S, hier(40), { capital: 100_000 }), brute(S, hier(5), { capital: 80_000 }));
  site = await demarrer({
    b,
    port: 0,
    dire: (t) => traces.push(t),
    planifier: false,
    programme: (...x) => {
      lances.push(x.join(" "));
      return {
        once() {
          return this;
        },
      };
    },
  });
  [chef, membre, client] = await Promise.all(["chef@a.test", "membre@a.test", "client@b.test"].map((c) => entrer(c)));
});
after(async () => {
  await site.fermer();
  assert.deepEqual(
    traces.filter((t) => /erreur|Error/.test(t)),
    [],
    "aucune erreur dans le journal du serveur",
  );
});

const PAGES = [
  "/matin",
  "/lundi",
  "/societes",
  `/societe/${S}`,
  `/societe/${S}/appel`,
  `/societe/${S}/ecarter`,
  `/societe/${S}/actes`,
  "/liste",
  "/criteres",
  "/nuits",
  "/mot",
  "/equipe",
  "/ajouter",
  "/ajouter?q=essai",
  "/sources",
];
const EDITEUR = ["/admin", "/admin/1", `/admin/1/dossier/${S}`];

/* ---------- La porte ---------- */
// Ce qui se lit sans compte, et ce qui en demande un.
const VISITE = [
    "/matin",
    "/lundi",
    "/societes",
    `/societe/${S}`,
    `/societe/${S}/appel`,
    "/criteres",
    "/nuits",
    "/ajouter",
    "/ajouter?q=essai",
    "/sources",
  ],
  FERMEES = [
    `/societe/${S}/ecarter`,
    `/societe/${S}/prevoir`,
    `/societe/${S}/actes`,
    "/liste",
    "/mot",
    "/equipe",
    ...EDITEUR,
    "/equipe/export",
    "/liste/etat",
  ];
test("sans compte, tout ce qui se garde renvoie à la connexion, et le geste est refusé", async () => {
  for (const p of FERMEES) {
    const r = await demander({ chemin: p });
    assert.equal(r.statut, 303, p);
    assert.match(r.vers, /^\/connexion/, p);
    assert.ok(!r.corps.includes("Essai 1"));
  }
  for (const p of ["/", ...VISITE, "/connexion", "/lundi.csv", "/societes.csv", `/societe/${S}/bilan.csv`, "/criteres/compte"]) {
    const r = await demander({ chemin: p });
    assert.equal(r.statut, 200, p);
    assert.ok(!/undefined|\[object |NaN|name="jeton" value="."/.test(r.corps), p);
  }
  assert.ok(
    [...VISITE, ...FERMEES].every((p) => PAGES.concat(EDITEUR, [`/societe/${S}/prevoir`, "/equipe/export", "/liste/etat"]).includes(p)) &&
      PAGES.every((p) => VISITE.concat(FERMEES).includes(p)),
    "chaque page est rangée d'un côté ou de l'autre",
  );
  for (const [p, c] of [
    ["note", { texte: "x" }],
    ["prevoir", { suite: "x" }],
    ["controles", {}],
    ["delier", {}],
    ["actes/main", {}],
  ])
    assert.equal((await envoyer(`/societe/${S}/${p}`, c)).statut, 403, p);
  for (const p of ["/liste", "/equipe/nom", "/nuits/lancer", "/deconnexion", "/admin/espace"])
    assert.equal((await envoyer(p, {})).statut, 403, p);
  assert.equal((await envoyer(`/societe/${S}/suivre`, { etape: "a_regarder" })).statut, 403);
});
test("une demande venue d'ailleurs est refusée avant tout", async () => {
  assert.equal((await demander({ entetes: { Host: "autre.example" } })).statut, 400, "nom de site inconnu");
  const corps = new URLSearchParams({ jeton: chef.jeton, etape: "a_regarder" }).toString(),
    chemin = `/societe/${S}/suivre`,
    base = { Cookie: chef.cookie, "Content-Type": FORM };
  assert.equal((await demander({ methode: "POST", chemin, corps, entetes: base })).statut, 403, "sans origine");
  assert.equal(
    (await demander({ methode: "POST", chemin, corps, entetes: { ...base, Origin: "https://autre.example" } })).statut,
    403,
    "origine étrangère",
  );
  assert.equal((await demander({ methode: "POST", chemin, corps, entetes: { ...base, Origin: "null" } })).statut, 403);
  assert.equal((await envoyer(chemin, { etape: "a_regarder" }, { Cookie: chef.cookie })).statut, 403, "sans jeton");
  assert.equal(
    (await envoyer(chemin, { jeton: client.jeton, etape: "a_regarder" }, { Cookie: chef.cookie })).statut,
    403,
    "jeton d'une autre session",
  );
  assert.equal(b.valeur("SELECT count(*) FROM suivi"), 0);
  assert.equal((await demander({ methode: "DELETE", chemin: "/matin", entetes: { Cookie: chef.cookie } })).statut, 405);
  assert.equal((await demander({ chemin: "/%E0%A4%A" })).statut, 400);
  assert.equal((await demander({ chemin: "/f/../src/config.mjs" })).statut, 404);
  assert.equal((await demander({ chemin: "/f/..%2Fpackage.json" })).statut, 404);
  assert.equal((await envoyer("/connexion", {}, { "Content-Type": "application/json" })).statut, 415);
  assert.equal((await envoyer("/connexion", { courriel: "x".repeat(210_000) })).statut, 413);
});
test("chaque réponse porte ses protections, et le cookie est inaccessible aux scripts", async () => {
  for (const r of [await demander(), await chef.voir("/matin"), await demander({ chemin: "/rien" })]) {
    assert.match(r.entetes["content-security-policy"], /default-src 'none'.*script-src 'self'.*frame-ancestors 'none'/);
    assert.equal(r.entetes["x-content-type-options"], "nosniff");
    assert.equal(r.entetes["cache-control"], "no-store");
  }
  assert.match(chef.reponse.entetes["set-cookie"][0], /^veilleur=[\w-]{40,}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+$/);
  const jeton = chef.cookie.split("=")[1];
  assert.ok(!toutLire(b).includes(jeton), "la base ne garde que l'empreinte");
  assert.ok(!toutLire(b).includes(MDP));
});
test("toutes les pages s'ouvrent, sans style ni script glissés dans la page", async () => {
  for (const [qui, l] of [
    [chef, [...PAGES, ...EDITEUR]],
    [membre, PAGES],
    [client, PAGES],
  ])
    for (const p of l) {
      const r = await qui.voir(p);
      assert.equal(r.statut, 200, p);
      assert.ok(!/ style=|<style|<script(?! src="\/f\/)| on\w+="/.test(r.corps), p);
      assert.match(r.corps, /<html lang="fr"/);
      assert.ok(
        !/undefined|\[object |NaN/.test(r.corps.replace(/<script[\s\S]*?<\/script>/g, "")),
        `${p} : une valeur manquante est écrite telle quelle`,
      );
    }
});
test("les pages de l'éditeur n'existent pas pour les autres", async () => {
  for (const qui of [membre, client]) for (const p of EDITEUR) assert.equal((await qui.voir(p)).statut, 404, p);
  assert.equal((await client.faire("/nuits/lancer")).statut, 404);
  assert.equal((await client.faire("/admin/espace", { nom: "x", courriel: "x@x.test" })).statut, 404);
  assert.equal((await membre.faire("/equipe/inviter", { courriel: "y@y.test" })).statut, 403);
  assert.equal((await membre.faire("/equipe/supprimer", { confirme: "Fonds A" })).statut, 403);
  assert.deepEqual(lances, []);
});

test("le prix payé : sur la fiche, la fiche d'appel et l'export, avec ce qui manque", async () => {
  const P = numero(4),
    an = Number(jourLocal().slice(0, 4)) - 2,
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
  const fiche = (await client.voir(`/societe/${P}`)).corps;
  assert.match(fiche, /Au moins 11,0\u00a0M€ pour toute la société/);
  assert.match(fiche, /1,0\u00a0M€ entré pour 9,1\u00a0% d(?:'|&#39;)actions nouvelles/);
  assert.match(fiche, /de 3 à 17\s% en dessous/);
  const appel = (await client.voir(`/societe/${P}/appel`)).corps;
  assert.match(appel, /Quel prix les actionnaires ont-ils en tête/);
  assert.match((await client.voir("/societes.csv?q=Essai+4")).corps, /;11000000;/);
  assert.equal(ligneCsv({ siren: P }, null, null, "").length, ENTETE_CSV.length, "une valeur par colonne");
  assert.doesNotMatch((await client.voir(`/societe/${S}`)).corps, /de 3 à 17/, "pas de prix, pas d'explication du prix");
});

/* ---------- Une équipe ne voit jamais le travail d'une autre ---------- */
test("suivi, notes, dossier, listes, exports : chacun chez soi", async () => {
  assert.equal((await chef.faire(`/societe/${S}/suivre`, { etape: "discussion" })).statut, 303);
  await chef.faire(`/societe/${S}/note`, { texte: "Note secrète de A" });
  await chef.faire(`/societe/${S}/prevoir`, { suite: "Rappel secret de A", echeance: jourLocal() });
  await chef.faire(`/societe/${T}/suivre`, { motif: "fonds", precision: "Raison secrète de A" });
  b.faire(
    "INSERT INTO dossier (espace, siren, contenu, ecrit, maj) VALUES (?,?,?,?,?)",
    A,
    S,
    JSON.stringify({ verdict: "Dossier secret de A", detient: [], sources: [] }),
    jourLocal(),
    instant(),
  );
  b.faire("INSERT INTO lien VALUES (?,?,?,?)", A, S, T, instant());
  b.faire("INSERT INTO controle VALUES (?,?,?,?,?,?,?)", A, S, "litiges", "vu", "Contrôle secret de A", instant(), "Chef A");
  for (const s of [S, T]) await client.faire(`/societe/${s}/suivre`, { etape: "a_regarder" }); // les mêmes sociétés, chez B
  for (const p of [`/societe/${S}`, "/lundi", "/lundi.csv"])
    assert.match((await membre.voir(p)).corps, /Note secrète de A/, `${p} : l'équipe partage`);
  for (const p of [
    ...PAGES,
    "/lundi.csv",
    "/societes.csv",
    "/societes?chez=suivies",
    "/societes?chez=ecartees",
    "/equipe/export",
    "/liste/etat",
  ]) {
    const r = await client.voir(p);
    assert.ok(!/secr[eè]t|Chef A|Membre A|Fonds A|a\.test/i.test(r.corps), p);
  }
  const note = b.valeur("SELECT id FROM note");
  await client.faire(`/societe/${S}/note-supprimer`, { note });
  assert.equal(b.valeur("SELECT count(*) FROM note"), 1);
  assert.equal((await client.faire(`/societe/${S}/suivre`, { annuler: "1" })).statut, 303);
  assert.equal((await client.faire(`/societe/${S}/suivre`, { annuler: "1" })).statut, 400, "plus rien à annuler chez B");
  await client.faire(`/societe/${T}/suivre`, { annuler: "1" });
  assert.equal(b.valeur("SELECT count(*) FROM suivi"), 2);
  const chefA = b.valeur("SELECT id FROM utilisateur WHERE courriel = 'membre@a.test'");
  await client.faire("/equipe/retirer", { membre: chefA });
  assert.equal(b.valeur("SELECT count(*) FROM utilisateur"), 3);
  await client.faire(`/societe/${S}/suivre`, { etape: "a_regarder" });
  await client.faire(`/societe/${S}/prevoir`, { qui: chefA, suite: "ok" });
  assert.equal(b.valeur("SELECT qui FROM suivi WHERE espace = ?", B), null);
  const x = JSON.parse((await client.voir("/equipe/export")).corps);
  assert.deepEqual([x.espace.nom, x.equipe.length, x.suivis.length, x.notes.length, x.dossiers.length], ["Fonds B", 1, 1, 0, 0]);
  assert.equal(JSON.parse((await chef.voir("/equipe/export")).corps).notes[0].texte, "Note secrète de A");
});

/* ---------- Ce que les gens écrivent ---------- */
test("un texte piégé reste du texte, dans la page comme dans Excel", async () => {
  const PIEGE = `<img src=x onerror=alert(1)>"'&`;
  await chef.faire(`/societe/${S}/note`, { texte: PIEGE });
  const f = await chef.voir(`/societe/${S}`);
  assert.ok(!f.corps.includes("<img src=x"));
  assert.ok(f.corps.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(!(await chef.voir(`/societes?q=${encodeURIComponent(PIEGE)}`)).corps.includes("<img src=x"));
  assert.ok(!(await chef.voir(`/ajouter?q=${encodeURIComponent(PIEGE)}`)).corps.includes("<img src=x"));
  await chef.faire(`/societe/${S}/prevoir`, { suite: '=CMD("calc")!A1; puis "suite"', echeance: jourLocal() });
  const c = (await chef.voir("/lundi.csv")).corps;
  assert.equal(c.charCodeAt(0), 0xfeff, "Excel reconnaît les accents");
  assert.ok(c.includes(`"'=CMD(""calc"")!A1; puis ""suite"""`));
  assert.ok(!/(^|;|")=/m.test(c.replaceAll(`"'=`, "")));
});
test("après une connexion, on ne part jamais vers un autre site", async () => {
  for (const [suite, lieu] of [
    ["//autre.example", "/matin"],
    ["https://autre.example/", "/matin"],
    ["/\\autre.example", "/matin"],
    ["/\t/autre.example", "/matin"],
    ["/.//autre.example", "/matin"],
    ["/x/..//autre.example", "/matin"],
    ["/%2e//autre.example", "/matin"],
    ["/lundi?semaines=2", "/lundi?semaines=2"],
  ])
    assert.equal((await envoyer("/connexion", { courriel: "client@b.test", mdp: MDP, suite })).vers, lieu, suite);
  assert.equal((await chef.faire("/theme", { theme: "sombre", retour: "https://autre.example" })).vers, "/matin");
});
test("une société écartée depuis la page revient par le même bouton, sans JavaScript et avec", async () => {
  const r = await client.faire(`/societe/${T}/suivre`, { motif: "chere", retour: "/societes" });
  assert.equal(r.vers, `/societes?ok=ecartee&sur=${T}`);
  assert.match((await client.voir(r.vers)).corps, /trop chère/);
  const sans = await client.faire(`/societe/${T}/suivre`, { etape: "ecartee" });
  assert.match(sans.vers, /ecarter.*erreur=motif/, "sans motif, on le demande");
  const d = await client.faire(`/societe/${T}/suivre`, { annuler: "1", retour: "/societes" }, { "X-Direct": "1" });
  assert.equal(d.statut, 200);
  assert.match(d.corps, /data-actions/);
  assert.equal(b.valeur("SELECT count(*) FROM suivi WHERE espace = ? AND siren = ?", B, T), 0);
  assert.equal((await client.faire(`/societe/${numero(99)}/suivre`, { etape: "loi" })).statut, 404);
});

/* ---------- Les comptes ---------- */
test("une invitation ne sert qu'une fois, et pas après sa date", async () => {
  const lien = `/invitation/${inviter(b, B, "nouveau@b.test")}`;
  assert.equal((await demander({ chemin: lien })).statut, 200);
  assert.match((await envoyer(lien, { nom: "Nouveau", mdp: "court" })).corps, /au moins 12 caractères/);
  assert.match((await envoyer(lien, { nom: "Nouveau", mdp: "aaaaaaaaaaaaaaa" })).corps, /trop simple/);
  const deux = await Promise.all([envoyer(lien, { nom: "Nouveau", mdp: MDP }), envoyer(lien, { nom: "Nouveau", mdp: MDP })]);
  assert.deepEqual(deux.map((r) => r.statut).sort(), [303, 410], "deux clics en même temps : un seul compte");
  assert.equal(b.valeur("SELECT count(*) FROM utilisateur WHERE courriel = 'nouveau@b.test'"), 1);
  assert.equal(b.valeur("SELECT espace FROM utilisateur WHERE courriel = 'nouveau@b.test'"), B);
  assert.equal((await demander({ chemin: lien })).statut, 410);
  const vieux = `/invitation/${inviter(b, B, "tard@b.test")}`;
  b.faire("UPDATE invitation SET expire = '2020-01-01' WHERE courriel = 'tard@b.test'");
  assert.equal((await demander({ chemin: vieux })).statut, 410);
  assert.equal((await demander({ chemin: `/invitation/${"x".repeat(43)}` })).statut, 410);
});
test("huit mauvais mots de passe, puis il faut attendre, même avec le bon", async () => {
  const essai = (mdp) => envoyer("/connexion", { courriel: "membre@a.test", mdp }),
    l = await Promise.all(Array.from({ length: 8 }, () => essai("mauvais mot de passe")));
  assert.ok(l.every((r) => /incorrect/.test(r.corps) && !r.entetes["set-cookie"]));
  assert.match((await essai(MDP)).corps, /quart d'heure|quart d&#39;heure/);
  const inconnu = await envoyer("/connexion", { courriel: "personne@x.test", mdp: "x" });
  assert.match(inconnu.corps, /Adresse ou mot de passe incorrect/, "rien ne dit si l'adresse existe");
  b.faire("UPDATE essai SET quand = quand - 1000000");
  assert.equal((await essai(MDP)).statut, 303);
});
test("une rafale en parallèle ne passe pas au travers du frein, et n'enferme personne dehors", async () => {
  b.faire("DELETE FROM essai");
  const l = await Promise.all(
    Array.from({ length: 25 }, (_, i) => envoyer("/connexion", { courriel: "membre@a.test", mdp: `faux mot de passe ${i}` })),
  );
  assert.equal(l.filter((r) => /incorrect/.test(r.corps)).length, 8);
  assert.equal(l.filter((r) => /Trop d/.test(r.corps)).length, 17);
  assert.ok((await connecter(b, "membre@a.test", MDP, "10.0.0.7")).utilisateur, "la vraie personne, depuis une autre machine");
  assert.equal(b.valeur("SELECT count(*) FROM essai WHERE cle LIKE 'm:10.0.0.7%'"), 0, "réussir n'use pas les essais des collègues");
  b.faire("DELETE FROM essai");
});
test("une page qui casse ne montre rien, et une clé n'entre jamais dans le journal", async () => {
  const cle = inviter(b, B, "casse@b.test"),
    vrai = b.un,
    avant = traces.length;
  b.un = function (q, ...x) {
    if (/FROM invitation/.test(q)) throw new Error("panne provoquée");
    return vrai.call(this, q, ...x);
  };
  try {
    const r = await demander({ chemin: `/invitation/${cle}` });
    assert.equal(r.statut, 500);
    assert.ok(!/panne provoquée|\.mjs|node:/.test(r.corps));
  } finally {
    b.un = vrai;
  }
  const neuves = traces.splice(avant);
  assert.equal(neuves.length, 1);
  assert.match(neuves[0], /panne provoquée/);
  assert.ok(!neuves[0].includes(cle));
});
test("se déconnecter, changer de mot de passe, suspendre un client : les portes se ferment", async () => {
  const un = await entrer("client@b.test"),
    deux = await entrer("client@b.test");
  await un.faire("/deconnexion");
  assert.equal((await un.voir("/equipe")).statut, 303, "la session n'existe plus");
  assert.equal((await deux.voir("/equipe")).statut, 200);
  const trois = await entrer("client@b.test");
  assert.match((await trois.faire("/equipe/mdp", { ancien: "faux", nouveau: "une autre phrase longue 8" })).vers, /erreur=mdp/);
  assert.match((await trois.faire("/equipe/mdp", { ancien: MDP, nouveau: "une autre phrase longue 8" })).vers, /ok=mdp/);
  assert.equal((await deux.voir("/equipe")).statut, 303, "les autres appareils sont déconnectés");
  assert.equal((await trois.voir("/equipe")).statut, 200);
  assert.match((await chef.faire(`/admin/${B}/suspendre`, { etat: "1" })).vers, /suspendu/);
  assert.equal((await trois.voir("/equipe")).statut, 303);
  assert.match((await entrer("client@b.test", "une autre phrase longue 8")).refus.corps, /suspendu/);
  await chef.faire(`/admin/${B}/suspendre`, { etat: "0" });
  assert.equal((await trois.voir("/equipe")).statut, 200);
  assert.equal((await chef.faire(`/admin/${A}/suspendre`, { etat: "1" })).statut, 403, "on ne se ferme pas la porte à soi-même");
});
test("le premier compte ne se crée qu'une fois, et seulement sur cet ordinateur", async () => {
  assert.equal((await demander({ chemin: "/premier-compte" })).vers, "/");
  assert.equal((await envoyer("/premier-compte", { nom: "x", courriel: "x@x.test", mdp: MDP })).statut, 403);
  const vide = baseEssai(1),
    s = await demarrer({ b: vide, port: 0, dire: () => {}, planifier: false, programme: () => {} }),
    garde = site;
  site = s;
  try {
    assert.equal((await demander()).vers, "/matin", "on visite d'abord");
    assert.equal(
      (await demander({ chemin: "/premier-compte", entetes: { "X-Forwarded-For": "10.0.0.1" } })).statut,
      403,
      "venu d'un autre ordinateur",
    );
    assert.equal((await envoyer("/premier-compte", { nom: "x", courriel: "x@x.test", mdp: MDP })).statut, 303);
    assert.equal(vide.valeur("SELECT editeur FROM utilisateur"), 1);
  } finally {
    site = garde;
    await s.fermer();
  }
});
test("supprimer un espace efface tout ce qu'il contenait, et rien d'autre", async () => {
  const d = await entrer("client@b.test", "une autre phrase longue 8");
  assert.match((await d.faire("/equipe/supprimer", { confirme: "Fonds" })).vers, /erreur/);
  await d.faire("/equipe/supprimer", { confirme: "Fonds B" });
  for (const t of ["utilisateur", "suivi", "etape", "note", "invitation"])
    assert.equal(b.valeur(`SELECT count(*) FROM ${t} WHERE espace = ?`, B), 0, t);
  assert.equal(b.valeur("SELECT count(*) FROM suivi WHERE espace = ?", A), 2);
  assert.equal(b.valeur("SELECT count(*) FROM societe"), 4);
  assert.equal((await chef.faire("/equipe/supprimer", { confirme: "Fonds A" })).statut, 403, "l'espace de l'éditeur reste");
});
test("lancer une lecture ouvre un seul programme à part", async () => {
  lances.length = 0;
  assert.match((await chef.faire("/nuits/lancer")).vers, /ok=lecture/);
  assert.match((await chef.faire("/nuits/lancer")).vers, /ok=occupe/);
  assert.deepEqual(lances, ["nuit"]);
});
