// Les comptes ligne par ligne (la « liasse » déposée au greffe) → les chiffres qu'un fonds demande, et les contrôles d'un analyste.
// Les codes sont ceux des formulaires 2050 à 2053 et 2033 : intitulés du guide technique de l'INPI (mai 2024), sens vérifié par les sommes sur 8 000 bilans.
// Un chiffre n'est donné que si la somme dont il fait partie tombe juste. Sinon on ne le montre pas, et on dit laquelle ne tombe pas juste.
import { inflateRawSync, deflateRawSync } from "node:zlib";
import { ajouterJours } from "./outils.mjs";

const PLAFOND = 2_147_483_647; // le fichier public coupe les montants à cette valeur
export const emballer = (l) => deflateRawSync(JSON.stringify(Object.fromEntries(Object.entries(l).filter(([, v]) => v))));
export const deballer = (b) => JSON.parse(inflateRawSync(b).toString());

// Comptes arrondis au millier : une somme peut s'écarter de quelques milliers sans être fausse.
// L'arrondi se juge sur tout le bilan : deux totaux ronds par hasard ne donnent pas le droit de se tromper.
const arrondi = (l) => {
  let u = 1e6;
  for (const v of l) if (v) while (u > 1 && v % u) u /= 10;
  return u;
};
const MARGE = 5;
const FORMES = {
  C: {
    circulant: ["BL", "BN", "BP", "BR", "BT", "BV", "BX", "BZ", "CB", "CD", "CF", "CH"],
    totalCirculant: ["CJ"],
    actif: ["CO-1A"],
    passif: ["EE"],
    dettes: ["DS", "DT", "DU", "DV", "DW", "DX", "DY", "DZ", "EA", "EB"],
    totalDettes: ["EC"],
    ressources: ["DL", "DO", "DR", "EC", "ED"],
    lignesPropres: ["DA", "DB", "DC", "DD", "DE", "DF", "DG", "DH", "DI", "DJ", "DK"],
    totalPropres: ["DL"],
    produits: ["FL", "FM", "FN", "FO", "FP", "FQ"],
    totalProduits: ["FR"],
    charges: ["FS", "FT", "FU", "FV", "FW", "FX", "FY", "FZ", "GA", "GB", "GC", "GD", "GE"],
    totalCharges: ["GF"],
    exploitation: ["GG"],
    capital: "DA",
    ca: ["FL"],
    netBilan: "DI",
    netResultat: "HN",
    propres: "DL",
    tresorerie: ["CF", "CD"],
    financieres: ["DS", "DT", "DU", "DV"],
    banques: ["DU"],
    obligations: ["DS", "DT"],
    divers: ["DV"],
    participatifs: "EI",
    autresDettes: "EA",
    interets: "GR",
    titres: ["CU"],
    prets: ["BB", "BF"],
    creances: ["BZ", "CA", "BZ-CA"],
    avance: "EB",
    apports: ["DA", "DB"],
    reglementees: ["DJ", "DK"],
    pertes: { CF: "CG", CD: "CE", CU: "CV", BB: "BC", BF: "BG" },
    immobilisee: "FN",
    france: "FJ",
    export: "FK",
    salaires: ["FY", "FZ"],
    effectif: "YP",
    ebe: [
      ["FL", "FM", "FN", "FO"],
      ["FS", "FT", "FU", "FV", "FW", "FX", "FY", "FZ"],
    ],
  },
  // comptes d'un groupe : mêmes codes, avec un « N » pour les montants nets
  K: {
    circulant: ["BLN", "BNN", "BPN", "BRN", "BTN", "BVN", "BXN", "BZ", "CBN", "CDN", "CFN", "CHN"],
    totalCirculant: ["CJN"],
    actif: ["CON"],
    passif: ["EE"],
    dettes: ["DS", "DT", "DU", "DV", "DW", "DX", "DY", "DZ", "EA", "EB"],
    totalDettes: ["EC"],
    totalProduits: ["FR"],
    totalCharges: ["GF"],
    exploitation: ["GG"],
    capital: "DA",
    ca: ["FL"],
    tresorerie: ["CFN", "CDN"],
    financieres: ["DS", "DT", "DU", "DV"],
    banques: ["DU"],
    obligations: ["DS", "DT"],
    divers: ["DV"],
    avance: "EB",
    propres: "DL",
  },
  // comptes simplifiés : le fichier public n'en donne pas la trésorerie
  S: {
    actif: ["110-112"],
    passif: ["180"],
    dettes: ["156", "164", "166", "172", "174"],
    totalDettes: ["176"],
    ressources: ["142", "154", "176"],
    produits: ["210", "214", "218", "222", "224", "226", "230"],
    totalProduits: ["232"],
    totalCharges: ["264"],
    exploitation: ["270"],
    capital: "120",
    ca: ["210", "214", "218"],
    netBilan: "136",
    netResultat: "310",
    propres: "142",
    financieres: ["156"],
    avance: "174",
  },
};
// toutes les cases qui entrent dans une somme : des montants, jamais un effectif
for (const F of Object.values(FORMES))
  F.sommes = [
    ...new Set(
      [
        F.circulant,
        F.totalCirculant,
        F.actif,
        F.passif,
        F.dettes,
        F.totalDettes,
        F.ressources,
        F.lignesPropres,
        F.produits,
        F.totalProduits,
        F.charges,
        F.totalCharges,
        F.exploitation,
        [F.netBilan, F.netResultat],
      ]
        .flat()
        .filter(Boolean),
    ),
  ];
export const CONTROLES = {
  equilibre: "l'actif égale le passif",
  circulant: "les lignes de l'actif circulant donnent leur total",
  dettes: "les lignes de dettes donnent leur total",
  propres: "capital, primes, réserves et résultat donnent les fonds propres",
  passif: "fonds propres, provisions et dettes donnent le total du passif",
  exploitation: "produits moins charges donnent l'EBIT",
  net: "le résultat net est le même au bilan et au compte de résultat",
  capital: "le capital du bilan est celui des annonces légales",
};

/* ---------- Euros, milliers ou millions ? ---------- */
// Le bilan et le compte de résultat n'ont pas toujours la même unité. Deux cases ne sont pas des montants : l'effectif.
const TAUX_MAX = 0.15; // au-delà, ce sont des frais de financement, ou une dette remboursée en route
// L'essentiel de la dette est dans la case « divers » : c'est le cas une fois sur deux.
export const detteDiverse = (d) => !!d && d.dettes > 0 && d.divers > 0.5 * d.dettes;
const SANS_UNITE = new Set(["YP", "376"]),
  auBilan = (k) => /^[A-E1]/.test(k);
const TROP_LOIN = 31.6; // un CA trente fois plus gros que tout le bilan : les deux ne sont pas dans la même unité
const DELAI_ACTE = 150; // un capital décidé avant la clôture est souvent publié après
// Le capital et la prime sont parfois seuls en milliers, dans un bilan en euros : les fonds propres ne tombent juste qu'en multipliant ces deux cases. Le reste ne doit pas l'être une deuxième fois.
const capitalSeul = (lignes, F, u) =>
  u > 1 &&
  !!F.lignesPropres &&
  Math.abs(F.lignesPropres.reduce((n, k) => n + (lignes[k] || 0) * (F.apports.includes(k) ? u : 1), 0) - lignes[F.propres]) <= u;
// Le capital figure au bilan et dans les annonces légales : deux sources indépendantes. Si l'un vaut mille fois l'autre, la société a déposé en milliers.
export function jugerUnite({ lignes, bilan, cloture }, capitaux) {
  const F = FORMES[bilan] || FORMES.C,
    DA = lignes[F.capital],
    avant = capitaux.findLast((c) => c.date <= cloture),
    neutre = { ub: 1, ur: 1, sure: false, capital: null };
  if (!(DA > 0) || DA >= PLAFOND || !avant) return neutre;
  const possibles = [avant, ...capitaux.filter((c) => c.date > cloture && c.date <= ajouterJours(cloture, DELAI_ACTE))];
  for (const u of [1, 1e3, 1e6]) {
    const marge = u > 1 ? 0.6 * u : DA % 1000 === 0 && DA >= 1e5 ? 999 : 1.5,
      c = possibles.find((c) => (u === 1 || c.capital >= 5 * u) && Math.abs(DA * u - c.capital) <= marge);
    if (!c || capitalSeul(lignes, F, u)) continue;
    const R = lignes[F.totalProduits[0]] || lignes[F.ca[0]] || 0,
      T = lignes[F.passif[0]] || 0,
      r = R > 0 && T > 0 ? R / T : 1;
    return {
      ub: u,
      ur: Math.max(1, r > TROP_LOIN * 1e3 ? u / 1e6 : r > TROP_LOIN ? u / 1e3 : u),
      sure: true,
      capital: { ok: true, montant: c.capital, ecart: DA * u - c.capital },
    };
  }
  return { ...neutre, capital: { ok: false, montant: avant.capital, ecart: DA - avant.capital } };
}
const enEuros = (lignes, { bilan = 1, resultat = 1 }) =>
  bilan === 1 && resultat === 1
    ? lignes
    : Object.fromEntries(Object.entries(lignes).map(([k, v]) => [k, SANS_UNITE.has(k) ? v : v * (auBilan(k) ? bilan : resultat)]));

// unites : par combien multiplier les montants du bilan et ceux du compte de résultat pour les avoir en euros.
export function lireLiasse(brutes, forme, unites = {}) {
  const F = FORMES[forme] || FORMES.C,
    coupes = new Set(Object.keys(brutes).filter((k) => Math.abs(brutes[k]) >= PLAFOND)),
    lignes = enEuros(brutes, unites);
  const v = (k) => (coupes.has(k) ? null : (lignes[k] ?? null)),
    un = (ks) => (ks ? v(ks[0]) : null);
  const sur = (ks) => ks.some((k) => coupes.has(k)),
    somme = (ks) => (sur(ks) ? null : ks.reduce((n, k) => n + (lignes[k] || 0), 0)),
    les = (ks) => ks.map((k) => lignes[k] || 0);
  // ce qui reste, une fois retiré ce que la société compte déjà comme perdu : la case nette (« CD-CE »), qui manque quand tout est perdu. Les comptes d'un groupe sont déjà nets
  const reste = (ks) =>
    sur(ks) || (F.pertes && sur(ks.map((k) => F.pertes[k])))
      ? null
      : ks.reduce((n, k) => {
          const p = F.pertes?.[k],
            brut = lignes[k] || 0;
          return n + (lignes[p] ? (v(`${k}-${p}`) ?? Math.max(0, brut - Math.abs(lignes[p]))) : brut);
        }, 0);
  // un état en milliers à côté d'un état en euros : c'est le plus arrondi des deux qui fixe la marge
  const controles = [],
    juste = {},
    marge = MARGE * Math.max(unites.bilan || 1, unites.resultat || 1, arrondi(les(F.sommes)));
  const verifier = (cle, gauche, droite, tolere = marge) => {
    if (gauche == null || droite == null) return;
    juste[cle] = Math.abs(gauche - droite) <= tolere;
    controles.push({ cle, ok: juste[cle], ecart: gauche - droite });
  };
  const total = (cle, ks, t, tolere) => {
    const T = un(t);
    if (ks && T != null) verifier(cle, somme(ks), T, tolere);
  };
  const actif = un(F.actif),
    passif = un(F.passif);
  verifier("equilibre", actif, passif);
  total("circulant", F.circulant, F.totalCirculant);
  total("dettes", F.dettes, F.totalDettes);
  total("propres", F.lignesPropres, F.totalPropres, Math.max(marge, 10)); // la case des écarts de réévaluation contient souvent un chiffre parasite de quelques euros
  total("passif", F.ressources, F.passif);
  const P = un(F.totalProduits),
    Q = un(F.totalCharges),
    X = un(F.exploitation);
  if (P != null && Q != null) verifier("exploitation", P - Q, X);
  const nb = F.netBilan && v(F.netBilan),
    nr = F.netResultat && v(F.netResultat);
  verifier("net", nb, nr);

  const si = (ok, x) => (ok ? (x ?? null) : null);
  const solide = juste.equilibre !== false; // un bilan qui ne s'équilibre pas ne prouve rien
  const tresorerie = si(solide && juste.circulant && F.tresorerie, F.tresorerie && reste(F.tresorerie)),
    dettes = si(solide && juste.dettes, somme(F.financieres));
  const juste2 = (ks, t) => {
    const T = un(t),
      s = ks && somme(ks);
    return T != null && s != null && Math.abs(s - T) <= marge;
  };
  const produitsOk = juste2(F.produits, F.totalProduits),
    ca = F.ca.length === 1 ? v(F.ca[0]) : produitsOk ? somme(F.ca) : null;
  const caOk = F.export && ca > 0 && Math.abs((lignes[F.france] || 0) + (lignes[F.export] || 0) - ca) <= marge;
  const ebeOk = F.ebe && ca > 0 && produitsOk && juste2(F.charges, F.totalCharges);
  return {
    controles,
    solide,
    coupe: coupes.size > 0,
    ca: ca ?? null,
    ebit: juste.exploitation === false ? null : X,
    rn: juste.net === false ? null : (nb ?? nr ?? null),
    ebe: ebeOk ? somme(F.ebe[0]) - somme(F.ebe[1]) : null,
    immobilisee: ebeOk ? lignes[F.immobilisee] || 0 : null,
    export: caOk ? (lignes[F.export] || 0) / ca : null,
    salaires: F.salaires && ebeOk ? somme(F.salaires) : null,
    effectif: (F.effectif && v(F.effectif)) || null,
    tresorerie,
    dettes,
    nette: tresorerie != null && dettes != null ? tresorerie - dettes : null,
    // la case « divers » mélange prêts du groupe, comptes d'associés, emprunts participatifs, et parfois des emprunts mal rangés : on la montre à part, sans dire ce qu'on ne sait pas
    banques: dettes != null && F.banques ? somme(F.banques) : null,
    obligations: dettes != null && F.obligations ? somme(F.obligations) : null,
    divers: dettes != null && F.divers ? somme(F.divers) : null,
    // les titres d'autres sociétés : ce qu'ils ont coûté, qui date un achat, puis ce qu'ils valent encore au bilan
    titres: si(solide && F.titres, F.titres && somme(F.titres)),
    titres_nets: si(solide && F.titres, F.titres && reste(F.titres)),
    totalDettes: dettes != null ? un(F.totalDettes) : null,
    autresDettes: dettes != null && F.autresDettes ? v(F.autresDettes) || 0 : null,
    participatifs: dettes != null && F.participatifs ? Math.min(v(F.participatifs) || 0, somme(F.divers) || 0) : null,
    interets: F.interets ? v(F.interets) : null,
    // l'argent placé ou prêté à d'autres sociétés ; « autres créances » mélange la TVA, les avances et les comptes courants du groupe
    prets: si(solide && F.prets, F.prets && reste(F.prets)),
    creances: si(
      solide && juste.circulant && F.creances,
      F.creances && (sur(F.creances) ? null : (v(F.creances[2]) ?? Math.max(0, (v(F.creances[0]) || 0) - Math.abs(v(F.creances[1]) || 0)))),
    ),
    avance: si(solide && juste.dettes, lignes[F.avance] || 0),
    propres: si(solide && juste.passif !== false, F.propres && v(F.propres)),
    total: si(solide, passif),
    apports: si(solide && juste.passif !== false && juste.propres !== false && F.apports, F.apports && somme(F.apports)) || null,
    reglementees: si(solide && F.reglementees, F.reglementees && somme(F.reglementees)),
    flux: null,
  };
}

// Range chaque liasse à côté du bon exercice. Le CA des deux fichiers doit être le même, une fois remis en euros. Les unités jugées par le capital passent avant.
const proche = (a, b) => Math.abs(a - b) <= Math.max(2, Math.abs(b) * 1e-6);
export function joindre(serie, liasses) {
  const par = new Map(liasses.map((l) => [`${l.cloture}/${l.bilan}`, l]));
  const avec = serie.map((e) => {
    const l = par.get(`${e.cloture}/${e.consolide ? "K" : e.simplifie ? "S" : "C"}`);
    if (!l) return null;
    const F = FORMES[l.bilan] || FORMES.C,
      ca = F.ca.length === 1 ? l.lignes[F.ca[0]] : null,
      total = l.lignes[F.passif[0]],
      u = { bilan: l.ub || 1, resultat: l.ur || 1 };
    if (e.ca > 0 && ca > 0 && !proche(ca * u.resultat, e.ca)) {
      if (!proche(ca * 1000, e.ca)) return null;
      u.resultat = 1000;
      if (!l.sure) u.bilan = total > 0 && ca / total < 1 / TROP_LOIN ? 1 : 1000;
    }
    return e.illisible ? null : [l, u];
  });
  serie.forEach((e, i) => {
    // une série de comptes de groupe : le bilan de la société seule, à la même date, a son unité à lui
    const seule = e.consolide && par.get(`${e.cloture}/C`);
    if (seule) e.seule = { bilan: seule.ub || 1, resultat: seule.ur || 1 };
    e.detail = null;
    if (!avec[i]) return;
    const [l, unites] = avec[i],
      d = lireLiasse(l.lignes, l.bilan, unites);
    if (l.capital) d.controles.push({ cle: "capital", ok: l.capital.ok, ecart: l.capital.ecart, annonce: l.capital.montant });
    // CA caché : la taille du bilan doit ressembler à celle de l'année d'à côté, sinon l'unité est douteuse
    const voisine = [avec[i - 1], avec[i + 1]].find(Boolean),
      t = voisine && lireLiasse(voisine[0].lignes, voisine[0].bilan, voisine[1]).total;
    if (!l.sure && !(e.ca > 0) && d.total && t && (d.total / t > 300 || t / d.total > 300)) return;
    e.detail = { ...d, confidentialite: l.confidentialite, forme: l.bilan, unites };
  });
  // ce que la dette coûte par an : une dette presque gratuite ne vient sans doute pas d'une banque
  serie.forEach((e, i) => {
    const a = serie[i - 1]?.detail,
      d = e.detail;
    if (!d) return;
    const moyenne = a?.dettes != null && d.dettes != null && a.forme === d.forme ? (a.dettes + d.dettes) / 2 : 0,
      j = jours(serie[i - 1], e);
    d.taux =
      moyenne >= 1e5 && d.interets != null && d.interets >= 0 && j > 20 && (j <= 400 || e.mois)
        ? (d.interets / moyenne) * (365.25 / j)
        : null;
    if (d.taux > TAUX_MAX) d.taux = null;
  });
  serie.forEach((e, i) => {
    if (e.detail) {
      e.detail.flux = flux(serie[i - 1], e);
      e.detail.facture = facture(serie[i - 1], e);
    }
  });
  // sa hausse se compare à celle du CA : quand elle est plus faible, la croissance ralentit déjà
  serie.forEach((e, i) => {
    const x = e.detail?.facture,
      y = serie[i - 1]?.detail?.facture;
    if (e.detail) e.detail.facture_hausse = x > 0 && y > 0 ? x / y - 1 : null;
  });
  return serie;
}
const jours = (avant, e) => (avant ? (Date.parse(e.cloture) - Date.parse(avant.cloture)) / 864e5 : 0),
  unAn = (avant, e) => jours(avant, e) >= 330 && jours(avant, e) <= 400;
// Ce que la société a facturé dans l'année : son CA, plus la hausse de ce que ses clients avaient déjà payé pour la suite. Sans abonnements, c'est le CA : rien à dire.
const AVANCE_UTILE = 0.05;
function facture(avant, e) {
  const a = avant?.detail,
    d = e.detail;
  if (
    !a ||
    !(e.ca > 0) ||
    avant.consolide !== e.consolide ||
    !unAn(avant, e) ||
    a.avance == null ||
    d.avance == null ||
    Math.min(a.avance, d.avance) < AVANCE_UTILE * e.ca
  )
    return null;
  return e.ca + d.avance - a.avance;
}
// Ce que le résultat n'explique pas dans la variation des fonds propres : en moins, de l'argent sorti vers les actionnaires ; en plus, un apport ou une fusion.
// Seulement entre deux exercices d'un an qui se suivent, dont les bilans tombent juste.
function flux(avant, e) {
  const a = avant?.detail,
    d = e.detail;
  if (
    !a ||
    a.forme !== d.forme ||
    d.forme !== "C" ||
    !unAn(avant, e) ||
    [a.propres, d.propres, d.rn, a.reglementees, d.reglementees].some((x) => x == null)
  )
    return null;
  const v = d.propres - a.propres - d.rn - (d.reglementees - a.reglementees);
  return Math.abs(v) >= Math.max(1e4, 0.02 * Math.abs(a.propres)) ? v : null;
}
// L'unité de chaque bilan complet de la société, jamais celle des comptes de son groupe.
export const unitesDe = (serie) =>
  new Map(serie.map((e) => [e.cloture, e.detail?.forme === "C" ? e.detail.unites : e.seule]).filter(([, u]) => u));

/* ---------- Tout le bilan, pour qui veut le reprendre dans son tableur ---------- */
const net = (nom, brut, amort) => ({ nom, code: brut, valeur: (l) => (l[brut] == null ? null : l[brut] - Math.abs(l[amort] || 0)) }),
  simple = (nom, code, gras) => ({ nom, code, gras, valeur: (l) => l[code] ?? null });
export const POSTES = [
  [
    "Compte de résultat",
    [
      simple("Chiffre d'affaires", "FL", true),
      simple("dont export", "FK"),
      simple("Production stockée", "FM"),
      simple("Production immobilisée", "FN"),
      simple("Subventions d'exploitation", "FO"),
      simple("Reprises et transferts de charges", "FP"),
      simple("Autres produits", "FQ"),
      simple("Produits d'exploitation", "FR", true),
      simple("Achats de marchandises", "FS"),
      simple("Variation de stock, marchandises", "FT"),
      simple("Achats de matières premières", "FU"),
      simple("Variation de stock, matières premières", "FV"),
      simple("Autres achats et charges externes", "FW"),
      simple("Impôts et taxes", "FX"),
      simple("Salaires", "FY"),
      simple("Charges sociales", "FZ"),
      simple("Amortissements", "GA"),
      simple("Provisions sur immobilisations", "GB"),
      simple("Provisions sur actif circulant", "GC"),
      simple("Provisions pour risques et charges", "GD"),
      simple("Autres charges", "GE"),
      simple("Charges d'exploitation", "GF", true),
      simple("Résultat d'exploitation (EBIT)", "GG", true),
      simple("Produits financiers", "GP"),
      simple("Charges financières", "GU"),
      simple("dont intérêts", "GR"),
      simple("Résultat financier", "GV"),
      simple("Résultat courant avant impôts", "GW", true),
      simple("Produits exceptionnels", "HD"),
      simple("Charges exceptionnelles", "HH"),
      simple("Résultat exceptionnel", "HI"),
      simple("Participation des salariés", "HJ"),
      simple("Impôt sur les bénéfices", "HK"),
      simple("Résultat net", "HN", true),
    ],
  ],
  [
    "Actif, montants nets",
    [
      net("Frais de développement", "CX", "CQ"),
      net("Brevets et licences", "AF", "AG"),
      net("Fonds commercial", "AH", "AI"),
      net("Autres immobilisations incorporelles", "AJ", "AK"),
      net("Terrains", "AN", "AO"),
      net("Constructions", "AP", "AQ"),
      net("Installations techniques", "AR", "AS"),
      net("Autres immobilisations corporelles", "AT", "AU"),
      net("Immobilisations en cours", "AV", "AW"),
      net("Participations", "CU", "CV"),
      net("Créances rattachées à des participations", "BB", "BC"),
      net("Prêts", "BF", "BG"),
      net("Autres immobilisations financières", "BH", "BI"),
      { ...net("Actif immobilisé", "BJ", "BK"), gras: true },
      net("Stocks de matières premières", "BL", "BM"),
      net("En-cours de biens", "BN", "BO"),
      net("En-cours de services", "BP", "BQ"),
      net("Produits finis", "BR", "BS"),
      net("Marchandises", "BT", "BU"),
      net("Acomptes versés", "BV", "BW"),
      net("Clients", "BX", "BY"),
      net("Autres créances", "BZ", "CA"),
      net("Placements", "CD", "CE"),
      net("Disponibilités", "CF", "CG"),
      net("Charges constatées d'avance", "CH", "CI"),
      { ...net("Actif circulant", "CJ", "CK"), gras: true },
      { nom: "Total de l'actif", code: "CO", gras: true, valeur: (l) => l["CO-1A"] ?? null },
    ],
  ],
  [
    "Passif",
    [
      simple("Capital social", "DA"),
      simple("Primes d'émission et de fusion", "DB"),
      simple("Réserve légale", "DD"),
      simple("Réserves statutaires", "DE"),
      simple("Réserves réglementées", "DF"),
      simple("Autres réserves", "DG"),
      simple("Report à nouveau", "DH"),
      simple("Résultat de l'exercice", "DI"),
      simple("Subventions d'investissement", "DJ"),
      simple("Provisions réglementées", "DK"),
      simple("Fonds propres", "DL", true),
      simple("Avances conditionnées", "DN"),
      simple("Autres fonds propres", "DO"),
      simple("Provisions pour risques", "DP"),
      simple("Provisions pour charges", "DQ"),
      simple("Provisions", "DR", true),
      simple("Obligations convertibles", "DS"),
      simple("Autres obligations", "DT"),
      simple("Emprunts bancaires", "DU"),
      simple("Autres dettes financières, comptes d'associés compris", "DV"),
      simple("Acomptes reçus", "DW"),
      simple("Fournisseurs", "DX"),
      simple("Dettes fiscales et sociales", "DY"),
      simple("Dettes sur immobilisations", "DZ"),
      simple("Autres dettes", "EA"),
      simple("Produits constatés d'avance", "EB"),
      simple("Dettes", "EC", true),
      simple("Total du passif", "EE", true),
    ],
  ],
  ["Annexes", [simple("Crédit-bail mobilier", "HP"), simple("Crédit-bail immobilier", "HQ"), simple("Effectif moyen", "YP")]],
];
// Une ligne par poste, une colonne par exercice. Seulement les comptes complets de la société : les seuls où chaque poste est donné.
export function tableauDetaille(liasses, unites = new Map(), capitaux = []) {
  const L = liasses
    .filter((l) => l.bilan === "C")
    .sort((a, b) => (a.cloture < b.cloture ? -1 : 1))
    // une année d'avant les comptes de groupe n'est pas dans la série : son unité se juge ici, avec le capital annoncé
    .map((l) => {
      const x = jugerUnite(l, capitaux);
      return { ...l, u: unites.get(l.cloture) || { bilan: x.ub, resultat: x.ur } };
    });
  // un montant coupé par le fichier public disparaît ici, plutôt que d'être faux
  for (const l of L) l.euros = enEuros(Object.fromEntries(Object.entries(l.lignes).filter(([, v]) => Math.abs(v) < PLAFOND)), l.u);
  const parties = POSTES.map(([titre, postes]) => [
    titre,
    postes
      .map((p) => ({ nom: p.nom, code: p.code, gras: !!p.gras, valeurs: L.map((l) => p.valeur(l.euros)) }))
      .filter((p) => p.valeurs.some((v) => v)),
  ]).filter(([, p]) => p.length);
  return { clotures: L.map((l) => l.cloture), controles: L.map((l) => lireLiasse(l.lignes, "C", l.u).controles), parties };
}
