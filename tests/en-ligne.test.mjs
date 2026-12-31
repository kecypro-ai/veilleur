// Ce qui change le jour où Veilleur est hébergé : une vraie adresse, un serveur frontal devant. L'adresse est inventée, rien ne sort de l'ordinateur.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
Object.assign(process.env, { VEILLEUR_ADRESSE: "https://essai.test", PORT: "5291" });
const { baseEssai } = await import("./aide.mjs"),
  { creerEspace, creerUtilisateur } = await import("../src/acces.mjs"),
  { demarrer } = await import("../src/serveur.mjs"),
  config = await import("../src/config.mjs");

const b = baseEssai(1),
  MDP = "une phrase assez longue 7";
let site;
const demander = ({ methode = "GET", chemin = "/", entetes = {}, corps } = {}) =>
  new Promise((ok, non) => {
    const r = http.request(
      {
        host: "127.0.0.1",
        port: site.port,
        method: methode,
        path: chemin,
        headers: { Host: "essai.test", "X-Forwarded-For": "203.0.113.9", ...entetes },
      },
      (x) => {
        const m = [];
        x.on("data", (d) => m.push(d));
        x.on("end", () => ok({ statut: x.statusCode, entetes: x.headers, vers: x.headers.location, corps: Buffer.concat(m).toString() }));
      },
    );
    r.on("error", non);
    r.end(corps);
  });
const envoyer = (chemin, champs, entetes = {}) =>
  demander({
    methode: "POST",
    chemin,
    corps: new URLSearchParams(champs).toString(),
    entetes: { Origin: "https://essai.test", "Content-Type": "application/x-www-form-urlencoded", ...entetes },
  });
before(async () => {
  site = await demarrer({ b, port: config.PORT, dire: () => {}, planifier: false, programme: () => {} });
});
after(() => site.fermer());

test("en ligne, personne ne peut s'emparer du premier compte, même si le serveur frontal ne dit pas qui demande", async () => {
  for (const e of [{}, { "X-Forwarded-For": undefined }]) {
    const entetes = Object.fromEntries(Object.entries({ "X-Forwarded-For": "203.0.113.9", ...e }).filter(([, v]) => v));
    const nu = (methode, chemin, corps) =>
      new Promise((ok, non) => {
        const r = http.request(
          {
            host: "127.0.0.1",
            port: site.port,
            method: methode,
            path: chemin,
            headers: { Host: "essai.test", Origin: "https://essai.test", "Content-Type": "application/x-www-form-urlencoded", ...entetes },
          },
          (x) => {
            x.resume();
            x.on("end", () => ok(x));
          },
        );
        r.on("error", non);
        r.end(corps);
      });
    assert.equal((await nu("GET", "/premier-compte")).statusCode, 403);
    assert.equal(
      (await nu("POST", "/premier-compte", new URLSearchParams({ nom: "x", courriel: "x@x.test", mdp: MDP }).toString())).statusCode,
      403,
    );
    assert.equal((await nu("GET", "/")).statusCode, 200, "la page publique, rien d'autre");
  }
  assert.equal(b.valeur("SELECT count(*) FROM utilisateur"), 0);
});
test("en ligne : cookie réservé au site et au chiffrement, adresse unique, origine en https", async () => {
  const e = creerEspace(b, "Fonds", "vide");
  await creerUtilisateur(b, { espace: e, nom: "A", courriel: "a@essai.test", mdp: MDP, role: "responsable" });
  const r = await envoyer("/connexion", { courriel: "a@essai.test", mdp: MDP });
  assert.match(r.entetes["set-cookie"][0], /^__Host-veilleur=[\w-]{40,}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
  assert.match(r.entetes["strict-transport-security"], /max-age=31536000/);
  assert.equal((await demander({ entetes: { Host: `localhost:${site.port}` } })).statut, 400);
  assert.equal((await envoyer("/connexion", { courriel: "a@essai.test", mdp: MDP }, { Origin: "http://essai.test" })).statut, 403);
});
test("en ligne : on visite sans compte, mais on n'emporte ni n'ajoute rien", async () => {
  for (const p of ["/matin", "/societes", "/lundi", "/criteres", "/nuits"]) assert.equal((await demander({ chemin: p })).statut, 200, p);
  for (const p of ["/societes.csv", "/lundi.csv", "/ajouter", "/ajouter?q=essai"])
    assert.match((await demander({ chemin: p })).vers, /^\/connexion\?suite=/, p);
  assert.equal((await envoyer("/ajouter", { siren: "000000018" })).statut, 403);
  assert.match(
    (await envoyer("/criteres/modele", { modele: "reprise" })).entetes["set-cookie"][0],
    /^__Host-veilleur-visite=[\w-]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/,
  );
  assert.match((await demander()).corps, /Visiter sans compte/);
});
test("en ligne : le frein compte par visiteur, et une adresse inventée dans l'en-tête ne le trompe pas", async () => {
  b.faire("DELETE FROM essai");
  const essai = (mdp, xff) => envoyer("/connexion", { courriel: "a@essai.test", mdp }, { "X-Forwarded-For": xff });
  for (let i = 0; i < 8; i++) await essai("faux", `198.51.100.${i}, 203.0.113.50`);
  assert.match(
    (await essai(MDP, "198.51.100.99, 203.0.113.50")).corps,
    /Trop d/,
    "seule compte la dernière adresse, écrite par le serveur frontal",
  );
  assert.equal((await essai(MDP, "203.0.113.51")).statut, 303, "un autre visiteur entre");
});
