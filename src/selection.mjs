// Ce que chaque page montre : choisir, trier, regrouper. Tout ce qui touche un client est filtré par son espace.
import { comptesVieux, criteresDe, examiner, naturesDe, sansCritere } from "./criteres.mjs";
import { ajouterJours, ecartAnnees, ecartJours, jourLocal, lundiDe } from "./outils.mjs";
import { serieComplete, sourcesComptes } from "./serie.mjs";
import { dettesLues, eclairer, lireValides, listerActes, resumerActes } from "./actes.mjs";
import { faitsDeTete, organesDe } from "./moteur.mjs";
import { raisons } from "./raisons.mjs";
import { NATURES_RETOUR, retour } from "./retour.mjs";
import { EN_COURS } from "./suivi.mjs";
import { cleRecherche } from "./sources/registre.mjs";

export const FENETRE = 30,
  FENETRE_LARGE = 90,
  ASSEZ = 6;

/* Toutes les sociétés, gardées en mémoire tant que la base ne change pas. */
const memoires = new WeakMap();
export function toutes(b) {
  const marque = `${b.valeur("PRAGMA data_version")}:${b.version}`,
    m = memoires.get(b);
  if (m?.marque === marque) return m;
  const lignes =
    b.tous(`SELECT s.siren, s.nom, s.enseigne, s.recherche, s.naf, s.metier, s.region, s.departement, s.ville, s.creation, s.effectif, s.origine,
    y.cloture, y.consolide, y.ca, y.ebe, CASE WHEN y.ca > 0 AND abs(y.ebe) <= y.ca THEN y.ebe / y.ca END AS marge_ebe, y.ebit, y.rn, y.croissance, y.croissance3, y.marge, y.mois, y.mois_avant, y.masque, y.inv_depuis, y.inv_hausse, y.inv_nombre, y.inv_preuve, y.inv_agree, y.prix, y.prix_le, y.facture, y.facture_hausse, y.baisse_date, y.baisse, y.double_signe, y.investisseur, y.president,
    y.groupe_le, y.groupe_ca, y.nb_cloche, y.grave, y.procedure, y.fermee, y.filiale, y.dernier FROM societe s JOIN synthese y ON y.siren = s.siren`);
  const n = { marque, lignes, parSiren: new Map(lignes.map((l) => [l.siren, l])), examens: new Map() };
  memoires.set(b, n);
  return n;
}
export function examens(b, espace, texteCriteres, aujourdhui = jourLocal()) {
  const t = toutes(b),
    cle = `${aujourdhui}:${texteCriteres}`;
  let e = t.examens.get(cle);
  if (!e) {
    const c = criteresDe(texteCriteres);
    if (t.examens.size > 30) t.examens.clear();
    e = new Map(t.lignes.map((l) => [l.siren, examiner(l, c, aujourdhui)]));
    t.examens.set(cle, e);
  }
  return e;
}
export const verdictsDe = (b, espace) =>
  new Map(
    b
      .tous("SELECT siren, json_extract(contenu, '$.verdict') AS verdict FROM dossier WHERE espace = ?", espace)
      .map((x) => [x.siren, x.verdict]),
  );
export const suivisDe = (b, espace) => new Map(b.tous("SELECT * FROM suivi WHERE espace = ?", espace).map((x) => [x.siren, x]));
export const membresDe = (b, espace) =>
  new Map(b.tous("SELECT id, nom FROM utilisateur WHERE espace = ? ORDER BY id", espace).map((x) => [x.id, x.nom]));
const lire = (e) => ({ ...e, detail: JSON.parse(e.detail) });
const plusGros = (x, y) => (y.s.ebe ?? y.s.ebit ?? 0) - (x.s.ebe ?? x.s.ebit ?? 0);

/* Les sociétés écartées qui ont une raison de revenir : la plus récente d'abord. */
export function revenues(b, espace, aujourdhui = jourLocal()) {
  const { parSiren } = toutes(b),
    ecartees = b.tous("SELECT * FROM suivi WHERE espace = ? AND statut = 'ecartee' AND motif <> 'jamais'", espace);
  if (!ecartees.length) return [];
  const faits = new Map(),
    poser = (x, liee) => {
      if (!faits.has(x.pour)) faits.set(x.pour, []);
      faits.get(x.pour).push(liee ? { ...lire(x), liee } : lire(x));
    };
  const voulus = `v.espace = ? AND v.statut = 'ecartee' AND e.date > v.ecartee AND e.nature IN (${NATURES_RETOUR.map((n) => `'${n}'`).join(",")})`;
  for (const x of b.tous(`SELECT v.siren AS pour, e.* FROM suivi v JOIN evenement e ON e.siren = v.siren WHERE ${voulus}`, espace))
    poser(x);
  for (const x of b.tous(
    `SELECT v.siren AS pour, e.* FROM suivi v JOIN lien l ON l.espace = v.espace AND l.siren = v.siren JOIN evenement e ON e.siren = l.lie WHERE ${voulus}`,
    espace,
  ))
    poser(x, parSiren.get(x.siren)?.nom);
  const quandEcartee = new Map(ecartees.map((v) => [v.siren, v.ecartee]));
  for (const e of faitsDeTete(b)) if (e.date > quandEcartee.get(e.pour)) faits.set(e.pour, [...(faits.get(e.pour) || []), e]);
  const quand = (r) => (r.cause === "comptes" ? ajouterJours(r.date, 200) : r.date);
  return ecartees
    .map((v) => ({ s: parSiren.get(v.siren), suivi: v, retour: retour(v, parSiren.get(v.siren), faits.get(v.siren) || [], aujourdhui) }))
    .filter((g) => g.s && g.retour)
    .sort((x, y) => (quand(x.retour) < quand(y.retour) ? 1 : quand(x.retour) > quand(y.retour) ? -1 : plusGros(x, y)));
}

/* La page du matin : une société par ligne, avec tout ce qui lui est arrivé récemment. */
// Trente jours en général ; quatre-vingt-dix quand peu de sociétés correspondent, pour ne pas ouvrir sur une page vide.
export function matin(b, u, aujourdhui = jourLocal()) {
  const m = regarder(b, u, aujourdhui, FENETRE),
    large = m.aucun || m.dans.length >= ASSEZ ? m : { ...regarder(b, u, aujourdhui, FENETRE_LARGE), presque: m.presque };
  const ex = examens(b, u.espace, u.criteres, aujourdhui),
    verdicts = verdictsDe(b, u.espace);
  return {
    ...large,
    revenues: revenues(b, u.espace, aujourdhui).map((g) => ({ ...g, examen: ex.get(g.s.siren), dossier: verdicts.get(g.s.siren) })),
    suivis: b.valeur("SELECT count(*) FROM suivi WHERE espace = ? AND statut <> 'ecartee'", u.espace),
  };
}
function regarder(b, { espace, criteres, visite_precedente: avant }, aujourdhui, fenetre) {
  const { parSiren, lignes } = toutes(b),
    c = criteresDe(criteres),
    ex = examens(b, espace, criteres, aujourdhui),
    voulues = naturesDe(c.mouvements),
    suivis = suivisDe(b, espace),
    verdicts = verdictsDe(b, espace),
    aucun = sansCritere(c);
  const depuis = ajouterJours(aujourdhui, -fenetre),
    evenements = b.tous(
      "SELECT id, siren, date, nature, poids, detail, annonce, lu FROM evenement WHERE date >= ? ORDER BY date DESC, poids DESC, id",
      depuis,
    );
  const dernierJour = b.valeur("SELECT max(date) FROM jour"),
    neuf = (e) => (avant ? e.lu > avant && e.date >= ajouterJours(avant, -10) : e.date === dernierJour);
  // une société liée (holding, véhicule d'un fonds) parle pour celle que l'on suit
  const parents = new Map();
  for (const l of b.tous("SELECT siren, lie FROM lien WHERE espace = ?", espace))
    parents.set(l.lie, [...(parents.get(l.lie) || []), l.siren]);
  const groupes = new Map();
  const poser = (siren, e, liee) => {
    const s = parSiren.get(siren);
    if (!s) return;
    let g = groupes.get(siren);
    if (!g)
      groupes.set(
        siren,
        (g = { s, examen: ex.get(siren), suivi: suivis.get(siren), dossier: verdicts.get(siren), evenements: [], neuf: false }),
      );
    g.evenements.push(e.tete ? e : liee ? { ...lire(e), liee } : lire(e));
    if (neuf(e)) g.neuf = true;
  };
  for (const e of evenements) {
    poser(e.siren, e);
    for (const p of parents.get(e.siren) || []) poser(p, e, parSiren.get(e.siren)?.nom);
  }
  // Celle qui préside : son mouvement se dit une fois, chez la plus grosse de ses sociétés qui remplit les critères, et chez toutes celles que l'équipe suit.
  const liees = new Set([...parents].flatMap(([lie, l]) => l.map((s) => `${s}/${lie}`))),
    duChef = faitsDeTete(b, { depuis }),
    aines = new Map(),
    poidsDe = (s) => (ex.get(s)?.manque === 0 ? 1e12 : 0) + (parSiren.get(s)?.ca ?? -1);
  for (const e of duChef) if (!aines.has(e.chef) || poidsDe(e.pour) > poidsDe(aines.get(e.chef))) aines.set(e.chef, e.pour);
  for (const e of duChef) if ((aines.get(e.chef) === e.pour || suivis.has(e.pour)) && !liees.has(`${e.pour}/${e.chef}`)) poser(e.pour, e);
  const valides = lireValides(b, espace);
  for (const g of groupes.values()) g.evenements = eclairer(g.evenements, valides.get(g.s.siren), g.s);
  for (const g of groupes.values()) g.evenements.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : y.poids - x.poids));
  const dans = [],
    suivies = [],
    presque = [];
  let bouge = 0;
  for (const g of groupes.values()) {
    if (g.evenements.some((e) => e.date === dernierJour && !e.tete)) bouge++;
    if (g.suivi?.statut === "ecartee") continue; // si elle doit revenir, c'est revenues() qui le dit
    const utiles = g.evenements.filter((e) => voulues.has(e.nature));
    if (g.suivi) {
      suivies.push({ ...g, montre: g.evenements });
      continue;
    }
    if (aucun || !utiles.length) continue;
    if (g.examen.manque === 0) dans.push({ ...g, montre: utiles });
    else if (g.examen.manque === 1 && utiles.some((e) => e.poids >= 2)) presque.push({ ...g, montre: utiles });
  }
  const ordre = (x, y) =>
    y.montre[0].date > x.montre[0].date
      ? 1
      : y.montre[0].date < x.montre[0].date
        ? -1
        : Math.max(...y.montre.map((e) => e.poids)) - Math.max(...x.montre.map((e) => e.poids)) || plusGros(x, y);
  for (const l of [dans, suivies, presque]) l.sort(ordre);
  // la frise des nuits : une fenêtre s'allume quand quelque chose a bougé pour cet espace
  const allumees = new Map();
  for (const g of [...dans, ...suivies])
    for (const e of g.montre)
      if (voulues.has(e.nature) || g.suivi) allumees.set(e.date, (allumees.get(e.date) || new Set()).add(g.s.siren));
  const jours = b.tous("SELECT * FROM jour WHERE date >= ? ORDER BY date", ajouterJours(aujourdhui, -fenetre));
  // avant la première nuit de Veilleur, les annonces ont été relues après coup : ces jours-là se montrent aussi, sans prétendre que tout le journal a été lu
  const premier = jours[0]?.date;
  if (premier)
    jours.unshift(
      ...b
        .tous("SELECT DISTINCT date FROM annonce WHERE date >= ? AND date < ? ORDER BY date", depuis, premier)
        .map((x) => ({ date: x.date, lues: null })),
    );
  for (const j of jours) j.pour = allumees.get(j.date)?.size || 0;
  return {
    fenetre,
    dans,
    suivies,
    presque,
    jours,
    dernierJour,
    bouge,
    surveillees: lignes.length,
    conformes: aucun ? 0 : [...ex.values()].filter((x) => x.manque === 0).length,
    aucun,
    nuit: b.un("SELECT * FROM nuit WHERE etat <> 'en cours' ORDER BY id DESC LIMIT 1"),
    retard: dernierJour ? ecartJours(dernierJour, aujourdhui) : null,
  };
}

/* La page du lundi : l'ordre du jour de la réunion, rempli tout seul. */
const COURANTES = new Set(["siege", "nom", "commissaire", "direction"]);
export function lundi(b, u, aujourdhui = jourLocal(), semaines = 1) {
  const jour = lundiDe(aujourdhui),
    depuis = ajouterJours(jour, -7 * semaines),
    m = regarder(b, u, aujourdhui, Math.max(ecartJours(depuis, aujourdhui), 0)),
    membres = membresDe(b, u.espace),
    { parSiren } = toutes(b);
  const liens = new Map();
  for (const l of b.tous("SELECT siren, lie FROM lien WHERE espace = ?", u.espace))
    liens.set(l.siren, [...(liens.get(l.siren) || []), l.lie]);
  const passe = (siren) => [
    ...b.tous("SELECT * FROM evenement WHERE siren = ? ORDER BY date DESC, poids DESC", siren).map(lire),
    ...(liens.get(siren) || []).flatMap((x) =>
      b
        .tous("SELECT * FROM evenement WHERE siren = ? AND poids >= 2 ORDER BY date DESC", x)
        .map((e) => ({ ...lire(e), liee: parSiren.get(x)?.nom })),
    ),
    ...faitsDeTete(b, { siren }).filter((e) => !(liens.get(siren) || []).includes(e.chef)),
  ];
  const notes = new Map(
      b.tous("SELECT siren, texte, max(id) FROM note WHERE espace = ? GROUP BY siren", u.espace).map((x) => [x.siren, x.texte]),
    ),
    verdicts = verdictsDe(b, u.espace),
    valides = lireValides(b, u.espace);
  const luPour = (s, evenements) =>
    valides.has(s.siren)
      ? resumerActes({
          s: { ...s, entrees: JSON.parse(b.valeur("SELECT entrees FROM synthese WHERE siren = ?", s.siren) || "[]") },
          evenements,
          actes: valides.get(s.siren),
        })
      : {};
  const suivies = b
    .tous("SELECT * FROM suivi WHERE espace = ? AND statut <> 'ecartee' ORDER BY depuis", u.espace)
    .filter((v) => parSiren.has(v.siren))
    .map((v) => {
      const faits = passe(v.siren),
        semaine = faits.filter((e) => e.date >= depuis).sort((x, y) => y.poids - x.poids)[0];
      return {
        s: parSiren.get(v.siren),
        suivi: v,
        qui: membres.get(v.qui) || null,
        dernier: semaine || faits.filter((e) => !COURANTES.has(e.nature)).sort((x, y) => (x.date < y.date ? 1 : -1))[0] || null,
        frais: !!semaine,
        note: notes.get(v.siren) || null,
        dossier: verdicts.get(v.siren) || null,
      };
    });
  const fin = ajouterJours(jour, 6),
    prevues = suivies
      .filter((g) => g.suivi.echeance && g.suivi.echeance <= fin && g.suivi.statut !== "conclue")
      .sort((x, y) => (x.suivi.echeance < y.suivi.echeance ? -1 : 1));
  const reste = suivies.filter((g) => !prevues.includes(g));
  // ce qui a bougé dans la période, le plus fort d'abord, puis la meilleure raison d'appeler quand c'en est une autre
  const une = (g) => {
    const fait = g.montre.filter((e) => e.date >= depuis).sort((x, y) => y.poids - x.poids)[0],
      faits = passe(g.s.siren),
      L = raisons(g.s, faits, aujourdhui, luPour(g.s, faits)),
      memes = (r) => !!r.annonce && r.annonce === fait.annonce;
    return { ...g, fait, raison: L.find(memes) || null, autre: L.find((r) => !memes(r)) || null };
  };
  // ce qui a changé depuis la dernière réunion : une ligne par société, du premier état au dernier
  const changees = new Map();
  for (const e of b.tous(
    "SELECT e.*, s.nom FROM etape e JOIN societe s ON s.siren = e.siren WHERE e.espace = ? AND e.quand >= ? ORDER BY e.id",
    u.espace,
    depuis,
  )) {
    const x = changees.get(e.siren);
    if (x) Object.assign(x, { vers: e.vers, motif: e.motif, par: e.par, quand: e.quand });
    else changees.set(e.siren, { ...e });
  }
  return {
    jour,
    depuis,
    semaines,
    aucun: m.aucun,
    atrier: m.dans.filter((g) => g.montre.some((e) => e.date >= depuis)).map(une),
    revenues: revenues(b, u.espace, aujourdhui).map((g) => ({ ...g, examen: examens(b, u.espace, u.criteres, aujourdhui).get(g.s.siren) })),
    prevues,
    encours: EN_COURS.map((cle) => [cle, reste.filter((g) => g.suivi.statut === cle)]),
    conclues: reste.filter((g) => g.suivi.statut === "conclue"),
    changees: [...changees.values()].filter((x) => x.de !== x.vers || x.vers === "ecartee").reverse(),
    ecartees: b.valeur("SELECT count(*) FROM suivi WHERE espace = ? AND statut = 'ecartee'", u.espace),
    suivies: suivies.length,
    membres,
    dernierJour: m.dernierJour,
  };
}

/* La liste des sociétés : filtres, tri, pages. */
export const TRIS = {
  nom: ["Société", (a, b) => a.nom.localeCompare(b.nom, "fr")],
  cloture: ["Comptes", "cloture"],
  ca: ["CA", "ca"],
  croissance: ["Croissance", "croissance"],
  ebe: ["EBE", "ebe"],
  marge_ebe: ["Marge", "marge_ebe"],
  ebit: ["EBIT", "ebit"],
  investisseur: ["Investisseur probable", "inv_depuis"],
  dernier: ["Dernier mouvement", "dernier"],
  criteres: ["Vos critères", null],
};
export const CHEZ_VOUS = [
  ["", "Non écartées"],
  ["neuves", "Pas encore triées"],
  ["suivies", "Suivies"],
  ["ecartees", "Écartées"],
];
const n = (x, f = 1) => {
  const v = Number(String(x || "").replace(",", "."));
  return x && Number.isFinite(v) ? v * f : null;
};
export function lister(b, { espace, criteres }, p, aujourdhui = jourLocal()) {
  const t = toutes(b),
    c = criteresDe(criteres),
    ex = examens(b, espace, criteres, aujourdhui),
    suivis = suivisDe(b, espace),
    sans = sansCritere(c);
  const f = {
    q: (p.get("q") || "").slice(0, 80),
    metier: p.get("metier") || "",
    region: p.get("region") || "",
    ebe: n(p.get("ebe"), 1e6),
    ebit: n(p.get("ebit"), 1e6),
    ca: n(p.get("ca"), 1e6),
    croissance: n(p.get("croissance"), 0.01),
    investisseur: n(p.get("investisseur")),
    mouvement: p.get("mouvement") || "",
    depuis: n(p.get("depuis")) || 90,
    criteres: p.get("criteres") === "1",
    filiales: p.get("filiales") === "1" || (p.get("criteres") === "1" && !c.sans_filiale),
    chez: CHEZ_VOUS.some(([v]) => v === p.get("chez")) ? p.get("chez") : "",
  };
  let l = t.lignes;
  const mots = cleRecherche(f.q).split(" ").filter(Boolean);
  if (mots.length) {
    const colle = mots.join("");
    l = l.filter(
      (s) =>
        mots.every((m) => s.recherche.includes(m)) ||
        (/^\d{3,}$/.test(colle) && s.siren.startsWith(colle)) ||
        (colle.length > 3 && s.recherche.replace(/ /g, "").includes(colle)),
    );
  }
  if (f.metier) l = l.filter((s) => s.metier === f.metier);
  if (f.region) l = l.filter((s) => s.region === f.region);
  for (const k of ["ebe", "ebit", "ca", "croissance"]) if (f[k] != null) l = l.filter((s) => s[k] != null && s[k] >= f[k]);
  if (f.investisseur != null) l = l.filter((s) => s.inv_depuis && ecartAnnees(s.inv_depuis, aujourdhui) >= f.investisseur);
  if (!f.filiales && !mots.length && !["suivies", "ecartees"].includes(f.chez)) l = l.filter((s) => !s.filiale);
  if (f.criteres) l = l.filter((s) => ex.get(s.siren).manque === 0);
  if (f.mouvement) {
    const natures = naturesDe([f.mouvement]),
      depuis = ajouterJours(aujourdhui, -f.depuis),
      ok = new Set(
        b
          .tous("SELECT DISTINCT siren, nature FROM evenement WHERE date >= ?", depuis)
          .filter((e) => natures.has(e.nature))
          .map((e) => e.siren),
      );
    l = l.filter((s) => ok.has(s.siren));
  }
  const statut = (s) => suivis.get(s.siren)?.statut;
  if (f.chez === "neuves") l = l.filter((s) => !statut(s));
  else if (f.chez === "suivies") l = l.filter((s) => statut(s) && statut(s) !== "ecartee");
  else if (f.chez === "ecartees") l = l.filter((s) => statut(s) === "ecartee");
  else if (!mots.length) l = l.filter((s) => statut(s) !== "ecartee");
  // d'abord celles qui remplissent le plus de critères : c'est la liste de travail, pas un classement par taille
  const tri = TRIS[p.get("tri")] && !(p.get("tri") === "criteres" && sans) ? p.get("tri") : sans ? "ebe" : "criteres",
    montant = p.get("sens") ? p.get("sens") === "asc" : tri === "nom" || tri === "investisseur",
    cle = TRIS[tri][1];
  const parCritere = (a, z) =>
    ex.get(z.siren).manque - ex.get(a.siren).manque || (a.ebe ?? a.ebit ?? -Infinity) - (z.ebe ?? z.ebit ?? -Infinity) || 0;
  const compare =
    tri === "criteres" ? parCritere : typeof cle === "function" ? cle : (a, z) => (a[cle] < z[cle] ? -1 : a[cle] > z[cle] ? 1 : 0);
  // les inconnus toujours à la fin, quel que soit le sens
  l = [...l].sort((a, z) => {
    if (typeof cle === "string") {
      const va = a[cle] == null,
        vz = z[cle] == null;
      if (va || vz) return va && vz ? a.nom.localeCompare(z.nom, "fr") : va ? 1 : -1;
    }
    return (montant ? 1 : -1) * compare(a, z) || a.nom.localeCompare(z.nom, "fr");
  });
  return { lignes: l, filtres: f, tri, montant, total: t.lignes.length, examens: ex, suivis, criteres: c, sans };
}
export const dernierMouvement = (b, siren) => {
  const e = b.un("SELECT * FROM evenement WHERE siren = ? ORDER BY poids >= 2 DESC, date DESC, poids DESC LIMIT 1", siren);
  return e ? lire(e) : null;
};

/* Deux vraies lignes pour la page publique, sans nom : un mouvement récent, et une société qui aurait été écartée l'an dernier comme trop petite.
   Jamais une société suivie, écartée, notée, liée ou lue à la main dans un espace. */
const PRISES = ["suivi", "dossier", "note", "controle", "acte", "pile", "lien"]
  .map((t) => `SELECT siren FROM ${t}`)
  .concat("SELECT lie FROM lien")
  .join(" UNION ");
export function exemplesPublics(b, aujourdhui = jourLocal()) {
  const t = toutes(b),
    prises = new Set(b.tous(PRISES).map((x) => x.siren)),
    cle = `${[...prises].join()}:${aujourdhui}`;
  if (t.exemples?.cle === cle) return t.exemples.liste;
  const nette = (s) =>
    s &&
    !prises.has(s.siren) &&
    !s.filiale &&
    !s.fermee &&
    !s.procedure &&
    !s.grave &&
    s.ca != null &&
    s.ebe != null &&
    s.croissance != null &&
    !comptesVieux(s, aujourdhui);
  const mouvement = b
    .tous(
      "SELECT * FROM evenement WHERE nature = 'capital_baisse' AND date >= ? ORDER BY date DESC LIMIT 200",
      ajouterJours(aujourdhui, -120),
    )
    .map(lire)
    .map((e) => ({ s: t.parSiren.get(e.siren), e }))
    .find((x) => nette(x.s) && x.s.ebe >= 1e6 && x.s.croissance > 0 && x.e.detail.variation > -0.6);
  // l'année d'avant vient de la même série que la fiche : en euros, sur douze mois, et le groupe avec le groupe
  const avant = (s) => {
    const S = serieComplete(sourcesComptes(b, s.siren)),
      i = S.findIndex((e) => e.cloture === s.cloture),
      p = S[i - 1];
    return i > 0 && p.ebe != null && !p.mois && p.consolide === S[i].consolide ? { ebe: p.ebe, cloture: p.cloture } : null;
  };
  const grandie = t.lignes
    .filter(
      (s) =>
        nette(s) && !s.mois && s.siren !== mouvement?.s.siren && s.ebe >= 2e6 && s.ebe <= 1e7 && s.croissance > 0.1 && s.croissance < 1,
    )
    .map((s) => ({ s, avant: avant(s) }))
    .filter((x) => x.avant && x.avant.ebe > 2e5 && x.avant.ebe < 1e6 && ecartAnnees(x.avant.cloture, x.s.cloture) < 1.2)
    .sort((x, y) => (x.s.cloture < y.s.cloture ? 1 : x.s.cloture > y.s.cloture ? -1 : y.s.ebe - x.s.ebe))[0];
  t.exemples = { cle, liste: { mouvement: mouvement || null, grandie: grandie || null } };
  return t.exemples.liste;
}

export const sourcesDe = (b) => new Map(b.tous("SELECT * FROM source").map((x) => [x.cle, { ...x, detail: JSON.parse(x.detail) }]));

/* La fiche d'une société. */
export function fiche(b, espace, siren, aujourdhui = jourLocal()) {
  const s = b.un("SELECT s.*, y.*, s.siren AS siren FROM societe s LEFT JOIN synthese y ON y.siren = s.siren WHERE s.siren = ?", siren);
  if (!s) return null;
  const evenements = b.tous("SELECT * FROM evenement WHERE siren = ? ORDER BY date DESC, poids DESC, id", siren).map(lire),
    suivi = b.un("SELECT * FROM suivi WHERE espace = ? AND siren = ?", espace, siren);
  const liees = b.tous(
    "SELECT l.lie AS siren, s.nom, s.metier, y.dernier, y.baisse_date, y.baisse FROM lien l JOIN societe s ON s.siren = l.lie LEFT JOIN synthese y ON y.siren = l.lie WHERE l.espace = ? AND l.siren = ? ORDER BY s.nom",
    espace,
    siren,
  );
  const avecLiees = [
      ...evenements,
      ...liees.flatMap((l) =>
        b
          .tous("SELECT * FROM evenement WHERE siren = ? AND poids >= 2 ORDER BY date DESC LIMIT 20", l.siren)
          .map((e) => ({ ...lire(e), liee: l.nom })),
      ),
    ],
    tete = faitsDeTete(b, { siren });
  avecLiees.push(...tete.filter((e) => !liees.some((l) => l.siren === e.chef)));
  const entrees = JSON.parse(s.entrees || "[]"),
    actes = listerActes(b, espace, siren),
    comptes = sourcesComptes(b, siren, evenements),
    lues = dettesLues(actes, comptes);
  // une lecture qui redonne le bilan du même jour remplace la question que Veilleur posait ; une autre se dit à côté
  const cloche = JSON.parse(s.cloche || "[]").map((c) => {
    if (c.code === "creances") {
      const l = lues.find((x) => x.cloture === c.cloture && x.prete_accord === "juste");
      return l ? { ...c, lu: l } : c;
    }
    if (c.code !== "divers") return c;
    const l = lues.find((x) => x.cloture === c.cloture && x.accord === "juste");
    return l ? { ...c, lu: l } : lues.length ? { ...c, a_cote: lues[0] } : c;
  });
  return {
    dettesLues: lues,
    s: { ...s, cloche, verifie: JSON.parse(s.verifie || "[]"), entrees },
    actes,
    comptes,
    evenements: eclairer(
      evenements,
      actes.filter((a) => a.etat === "valide"),
      s,
    ),
    tete,
    groupe: ((g) => (g ? { ...g, directe: g.directe && JSON.parse(g.directe), ultime: g.ultime && JSON.parse(g.ultime) } : null))(
      b.un("SELECT * FROM groupe WHERE siren = ?", siren),
    ),
    marches: b.tous(
      "SELECT m.*, a.nom AS acheteur_nom FROM marche m LEFT JOIN acheteur a ON a.siren = substr(m.acheteur, 1, 9) WHERE m.siren = ? ORDER BY m.date DESC, m.cle",
      siren,
    ),
    declare: b.un("SELECT * FROM effectif_declare WHERE siren = ?", siren) || null,
    sources: sourcesDe(b),
    jour: aujourdhui,
    avecLiees,
    raisons: raisons(s, avecLiees, aujourdhui, resumerActes({ s: { ...s, entrees }, evenements, actes })),
    organes: organesDe(b, siren),
    compteurs: b.tous("SELECT * FROM compteur WHERE siren = ? ORDER BY jour", siren),
    suivi,
    retour: suivi ? retour(suivi, s, avecLiees, aujourdhui) : null,
    etapes: b.tous("SELECT * FROM etape WHERE espace = ? AND siren = ? ORDER BY id DESC LIMIT 30", espace, siren),
    membres: membresDe(b, espace),
    notes: b.tous("SELECT * FROM note WHERE espace = ? AND siren = ? ORDER BY id DESC", espace, siren),
    controles: new Map(b.tous("SELECT * FROM controle WHERE espace = ? AND siren = ?", espace, siren).map((x) => [x.cle, x])),
    dossier: ((d) => (d ? { ...d, contenu: JSON.parse(d.contenu) } : null))(
      b.un("SELECT * FROM dossier WHERE espace = ? AND siren = ?", espace, siren),
    ),
    liees,
  };
}
