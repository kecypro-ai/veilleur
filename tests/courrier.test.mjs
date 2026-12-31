// Le mot du matin. Aucun vrai mail ne part : le service de mail est un petit serveur ouvert sur cet ordinateur, le temps de l'essai.
import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { baseEssai, brute, espaceEssai, numero, publier } from "./aide.mjs";
import { creerUtilisateur } from "../src/acces.mjs";
import { COURRIER } from "../src/config.mjs";
import { composer, enHtml, envoiBranche, preparerCourriers } from "../src/courrier.mjs";
import { direEvenement, titreFait } from "../src/phrases.mjs";
import { changerEtape } from "../src/suivi.mjs";
import { ajouterJours, jourLocal } from "../src/outils.mjs";

const J = jourLocal(),
  hier = (n) => ajouterJours(J, -n),
  S = numero(1),
  T = numero(2),
  MDP = "une phrase assez longue 7",
  GARDE = { ...COURRIER };
let poste,
  recus = [],
  reponse = 201;
before(async () => {
  poste = http.createServer((q, r) => {
    const m = [];
    q.on("data", (d) => m.push(d));
    q.on("end", () => {
      recus.push({ cle: q.headers["api-key"], ...JSON.parse(Buffer.concat(m)) });
      r.writeHead(typeof reponse === "function" ? reponse(recus.at(-1)) : reponse).end("{}");
    });
  });
  await new Promise((ok) => poste.listen(0, "127.0.0.1", ok));
});
beforeEach(() => {
  recus = [];
  reponse = 201;
  Object.assign(COURRIER, GARDE);
});
after(() => {
  Object.assign(COURRIER, GARDE);
  poste.close();
});
const brancher = () =>
  Object.assign(COURRIER, { cle: "essai", expediteur: "veilleur@essai.test", url: `http://127.0.0.1:${poste.address().port}/` });
const espace = (b, id) => b.un("SELECT * FROM espace WHERE id = ?", id);

test("rien de nouveau : pas de mot, donc pas de mail", async () => {
  const b = baseEssai(2);
  espaceEssai(b);
  assert.equal(await preparerCourriers(b, J), 0);
  assert.equal(b.valeur("SELECT count(*) FROM courrier"), 0);
});
test("sans clé, le mot s'écrit dans le logiciel et rien ne part", async () => {
  const b = baseEssai(2),
    a = espaceEssai(b);
  await creerUtilisateur(b, { espace: a.espace, nom: "A", courriel: "a@essai.test", mdp: MDP });
  publier(b, brute(S, hier(40), { capital: 100_000 }), brute(S, hier(1), { capital: 80_000 }));
  changerEtape(b, { ...a, siren: S, vers: "a_regarder" });
  assert.equal(envoiBranche(), false);
  assert.equal(await preparerCourriers(b, J), 1);
  assert.equal(b.valeur("SELECT etat FROM courrier"), "prêt");
  assert.equal(recus.length, 0);
  const c = JSON.parse(b.valeur("SELECT contenu FROM courrier"));
  assert.equal(c.objet, "Essai 1 a bougé");
  assert.match(c.sections[0].societes[0].faits[0].titre, /baisse de 20,0\s%/);
});
test("avec une clé : un mail par personne qui le veut, une seule fois par jour", async () => {
  brancher();
  const b = baseEssai(2),
    a = espaceEssai(b),
    autre = espaceEssai(b, "Autre");
  for (const [e, c] of [
    [a, "a@essai.test"],
    [a, "sans@essai.test"],
    [autre, "b@essai.test"],
  ])
    await creerUtilisateur(b, { espace: e.espace, nom: c[0].toUpperCase(), courriel: c, mdp: MDP });
  b.faire("UPDATE utilisateur SET matin = 1");
  b.faire("UPDATE utilisateur SET matin = 0 WHERE courriel = 'sans@essai.test'");
  publier(b, brute(S, hier(40), { capital: 100_000 }), brute(S, hier(1), { capital: 80_000 }));
  changerEtape(b, { ...a, siren: S, vers: "a_regarder" });
  b.faire(
    "UPDATE espace SET criteres = ? WHERE id = ?",
    JSON.stringify({ ...JSON.parse(espace(b, autre.espace).criteres), ca_min: 1e9 }),
    autre.espace,
  );
  await preparerCourriers(b, J);
  await preparerCourriers(b, J);
  assert.deepEqual(
    recus.map((r) => r.to[0].email),
    ["a@essai.test"],
    "l'autre équipe n'a rien de neuf, et la deuxième lecture du jour n'écrit rien",
  );
  assert.equal(recus[0].cle, "essai");
  assert.equal(recus[0].sender.email, "veilleur@essai.test");
  assert.equal(b.valeur("SELECT etat FROM courrier"), "envoyé");
  b.faire("UPDATE espace SET suspendu = 1");
  b.faire("DELETE FROM courrier");
  recus = [];
  await preparerCourriers(b, J);
  assert.equal(recus.length, 0, "un client suspendu ne reçoit rien");
});
test("un service de mail en panne n'arrête pas la nuit, et c'est écrit", async () => {
  brancher();
  reponse = 500;
  const b = baseEssai(1),
    a = espaceEssai(b);
  await creerUtilisateur(b, { espace: a.espace, nom: "A", courriel: "a@essai.test", mdp: MDP });
  b.faire("UPDATE utilisateur SET matin = 1");
  publier(b, brute(S, hier(40), { capital: 100_000 }), brute(S, hier(1), { capital: 80_000 }));
  changerEtape(b, { ...a, siren: S, vers: "a_regarder" });
  assert.equal(await preparerCourriers(b, J), 1);
  assert.equal(b.valeur("SELECT etat FROM courrier"), "envoi incomplet");
});
test("plusieurs équipes le même matin : chacune son mot, et la panne de l'une ne touche pas les autres", async () => {
  brancher();
  reponse = (m) => (m.to[0].email.startsWith("panne") ? 500 : 201);
  const b = baseEssai(2),
    a = espaceEssai(b),
    z = espaceEssai(b, "Autre"),
    abimee = espaceEssai(b, "Abîmée"),
    y = espaceEssai(b, "Dernière");
  for (const [e, c] of [
    [a, "a@essai.test"],
    [z, "panne@essai.test"],
    [y, "y@essai.test"],
  ])
    await creerUtilisateur(b, { espace: e.espace, nom: c, courriel: c, mdp: MDP });
  b.faire("UPDATE utilisateur SET matin = 1");
  b.faire("UPDATE espace SET criteres = '{' WHERE id = ?", abimee.espace);
  for (const s of [S, T]) publier(b, brute(s, hier(40), { capital: 100_000 }), brute(s, hier(1), { capital: 80_000 }));
  for (const [e, s] of [
    [a, S],
    [z, T],
    [y, S],
  ])
    changerEtape(b, { ...e, siren: s, vers: "a_regarder" });
  await assert.rejects(
    preparerCourriers(b, J),
    new RegExp(`^Error: 3 mot\\(s\\) écrit\\(s\\), 1 raté\\(s\\)\\. espace ${abimee.espace} : `),
  );
  assert.deepEqual(
    b.tous("SELECT espace, objet, etat FROM courrier ORDER BY espace").map((x) => ({ ...x })),
    [
      { espace: a.espace, objet: "Essai 1 a bougé", etat: "envoyé" },
      { espace: z.espace, objet: "Essai 2 a bougé", etat: "envoi incomplet" },
      { espace: y.espace, objet: "Essai 1 a bougé", etat: "envoyé" },
    ],
  );
});
test("une société écartée qui revient est dite le premier matin, pas tous les matins", () => {
  const b = baseEssai(1),
    a = espaceEssai(b);
  changerEtape(b, { ...a, siren: S, vers: "ecartee", motif: "pas_vendeur", aujourdhui: J, ecartee: hier(200) });
  publier(b, brute(S, hier(300), { capital: 100_000 }), brute(S, hier(3), { capital: 80_000 }));
  const un = composer(b, espace(b, a.espace), hier(1));
  assert.equal(un.objet, "Essai 1 revient");
  assert.equal(un.sections[0].titre, "Elle revient");
  assert.match(un.sections[0].societes[0].faits[0].suite, /pas vendeur/);
  b.faire(
    "INSERT INTO courrier (espace, jour, objet, contenu, etat, cree) VALUES (?,?,?,?,'prêt',?)",
    a.espace,
    hier(1),
    un.objet,
    JSON.stringify(un),
    new Date(Date.now() - 864e5).toISOString(),
  );
  const deux = composer(b, espace(b, a.espace), J);
  assert.ok(!deux || !deux.sections.some((s) => /revien/.test(s.titre)), "le lendemain, on ne la redit pas");
});
test("le mail : un nom piégé reste du texte, et chaque société mène à sa fiche", () => {
  const c = {
      objet: "<script>",
      jour: J,
      lues: "",
      sections: [
        {
          titre: "Vous les suivez",
          societes: [{ siren: S, nom: "<img src=x>", lieu: "Lyon", chiffres: "", faits: [{ titre: "A & B", suite: "" }] }],
        },
      ],
    },
    t = enHtml(c);
  assert.ok(!/<script>|<img/.test(t));
  assert.match(t, new RegExp(`/societe/${S}"`));
  assert.match(t, /A &amp; B/);
});
test("le fait d'une société liée porte son nom, et les noms gardent leur capitale", () => {
  const e = { nature: "capital_baisse", liee: "Essai Holding", detail: { variation: -0.25, avant: 100, apres: 75 } },
    p = { nature: "presidence_societe", liee: "Essai Holding", detail: { nom: "OZINVEST" } };
  assert.match(titreFait(e), /^Essai Holding : le capital baisse de 25,0\s%$/);
  assert.equal(titreFait(p), `Essai Holding : ${direEvenement(p).titre}`);
  assert.match(titreFait(p), /: Ozinvest devient présidente$/i);
  assert.ok(!/: [a-z]/.test(titreFait(p)));
  assert.equal(titreFait({ ...e, liee: undefined }), direEvenement(e).titre);
});
