// La visite : tout se lit sans compte, rien ne se garde ailleurs que dans le navigateur. Le geste qui demande un compte se fait une fois le compte créé.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { baseEssai, brute, numero, publier, toutLire } from "./aide.mjs";
import { lireCriteres, MODELES, MOUVEMENTS } from "../src/criteres.mjs";
import { METIERS, REGIONS } from "../src/metiers.mjs";
import { emballer } from "../src/liasse.mjs";
import { recalculer, SOURCES } from "../src/moteur.mjs";
import { ajouterJours, jourLocal } from "../src/outils.mjs";
import { demarrer } from "../src/serveur.mjs";
import { ecrireVisite, lireVisite } from "../src/visite.mjs";

const S = numero(1),
  T = numero(2),
  MDP = "une phrase assez longue 7",
  hier = (n) => ajouterJours(jourLocal(), -n),
  temoin = (r) =>
    /^veilleur-visite=([\w-]*)/.exec((r.entetes["set-cookie"] || []).find((c) => c.startsWith("veilleur-visite=")) || "")?.[1];
let b, site;
const parler =
  (s) =>
  (methode, chemin, champs, cookie = "") =>
    new Promise((ok, non) => {
      const r = http.request(
        {
          host: "127.0.0.1",
          port: s.port,
          method: methode,
          path: chemin,
          headers: {
            Host: `localhost:${s.port}`,
            Origin: `http://localhost:${s.port}`,
            Cookie: cookie,
            "Content-Type": "application/x-www-form-urlencoded",
          },
        },
        (x) => {
          const m = [];
          x.on("data", (d) => m.push(d));
          x.on("end", () =>
            ok({
              statut: x.statusCode,
              entetes: x.headers,
              vers: x.headers.location || "",
              corps: Buffer.concat(m).toString().replace(/&#39;/g, "'"),
            }),
          );
        },
      );
      r.on("error", non);
      r.end(champs ? new URLSearchParams(champs).toString() : undefined);
    });
let demander;
const visite = (v) => `veilleur-visite=${v}`;
before(async () => {
  SOURCES.registre = { chercher: async () => [], fiche: async () => null };
  b = baseEssai(3);
  publier(b, brute(S, hier(40), { capital: 100_000 }), brute(S, hier(5), { capital: 80_000 }));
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
  demander = parler(site);
});
after(() => site.fermer());

test("le témoin d'une visite est relu comme une saisie : rien d'étrange ne passe", () => {
  const defaut = MODELES[0].criteres,
    ecrire = (t) => Buffer.from(t).toString("base64url");
  for (const x of [undefined, "", "%%%", "é", "x".repeat(5000), ecrire("modele=inconnu&theme=<script>"), ecrire('{"a":1}')])
    assert.deepEqual([lireVisite(x).criteres, lireVisite(x).theme], [defaut, "auto"], String(x).slice(0, 20));
  const v = lireVisite(ecrire("propres=1&metier=logiciel&metier=<img>&ebe_min=abc&ca_min=5&ca_max=1e99&region=zz&theme=sombre"));
  assert.deepEqual(
    [v.criteres.metiers, v.criteres.regions, v.criteres.ebe_min, v.criteres.ca_min, v.theme, v.modele],
    [["logiciel"], [], null, 5e6, "sombre", null],
  );
  const w = lireVisite(ecrireVisite(v, { theme: "clair" }));
  assert.deepEqual(w.criteres, v.criteres, "changer l'affichage garde les critères");
  assert.equal(w.theme, "clair");
  assert.equal(lireVisite(ecrireVisite(w, { modele: "reprise" })).theme, "clair", "changer de métier garde l'affichage");
  assert.ok(
    ecrireVisite(v, { champs: new URLSearchParams(Array.from({ length: 5000 }, (_, i) => ["metier", `x${i}`])) }).length < 3600,
    "un envoi énorme ne gonfle pas le témoin",
  );
  const tout = new URLSearchParams([
      ...METIERS.map((m) => ["metier", m.cle]),
      ...Object.keys(REGIONS).map((r) => ["region", r]),
      ...MOUVEMENTS.map((m) => ["mouvement", m.cle]),
      ...["ebe_min", "ebe_max", "ebit_min", "ca_min", "ca_max", "croissance_min", "marge_min", "investisseur_min"].map((k) => [k, "9,25"]),
      ["salaries_min", "10"],
      ["salaries_max", "199"],
      ["sans_procedure", "1"],
      ["sans_filiale", "1"],
    ]),
    x = ecrireVisite(v, { champs: tout });
  assert.ok(x.length < 3600, `${x.length} caractères`);
  assert.deepEqual(lireVisite(x).criteres, lireCriteres(tout), "tout cocher tient dans le témoin");
});
test("au premier double-clic, on arrive directement sur le matin, et tout se lit", async () => {
  assert.equal((await demander("GET", "/")).vers, "/matin");
  const avant = toutLire(b);
  for (const p of [
    "/matin",
    "/lundi",
    "/societes",
    "/societes?q=essai",
    `/societe/${S}`,
    `/societe/${S}/appel`,
    "/criteres",
    "/nuits",
    "/sources",
    "/criteres/compte?ca_min=1",
    "/ajouter",
  ]) {
    const r = await demander("GET", p);
    assert.equal(r.statut, 200, p);
    assert.ok(
      !/undefined|\[object |NaN|action="\/(societe\/|liste|equipe|deconnexion)/.test(r.corps),
      `${p} : aucun bouton qui mènerait à un refus`,
    );
  }
  assert.equal(toutLire(b), avant, "visiter n'écrit rien dans la base");
  const f = (await demander("GET", `/societe/${S}`)).corps;
  assert.match(f, new RegExp(`href="/premier-compte\\?suite=%2Fsociete%2F${S}&amp;suivre=${S}"`));
  assert.match(f, /Le capital baisse de 20,0/);
  assert.ok(!f.includes("Notes de l'équipe"));
  assert.match((await demander("GET", "/matin")).corps, /Vous visitez sans compte/);
});
test("37 M€ de dettes : la fiche dit combien vient des banques, et ce qui est arrivé la même année", async () => {
  // une société d'exploitation rachetée : le nouveau propriétaire lui prête l'argent, elle achète des titres
  const poser = (a, l) => {
    const EC = l.DU + l.DV + l.DX,
      DL = l.DA + (l.DB || 0) + l.DH + l.DI;
    b.faire(
      "INSERT INTO liasse VALUES (?,?,?,?,?)",
      T,
      `${a}-12-31`,
      "C",
      "Public",
      emballer({ ...l, CJ: l.CF, DL, EC, EE: DL + EC, "CO-1A": DL + EC, HN: l.DI, FL: 60_000_000 }),
    );
  };
  poser(2023, { CF: 7_000_000, CU: 1_000, DA: 42_000, DH: 3_000_000, DI: 9_500_000, DU: 160_000, DV: 5_200_000, DX: 9_500_000 });
  poser(2024, {
    CF: 11_700_000,
    CU: 44_400_000,
    DA: 1_370_000,
    DB: 11_930_000,
    DH: 12_500_000,
    DI: 12_300_000,
    DU: 264_000,
    DV: 36_704_000,
    DX: 13_800_000,
    GR: 1_058_000,
  });
  recalculer(b, T);
  const f = (await demander("GET", `/societe/${T}`)).corps.replace(/<\/?strong>/g, "");
  assert.match(
    f,
    /11,7\sM€ de trésorerie et 37,0\sM€ de dettes financières, dont 264\sk€ seulement dans la case des banques, soit 25,3\sM€ de dette nette\./,
    "pas de multiple d'EBE sur un prêt du groupe",
  );
  assert.match(f, /Elle paie environ 5,0\s% d'intérêts par an\. Le bilan ne nomme pas le prêteur/);
  assert.match(
    f,
    /36,7\sM€ de dettes sans nom de prêteur, dans la case «\sdivers/,
    "et c'est dit dans « Ce qui cloche », sur toutes les fiches",
  );
  assert.match(
    f,
    /Sur l'exercice 2024, 44,4\sM€ de titres d'autres sociétés sont entrés au bilan, et 31,6\sM€ de dettes financières en plus/,
  );
  assert.match(f, /dont divers <small>DV<\/small>/);
  assert.match(f, /<dt>Dette nette(?: 2024)?<\/dt><dd>25,3\sM€<small class="sous-chiffre">dont banques\s: 264\sk€<\/small>/);
  assert.match((await demander("GET", `/societe/${T}/appel`)).corps, /Qui a prêté les 36,7\sM€ rangés dans «\sdettes diverses/);
});
test("les critères et l'affichage d'un visiteur restent dans son navigateur", async () => {
  const r = await demander("POST", "/criteres/modele", { modele: "reprise" });
  assert.match(r.vers, /^\/criteres\?ok=criteres$/);
  const c = temoin(r);
  assert.match((await demander("GET", "/criteres", null, visite(c))).corps, /value="reprise" aria-pressed="true"/);
  assert.match((await demander("GET", "/criteres")).corps, /value="croissance" aria-pressed="true"/, "un autre navigateur garde les siens");
  const d = temoin(await demander("POST", "/criteres", { metier: "logiciel", ca_min: "7", inconnu: "x" }, visite(c)));
  assert.match((await demander("GET", "/criteres", null, visite(d))).corps, /name="ca_min"[^>]*value="7"/);
  assert.match((await demander("GET", "/matin", null, visite(d))).corps, /CA d'au moins 7/);
  const e = temoin(await demander("POST", "/theme", { theme: "sombre", retour: "/lundi" }, visite(d)));
  assert.match((await demander("GET", "/lundi", null, visite(e))).corps, /data-theme="sombre"/);
  assert.match((await demander("GET", "/criteres", null, visite(e))).corps, /name="ca_min"[^>]*value="7"/);
  assert.equal((await demander("POST", "/criteres/modele", { modele: "rien" })).statut, 400);
  assert.equal(b.valeur("SELECT count(*) FROM espace"), 0);
});
test("« Suivre » mène au compte, et la société est suivie dès qu'il est créé, avec les critères de la visite", async () => {
  const c = temoin(
      await demander(
        "POST",
        "/criteres",
        { metier: "logiciel", ca_min: "7" },
        visite(temoin(await demander("POST", "/theme", { theme: "sombre" }))),
      ),
    ),
    la = `/premier-compte?suite=${encodeURIComponent(`/societe/${S}`)}&suivre=${S}`,
    p = (await demander("GET", la, null, visite(c))).corps;
  assert.match(p, /Pour suivre Essai 1, il faut un compte/);
  assert.match(p, /value="visite" checked/);
  assert.match(p, new RegExp(`<a href="/societe/${S}">Continuer sans compte`));
  assert.match(
    (await demander("GET", `/premier-compte?suite=${encodeURIComponent(`/societe/${S}/actes`)}`)).corps,
    new RegExp(`<a href="/societe/${S}">Continuer sans compte`),
    "une page fermée ne ramène pas ici",
  );
  const pas = (await demander("GET", "/premier-compte?suite=//autre.example&suivre=999999999")).corps;
  assert.match(pas, /<a href="\/matin">Continuer sans compte/);
  assert.ok(!/autre\.example|name="suivre"/.test(pas));
  const champs = { nom: "Chef", courriel: "chef@essai.test", espace: "Fonds", modele: "visite", suite: `/societe/${S}`, suivre: S },
    non = await demander("POST", "/premier-compte", { ...champs, mdp: "court" }, visite(c));
  assert.equal(non.statut, 400);
  assert.match(non.corps, /name="suivre" value="/, "une erreur de saisie n'oublie pas le geste");
  const r = await demander("POST", "/premier-compte", { ...champs, mdp: MDP }, visite(c));
  assert.equal(r.vers, `/societe/${S}?ok=suivie&sur=${S}`);
  assert.equal(temoin(r), "", "le témoin de visite s'efface");
  assert.deepEqual({ ...b.un("SELECT siren, statut FROM suivi") }, { siren: S, statut: "a_regarder" });
  assert.equal(JSON.parse(b.valeur("SELECT criteres FROM espace")).ca_min, 7e6);
  assert.equal(b.valeur("SELECT theme FROM utilisateur"), "sombre");
});
test("ensuite, le même bouton mène à la connexion, sans déranger ce qui est déjà rangé", async () => {
  const f = (await demander("GET", `/societe/${T}`)).corps;
  assert.match(f, /href="\/connexion\?suite=/);
  assert.equal((await demander("GET", "/premier-compte")).vers, "/");
  assert.match((await demander("GET", "/")).corps, /Visiter sans compte/);
  assert.equal((await demander("GET", "/liste")).vers, "/connexion?suite=%2Fliste");
  const entrer = (suivre, suite = "") => demander("POST", "/connexion", { courriel: "chef@essai.test", mdp: MDP, suivre, suite });
  assert.equal((await entrer(T)).vers, `/societe/${T}?ok=suivie&sur=${T}`);
  b.faire("UPDATE suivi SET statut = 'loi' WHERE siren = ?", S);
  await entrer(S, "/matin");
  assert.equal(b.valeur("SELECT statut FROM suivi WHERE siren = ?", S), "loi", "une société déjà avancée ne recule pas");
  assert.equal((await entrer("", "//autre.example")).vers, "/matin");
});
test("la visite se ferme d'un réglage", async () => {
  const c = baseEssai(1),
    s = await demarrer({ b: c, port: 0, dire: () => {}, planifier: false, programme: () => {}, visite: false }),
    dit = parler(s);
  try {
    assert.equal((await dit("GET", "/")).vers, "/premier-compte");
    assert.match((await dit("GET", "/premier-compte")).corps, /Ouvrir Veilleur/);
    assert.equal((await dit("GET", "/matin")).vers, "/premier-compte");
    assert.equal((await dit("POST", "/criteres/modele", { modele: "reprise" })).statut, 403);
    assert.ok(!(await dit("GET", "/premier-compte")).corps.includes("Continuer sans compte"));
  } finally {
    await s.fermer();
  }
});
