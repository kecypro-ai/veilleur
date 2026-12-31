// Les cas limites trouvés en relisant le code : chacun rejoue une faute qui passait, avec des sociétés et des personnes inventées.
import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { baseEssai, brute, espaceEssai, numero, publier } from "./aide.mjs";
import { appris, controler, nettoyer } from "../src/actes.mjs";
import { PlacePrise } from "../src/base.mjs";
import { synthetiser } from "../src/calculs.mjs";
import { criteresDe, examiner } from "../src/criteres.mjs";
import { serieComptes } from "../src/exercices.mjs";
import { lireProjet } from "../src/fusions.mjs";
import { lireAdministration } from "../src/lecture.mjs";
import { lireLiasse, tableauDetaille, unitesDe } from "../src/liasse.mjs";
import { SOURCES, completer, enregistrerAnnoncesTetes, relireTout, remplacerAnnonces } from "../src/moteur.mjs";
import { nomDePartie, sansNumeroTue, texteSansPersonne } from "../src/noms.mjs";
import { exemplesPublics } from "../src/selection.mjs";
import { exercicesEnEuros, serieComplete } from "../src/serie.mjs";
import { gerants } from "../src/sources/amf.mjs";
import { colonne, tableau } from "../src/sources/parquet.mjs";
import { versSociete } from "../src/sources/registre.mjs";
import { viderPile } from "../src/liste.mjs";
import { comptes as dessin } from "../src/vues/graphiques.mjs";

const vraies = { ...SOURCES },
  vraiFetch = globalThis.fetch;
afterEach(() => {
  Object.assign(SOURCES, vraies);
  globalThis.fetch = vraiFetch;
});

/* ---------- Les noms ---------- */
test("une société qui porte « NOM Prénom » se tait comme « Prénom NOM »", () => {
  const organe = (denomination, siren = numero(9)) =>
    versSociete({
      nom_complet: "ESSAI",
      dirigeants: [{ type_dirigeant: "personne morale", denomination, siren, qualite: "Président de SAS" }],
    })
      .organes.map((o) => o.nom)
      .join();
  assert.equal(organe("SARL DURANDEL CAMILLE"), `Société ${numero(9)}`);
  assert.equal(nomDePartie("DURANDEL CAMILLE & ASSOCIES", true), null);
  assert.equal(organe("88 MILES"), "88 Miles");
  // sans numéro, rien ne prouve que c'est une société
  assert.equal(organe("J. DURANDEL", ""), "");
  assert.equal(organe("Tuncayhan BOZKIRAN", ""), "");
  assert.equal(sansNumeroTue("ALPHA HOLDING"), false);
});
test("un lieu cité plus tôt dans la phrase ne cache pas la personne qui suit", () => {
  assert.equal(texteSansPersonne("Refonte du site internet par Camille Durandel"), null);
  assert.equal(texteSansPersonne("Entretien du parc informatique confié à Paul Durandel"), null);
  assert.ok(texteSansPersonne("Travaux au lycée Camille Durandel"));
});
test("le point de « M. » ne finit pas la phrase", () =>
  assert.deepEqual(
    lireAdministration("ALPHA HOLDING devient administrateur représenté par M. DURANDEL. BETA SAS n'est plus administrateur."),
    [
      { sens: "arrive", role: "conseil", nom: "ALPHA HOLDING" },
      { sens: "part", role: "conseil", nom: "BETA SAS" },
    ],
  ));
test("la catégorie d'actions ne garde pas un nom", () => {
  const lue = (categorie) => nettoyer({ operations: [{ sens: "souscription", actions: 10, categorie }] }).contenu.operations[0].categorie;
  assert.equal(lue("Actions de Jean Durandel"), null);
  assert.equal(lue("Actions de préférence A"), "Actions de préférence A");
});

/* ---------- Les unités ---------- */
const JOUR = "2024-12-31",
  EN_MILLIERS = { DA: 100, DL: 900, DI: 200, EE: 1500, "CO-1A": 1500, FL: 2000, FR: 2000, GF: 1700, GG: 300, HN: 200 },
  CAPITAL = [{ date: "2020-01-01", capital: 100_000 }];
test("un bilan en milliers ne multiplie pas des chiffres clés déjà en euros", () => {
  const lire = (e) =>
    serieComplete({
      exercices: [{ cloture: JOUR, bilan: "C", ebe: null, ...e }],
      liasses: [{ cloture: JOUR, bilan: "C", lignes: EN_MILLIERS }],
      capitaux: CAPITAL,
    })[0];
  for (const e of [
    { ca: 2_000_000, ebit: 300_000, rn: 200_000 },
    { ca: 2000, ebit: 300, rn: 200 },
    { ca: 2000, ebit: 300, rn: 200_000 }, // les deux échelles dans la même ligne
    { ca: 2_000_000, ebit: 0, rn: 0 },
  ]) {
    const s = lire(e);
    assert.deepEqual([s.ca, s.ebit, s.rn], [2e6, 3e5, 2e5], JSON.stringify(e));
  }
});
test("un montant impossible ne fait pas passer l'année d'avant pour des milliers", () => {
  const e = (cloture, ca, rn) => ({ cloture, bilan: "C", ca, ebe: null, ebit: null, rn });
  assert.equal(serieComptes([e("2023-12-31", 2_500_000, 250_000), e(JOUR, 3_500_000_000, 300_000)])[0].ca, 2_500_000);
});
test("le prix se calcule avec des résultats remis en euros", () => {
  const e = (cloture, ca, rn) => ({ cloture, bilan: "C", ca, ebe: null, ebit: null, rn });
  const l = exercicesEnEuros({ exercices: [e("2021-12-31", 2e7, 2e6), e("2022-12-31", 21_000, 2100), e("2023-12-31", 2.2e7, 2.2e6)] });
  assert.deepEqual(
    l.map((x) => x.rn),
    [2e6, 2.1e6, 2.2e6],
  );
});
test("le tableau détaillé juge aussi l'unité d'une année absente de la série", () => {
  const T = tableauDetaille([{ cloture: JOUR, bilan: "C", lignes: EN_MILLIERS }], unitesDe([]), CAPITAL);
  assert.equal(T.parties[0][1].find((p) => p.code === "FL").valeurs[0], 2e6);
});
test("une perte écrite avec un signe moins se retire, et une perte coupée rend le montant inconnu", () => {
  const l = { BZ: 100_000, CA: -40_000, CF: 50_000, CJ: 150_000, "CO-1A": 150_000, EE: 150_000 };
  assert.equal(lireLiasse(l, "C").creances, 60_000);
  assert.equal(lireLiasse({ ...l, CG: 2_147_483_647 }, "C").tresorerie, null);
});

/* ---------- Le fichier des bilans ---------- */
const entier = (n) => (n < 128 ? [n] : [(n & 127) | 128, ...entier(n >> 7)]),
  i32 = (n) => [0x15, ...entier(2 * n)],
  u32 = (n) => [n & 255, (n >> 8) & 255, 0, 0],
  mot = (t) => [...u32(t.length), ...Buffer.from(t)],
  page = (n, codage, corps, dico = false) =>
    Buffer.from([
      ...i32(dico ? 2 : 0),
      ...i32(corps.length),
      ...i32(corps.length),
      dico ? 0x4c : 0x2c,
      ...i32(n),
      ...i32(codage),
      0,
      0,
      ...corps,
    ]);
test("Parquet : une valeur absente garde sa place à côté de sa clé", () => {
  const p = page(2, 0, [...u32(4), 2, 0, 2, 1, ...u32(4), 2, 3, 2, 2, ...mot("9")]);
  assert.deepEqual(tableau(p, { codec: 0, type: 6, def: 3, rep: 1, vide: 2 }, new Set([0])).r.get(0), ["9", null]);
});
test("Parquet : une page coupée ou un numéro hors du dictionnaire s'arrête, au lieu de lire zéro", () => {
  const abimee = /page abîmée/,
    dico = page(1, 0, [7, 0, 0, 0], true),
    avec = (corps, n) => colonne(Buffer.concat([dico, page(n, 8, corps)]), { codec: 0, type: 1, def: 0, rep: 0 });
  assert.deepEqual(avec([1, 4, 0], 2), [7, 7]);
  assert.throws(() => avec([1, 4, 1], 2), abimee); // l'entrée 1 n'existe pas
  assert.throws(() => avec([1, 2, 0], 2), abimee); // une valeur sur deux
  assert.throws(() => avec([1, 4], 2), abimee); // la valeur manque
  assert.throws(() => avec([9, 3, 0], 8), abimee); // serrés bit à bit, et coupés
  assert.throws(() => colonne(Buffer.from([0x15, 0]), { codec: 0, type: 1, def: 0, rep: 0 }), abimee); // en-tête sans fin
});
test("AMF : « Sans objet » à la place du numéro laisse lire l'autre case", async () => {
  globalThis.fetch = async () =>
    new Response(
      `no_amf;entite_nom;siret;no_registre_national;date_debut_autorisation;statut;date_de_publication\nGP1;ALPHA GESTION;${numero(5)}00012;Sans objet;2020-01-01;Vivant;2026-12-01\n`,
    );
  assert.equal((await gerants()).lignes[0]?.siren, numero(5));
});

/* ---------- La nuit ---------- */
test("une place perdue arrête la lecture au lieu de passer pour une panne", async () => {
  const b = baseEssai(1),
    battre = () => {
      throw new PlacePrise("prise");
    };
  await assert.rejects(completer(b, [numero(1)], { battre }), PlacePrise);
  SOURCES.bodacc = { histoire: async () => [] };
  await assert.rejects(relireTout(b, undefined, battre), PlacePrise);
  const { espace } = espaceEssai(b);
  b.faire("INSERT INTO pile (espace, siren, consigne, cree) VALUES (?,?,'{}','2026-12-31')", espace, numero(8));
  await assert.rejects(viderPile(b, { battre }), PlacePrise);
  assert.equal(b.valeur("SELECT etat FROM pile"), "attente"); // la ligne n'est pas restée ouverte
});
test("des annonces nouvelles ne cachent pas que la source en oublie", () => {
  const b = baseEssai(1),
    s = numero(1),
    A = [1, 2, 3, 4, 5, 6].map((m) => brute(s, `2024-0${m}-01`, { capital: 1000 * m }));
  publier(b, ...A.slice(0, 4));
  b.faire("UPDATE societe SET histoire = NULL");
  remplacerAnnonces(b, [A[0], A[4], A[5]], [s]);
  assert.equal(b.valeur("SELECT count(*) FROM annonce"), 6);
  assert.equal(b.valeur("SELECT histoire FROM societe"), null); // à relire
});
test("un vrai aller et retour du capital, chez la présidente, n'est pas une faute de frappe", () => {
  const b = baseEssai(1),
    chef = numero(7);
  b.faire("INSERT INTO tete (siren, nom) VALUES (?, 'Alpha Holding')", chef);
  enregistrerAnnoncesTetes(
    b,
    [100_000, 10_000, 100_000].map((capital, i) => brute(chef, `2025-0${i + 1}-01`, { capital, texte: "modification du capital" })),
  );
  assert.equal(b.valeur("SELECT count(*) FROM evenement_tete"), 2);
});

/* ---------- Les faits ---------- */
test("disparaître et n'apporter qu'une branche se contredisent : aucun rôle n'est donné", () => {
  const [a, z] = [numero(3), numero(4)].map((s) => s.replace(/(...)(...)(...)/, "$1 $2 $3"));
  const t = `Projet d'apport partiel d'actif. Société absorbée : ALPHA SAS, ${a} RCS PARIS. Société absorbante : BETA SAS, ${z} RCS PARIS. La société ALPHA SAS apporte à la société BETA SAS sa branche complète d'activité.`;
  assert.equal(lireProjet(t, numero(3), "ALPHA SAS")?.role, null);
});
const societe = (plus) =>
  synthetiser({ exercices: [], finances: null, evenements: [], mouvements: [], organes: [], aujourdhui: "2026-12-25", ...plus }).filiale;
test("une filiale de groupe étranger : ni « Cours de France », ni un doute quand la mère est déclarée", () => {
  assert.equal(societe({ nom: "Cours de France" }), null);
  assert.equal(societe({ nom: "Alpha France" }), "nom");
  const mere = { nom: "Alpha Inc.", pays: "US", lei: "X" };
  assert.equal(societe({ nom: "Alpha", mere }), "Alpha Inc.");
  // rachetée depuis par une société française : la vieille déclaration ne compte plus
  assert.equal(societe({ nom: "Alpha", mere, organes: [{ role: "president", nom: "Beta", siren_organe: numero(2) }] }), null);
});
test("« depuis au moins 0 an » demande quand même un investisseur", () => {
  const etat = (inv_depuis) =>
    examiner({ inv_depuis }, criteresDe(JSON.stringify({ investisseur_min: 0 })), "2026-12-25").details.find((d) =>
      /Investisseur/.test(d.nom),
    ).etat;
  assert.deepEqual([etat(null), etat("2026-06-01")], ["non", "oui"]);
});
test("la page publique compare deux années du même périmètre", () => {
  const b = baseEssai(1),
    s = numero(1),
    an = (cloture, bilan, ca, ebe) =>
      b.faire(
        "INSERT INTO exercice (siren, cloture, bilan, ca, ebe, ebit, rn) VALUES (?,?,?,?,?,?,?)",
        s,
        cloture,
        bilan,
        ca,
        ebe,
        ebe,
        ebe,
      );
  an("2024-12-31", "K", 2e7, 2.5e6);
  an("2024-12-31", "S", 4e6, 5e5);
  an("2025-12-31", "K", 2.4e7, 3e6);
  publier(b, brute(s, "2026-01-05", { capital: 1000 }));
  assert.equal(b.valeur("SELECT consolide FROM synthese"), 1);
  assert.equal(exemplesPublics(b, "2026-12-25").grandie, null); // le groupe faisait déjà 2,5 M€
});

/* ---------- Les actes ---------- */
const fiche = (comptes) => ({ s: { entrees: [] }, evenements: [], comptes }),
  acte = (contenu) => ({ id: 1, pages: 10, contenu: { operations: [], clauses: [], ...contenu } });
test("les dettes de la société seule ne se comparent pas à celles de son groupe", () => {
  const passif = (n) => ({
      DS: 0,
      DT: 0,
      DU: n,
      DV: 0,
      DW: 0,
      DX: 0,
      DY: 0,
      DZ: 0,
      EA: 0,
      EB: 0,
      EC: n,
      DL: n,
      EE: 2 * n,
      "CO-1A": 2 * n,
      CON: 2 * n,
      FL: n,
      GG: n / 10,
      HN: n / 10,
      DI: n / 10,
    }),
    e = (cloture, bilan, ca) => ({ cloture, bilan, ca, ebe: null, ebit: ca / 10, rn: ca / 10 }),
    comptes = {
      exercices: [e("2023-12-31", "K", 5e7), e(JOUR, "K", 5e7), e(JOUR, "C", 5e6)],
      liasses: [
        { cloture: JOUR, bilan: "K", lignes: passif(5e7) },
        { cloture: JOUR, bilan: "C", lignes: passif(5e6) },
      ],
      capitaux: [],
    };
  const [x] = controler(acte({ dettes: { cloture: JOUR, total: 5e6 } }), fiche(comptes)).dettes;
  assert.equal(x.etat, "oui", x.texte);
});
test("le capital d'un bilan simplifié sert aussi à vérifier les actionnaires", () => {
  const comptes = { exercices: [], capitaux: [], liasses: [{ cloture: JOUR, bilan: "S", lignes: { 120: 10_000 } }] },
    a = { cloture: JOUR, lignes: [], total: 1000, nominal: 10 };
  assert.ok(
    controler(acte({ actionnaires: a }), fiche(comptes)).actionnaires.some((x) => x.etat === "oui" && /bilan public/.test(x.texte)),
  );
});
test("une incorporation sans nombre d'actions n'efface pas le prix payé le même jour", () => {
  const o = { date: "2022-03-01", lignes: [] };
  const [x] = appris(
    acte({
      operations: [
        { ...o, sens: "souscription", actions: 1000, prix: 1000, capital_avant: 10_000, capital_apres: 11_000, nominal: 1, total: 11_000 },
        { ...o, sens: "incorporation", capital_avant: 11_000, capital_apres: 110_000 },
      ],
    }),
  );
  assert.equal(x.valeur, 11e6);
});

test("sous une barre négative, le montant ne touche pas l'année", () => {
  const t = String(
      dessin(
        [
          { cloture: "2023-12-31", rn: 1e6 },
          { cloture: JOUR, rn: -2e6 },
        ],
        "rn",
        "Résultat",
      ),
    ),
    y = (classe) => [...t.matchAll(new RegExp(`class="${classe}" x="[\\d.]+" y="([\\d.]+)"`, "g"))].map((m) => +m[1]);
  assert.ok(Math.max(...y("graduation")) - Math.max(...y("valeur")) >= 12);
});
