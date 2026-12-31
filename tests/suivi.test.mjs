// Le suivi d'une équipe : les étapes, l'annulation, et surtout le retour d'une société écartée, règle par règle.
import test from "node:test";
import assert from "node:assert/strict";
import { ajouterTemoins, baseEssai, brute, espaceEssai, numero, publier, temoin } from "./aide.mjs";
import { creerUtilisateur } from "../src/acces.mjs";
import { MODELES, MOUVEMENTS, VIDES } from "../src/criteres.mjs";
import { ajouterJours, instant, jourLocal } from "../src/outils.mjs";
import { direCondition, direRetour } from "../src/phrases.mjs";
import { retour } from "../src/retour.mjs";
import { exemplesPublics, lister, lundi, matin, revenues } from "../src/selection.mjs";
import { annuler, changerEtape, ETAPES, MOTIFS, prevoir, reperer, retirer } from "../src/suivi.mjs";
import { lignesLundi } from "../src/vues/lundi.mjs";

const AUJ = "2026-12-26",
  ECART = "2026-06-01",
  APRES = "2026-09-01";
const ecartee = (motif, plus = {}) => ({ statut: "ecartee", motif, ecartee: ECART, retour: null, repere: null, ...plus });
const fait = (nature, detail = {}, date = APRES, poids = 2) => ({ id: `${nature}${date}`, nature, date, poids, detail });

/* ---------- La règle du retour, seule ---------- */
const V = (v) => ({ variation: v });
const FAITS = {
  "le capital baisse de 20 %": ["capital_baisse", V(-0.2)],
  "le capital baisse de 0,6 %": ["capital_baisse", V(-0.006)],
  "le capital baisse et remonte le même jour": ["capital_croise", {}],
  "le capital monte de 5 %": ["capital_hausse", V(0.05)],
  "le capital monte de 1 %": ["capital_hausse", V(0.01)],
  "le capital triple": ["capital_hausse", V(2)],
  "une société devient présidente": ["presidence_societe", { nom: "X" }],
  "la présidence passe à une personne": ["presidence_personne", {}],
  "une société entre au conseil": ["conseil_entree", { nom: "X" }],
  "une société quitte le conseil": ["conseil_sortie", { nom: "X" }],
  "des comptes sont déposés": ["comptes", {}],
  "le siège déménage": ["siege", {}],
  "un dirigeant change": ["direction", {}],
  "le commissaire aux comptes change": ["commissaire", {}],
  "un projet de fusion": ["fusion", {}],
};
const REVIENT = {
  pas_vendeur: [
    "le capital baisse de 20 %",
    "le capital baisse et remonte le même jour",
    "le capital monte de 5 %",
    "le capital triple",
    "une société devient présidente",
    "la présidence passe à une personne",
    "une société entre au conseil",
    "une société quitte le conseil",
  ],
  fonds: [
    "le capital baisse de 20 %",
    "le capital baisse et remonte le même jour",
    "le capital monte de 5 %",
    "le capital triple",
    "une société devient présidente",
    "la présidence passe à une personne",
    "une société quitte le conseil",
  ],
  sans_fonds: ["le capital monte de 5 %", "une société entre au conseil"],
  filiale: ["une société devient présidente", "la présidence passe à une personne"],
  petite: [],
  chere: [],
  autre: [],
  jamais: [],
};
test("chaque motif a sa condition de retour, et rien d'autre ne fait revenir", () => {
  assert.deepEqual(Object.keys(REVIENT).sort(), MOTIFS.map((m) => m.cle).sort());
  for (const [motif, voulus] of Object.entries(REVIENT))
    for (const [dit, [nature, detail]] of Object.entries(FAITS)) {
      const r = retour(ecartee(motif), {}, [fait(nature, detail)], AUJ);
      assert.equal(!!r, voulus.includes(dit), `${motif} : ${dit}`);
      if (r) assert.deepEqual([r.cause, r.date], ["mouvement", APRES]);
    }
});
test("seul un fait daté d'après l'écart compte, et le plus récent l'emporte", () => {
  const f = (d) => fait("capital_baisse", V(-0.2), d);
  assert.equal(retour(ecartee("fonds"), {}, [f("2026-05-31"), f(ECART)], AUJ), null, "déjà connu le jour de l'écart");
  assert.equal(retour(ecartee("fonds"), {}, [f("2026-06-02"), f("2026-11-12"), f("2026-08-01")], AUJ).date, "2026-11-12");
  const jour = [fait("conseil_sortie", {}, APRES, 2), fait("capital_baisse", V(-0.2), APRES, 3)];
  assert.equal(retour(ecartee("fonds"), {}, jour, AUJ).evenement.nature, "capital_baisse", "le même jour, le plus important");
});
test("la date fixée fait revenir, le jour même et pas avant", () => {
  assert.equal(retour(ecartee("autre", { retour: "2026-12-27" }), {}, [], AUJ), null);
  assert.deepEqual(retour(ecartee("autre", { retour: AUJ }), {}, [], AUJ), { cause: "date", date: AUJ });
  assert.equal(
    retour(ecartee("jamais", { retour: "2026-01-01" }), {}, [fait("capital_baisse", V(-0.5))], AUJ),
    null,
    "« pour de bon » ne revient jamais",
  );
  assert.equal(
    retour({ statut: "nda", motif: null }, {}, [fait("capital_baisse", V(-0.5))], AUJ),
    null,
    "une société suivie n'a pas à revenir",
  );
  assert.equal(retour(null, {}, [], AUJ), null);
});
test("trop petite : elle revient quand des comptes plus récents passent le seuil", () => {
  const v = ecartee("petite", { repere: JSON.stringify({ cle: "ebe", seuil: 2e6, valeur: 0.8e6, cloture: "2024-12-31" }) }),
    avec = (cloture, ebe) => retour(v, { cloture, ebe }, [], AUJ);
  assert.deepEqual(avec("2025-12-31", 2.4e6), {
    cause: "comptes",
    date: "2025-12-31",
    cle: "ebe",
    valeur: 2.4e6,
    avant: 0.8e6,
    avant_cloture: "2024-12-31",
    seuil: 2e6,
  });
  assert.equal(avec("2025-12-31", 1.9e6), null, "pas assez");
  assert.equal(avec("2025-12-31", null), null, "EBE inconnu");
  assert.equal(avec("2024-12-31", 9e6), null, "les mêmes comptes, corrigés, ne sont pas une nouvelle");
});

/* ---------- La même chose de bout en bout : une vraie base, de vraies annonces ---------- */
const hier = (n) => ajouterJours(jourLocal(), -n),
  S = numero(1),
  T = numero(2);
const prete = (motif, plus = {}) => {
  const b = baseEssai(),
    u = espaceEssai(b);
  publier(b, brute(S, hier(800), { capital: 100_000 }));
  changerEtape(b, { espace: u.espace, siren: S, vers: "ecartee", motif, aujourdhui: jourLocal(), ecartee: hier(100), ...plus });
  return { b, u };
};
test("une annonce parue après l'écart ramène la société, avec sa raison", () => {
  const { b, u } = prete("pas_vendeur");
  assert.equal(revenues(b, u.espace).length, 0);
  publier(b, brute(S, hier(120), { capital: 90_000 }));
  assert.equal(revenues(b, u.espace).length, 0, "annonce plus ancienne que l'écart, lue après coup");
  publier(b, brute(S, hier(3), { capital: 72_000 }));
  const [r] = revenues(b, u.espace),
    dit = direRetour(r.suivi, r.retour);
  assert.equal(r.s.siren, S);
  assert.equal(r.retour.date, hier(3));
  assert.match(dit.titre, /Le capital baisse de 20,0\s%/);
  assert.match(dit.suite, /^Écartée en .+ : pas vendeur\.$/);
  assert.equal(matin(b, u).revenues.length, 1);
  assert.equal(matin(b, u).dans.length + matin(b, u).suivies.length, 0, "elle n'est montrée qu'une fois");
  assert.equal(lundi(b, u).revenues.length, 1);
  assert.ok(lundi(b, u).revenues[0].examen, "les critères de la société revenue se voient aussi le lundi");
  changerEtape(b, { espace: u.espace, siren: S, vers: "ecartee", motif: "pas_vendeur", aujourdhui: jourLocal() });
  assert.equal(revenues(b, u.espace).length, 0, "écartée à nouveau : le même fait ne la ramène plus");
  annuler(b, { espace: u.espace, siren: S });
  assert.equal(revenues(b, u.espace).length, 1, "annuler remet l'ancien écart, avec son ancienne date");
});
test("une société liée parle pour celle qu'on a écartée", () => {
  const { b, u } = prete("fonds");
  b.faire("INSERT INTO lien VALUES (?,?,?,?)", u.espace, S, T, hier(50));
  publier(b, brute(T, hier(500), { capital: 40_000 }), brute(T, hier(2), { capital: 30_000 }));
  const [r] = revenues(b, u.espace);
  assert.equal(r.s.siren, S);
  assert.match(direRetour(r.suivi, r.retour).titre, /^Essai 2 : le capital baisse de 25,0/);
});
test("les retours d'une équipe ne regardent qu'elle", () => {
  const { b, u } = prete("fonds"),
    autre = espaceEssai(b, "Autre");
  publier(b, brute(S, hier(3), { capital: 72_000 }));
  assert.equal(revenues(b, u.espace).length, 1);
  assert.equal(revenues(b, autre.espace).length, 0);
  assert.equal(lundi(b, autre).ecartees, 0);
  assert.equal(matin(b, autre).revenues.length, 0);
});
// Une société réelle, avec ses vrais comptes, et une inventée, écartées dans le passé comme trop petites.
function tropPetiteEn(siren, ecartee) {
  const b = baseEssai(0),
    t = temoin(siren),
    u = espaceEssai(b);
  b.faire(
    "INSERT INTO societe (siren, nom, recherche, metier, origine, ajout, finances) VALUES (?, ?, ?, 'logiciel', 'essai', '2026-01-01', ?)",
    siren,
    t.nom,
    t.nom.toUpperCase(),
    JSON.stringify(t.finances ?? null),
  );
  for (const e of t.exercices)
    b.faire(
      "INSERT INTO exercice (siren, cloture, bilan, ca, ebe, ebit, rn) VALUES (?,?,?,?,?,?,?)",
      siren,
      e.cloture,
      e.bilan,
      e.ca ?? null,
      e.ebe ?? null,
      e.ebit ?? null,
      e.rn ?? null,
    );
  publier(b, brute(siren, "2020-01-01", { capital: 1000 }));
  const suivi = changerEtape(b, {
      espace: u.espace,
      siren,
      vers: "ecartee",
      motif: "petite",
      criteres: JSON.stringify({ ...VIDES, ebit_min: 10e6 }),
      aujourdhui: AUJ,
      ecartee,
    }),
    [r] = revenues(b, u.espace);
  return { repere: JSON.parse(suivi.repere), condition: direCondition(suivi), ...direRetour(r.suivi, r.retour) };
}
test("écartée en 2024 comme trop petite, elle revient avec son chiffre d'alors et celui d'aujourd'hui", () => {
  const x = tropPetiteEn("802734178", "2024-09-10");
  assert.deepEqual(
    x.repere,
    { cle: "ebit", seuil: 10e6, cloture: "2023-12-31", valeur: 1277451 },
    "les comptes connus ce jour-là, pas ceux parus depuis",
  );
  assert.match(x.condition, /quand son EBIT passera 10\sM€/);
  assert.match(x.titre, /^Elle fait maintenant 19,1\sM€ d'EBIT$/);
  assert.match(x.suite, /^Écartée en septembre 2024 : trop petite, à 1,3\sM€ en 2023\.$/);
});
test("quand le chiffre d'alors était confidentiel, rien n'est inventé", () => {
  const tue = numero(8101);
  ajouterTemoins([
    {
      siren: tue,
      nom: "Exemple",
      exercices: [
        { cloture: "2020-12-31", bilan: "C", ca: 0, ebe: 0, ebit: 0, rn: 1_600_000 },
        { cloture: "2024-12-31", bilan: "C", ca: 28e6, ebe: 15.3e6, ebit: 14.5e6, rn: 11e6 },
      ],
    },
  ]);
  const x = tropPetiteEn(tue, "2022-06-15");
  assert.equal(x.repere.valeur, null);
  assert.equal(x.repere.cloture, "2020-12-31");
  assert.match(x.titre, /14,5\sM€ d'EBIT/);
  assert.equal(x.suite, "Écartée en juin 2022 : trop petite.");
});
test("le seuil d'une société trop petite vient des critères de l'équipe", () => {
  const comptes = {
      exercices: [{ cloture: "2025-12-31", bilan: "C", ca: 9e6, ebe: 3e6, ebit: 2.5e6, rn: 2e6 }],
      liasses: [],
      capitaux: [],
      finances: null,
    },
    de = (c) => reperer(comptes, JSON.stringify({ ...VIDES, ...c }), AUJ, AUJ);
  assert.deepEqual([de({ ebe_min: 4e6 }).cle, de({ ebe_min: 4e6 }).seuil], ["ebe", 4e6]);
  assert.deepEqual([de({ ca_min: 20e6 }).cle, de({ ca_min: 20e6 }).seuil], ["ca", 20e6]);
  assert.equal(de({ ebe_min: 1e6 }).seuil, 4.5e6, "déjà au-dessus du seuil : elle devra faire moitié mieux");
  assert.equal(de({}).cle, "ebe");
});
test("trop petite : c'est le critère qui n'allait pas qui compte, pas toujours le premier", () => {
  const comptes = (ca, ebe) => ({
      exercices: [{ cloture: "2025-12-31", bilan: "C", ca, ebe, ebit: ebe, rn: ebe }],
      liasses: [],
      capitaux: [],
      finances: null,
    }),
    de = (ca, ebe) => {
      const { cle, seuil, valeur } = reperer(comptes(ca, ebe), JSON.stringify({ ...VIDES, ebe_min: 1e6, ca_min: 5e6 }), AUJ, AUJ);
      return [cle, seuil, valeur];
    };
  assert.deepEqual(de(3.8e6, 1.1e6), ["ca", 5e6, 3.8e6], "l'EBE suffit, le CA non : elle revient à 5 M€ de CA, pas à un EBE inventé");
  assert.deepEqual(de(8e6, 0.4e6), ["ebe", 1e6, 0.4e6]);
  assert.deepEqual(de(2e6, 0.4e6), ["ebe", 1e6, 0.4e6], "les deux manquent : le premier, comme avant");
  assert.deepEqual(de(3.8e6, null), ["ca", 5e6, 3.8e6], "EBE inconnu : le CA, lui, est connu et trop petit");
  assert.deepEqual(de(9e6, 3e6), ["ebe", 4.5e6, 3e6], "rien ne manque : moitié mieux, comme avant");
});

/* ---------- Les étapes ---------- */
const ligne = (b, u, s = S) => b.un("SELECT * FROM suivi WHERE espace = ? AND siren = ?", u.espace, s);
test("un écart a toujours un motif, une étape inconnue est refusée", () => {
  const b = baseEssai(),
    u = espaceEssai(b),
    vers = (x) => changerEtape(b, { espace: u.espace, siren: S, aujourdhui: jourLocal(), ...x });
  assert.throws(() => vers({ vers: "ecartee" }), /motif/);
  assert.throws(() => vers({ vers: "ecartee", motif: "bof" }), /motif/);
  assert.throws(() => vers({ vers: "gagnee" }), /étape/);
  assert.equal(ligne(b, u), undefined);
  assert.equal(b.valeur("SELECT count(*) FROM etape"), 0);
  for (const [cle] of ETAPES) vers({ vers: cle, motif: cle === "ecartee" ? "chere" : null });
  assert.equal(ligne(b, u).statut, "ecartee");
  assert.equal(ligne(b, u).retour, ajouterJours(jourLocal(), 365), "trop chère : on la revoit dans un an");
  vers({ vers: "discussion" });
  assert.deepEqual(
    [ligne(b, u).motif, ligne(b, u).ecartee, ligne(b, u).retour, ligne(b, u).repere],
    [null, null, null, null],
    "revenue dans le suivi, l'écart ne laisse rien",
  );
});
test("annuler remet exactement ce qu'il y avait", async () => {
  const b = baseEssai(),
    u = espaceEssai(b),
    qui = await creerUtilisateur(b, { espace: u.espace, nom: "Une personne", courriel: "a@essai.test", mdp: "phrase longue 42" }),
    rang = { espace: u.espace, siren: S, aujourdhui: jourLocal() };
  changerEtape(b, { ...rang, vers: "discussion", qui });
  prevoir(b, { ...rang, qui, suite: "Rappeler", echeance: "2027-01-12", provenance: "reseau" });
  const avant = ligne(b, u);
  changerEtape(b, { ...rang, vers: "ecartee", motif: "petite", precision: "à revoir" });
  assert.notDeepEqual(ligne(b, u), avant);
  assert.equal(annuler(b, rang), true);
  assert.deepEqual(ligne(b, u), avant);
  retirer(b, rang);
  assert.equal(ligne(b, u), undefined);
  annuler(b, rang);
  assert.deepEqual(ligne(b, u), avant);
  annuler(b, rang);
  assert.equal(ligne(b, u), undefined, "le premier geste s'annule aussi");
  assert.equal(annuler(b, rang), false);
  assert.equal(b.valeur("SELECT count(*) FROM etape"), 0);
});
test("prévoir la suite : jamais sur une société écartée, jamais confié à une autre équipe", async () => {
  const b = baseEssai(),
    u = espaceEssai(b),
    v = espaceEssai(b, "Autre"),
    dehors = await creerUtilisateur(b, { espace: v.espace, nom: "Ailleurs", courriel: "b@essai.test", mdp: "phrase longue 42" }),
    rang = { espace: u.espace, siren: S, aujourdhui: jourLocal() };
  assert.equal(prevoir(b, { ...rang, suite: "x" }), false, "pas suivie");
  changerEtape(b, { ...rang, vers: "a_regarder", qui: dehors });
  assert.equal(ligne(b, u).qui, null);
  assert.equal(prevoir(b, { ...rang, qui: dehors, suite: "Appeler", echeance: "2027-02-31", provenance: "bof" }), true);
  assert.deepEqual([ligne(b, u).qui, ligne(b, u).suite, ligne(b, u).echeance, ligne(b, u).source], [null, "Appeler", null, "veilleur"]);
  changerEtape(b, { ...rang, vers: "ecartee", motif: "autre" });
  assert.equal(prevoir(b, { ...rang, suite: "y" }), false);
});

/* ---------- Le lundi ---------- */
test("la feuille du lundi se remplit toute seule", () => {
  const b = baseEssai(5),
    u = espaceEssai(b, "Lundi", "boutique"),
    rang = (n, x) => changerEtape(b, { espace: u.espace, siren: numero(n), aujourdhui: jourLocal(), ...x });
  rang(1, { vers: "discussion" });
  prevoir(b, { espace: u.espace, siren: numero(1), suite: "Rappeler", echeance: jourLocal() });
  rang(2, { vers: "loi" });
  rang(3, { vers: "a_contacter" });
  rang(4, { vers: "ecartee", motif: "autre", retour: jourLocal() });
  rang(5, { vers: "conclue" });
  const l = lundi(b, u),
    en = (cle) => l.encours.find(([c]) => c === cle)[1].map((g) => g.s.siren);
  assert.deepEqual(
    l.prevues.map((g) => g.s.siren),
    [numero(1)],
  );
  assert.deepEqual(en("loi"), [numero(2)]);
  assert.deepEqual(en("a_contacter"), [numero(3)]);
  assert.deepEqual(en("discussion"), [], "déjà dite plus haut");
  assert.deepEqual(
    l.revenues.map((g) => g.s.siren),
    [numero(4)],
  );
  assert.deepEqual(
    l.conclues.map((g) => g.s.siren),
    [numero(5)],
  );
  assert.equal(l.encours[0][0], "loi", "la plus avancée d'abord");
  assert.equal(new Date(`${l.jour}T12:00:00Z`).getUTCDay(), 1);
  assert.equal(l.changees.length, 5);
});
test("lundi, « à trier » : chaque ligne dit ce qui a bougé, puis la raison d'appeler si c'en est une autre", () => {
  const b = baseEssai(3),
    id = espaceEssai(b).espace,
    criteres = JSON.stringify({ metiers: ["logiciel"], mouvements: MOUVEMENTS.map((m) => m.cle) }),
    hier = (n) => ajouterJours(jourLocal(), -n);
  b.faire("UPDATE espace SET criteres = ? WHERE id = ?", criteres, id);
  publier(
    b,
    brute(numero(1), hier(400), { capital: 100_000 }),
    brute(numero(1), hier(1), { capital: 102_000 }),
    brute(numero(2), hier(400), { capital: 100_000 }),
    brute(numero(2), hier(1), { capital: 80_000 }),
    brute(numero(3), hier(400), { capital: 100_000 }),
    brute(numero(3), hier(300), { capital: 80_000 }),
    brute(numero(3), hier(1), { capital: 81_600 }),
  );
  const l = lundi(b, { espace: id, criteres }),
    dit = Object.fromEntries(lignesLundi(l).map((x) => [x[1], [x[10], x[11]]]));
  assert.equal(l.atrier.length, 3);
  assert.match(dit[numero(1)][0], /^Le capital monte de 2,0\s%$/);
  assert.match(dit[numero(2)][0], /^Le capital baisse de 20,0\s%, un actionnaire a pu/);
  assert.match(dit[numero(3)][0], /^Le capital monte de 2,0\s%\. Le capital baisse de 20,0\s%/);
  assert.ok(
    Object.values(dit).every((x) => x[1] === hier(1)),
    "la date est celle de ce qui vient de bouger",
  );
});
test("les préréglages restent ceux des trois métiers", () =>
  assert.deepEqual(
    MODELES.map((m) => m.cle),
    ["croissance", "reprise", "boutique", "vide"],
  ));

test("la frise de « Ce matin » couvre la même période que la liste, même avant la première nuit", async () => {
  const { matin } = await import("../src/selection.mjs"),
    { baseEssai: neuve, brute: b1, espaceEssai: esp, numero: n1, publier: pub } = await import("./aide.mjs"),
    { ajouterJours: plus, jourLocal: j } = await import("../src/outils.mjs");
  const x = neuve(1),
    u = esp(x),
    J = j();
  x.faire("INSERT INTO jour VALUES (?,100,1,1,?,1)", plus(J, -5), new Date().toISOString());
  pub(x, b1(n1(1), plus(J, -900), { capital: 100_000 }), b1(n1(1), plus(J, -47), { capital: 80_000 }));
  const m = matin(x, { ...u, criteres: JSON.stringify({ ...JSON.parse(u.criteres), metiers: ["logiciel"], mouvements: ["baisse"] }) });
  assert.equal(m.fenetre, 90);
  assert.equal(m.dans.length, 1);
  assert.deepEqual(
    m.jours.map((d) => [d.date, d.lues, d.pour]),
    [
      [plus(J, -47), null, 1],
      [plus(J, -5), 100, 0],
    ],
  );
});

/* ---------- La liste et la page publique ---------- */
// Une société qui a de quoi servir d'exemple : rentable, en hausse, et son capital vient de baisser.
const belle = (b, siren, nom = "Alpha Test") => {
  b.faire("UPDATE societe SET nom = ? WHERE siren = ?", nom, siren);
  for (const [an, ca] of [
    [2024, 10e6],
    [2025, 12e6],
  ])
    b.faire("INSERT INTO exercice (siren, cloture, bilan, ca, ebe, ebit, rn) VALUES (?,?,'C',?,2e6,1.9e6,1e6)", siren, `${an}-12-31`, ca);
  publier(b, brute(siren, hier(900), { capital: 100_000, nom }), brute(siren, hier(5), { capital: 90_000, nom }));
};
test("« Voir les 2 » en montre deux : la liste de vos critères suit le vôtre sur les filiales", () => {
  const b = baseEssai(2),
    u = espaceEssai(b);
  belle(b, S, "Alpha France");
  belle(b, T);
  const voir = (sans_filiale, p) => {
    const criteres = JSON.stringify({ ...VIDES, ca_min: 1e6, sans_filiale });
    return [matin(b, { ...u, criteres }).conformes, lister(b, { ...u, criteres }, new URLSearchParams(p)).lignes.length];
  };
  assert.deepEqual(voir(false, "criteres=1"), [2, 2]);
  assert.deepEqual(voir(true, "criteres=1"), [1, 1]);
  assert.equal(voir(false, "")[1], 1, "sans ce filtre, la case « Montrer aussi les filiales probables » décide");
  assert.equal(voir(true, "filiales=1")[1], 2);
});
test("la page publique ne montre jamais une société sur laquelle une équipe travaille", () => {
  const b = baseEssai(1),
    { espace } = espaceEssai(b),
    montree = () => exemplesPublics(b).mouvement?.s.siren || null,
    J = instant();
  belle(b, S);
  assert.equal(montree(), S);
  const lignes = {
    suivi: { statut: "a_regarder", depuis: J, maj: J },
    dossier: { contenu: "{}", ecrit: J, maj: J },
    note: { auteur: "x", texte: "x", cree: J },
    controle: { cle: "x", etat: "vu", le: J, par: "x" },
    acte: { empreinte: "x", taille: 1, etat: "a_lire", contenu: "{}", par: "x", cree: J },
    pile: { consigne: "{}", cree: J },
  };
  for (const [table, l] of Object.entries(lignes)) {
    b.faire(
      `INSERT INTO ${table} (espace, siren, ${Object.keys(l).join(", ")}) VALUES (?, ?, ${Object.keys(l)
        .map(() => "?")
        .join(", ")})`,
      espace,
      S,
      ...Object.values(l),
    );
    assert.equal(montree(), null, table);
    b.faire(`DELETE FROM ${table}`);
    assert.equal(montree(), S, `${table} : plus rien`);
  }
  b.faire("INSERT INTO societe (siren, nom, recherche, metier, origine, ajout) VALUES (?, 'Liée', 'LIEE', 'logiciel', 'essai', ?)", T, J);
  for (const [a, z] of [
    [S, T],
    [T, S],
  ]) {
    b.faire("INSERT INTO lien VALUES (?,?,?,?)", espace, a, z, J);
    assert.equal(montree(), null, "liée");
    b.faire("DELETE FROM lien");
  }
});
