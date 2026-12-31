// Ce que le logiciel déduit des faits. Fonctions pures : mêmes faits, mêmes résultats.
import { comparables } from "./exercices.mjs";
import { detteDiverse } from "./liasse.mjs";
import { exercicesEnEuros, groupeDe, serieComplete } from "./serie.mjs";
import { entreesAuCapital, preuveDe } from "./prix.mjs";
import { ecartJours, ecartAnnees, ajouterJours, jourValide } from "./outils.mjs";

export const HAUSSE_MIN = 0.03,
  HAUSSE_MAX = 0.8; // une hausse de capital de cette taille ressemble à l'entrée d'un investisseur
export const BAISSE_MIN = 0.01,
  BAISSE_MAX = 0.6,
  BRUIT = 0.005; // au-delà de 60 %, la société efface ses pertes ou rend du capital : ce n'est plus un rachat
export const ANNEES_ANCIEN = 4,
  ANNEES_VUES = 12;

const sansAccent = (t) => t.normalize("NFD").replace(/\p{M}/gu, "");
const FORMES =
  /\b(SOCIETE( PAR ACTIONS SIMPLIFIEE| ANONYME| A RESPONSABILITE LIMITEE)?|SASU?|SARL|S A S|S A|SA|EURL|SNC|SE|SPRL|LIMITED|LTD|GMBH|BV|B V|INC|LLC)\b/g;
export const cleSociete = (nom) =>
  sansAccent(nom || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(FORMES, " ")
    .replace(/\s+/g, "")
    .slice(0, 24);
const CABINETS = [
  "KPMG",
  "SALUSTRO",
  "ERNST",
  "PRICEWATERHOUSE",
  "PWC",
  "DELOITTE",
  "BEAS",
  "MAZARS",
  "FORVIS",
  "GRANT",
  "BDO",
  "RSM",
  "EXCO",
  "ORCOM",
  "TALENZ",
  "BAKER",
  "INEXTENSO",
  "FIDUCIAL",
  "CROWE",
  "EXPONENS",
];
const cleCabinet = (nom) => {
  const c = cleSociete(nom);
  const b = CABINETS.find((x) => c.includes(x));
  return b === "PWC" ? "PRICEWATERHOUSE" : b === "FORVIS" ? "MAZARS" : b || c;
};
// Entrées au conseil lues dans les annonces, sans sortie publiée depuis, et que le registre d'aujourd'hui ne cite pas : la plus récente d'abord.
export function siegesOuverts(evenements, organes) {
  const cites = new Set(organes.filter((o) => !o.parti).map((o) => cleSociete(o.nom))),
    derniers = new Map(),
    rang = (e) => (e.nature === "conseil_entree" ? 1 : 0);
  for (const e of evenements
    .filter((e) => e.nature === "conseil_entree" || e.nature === "conseil_sortie")
    .sort((a, b) => (a.date === b.date ? rang(a) - rang(b) : a.date < b.date ? -1 : 1)))
    derniers.set(cleSociete(e.detail.nom), e);
  return [...derniers]
    .filter(([cle, e]) => e.nature === "conseil_entree" && !cites.has(cle))
    .map(([, e]) => e)
    .reverse();
}
// Un nom qui ressemble à celui d'un investisseur. La liste officielle de l'AMF (table « gestion ») passe avant : elle donne un numéro, pas une ressemblance.
export const INVESTISSEUR =
  /\b(CAPITAL(?! VARIABLE)|VENTURES?|PARTNERS|EQUITY|BPIFRANCE|FPCI|FCPR|FCPI|FIP|SLP|SCR|SICAR|INVESTORS?|GROWTH|FUNDS?|FONDS|PARTECH|EURAZEO|IDINVEST|SIPAREX|ARDIAN|SOFINA|VENTECH|ISAI|SERENA|ELAIA|XANGE|ALVEN|KEENSIGHT|INFRAVIA|NAXICAP|OMNES|SEVENTURE|NEXTSTAGE|TURENNE|TRUFFLE|INNOVACOM|APAX|SEVEN2|ABENEX|QUALIUM|ANDERA|SAGARD|MONTEFIORE|AURIGA|SWEN|TIKEHAU|KKR|PERMIRA|CINVEN|ASTORG|PAI)\b/i;
// Celle qui préside ou dirige est le plus souvent la holding du dirigeant, même quand elle s'appelle « X Capital » : il lui faut un agrément.
export const estInvestisseur = (o) =>
  !!o.agrement || (!["president", "direction", "commissaire"].includes(o.role) && INVESTISSEUR.test(sansAccent(o.nom)));

export const POIDS = {
  capital_baisse: 3,
  presidence_societe: 3,
  procedure: 3,
  dissolution: 3,
  radiation: 3,
  capital_hausse: 2,
  conseil_entree: 2,
  conseil_sortie: 2,
  presidence_personne: 2,
  fusion: 2,
  cession: 2,
  forme: 2,
  comptes: 1,
  capital_croise: 1,
  commissaire: 1,
  direction: 1,
  nom: 1,
  siege: 1,
};

// Ce que fait un jugement, d'après son titre. « Modifiant le plan de sauvegarde », « liste des créances nées après le jugement d'ouverture » : des étapes, elles n'ouvrent rien et ne finissent rien. Un accord de conciliation non plus.
const OUVERTURE = /ouverture|redressement judiciaire|liquidation judiciaire|sauvegarde/i,
  ETAPE = /cr[ée]ances|(?:arr[êe]tant|modifiant) (?:le|un) plan/i,
  PLAN = /^jugement (?:de|arr[êe]tant le) plan/i;
const FIN = /cl[ôo]ture|fin (?:de|[àa]) la proc|infirm|r[ée]tractation|extinction|ach[èe]vement/i,
  SANS_ACTIF = /insuffisance d.actif/i;

/* ---------- Les annonces d'une société → ses mouvements ---------- */
export function deriver(annonces) {
  const triees = [...annonces].sort((a, b) => (a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1));
  const parId = new Map(triees.map((a) => [a.id, a])),
    retirees = new Set();
  for (const a of triees) {
    if (a.type === "annulation") {
      retirees.add(a.id);
      if (a.precedente) retirees.add(a.precedente);
    } else if (a.type === "rectificatif" && parId.has(a.precedente)) {
      // la correction remplace l'annonce d'origine et prend sa date
      const o = parId.get(a.precedente);
      retirees.add(o.id);
      a.date = o.date;
      a.faits = { ...o.faits, ...a.faits };
    }
  }
  const L = triees
    .filter((a) => !retirees.has(a.id))
    .sort((a, b) => (a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1));
  const evenements = [];
  const noter = (a, nature, detail = {}, suffixe = "", poids = POIDS[nature]) =>
    evenements.push({ id: `${a.id}:${nature}${suffixe}`, date: a.date, nature, poids, detail, annonce: a.id });

  /* Capital : on compare les montants d'une annonce à la suivante, jour par jour. */
  let jours = [];
  for (const a of L)
    if (a.faits.capital && !a.faits.variable) {
      const j = jours.at(-1);
      if (j?.date === a.date) j.montants.push([a, a.faits.capital]);
      else jours.push({ date: a.date, montants: [[a, a.faits.capital]] });
    }
  const fin = (j) => j.montants.at(-1)[1];
  // Un montant absurde aussitôt suivi d'un retour à l'ancien est une faute de frappe de l'annonce. Sauf si elle annonce elle-même un changement de capital : effacer des pertes puis remettre l'argent est un vrai aller et retour.
  // Une virgule mal placée reste une faute : « 12 345,67 » pour « 12 345 670 ».
  const chiffres = (j) => String(fin(j)).replace(".", "").replace(/0+$/, ""),
    annonce = (j) => j.montants.some(([a]) => a.faits.objet?.includes("capital")),
    virgule = (j, b) => chiffres(j).length > 2 && chiffres(j) === chiffres(b);
  jours = jours.filter((j, i) => {
    const a = jours[i - 1],
      b = jours[i + 1];
    return !(
      a &&
      b &&
      Math.abs(fin(b) / fin(a) - 1) < 0.001 &&
      (fin(j) / fin(a) > 4 || fin(j) / fin(a) < 0.25) &&
      (!annonce(j) || virgule(j, a) || virgule(j, b))
    );
  });
  const mouvements = [];
  let ref = null;
  for (const j of jours) {
    if (ref != null) {
      let avant = ref;
      const pas = j.montants
        .map(([a, m]) => {
          const v = m / avant - 1;
          avant = m;
          return [a, v];
        })
        .filter(([, v]) => Math.abs(v) >= BRUIT);
      const v = fin(j) / ref - 1,
        a = (pas.at(-1) || j.montants.at(-1))[0];
      if (pas.length > 1 && pas.some(([, x]) => x < 0) && pas.some(([, x]) => x > 0))
        noter(a, "capital_croise", { avant: ref, apres: fin(j), pas: pas.map(([, x]) => x) });
      if (Math.abs(v) >= BRUIT) {
        const entree = mouvements.filter(
          (m) => m.variation >= HAUSSE_MIN && m.variation <= HAUSSE_MAX && ecartAnnees(m.date, j.date) <= ANNEES_VUES,
        );
        const ancien = entree.find((m) => ecartAnnees(m.date, j.date) >= ANNEES_ANCIEN);
        noter(a, v < 0 ? "capital_baisse" : "capital_hausse", {
          avant: ref,
          apres: fin(j),
          variation: v,
          ...(v < 0 && v >= -BAISSE_MAX && ancien ? { investisseur: ancien.date } : {}),
        });
        mouvements.push({ date: j.date, avant: ref, apres: fin(j), variation: v, annonce: a.id });
      }
    }
    ref = fin(j);
  }

  /* Qui préside, qui siège, qui contrôle les comptes : seulement des sociétés. */
  let presidents = null,
    conseil = null,
    cabinets = null,
    cabinetsTus = 0,
    formeConnue = null,
    nomConnu = null;
  const projets = new Map(),
    partis = new Map(),
    cleDe = (x) => `${x.role}/${(x.role === "commissaire" ? cleCabinet : cleSociete)(x.nom)}`;
  // qui est parti puis nommé à nouveau arrive une seconde fois ; être cité ne suffit pas, une liste recopiée garde parfois un ancien
  const revient = (x, date, ans = 0) => x.sens === "arrive" && partis.has(cleDe(x)) && ecartAnnees(partis.get(cleDe(x)), date) >= ans;
  for (const a of L) {
    const f = a.faits;
    if (f.admin) {
      const de = (role) => f.admin.filter((x) => x.role === role);
      const P = de("president");
      if (P.length) {
        const ici = P.filter((x) => x.sens !== "part" && x.nom),
          connus = presidents || new Set();
        const nouvelles = ici.filter((x) => !connus.has(cleSociete(x.nom)) || revient(x, a.date));
        if (nouvelles.length && (presidents || nouvelles.some((x) => x.sens === "arrive")))
          noter(a, "presidence_societe", { nom: nouvelles[0].nom });
        else if (P.some((x) => x.sens === "arrive" && !x.nom)) noter(a, "presidence_personne");
        presidents = connus;
        for (const x of ici) presidents.add(cleSociete(x.nom));
      }
      const C = de("conseil");
      if (C.length) {
        const ici = C.filter((x) => x.sens !== "part" && x.nom),
          connus = conseil || new Set();
        const nouvelles = ici.filter((x) => (!connus.has(cleSociete(x.nom)) || revient(x, a.date)) && (conseil || x.sens === "arrive"));
        [...new Map(nouvelles.map((x) => [cleSociete(x.nom), x])).values()].forEach((x, i) =>
          noter(a, "conseil_entree", { nom: x.nom }, i ? `.${i}` : ""),
        );
        [...new Map(C.filter((x) => x.sens === "part" && x.nom).map((x) => [cleSociete(x.nom), x])).values()].forEach((x, i) =>
          noter(a, "conseil_sortie", { nom: x.nom }, i ? `.${i}` : ""),
        );
        conseil = connus;
        for (const x of ici) conseil.add(cleSociete(x.nom));
      }
      const K = de("commissaire");
      if (K.length) {
        const ici = K.filter((x) => x.sens !== "part" && x.nom),
          connus = cabinets || new Set();
        const nouveaux = ici.filter((x) => !connus.has(cleCabinet(x.nom)) || revient(x, a.date, 1)); // reconduit dans l'année, ce n'est pas un nouveau
        // un commissaire dont le nom ne s'affiche pas (une personne) compte aussi : sinon la fiche dirait « pas de nouveau commissaire »
        const tus = K.filter((x) => x.sens !== "part" && !x.nom).length;
        if (nouveaux.length && (cabinets || nouveaux.some((x) => x.sens === "arrive"))) noter(a, "commissaire", { nom: nouveaux[0].nom });
        else if (K.some((x) => x.sens === "arrive" && !x.nom) || (cabinets && tus > cabinetsTus)) noter(a, "commissaire", { nom: null });
        cabinetsTus = Math.max(cabinetsTus, tus);
        cabinets = connus;
        for (const x of ici) cabinets.add(cleCabinet(x.nom));
      }
      const D = de("direction").concat(de("gerant"));
      if (D.some((x) => x.sens === "arrive") || D.some((x) => x.sens === "part"))
        noter(a, "direction", { arrive: D.some((x) => x.sens === "arrive"), part: D.some((x) => x.sens === "part") });
      for (const x of f.admin) if (x.nom && x.sens === "part") partis.set(cleDe(x), a.date);
      for (const x of f.admin) if (x.nom && x.sens !== "part") partis.delete(cleDe(x));
    }
    if (f.depot)
      noter(a, "comptes", {
        cloture: f.depot.cloture,
        confidentiel: f.depot.confidentiel,
        consolide: f.depot.consolide,
        delai: ecartJours(f.depot.cloture, a.date),
      });
    if (f.jugement && /Proc[ée]dure/i.test(a.famille))
      noter(a, "procedure", {
        nature: f.jugement.nature,
        date: jourValide(f.jugement.date),
        ouverture: OUVERTURE.test(f.jugement.nature) && !FIN.test(f.jugement.nature) && !ETAPE.test(f.jugement.nature),
        plan: PLAN.test(f.jugement.nature),
        fin: FIN.test(f.jugement.nature),
      });
    if (a.famille === "Radiations") noter(a, "radiation");
    if (a.famille === "Ventes et cessions") {
      const x = f.acte || {};
      if (!x.projet) noter(a, "cession", x);
      else {
        // le même projet paraît souvent deux fois, une par société : on le dit une fois
        const cle = [x.projet, x.role, ...(x.autres || []).map((o) => o.siren || cleSociete(o.nom))].join("/"),
          vu = projets.get(cle);
        if (!vu || ecartJours(vu, a.date) > 200) noter(a, "fusion", x, "", x.role === "est_absorbee" ? 3 : 2);
        projets.set(cle, a.date);
      }
    }
    const o = f.objet || [];
    if (o.includes("dissolution") || f.faite?.sens === "dans")
      noter(a, "dissolution", {
        ...(f.faite?.sens === "dans" ? { dans: f.faite.societes[0] } : {}),
        ...(/sans liquidation|universelle/i.test(f.texte || "") ? { sans_liquidation: true } : {}),
      });
    else if (o.some((x) => ["fusion", "apport", "scission", "transmission universelle"].includes(x)))
      noter(a, "fusion", {
        texte: f.texte || "",
        ...(f.faite?.sens === "avec" ? { faite: f.faite.operation, autres: f.faite.societes } : {}),
      });
    if (f.forme) {
      if (o.includes("forme juridique") && formeConnue && cleForme(formeConnue) !== cleForme(f.forme))
        noter(a, "forme", { avant: formeConnue, apres: f.forme });
      formeConnue = f.forme;
    }
    if (f.nom) {
      if (o.includes("dénomination") && nomConnu && cleSociete(nomConnu) !== cleSociete(f.nom))
        noter(a, "nom", { avant: nomConnu, apres: f.nom });
      nomConnu = f.nom;
    }
    if (o.includes("siège")) noter(a, "siege");
  }
  // Une annonce de fusion peut donner les rôles à l'envers et être corrigée peu après : entre deux mêmes sociétés, la dernière fait foi.
  const INVERSE = { est_absorbee: "absorbe", absorbe: "est_absorbee" },
    sirensDe = (e) => (e.detail.autres || []).map((o) => o.siren).filter(Boolean);
  for (const e of evenements.filter((e) => e.nature === "fusion" && INVERSE[e.detail.role])) {
    const apres = evenements.find(
      (x) =>
        x.nature === "fusion" &&
        x.detail.role === INVERSE[e.detail.role] &&
        x.date > e.date &&
        ecartJours(e.date, x.date) <= 200 &&
        sirensDe(x).some((s) => sirensDe(e).includes(s)),
    );
    if (apres) {
      e.detail = { ...e.detail, corrigee: apres.date };
      e.poids = 1;
    }
  }
  for (const e of evenements) if (e.detail.corrigee) e.detail.role = null;
  evenements.sort((a, b) => (a.date === b.date ? b.poids - a.poids : a.date < b.date ? 1 : -1));
  return { evenements, mouvements };
}
const cleForme = (f) =>
  sansAccent(f)
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/a associe unique|unipersonnelle|a capital variable/g, "")
    .replace(/[^a-z]+/g, " ")
    .trim();

/* ---------- Appartient-elle à une autre, et depuis quand ? ---------- */
// Une maison mère déclarée, ou sa propre holding qui la préside (« Dupond Groupe » pour Dupond, « Rose Bidco ») : l'argent qui entre vient alors de son groupe.
const VEHICULE = /\b(BIDCO|TOPCO|MIDCO|HOLDCO|NEWCO)\b/,
  BANALS = new Set(
    "GROUPE GROUP HOLDING FINANCIERE SOCIETE COMPAGNIE FRANCE EUROPE INTERNATIONAL DIGITAL GLOBAL SERVICES SOLUTIONS CONSULTING MANAGEMENT INVEST LES THE".split(
      " ",
    ),
  );
const mots = (t) =>
  sansAccent(t || "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((m) => m.length >= 3 && !BANALS.has(m));
export function groupeDepuis({ nom, organes, evenements, mere }) {
  if (mere?.lei || mere?.nom) return "";
  const chef = organes.find((o) => !o.parti && o.role === "president"),
    racine = mots(nom)[0],
    duGroupe = (n) => VEHICULE.test(sansAccent(n).toUpperCase()) || (racine && mots(n).includes(racine));
  if (!chef || !duGroupe(chef.nom)) return null;
  // l'arrivée publiée à la présidence ; celle qui préside a pu changer de nom depuis (« Aperture Bidco » devenue « Hublo Group »)
  const arrivees = evenements.filter((e) => e.nature === "presidence_societe").sort((a, b) => (a.date < b.date ? -1 : 1));
  return (arrivees.find((e) => duGroupe(e.detail.nom) || cleSociete(e.detail.nom) === cleSociete(chef.nom)) || arrivees.at(-1))?.date || "";
}

/* ---------- Tout ce qu'on sait d'une société → une ligne de synthèse ---------- */
const FACTURE_CA_MIN = 2e6;
// « Croissance interne, ou par rachat ? » Les fusions et les achats de fonds annoncés pendant l'exercice, ou juste avant, répondent en partie. Une fusion s'annonce un ou deux mois avant d'avoir lieu.
const ANNONCE_AVANT = 60,
  PRIX_NEGLIGEABLE = 0.1;
export function rachatsDe(evenements, cloture, hausse = 0, nom = "") {
  const debut = ajouterJours(cloture, -365 - ANNONCE_AVANT),
    vus = new Set(),
    L = [];
  for (const e of evenements.filter((x) => x.date > debut && x.date <= cloture).sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const d = e.detail,
      sens = d.role;
    if (
      !(e.nature === "fusion" && (sens === "absorbe" || sens === "recoit")) &&
      !(e.nature === "cession" && sens === "achete" && !(d.prix < PRIX_NEGLIGEABLE * hausse))
    )
      continue;
    for (const x of d.autres || [d.autre]) {
      const cle = x?.siren || x?.nom;
      if (cle && !vus.has(cle)) {
        vus.add(cle);
        L.push({
          sens,
          nom: x.nom || null,
          siren: x.siren || null,
          date: e.date,
          ...(x.nom && nom && cleSociete(x.nom) === cleSociete(nom) ? { homonyme: true } : {}),
        });
      }
    }
  }
  const premier = ["absorbe", "recoit", "achete"].find((k) => L.some((r) => r.sens === k)); // une fusion pèse plus qu'un achat de fonds : on ne dit que le plus fort
  return L.filter((r) => r.sens === premier);
}
const NOM_DE_FILIALE = /(?<!\b(?:DE|EN)\s)\bFRANCE(?:\s+(?:SASU?|SARL|SA|S\.?A\.?S\.?|HOLDING))?$/i;
export function synthetiser({
  nom = "",
  exercices,
  liasses = [],
  capitaux = [],
  finances,
  clotures = [],
  creation = null,
  evenements,
  mouvements,
  organes,
  mere = null,
  francaise = false,
  aujourdhui,
}) {
  const serie = serieComplete({ exercices, liasses, capitaux, finances, clotures, creation });
  const groupe = groupeDe({ exercices, liasses, capitaux }, serie);
  const der = serie.at(-1) || null,
    plein = serie.findLast((e) => e.ca > 0) || null,
    avecEbit = serie.findLast((e) => e.ebit != null) || null;
  const base = plein && der && ecartJours(plein.cloture, der.cloture) < 800 ? plein : null;
  // la trésorerie vient d'un autre fichier, souvent en retard d'un exercice : elle garde sa propre date
  const fin = der && serie.findLast((e) => e.detail?.nette != null && ecartJours(e.cloture, der.cloture) < 800),
    bilan = fin?.detail;
  const il3 =
    base &&
    !base.mois &&
    serie.find((e) => {
      const a = ecartAnnees(e.cloture, base.cloture);
      return (
        a > 2.8 &&
        a < 3.2 &&
        !e.mois &&
        comparables(e, base, 3) &&
        !serie.some((x) => x.saut && x.cloture > e.cloture && x.cloture <= base.cloture)
      );
    });
  const prec = base && serie.slice(0, serie.indexOf(base)).findLast((e) => e.ca > 0);
  const ev = (n) => evenements.filter((e) => e.nature === n);

  const depots = ev("comptes").sort((a, b) => (a.date < b.date ? 1 : -1));
  const derniereCloture = [der?.cloture, ...depots.map((e) => e.detail.cloture)].filter(Boolean).sort().at(-1) || null;
  const dernierDepot = depots.find((e) => e.detail.cloture === derniereCloture && !e.detail.consolide) || depots[0];
  const fermee = ev("radiation").length > 0;
  // un plan dure dix ans au plus ; une liquidation close faute d'actif dissout la société : l'alerte reste jusqu'à la radiation
  const procedures = ev("procedure"),
    ouverte = procedures.find((e) => e.detail.ouverture || e.detail.plan),
    close = procedures.find((e) => e.detail.fin),
    finie = close && !(ouverte?.date >= close.date);
  const enCours = finie
    ? SANS_ACTIF.test(close.detail.nature) && !fermee
      ? close
      : null
    : ouverte && ecartAnnees(ouverte.date, aujourdhui) < 10
      ? ouverte
      : null;

  const entrees = mouvements.filter(
    (m) => m.variation >= HAUSSE_MIN && m.variation <= HAUSSE_MAX && ecartAnnees(m.date, aujourdhui) <= ANNEES_VUES,
  );
  const baisses = mouvements.filter((m) => m.variation <= -BAISSE_MIN),
    hausses = mouvements.filter((m) => m.variation >= BAISSE_MIN);
  const baisse = baisses.at(-1),
    hausse = hausses.at(-1);
  const rachat = baisses.findLast((m) => m.variation >= -BAISSE_MAX);

  /* Ce qui cloche : gravité 3 = à éclaircir avant tout, 2 = à regarder, 1 = à savoir. */
  const cloche = [],
    verifie = [];
  const c = (code, gravite, d = {}) => cloche.push({ code, gravite, ...d });
  const v = (code, d = {}) => verifie.push({ code, ...d });
  if (fermee) c("radiation", 3, { date: ev("radiation")[0].date });
  if (ev("dissolution").length && ecartAnnees(ev("dissolution")[0].date, aujourdhui) < 3)
    c("dissolution", 3, { date: ev("dissolution")[0].date, nom: ev("dissolution")[0].detail.dans?.nom || null });
  const absorbee = ev("fusion").find((e) => e.detail.role === "est_absorbee");
  if (absorbee && !fermee && ecartAnnees(absorbee.date, aujourdhui) < 1.5)
    c("absorption", 3, { date: absorbee.date, nom: absorbee.detail.autres?.[0]?.nom || null });
  if (enCours) c("procedure", 3, { date: enCours.date, texte: enCours.detail.nature });
  else if (procedures.length) c("procedure_passee", 2, { date: procedures[0].date, texte: procedures[0].detail.nature });
  else v("procedure");
  if (derniereCloture && ajouterJours(derniereCloture, 365 + 334) < aujourdhui) c("retard", 2, { cloture: derniereCloture });
  else if (derniereCloture) v("retard", { cloture: derniereCloture });
  // plusieurs années déposées d'un coup dans les trois dernières années
  const recents = depots.filter((e) => ecartAnnees(e.date, aujourdhui) <= 3 && !e.detail.consolide);
  const rattrapage = recents.find((e) =>
    recents.some((x) => Math.abs(ecartJours(x.date, e.date)) <= 45 && Math.abs(ecartJours(x.detail.cloture, e.detail.cloture)) > 300),
  );
  if (rattrapage)
    c("rattrapage", 2, {
      date: rattrapage.date,
      annees: [
        ...new Set(recents.filter((x) => Math.abs(ecartJours(x.date, rattrapage.date)) <= 45).map((x) => x.detail.cloture.slice(0, 4))),
      ].sort(),
    });
  if (dernierDepot?.detail.confidentiel) c("confidentiel", 1, { cloture: dernierDepot.detail.cloture });
  if (base?.croissance != null) {
    if (base.croissance <= -0.05) c("ventes", 2, { valeur: base.croissance, cloture: base.cloture });
    else v("ventes", { cloture: base.cloture });
  }
  // un exercice de six mois à côté d'un exercice de douze : ni hausse ni baisse, on dit pourquoi
  if (base?.heurt && !base.mois)
    c("duree", 1, { mois: base.heurt, cloture: serie[serie.indexOf(base) - 1].cloture, apres: base.cloture, ...(base.rythme || {}) });
  else if (base?.mois) c("duree", 1, { mois: base.mois, cloture: base.cloture });
  if (base && !base.mois && !prec?.mois && prec?.ebit > 0 && base.ebit != null) {
    const e = base.ebit / prec.ebit - 1;
    if (base.ebit < 0 || e <= -0.2) c("ebit", 2, { avant: prec.ebit, apres: base.ebit, cloture: base.cloture });
    else v("ebit", { cloture: base.cloture });
  }
  const rachats =
    base?.croissance >= 0.1 || base?.saut
      ? rachatsDe(evenements, base.cloture, base.ca - (base.saut ?? base.ca / (1 + base.croissance)), nom)
      : [];
  if (base?.saut) c("perimetre", 1, { avant: base.saut, apres: base.ca, cloture: base.cloture, rachats });
  else if (rachats.length) c("rachat", 1, { valeur: base.croissance, cloture: base.cloture, rachats });
  // facturé : le CA plus la hausse des abonnements déjà payés. Une hausse nettement plus faible que celle du CA annonce souvent un ralentissement.
  const facture = base?.detail?.facture ?? null,
    factureHausse = base?.detail?.facture_hausse ?? null;
  if (
    factureHausse != null &&
    base.ca >= FACTURE_CA_MIN &&
    base.detail.avance >= 0.1 * base.ca &&
    base.croissance >= 0.1 &&
    factureHausse < base.croissance - 0.05
  )
    c("facture", 1, { valeur: factureHausse, ca: base.croissance, cloture: base.cloture });
  if (der && !der.simplifie && der.autonomie != null) {
    if (der.autonomie < 20) c("fonds_propres", 2, { valeur: der.autonomie, cloture: der.cloture });
    else v("fonds_propres", { valeur: der.autonomie, cloture: der.cloture });
  }
  // la case « divers » cache qui prête ; « autres créances » cache à qui l'argent est prêté
  const chezQui = organes.find((o) => !o.parti && o.role === "president")?.nom || mere?.nom || null;
  if (bilan && detteDiverse(bilan) && bilan.divers >= Math.max(1e5, 0.05 * (bilan.total || 0)))
    c("divers", 1, {
      montant: bilan.divers,
      dettes: bilan.dettes,
      participatifs: bilan.participatifs || 0,
      taux: bilan.taux ?? null,
      chef: chezQui,
      cloture: fin.cloture,
    });
  if (
    bilan?.creances >= 2e6 &&
    bilan.creances >= 0.3 * (bilan.total || Infinity) &&
    bilan.tresorerie != null &&
    bilan.tresorerie < 0.1 * bilan.total
  )
    c("creances", 1, {
      montant: bilan.creances,
      part: bilan.creances / bilan.total,
      caisse: bilan.tresorerie,
      chef: chezQui,
      cloture: fin.cloture,
    });
  if (base?.clients_jours != null) {
    const avant = prec?.clients_jours;
    if (base.clients_jours > 60 && avant != null && base.clients_jours - avant >= 20)
      c("clients", 2, { valeur: base.clients_jours, avant, cloture: base.cloture });
    else if (base.clients_jours > 150) c("clients", 2, { valeur: base.clients_jours, cloture: base.cloture });
    else v("clients", { valeur: base.clients_jours, cloture: base.cloture });
  }
  if (der && avecEbit === der && der.rn > Math.max(der.ebit * 1.3, (der.ca || 0) * 0.02))
    c("exceptionnel", 1, { ebit: der.ebit, rn: der.rn, cloture: der.cloture });
  if (der?.rn < 0) c("perte", 2, { valeur: der.rn, cloture: der.cloture });
  const cab = ev("commissaire")[0];
  if (cab && ecartAnnees(cab.date, aujourdhui) <= 1.5) c("commissaire", 1, { date: cab.date, nom: cab.detail.nom });
  else if (evenements.length) v("commissaire");
  const enPlace = organes.filter((o) => !o.parti),
    chef = enPlace.find((o) => o.role === "president");
  // une présidente sans numéro français est une société étrangère ; un nom en « France » est presque toujours une filiale. Une mère française déclarée au registre mondial passe avant : c'est une déclaration, pas une ressemblance.
  // Une mère étrangère déclarée compte quand personne n'est connu à la présidence : ces déclarations vieillissent, et une présidente française dit que la société a changé de mains.
  const mereAilleurs = !francaise && !chef && mere?.pays && mere.pays !== "FR" ? mere.nom || "une société étrangère" : null;
  const filiale = francaise ? null : chef && !chef.siren_organe ? chef.nom : NOM_DE_FILIALE.test(nom.trim()) ? "nom" : mereAilleurs;
  // ce que chaque hausse du capital a rapporté à la société, et à quel prix
  const payees = entreesAuCapital({
      liasses,
      exercices: exercicesEnEuros({ exercices, liasses, capitaux }),
      capitaux,
      mouvements,
      evenements,
      groupe: filiale ? "" : groupeDepuis({ nom, organes, evenements, mere }),
      irreguliers: new Set(serie.filter((e) => e.mois).map((e) => e.cloture)),
      aujourdhui,
    }),
    prix = payees.findLast((e) => e.prix);
  // l'investisseur supposé date de la première hausse, sauf si le bilan montre que personne n'y a payé de prime et qu'une autre a suivi
  const premiere = entrees.find((m) => payees.find((e) => e.date === m.date)?.preuve !== "aucune") || entrees[0];
  const signe = rachat && ecartAnnees(rachat.date, aujourdhui) <= 2 && premiere && ecartAnnees(premiere.date, rachat.date) >= ANNEES_ANCIEN;
  const pres = ev("presidence_societe")[0];
  if (pres && premiere && pres.date > premiere.date) c("presidence", 1, { date: pres.date, nom: pres.detail.nom });
  if (filiale) c("filiale", 1, mereAilleurs && filiale !== "nom" ? { mere: mereAilleurs } : { chef: filiale === "nom" ? null : filiale });
  const fonds = enPlace.filter((o) => o.role !== "commissaire" && estInvestisseur(o));
  cloche.sort((a, b) => b.gravite - a.gravite);

  return {
    cloture: base?.cloture || der?.cloture || null,
    consolide: base?.consolide ? 1 : 0,
    ca: base?.ca ?? null,
    ebe: base?.ebe ?? null,
    ebit: base?.ebit ?? null,
    rn: (base || der)?.rn ?? null,
    croissance: base?.croissance ?? null,
    croissance3: il3 ? (base.ca / il3.ca) ** (1 / 3) - 1 : null,
    marge: base?.marge ?? null,
    mois: (base || der)?.mois ?? null,
    mois_avant: base && !base.mois ? (base.heurt ?? null) : null,
    clients_jours: base?.clients_jours ?? null,
    autonomie: der && !der.simplifie ? der.autonomie : null,
    masque: der && !base ? (der.illisible ? 2 : 1) : 0,
    confidentiel: dernierDepot?.detail.confidentiel ? 1 : 0,
    inv_depuis: premiere?.date || null,
    inv_hausse: premiere?.variation ?? null,
    inv_nombre: entrees.length,
    baisse_date: baisse?.date || null,
    baisse: baisse?.variation ?? null,
    hausse_date: hausse?.date || null,
    hausse: hausse?.variation ?? null,
    double_signe: signe ? 1 : 0,
    investisseur: fonds.map((o) => o.nom).join(" ; ") || null,
    inv_agree: fonds.some((o) => o.agrement) ? 1 : 0,
    inv_preuve: preuveDe(payees.filter((e) => entrees.some((m) => m.date === e.date))),
    entrees: JSON.stringify(payees),
    prix: prix?.prix ?? null,
    prix_le: prix?.date ?? null,
    president: chef?.nom || null,
    filiale,
    cloche: JSON.stringify(cloche),
    verifie: JSON.stringify(verifie),
    nb_cloche: cloche.filter((x) => x.gravite >= 2).length,
    grave: cloche.some((x) => x.gravite === 3) ? 1 : 0,
    groupe_le: groupe?.cloture ?? null,
    groupe_ca: groupe?.ca ?? null,
    groupe_ebit: groupe?.ebit ?? null,
    groupe_rn: groupe?.rn ?? null,
    bilan_le: fin?.cloture || null,
    tresorerie: bilan?.tresorerie ?? null,
    dettes: bilan?.dettes ?? null,
    nette: bilan?.nette ?? null,
    avance: bilan?.avance ?? null,
    export: bilan?.export ?? null,
    facture,
    facture_hausse: factureHausse,
    procedure: enCours ? 1 : 0,
    fermee: fermee ? 1 : 0,
    dernier: evenements.find((e) => e.poids >= 2)?.date || null,
  };
}
