// Fusions, apports, scissions : qui absorbe qui, qui donne et qui reçoit.
// L'annonce est un texte libre, écrit de cent façons. Quatre lectures indépendantes cherchent le rôle de chaque société ;
// si deux se contredisent, Veilleur ne tranche pas : annoncer à tort qu'une société va disparaître est la pire erreur possible.
// Pour la même raison, « va être absorbée » ne se déduit jamais : l'annonce doit désigner la société elle-même, par son numéro ou par son nom.
import { nomDePartie, reparer } from "./noms.mjs";
import { sirenValide } from "./outils.mjs";

export const plat = (t) =>
  reparer(String(t || ""))
    .replace(/[\u00a0\u202f\s]+/g, " ")
    .trim();

/* ---------- Les noms ---------- */
// « GAMMASIS » finit par « sis », « DELTEX » par « ex » : ces mots ne se cherchent qu'au début d'un mot. Seul « Société par… » arrive collé au nom.
const FORME =
  /\s*[,(-]?\s*(?:immatricul|(?:la\s+)?forme(?:\s+(?:juridique|sociale))?\s*:|(?:la\s+)?soci[ée]t[ée]\s+(?:par|à|a\s+respons|anonyme|en|civile|europ[ée]enne|coop[ée]rative|commerciale|de droit|absorb|apport|b[ée]n[ée]f|scind)|(?<!\p{L})(?:(?:la\s+)?forme\b|S\.?A\.?S\.?U?\.?(?=\s|,|$)|SARL\b|S\.?A\.?R\.?L\.?(?=\s|,|$)|EURL\b|S\.?A\.?(?=\s*(?:,|$|\sau capital|\sà (?:directoire|conseil)))|SNC\b|au capital\b|capital\b|ayant\b|dont\b|si[èe]ge\b|adresse\b|sise?\b|num[ée]ro\b|sigle\b|RCS\b|N°|\(?ex\b|\d{3}[ .]?\d{3}[ .]?\d{3}\b)).*$/iu;
// Ce qui suit un nom sans en faire partie : « de tous ses éléments », « . Date du projet : », « 1. Évaluation »
const RESTE =
  /\s+(?:de|des|d['’])\s+(?:tou[st]e?s?|l['’]ensemble|l['’]int[ée]gralit[ée]|ses|son|sa)\b.*$|(?<!\b\p{L})[.]\s+(?:Date|Le|La|Les|Il|Montant|Cette|Ce|Par|En|Au|Aux|Compte)\b.*$|\s+\d\s*(?:[°)]|\.(?!\d))\s*.*$|,?\s+(?:par abr[ée]viation|en abr[ée]g[ée])\b.*$|,\s*d[ée]p[ôo]t\b.*$|\s+(?:de|par)$/iu;
// Un morceau de phrase n'est pas un nom.
const PHRASE =
  /^(?:de droit|l['’]une|soci[ée]t[ée]s\b|\d{1,2}(?:er)?\s+(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre)|absorbante|absorb[ée]e|apporteuse|b[ée]n[ée]ficiaire|scind[ée]e|voie|sus|ci-|pr[ée]cit|derni[èe]re|seconde|premi[èe]re)|^(?:à|le|la|de|du|et|au|aux|est|sont|n[ée]ant|d[ée]p[ôo]t|dont|son|sa|cette|fusion|scission|apport|projet|avis)(?=\s+(?!\p{Lu}|bon |petit )|$)|(?<!\p{L})(?:montant|prime|greffe|tribunal|int[ée]gralement|d[ée]tenus?|prévue?|euros?|dénomination|responsabilit[ée]|ferait|serait|apporterait|apport à|pour avis|sous le)(?!\p{L})|^\d+\//iu;
// Le nom tel que l'annonce l'écrit : sert à comparer, jamais à afficher.
function nomLu(brut) {
  let n = plat(brut)
    .replace(/^.{0,60}?\bde son sigle\s*:\s*/i, "")
    .replace(/^[\s:«"“'(,.;–-]+/, "")
    .replace(/^(?:[Ee]t|ET)\s+(?=[\p{Lu}\d])|^Et(?=\p{Lu}{2})/u, "")
    .replace(/^les\s+soci[ée]t[ée]s\s+/i, "")
    .replace(/^(?:[ivx]{1,4}|\d|[a-c])\s*[).°]\s+/i, "")
    .replace(/^(?:la\s+)?(?:d[ée]nomination(?:\s+sociale)?|raison sociale)\s*:\s*/i, "");
  // « la société GAMMA » s'appelle GAMMA ; « la Société des Éditions Gamma » garde son nom entier
  n = n
    .replace(/^.*\bl[ae]\s+(?=soci[ée]t[ée]\s+\S)/i, "")
    .replace(
      /^soci[ée]t[ée]\s+(?!(?:de|des|du|g[ée]n[ée]rale|nouvelle|nationale|internationale|fran[çc]aise|industrielle)\s|d['’])(?=\S)/i,
      "",
    )
    .replace(/^(?:ci-apr[èe]s\s+)?(?:d[ée]nomm[ée]e|absorbante|absorb[ée]e)\s+(?:soci[ée]t[ée]\s+)?/i, "")
    .replace(/^[\s«"“']+/, "")
    .replace(/^(?:la\s+)?(?:SASU?|SARL|SA|EURL)\s+(?=\S{3})/, "");
  n = n
    .replace(FORME, "")
    .replace(FORME, "")
    .replace(RESTE, "")
    .replace(/\s+(?:sus|ci-(?:dessus|apr[èe]s))[- ]?\S*(?:\s+d[ée]sign[ée]e?)?$/i, "")
    .replace(/[\s:«»"”'),;–-]+$/, "")
    .replace(/(?<![.\s]\p{L})\.$/u, "")
    .trim();
  if (/\([^)]*$/.test(n)) n = n.replace(/\s*\([^)]*$/, "");
  return n.length < 2 || n.length > 90 || !/[\p{Lu}\d]/u.test(n) || PHRASE.test(n) ? null : n;
}
// Le nom que Veilleur montre. Dans une fusion, un apport ou une scission, il n'y a que des sociétés (sure).
export const nomPropre = (brut, sure = true) => {
  const n = nomLu(brut);
  return n && nomDePartie(n, sure);
};
const cle = (n) =>
  (n || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/\b(?:SASU?|SARL|SA|EURL|SNC|SE|S A S|S A|SOCIETE)\b/g, " ")
    .replace(/[^A-Z0-9]+/g, "");
// 2 : le même nom ; 1 : l'un commence comme l'autre ; 0 : rien à voir
const proche = (a, b) => {
  const x = cle(a),
    y = cle(b);
  return !x || !y ? 0 : x === y ? 2 : Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x)) ? 1 : 0;
};
// noms : les nôtres ; autres : ceux des sociétés d'en face. « GAMMA FRANCE » n'est pas « GAMMA » si l'annonce cite les deux.
const procheDe = (n, { noms, autres = [] }) => {
  const x = Math.max(0, ...noms.map((y) => proche(n, y)));
  return x === 1 && autres.some((y) => proche(n, y) === 2) ? 0 : x;
};

/* ---------- Les rôles ---------- */
const PROJET = /fusion|absor|scission|apport partiel|apporteuse|b[ée]n[ée]ficiaire/i;
const ROLE = "absorbantes?|absorb[ée]es?|apporteuses?|b[ée]n[ée]ficiaires?|scind[ée]es?",
  SOC = "(?:soci[ée]t[ée]s?|st[ée]s?)";
const roleDe = (t) =>
  /absorbante/i.test(t)
    ? "absorbe"
    : /absorb/i.test(t)
      ? "est_absorbee"
      : /apporteuse/i.test(t)
        ? "apporte"
        : /scind/i.test(t)
          ? "scinde"
          : "recoit";
const DONNE = new Set(["est_absorbee", "apporte", "scinde"]); // celles dont quelque chose s'en va
const EN_FACE = { absorbe: "est_absorbee", est_absorbee: "absorbe", apporte: "recoit", scinde: "recoit" };
const NUMERO = /(?<!\d)(\d{3})[ .]{0,2}(\d{3})[ .]{0,2}(\d{3})(?!\d{1,2}\b)(?! ?\d{3}\b)(?!,\d)(?!\s*(?:euros?|€|EUR))/gi;
// Les villes des greffes. Sans elles, « 999 999 999 RCS LYON GAMMA » ne dit pas où finit la ville et où commence le nom suivant.
const GREFFES =
  "AGEN|AIX(?: EN PROVENCE)?|AJACCIO|ALBI|ALENCON|AMIENS|ANGERS|ANGOULEME|ANNECY|ANTIBES|ARRAS|AUBENAS|AUCH|AURILLAC|AUXERRE|AVIGNON|BAR LE DUC|BASSE TERRE|BASTIA|BAYONNE|BEAUVAIS|BELFORT|BERGERAC|BERNAY|BESANCON|BEZIERS|BLOIS|BOBIGNY|BORDEAUX|BOULOGNE SUR MER|BOURG EN BRESSE|BOURGES|BREST|BRIEY|BRIVE(?: LA GAILLARDE)?|CAEN|CAHORS|CANNES|CARCASSONNE|CASTRES|CAYENNE|CHALON SUR SAONE|CHALONS EN CHAMPAGNE|CHAMBERY|CHARTRES|CHATEAUROUX|CHAUMONT|CHERBOURG(?: OCTEVILLE)?|CLERMONT FERRAND|COLMAR|COMPIEGNE|COUTANCES|CRETEIL|CUSSET|DAX|DIEPPE|DIJON|DOUAI|DRAGUIGNAN|DUNKERQUE|EPINAL|EVREUX|EVRY|FOIX|FORT DE FRANCE|FREJUS|GAP|GRASSE|GRENOBLE|GUERET|LA ROCHELLE|LA ROCHE SUR YON|LAVAL|LE HAVRE|LE MANS|LE PUY EN VELAY|LIBOURNE|LILLE(?: METROPOLE)?|LIMOGES|LISIEUX|LONS LE SAUNIER|LORIENT|LYON|MACON|MANOSQUE|MARSEILLE|MEAUX|MELUN|MENDE|METZ|MONT DE MARSAN|MONTAUBAN|MONTLUCON|MONTPELLIER|MULHOUSE|NANCY|NANTERRE|NANTES|NARBONNE|NEVERS|NICE|NIMES|NIORT|ORLEANS|PARIS|PAU|PERIGUEUX|PERPIGNAN|POINTE A PITRE|POITIERS|PONTOISE|QUIMPER|REIMS|RENNES|ROANNE|RODEZ|ROMANS(?: SUR ISERE)?|ROUBAIX TOURCOING|ROUEN|SAINT BRIEUC|SAINT DENIS(?: DE LA REUNION)?|SAINT ETIENNE|SAINTES|SAINT GAUDENS|SAINT MALO|SAINT NAZAIRE|SAINT PIERRE(?: DE LA REUNION)?|SAINT QUENTIN|SALON(?: DE PROVENCE)?|SARREGUEMINES|SAVERNE|SEDAN|SENS|SOISSONS|STRASBOURG|TARASCON|TARBES|THIONVILLE|THONON(?: LES BAINS)?|TOULON|TOULOUSE|TOURCOING|TOURS|TROYES|VALENCIENNES|VANNES|VERSAILLES|VESOUL|VIENNE|VILLEFRANCHE TARARE";
const VILLE = `(?:RCS|R\\.? ?C\\.? ?S\\.?|REGISTRE DU COMMERCE(?: ET DES SOCIETES)?) *(?:DE |D')?(?:${GREFFES.replace(/SAINT /g, "S(?:AIN)?T ")})\\b`;
// Même texte, même longueur, sans accents ni minuscules : les positions restent justes.
const nu = (t) => [...t].map((c) => (c === "’" ? "'" : c === "-" ? " " : c.length > 1 ? c : c.normalize("NFD")[0].toUpperCase())).join("");
const PRECISION =
  "(?:\\s*\\([^)]{0,40}\\))?(?:\\s+(?:ou\\s+(?:r[ée]sultant\\s+de\\s+l['’ ]?op[ée]ration|(?:soci[ée]t[ée]\\s+)?(?:scind[ée]e|nouvelle))|de\\s+l['’ ]?(?:apport(?:[ -]scission|\\s+partiel(?:\\s+d['’ ]?actifs?)?)?|APA|op[ée]ration)|des apports|de la (?:scission|fusion)|n°\\s*\\d))?";

// 1. « Société absorbante : X … 999 999 999 » : avec deux-points, l'étiquette parle toujours de ce qui la suit.
const ETIQUETTE = new RegExp(
  `${SOC}\\s+(${ROLE})${PRECISION}(?:\\s*:\\s*|\\s*(?=D[ée]nomination))|(?<=^|[.;:)»•–-]\\s*|\\bRCS [\\p{L}'’ -]{3,30}\\s)(${ROLE})\\s*:\\s*|\\bpour\\s+la\\s+soci[ée]t[ée]\\s+(${ROLE})\\s+(?!d[ée]nomination|de\\s|d['’]|des\\s|du\\s|ou\\s|n°)(?=[\\p{L}«"“])`,
  "giu",
);
function estEtiquette(t, m) {
  const avant = t.slice(Math.max(0, m.index - 60), m.index);
  if (m[3]) return /(?:^|[.;:]|commerce|fusion)\s*$/i.test(avant) && /[\p{Lu}«"“]/u.test(t[m.index + m[0].length] || ""); // « Pour la société absorbée GAMMA »
  if (/(?<!\p{L})(?:de|du|à|a|par|dans|sur|chez|avec|entre|que|dont|des|aux|chaque)\s+(?:la\s+|l['’]\s?|les\s+)?$/iu.test(avant))
    return false; // « capital de la société absorbante : » parle du capital
  // après une virgule, « GAMMA, société absorbante : » parle de Gamma ; « … RCS Lyon, Société absorbée : DELTA » parle de Delta
  return (
    !/,\s*$/.test(avant) ||
    (/^S/.test(m[0]) && /(?:\d{3}|\b(?:RCS|R\.\s?C\.\s?S\.?|soci[ée]t[ée]s)(?:\s+de)?\s+[^,]{2,40}),\s*$/i.test(avant))
  );
}
function parEtiquette(t, numeros) {
  const M = [...t.matchAll(ETIQUETTE)].filter((m) => estEtiquette(t, m)),
    pris = new Set();
  return M.map((m, i) => {
    const debut = m.index + m[0].length,
      fin = Math.min(M[i + 1]?.index ?? t.length, debut + 900),
      n = numeros.find((x) => x.ou >= debut && x.ou < fin);
    if (/fonds commun|\bFCP\b|compartiment|soci[ée]t[ée] de gestion/i.test(t.slice(debut, n?.ou ?? fin))) return {}; // c'est un fonds qui est absorbé, pas la société qui le gère
    // une société étrangère n'a pas de numéro français : celui qui suit est déjà pris, il n'est pas le sien
    const role = roleDe(m[1] || m[2] || m[3]),
      siren = n && !pris.has(n.siren + EN_FACE[role]) && !pris.has(n.siren + "recoit") ? n.siren : null;
    if (siren) pris.add(siren + role);
    return { role, siren, lu: nomLu(t.slice(debut, Math.min(n?.ou ?? fin, debut + 200))) };
  }).filter((p) => p.siren || p.lu);
}

// 2. « X, SAS au capital de…, 999 999 999 RCS Paris, est société absorbante » ou « … RCS Paris (« Société Absorbante ») » : la mention parle de la société qui précède.
const MENTION = new RegExp(
  `(\\best\\s+(?:la\\s+)?${SOC}\\s+|[(«"“,;–-]\\s*(?:(?:la|ci-apr[èe]s|d[ée]nomm[ée]e|d[ée]sign[ée]e|en qualit[ée] de)\\s+)*[«"“]?\\s*(?:la\\s+)?(?:${SOC}\\s+)?)(${ROLE})\\b(?!\\s*(?:\\([^)]{0,40}\\))?\\s*:)`,
  "gi",
);
// Sans ponctuation, en minuscules : « 999 999 999 société absorbante et la SAS… »
const SUITE = /(?<=\d{3})\s+(?:la\s+)?soci[ée]t[ée]\s+(absorbante|absorb[ée]e|apporteuse|b[ée]n[ée]ficiaire)(?=\s+et\b|\s*[,.;)]|\s*$)/g;
// Entre un numéro et la mention qui parle de lui, il n'y a que la ville du greffe et quelques mots d'usage.
const COLLE = new RegExp(
  `^(?:[ .]?\\d{3}[ .]?\\d{2}\\b)?[\\s.,;:()/]*(?:AU )?(?:${VILLE.slice(0, -2)}|RCS)?[\\s.,;:()«"“/]*(?:(?:N° ?)?(?:SIRET|INSEE|SIREN)[ :.0-9°]*)?[\\s.,;:()«"“/]*(?:(?:CI APRES|DESIGNEE|DENOMMEE|INDIVIDUELLEMENT|LA|EN QUALITE DE|AGISSANT|D'UNE PART|REPRESENTANT)[\\s,«"“]*)*$`,
);
// « X (société absorbée), SAS au capital de…, 999 999 999 » : la mention suit le nom et précède sa fiche d'identité.
const IDENTITE = /CAPITAL|SIEGE|IMMATRICUL|\bRCS\b|\bFORME\b|PAR ACTIONS|RESPONSABILITE LIMITEE/,
  AUTRE_ROLE = /ABSORB|APPORTEUSE|BENEFICIAIRE|SCINDEE|\bLA SOCIETE\b|\bPAR (?!ACTIONS)|\bDETEN|\bDETIENT|\bACTIF|\bPROJET|\bAVIS\b/;
function parMention(t, numeros) {
  const T = nu(t),
    L = [],
    roles = new Map();
  for (const m of [...t.matchAll(MENTION), ...t.matchAll(SUITE)]) {
    const role = roleDe(m[2] || m[1]),
      fin = m.index + m[0].length,
      avant = numeros.findLast((x) => x.ou < m.index),
      apres = numeros.find((x) => x.ou > fin);
    const touche = avant && m.index - avant.ou < 90 && COLLE.test(T.slice(avant.fin, m.index)),
      entre =
        apres && apres.ou - fin < 600
          ? T.slice(fin, apres.ou).replace(/OU (?:PEUT|PEUVENT) ETRE CONSULTES? [A-Z ]{0,30}(?:FUSION|SCISSION|APPORT)/, "")
          : "";
    // une fiche d'identité avant la mention, sans numéro français : c'est une société étrangère, la mention ne parle pas de la suivante
    const tete = T.slice(Math.max(avant ? avant.fin : 0, m.index - 600), m.index).replace(/^[\s.,;:()/]*(?:AU )?RCS (?:DE )?[A-Z]+/, "");
    const n = touche
      ? avant
      : !/^est/i.test(m[0]) && !IDENTITE.test(tete) && IDENTITE.test(entre) && !AUTRE_ROLE.test(entre)
        ? apres
        : null;
    if (n) L.push({ role, siren: n.siren, sur: touche });
  }
  for (const p of L.sort((a, b) => b.sur - a.sur)) if (!roles.has(p.siren)) roles.set(p.siren, p.role);
  return [...roles].map(([siren, role]) => ({ role, siren, lu: null }));
}

// 3. « … 999 999 999 RCS LYON Société Absorbante X SAS… » : sans ponctuation, l'étiquette peut parler d'avant comme d'après.
// Ce qui vient en premier dans l'annonce, le numéro ou l'étiquette, donne le sens de toute l'annonce.
// Une étiquette commence par une majuscule, sans article ni virgule devant : « la Société Absorbante succédera » n'en est pas une.
const NUE =
  /(?<!(?:^|[^\p{L}])(?:[Ll]a|[Ll]es|[Dd]es?|[Pp]ar|[Àà]|[Cc]haque|[Uu]ne|LA|LES|DES?|PAR|A)\s+|[,(«"“'’]\s*)S(?:oci[ée]t[ée]|OCI[EÉ]T[EÉ])\s+([Aa]bsorbante|[Aa]bsorb[ée]e|[Aa]pporteuse|[Bb][ée]n[ée]ficiaire|[Ss]cind[ée]e|ABSORBANTE|ABSORB[EÉ]E|APPORTEUSE|B[EÉ]N[EÉ]FICIAIRE|SCIND[EÉ]E)(?!\s*:)(?=\s+["«“]?\s*[\p{L}\d]|\s*$|\s*\.)|(?<=\bFUSION\s+|\bRCS [\p{Lu} '’-]{3,30}\s)(ABSORBANTE|ABSORB[EÉ]E)(?=\s+\p{L})/gu;
function parAlternance(t, numeros) {
  if (parEtiquette(t, numeros).some((p) => p.siren)) return [];
  const T = nu(t),
    M = [...t.matchAll(NUE)].map((m) => ({ role: roleDe(m[1] || m[2]), ou: m.index, fin: m.index + m[0].length }));
  if (new Set(M.map((m) => m.role)).size < 2 || !numeros.length) return []; // une seule étiquette ne dit pas de quel côté elle regarde
  const apres = M[0].ou < numeros[0].ou,
    roles = new Map(),
    L = [];
  for (const [i, m] of M.entries()) {
    const n = apres
      ? numeros.find((x) => x.ou >= m.fin && x.ou < (M[i + 1]?.ou ?? t.length))
      : numeros.findLast((x) => x.ou < m.ou && COLLE.test(T.slice(x.fin, m.ou)));
    if (!n) continue;
    if (roles.has(n.siren) && roles.get(n.siren) !== m.role) return []; // la même société des deux côtés : cette lecture ne vaut rien ici
    if (!roles.has(n.siren))
      L.push({ role: m.role, siren: n.siren, lu: apres ? nomLu(t.slice(m.fin, Math.min(n.ou, m.fin + 200))) : null });
    roles.set(n.siren, m.role);
  }
  return L;
}

// 4. « absorption de la société X par la société Y », « X ferait apport à Y »
const NOM = "((?:la\\s+soci[ée]t[ée]\\s+)?[^,;:()]{2,110}?)",
  FIN =
    "(?=\\s*[,;:(]|(?<![.\\s]\\p{L})\\.(?:\\s|$)|\\s+\\d\\s*(?:[-–°)]|\\.(?!\\d))|\\s+(?:en date|aux|sous|qui|dont|dans|à compter|avec|sur la base|A ce titre|La|Le|Les|Cette|Ce|Conform[ée]ment|[EÉ]valuation|ACTIF|Actif|Soci[ée]t[ée]\\s+(?:absorb|par\\b|à\\b|anonyme)|SOCI[EÉ]T[EÉ]\\s+(?:ABSORB|PAR\\b|ANONYME)|(?:SASU?|SARL|SA|EURL)\\s+(?:au|à)\\b|au capital)\\b|$)";
const DE = "(?:de\\s+|d['’]\\s?)",
  DEUX = [
    ["absorption\\s+" + DE + NOM + "\\s+(?:par|dans|au sein de)\\s+" + NOM + FIN, "est_absorbee", "absorbe"],
    ["absorption\\s+par\\s+" + NOM + "\\s+" + DE + NOM + FIN, "absorbe", "est_absorbee"],
    [NOM + "\\s+(?:serait|sera|est)\\s+absorb[ée]e\\s+par\\s+" + NOM + FIN, "est_absorbee", "absorbe"],
    ["fusion(?:[ -]absorption)?\\s+de\\s+" + NOM + "\\s+(?:dans|au sein de|par(?!\\s+voie))\\s+" + NOM + FIN, "est_absorbee", "absorbe"],
    [
      "(?:passif|patrimoine)\\s+(?:apport[ée]e?\\s+)?(?:de\\s+|par\\s+|d['’]\\s?)" +
        NOM +
        "\\s+dont la transmission à\\s+" +
        NOM +
        "\\s+est pr[ée]vue",
      "est_absorbee",
      "absorbe",
    ],
    ["apport\\s+(?:à titre de fusion\\s+)?par\\s+" + NOM + "\\s+à\\s+" + NOM + FIN, "apporte", "recoit"],
    [
      "(?:^|[,.;:»]|\\bprojet|\\bquoi|\\blaquelle|\\blequel)\\s*" +
        NOM +
        "\\s+(?:ferait|fait|a fait|fera|apporterait|apporte)\\s+(?:apport\\s*,?\\s+)?(?:à titre [^,.;]{3,50}?\\s+)?à\\s+" +
        NOM +
        "(?=\\s+(?:de |des |du |d['’]|l['’]|la |sa |son |ses |sous |tou)|\\s*[,;:(]|(?<![.\\s]\\p{L})\\.(?!\\d))",
      "apporte",
      "recoit",
    ],
    [
      "scission(?:\\s+partielle)?\\s+" + DE + NOM + "\\s+(?:[àa]|au (?:b[ée]n[ée]fice|profit) d(?:e|es))\\s+" + NOM + FIN,
      "scinde",
      "recoit",
    ],
  ].map(([r, un, deux]) => [new RegExp(r, "giu"), un, deux]);
// Une phrase qui ne nomme que l'absorbée suffit : l'autre société de l'annonce est celle qui absorbe.
const ABSORBEE = [
  "apport\\s+à titre de fusion(?:[- ]absorption)?(?:\\s+simplifi[ée]e)?\\s+par\\s+" + NOM + FIN,
  "absorption(?:\\s+dite\\s+\\S+)?(?:\\s+simplifi[ée]e)?\\s+de\\s+(la\\s+soci[ée]t[ée]\\s+[^,;:()]{2,90}?)" + FIN,
  "(?:\\bd['’]absorber(?:[^.;]{0,90}?)|en\\s+l['’]absorbant\\s*,?\\s+avec|\\babsorbe(?:ra|rait)?)\\s+(la\\s+soci[ée]t[ée]\\s+:?\\s*[^,;:()]{2,90}?)" +
    FIN,
].map((r) => new RegExp(r, "giu"));
const PLUSIEURS = new RegExp("absorption\\s+des\\s+soci[ée]t[ée]s\\s+([^;:()]{5,300}?)\\s+par\\s+" + NOM + FIN, "giu");
const RANG = /^(?:la\s+)?(?:(premi[èe]re)|(seconde|deuxi[èe]me))(?:\s+(?:soci[ée]t[ée]|nomm[ée]e|cit[ée]e))?$/i;
// Les précisions entre parenthèses ou entre virgules coupent les phrases : « X, société absorbée, par Y ».
const APPOSITION =
  /\s*\([^)]{1,60}\)|(?:\s*,)?\s+(?:la\s+)?soci[ée]t[ée]\s+(?:absorb[ée]e|absorbante|apporteuse|b[ée]n[ée]ficiaire|scind[ée]e)\b\s*,?/gi;
function parPhrase(t, numeros, siren, qui) {
  const x = t
      .replace(APPOSITION, " ")
      .replace(/[«»"“”]/g, " ")
      .replace(/\s+/g, " ")
      .replace(/ (?=[,.;:])/g, ""),
    ordre = [...new Set(numeros.map((n) => n.siren))],
    dites = [];
  const fusion = /absor|à titre de fusion/i.test(t) && !/apport partiel/i.test(t),
    nomme = (role) => (fusion ? { apporte: "est_absorbee", recoit: "absorbe" }[role] || role : role);
  const note = (lu, s) => (!lu ? 0 : s === siren ? 3 : s ? 0 : procheDe(lu, qui)),
    lire = (brut) => {
      const lu = nomLu(brut),
        s = lu && numeroDe(t, numeros, lu, qui.cartes);
      return { lu, siren: s, note: note(lu, s) };
    };
  const dire = (nous, face) =>
    dites.push([
      { role: nous.role, siren, lu: nous.lu },
      ...face.filter((p) => p.lu).map((p) => ({ role: p.role, siren: p.siren, lu: p.lu })),
    ]);
  for (const [r, un, deux] of DEUX)
    for (const m of x.matchAll(r)) {
      const [p, q] = [m[1], m[2]].map((n) => RANG.exec(plat(n)));
      // « absorption de la première par la seconde » : dans l'ordre où l'annonce les présente
      if (p && q && ordre.length >= 2) {
        dites.push([
          { role: nomme(un), siren: ordre[p[1] ? 0 : 1], lu: null },
          { role: nomme(deux), siren: ordre[q[1] ? 0 : 1], lu: null },
        ]);
        continue;
      }
      const A = { ...lire(m[1]), role: nomme(un) },
        B = { ...lire(m[2]), role: nomme(deux) };
      // aucun nom ne ressemble au nôtre, mais l'absorbée porte un autre numéro : nous sommes l'autre
      if (!A.note && !B.note) {
        if (A.role === "est_absorbee" && A.siren && !B.siren) B.note = 1;
        else if (B.role === "est_absorbee" && B.siren && !A.siren) A.note = 1;
      }
      if (A.note !== B.note) A.note > B.note ? dire(A, [B]) : dire(B, [A]);
    }
  for (const m of x.matchAll(PLUSIEURS)) {
    const B = { ...lire(m[2]), role: "absorbe" },
      L = m[1]
        .split(/\s*,\s*|\s+et\s+(?:de\s+|d['’]\s?)?/i)
        .map((n) => ({ ...lire(n), role: "est_absorbee" }))
        .filter((p) => p.lu),
      haut = L.toSorted((a, b) => b.note - a.note)[0];
    if (haut && B.lu && B.note !== haut.note) B.note > haut.note ? dire(B, L) : dire(haut, [B]);
  }
  for (const r of ABSORBEE)
    for (const m of x.matchAll(r)) {
      const A = { ...lire(m[1]), role: "est_absorbee" };
      if (A.note >= 2) dire(A, []);
      else if (A.lu && !A.note && ordre.filter((s) => s !== siren).length <= 1)
        dites.push([{ role: "est_absorbee", siren: A.siren, lu: A.lu }]);
    }
  const sens = new Set(dites.map((d) => DONNE.has(d.find((p) => p.siren === siren)?.role)));
  return sens.size === 1 ? dites.find((d) => d.length > 1) || dites[0] : [];
}
// Le numéro d'une société nommée : celui de sa carte d'identité dans l'annonce, « X, SAS au capital de…, 999 999 999 RCS Lyon ».
function numeroDe(t, numeros, nom, cartes) {
  const meme = [...cartes].filter(([, n]) => proche(n, nom) === 2);
  if (meme.length === 1) return meme[0][0];
  const T = t.toUpperCase(),
    N = nom.toUpperCase();
  for (let i = T.indexOf(N); i >= 0; i = T.indexOf(N, i + 1)) {
    const x = numeros.find((n) => n.ou > i),
      entre = x && x.ou - i < 420 ? t.slice(i + nom.length, x.ou) : null;
    if (
      entre != null &&
      /^\s*[»"”]?\s*(?:\([^)]{0,60}\)\s*)?[,;.:–-]?\s*(?:soci[ée]t[ée]\s+(?:par|à|anonyme|civile|en|absorb|apport|b[ée]n[ée]f|unique)|S\.?A\.?S|S\.?A\b|SARL|EURL|SNC|au capital|forme|immatricul|n°|RCS|\(|$)/i.test(
        entre,
      ) &&
      !/soci[ée]t[ée]\s+(?!par\s|à\s|anonyme|civile|en\s|absorb|apport|b[ée]n[ée]f|unique)[«"“]?\s*\p{Lu}/u.test(entre)
    )
      return x.siren;
  }
  return null;
}
// Le nom écrit juste avant un numéro : « la société X, SAS au capital de… », « FUSION X Société par actions simplifiée… »
const DITE =
  /(?:\s|(?<=[\p{L}()"»]))(?:Forme(?:\s+juridique)?\b|Soci[ée]t[ée]\s+(?:par|à|anonyme|civile|en)(?=\s|$)|S\.?A\.?S\.?U?\.?\s+(?:au|à associ[ée])\b|SARL\s+(?:au|à associ[ée])\b|SA\s+au\b)/giu;
const TITRE =
  "(?:avis|projet)[^.;:]{0,80}?(?:fusion|scissions?|apport(?:\\s+partiel)?(?:\\s+d\\s?['’ ]\\s?actifs?)?)(?:[-\\s]absorption)?(?:\\s+(?:(?:rect|corr)ectif|rectificatif|modificatif|additif|(?:plac[ée]|soumis)\\s+(?:au|sous le)\\s+r[ée]gime\\s+(?:juridique\\s+)?des\\s+scissions|simplifi[ée]e|nationale|transfrontali[èe]re|entre))*[\\s.:–-]+";
// Ce qui précède un nom : un titre, un montant, une ponctuation, un rôle, une ville de greffe
const AVANT_NOM = new RegExp(
  `${TITRE}|(?<!\\p{L})(?:euros?|EUR)\\s+|€\\s+|[;:]\\s+|(?<![.\\s]\\p{L})\\.\\s+|(?:est\\s+)?soci[ée]t[ée]\\s+(?:absorb|apport|b[ée]n[ée]f|scind)[^\\s.]*[\\s.]*|\\)\\s*|\\bR\\.?C\\.?S\\.?\\s+\\p{Lu}[\\p{L}'’-]+[,.]?\\s+|\\bet\\s+(?:la\\s+)?(?=soci[ée]t[ée]\\s)`,
  "giu",
);
const VILLES = new RegExp(`(?:${VILLE}|IMMATRICULATION *: *(?:${GREFFES})\\b)[,.]? +`, "g"),
  blanc = (m) => " ".repeat(m.length);
// « GAMMA (société absorbée) Forme : SAS » : le rôle, entre le nom et la forme, ne fait partie ni de l'un ni de l'autre
const ROLE_GLISSE =
  /\s*[,(]?\s*(?:la\s+)?[«"“]?\s*soci[ée]t[ée]\s+(?:absorb[ée]e|absorbante|apporteuse|b[ée]n[ée]ficiaire|scind[ée]e)\s*[»"”]?\s*\)?\s*[,.]?\s*(?=(?:la\s+)?Forme\b|Soci[ée]t[ée]\s+(?:par|à|anonyme|civile|en)\s|S\.?A\.?S|SARL|SA\s)/giu;
const NOM_SUIT = /^[\s.,;:()/]*(?:RCS\s+[\p{L}'’ -]{3,30}?)?\s*d[ée]nomination(?:\s+sociale)?\s*:\s*(.{2,120})/iu;
function nomAvant(t, numeros, siren) {
  const [un] = numeros;
  if (un && NOM_SUIT.test(t.slice(un.fin, un.fin + 220)) && !/d[ée]nomination/i.test(t.slice(0, un.ou)))
    return (
      numeros
        .filter((x) => x.siren === siren)
        .map((x) => nomLu(NOM_SUIT.exec(t.slice(x.fin, x.fin + 220))?.[1]))
        .find(Boolean) || null
    );
  for (const { ou } of numeros.filter((x) => x.siren === siren)) {
    const avant = numeros.findLast((x) => x.ou < ou),
      tete = t
        .slice(Math.max(avant ? avant.fin : 0, ou - 600), ou)
        .replace(ROLE_GLISSE, blanc)
        .replace(/\([^()]{1,60}\)/g, blanc);
    const phrase =
      [...tete.matchAll(/\bla\s+(?:SASU?|SARL|SA|EURL)\s+([^,;:()«»"”]{2,80}?)\s+au capital/g)].at(-1) ||
      [
        ...tete.matchAll(
          /\b(soci[ée]t[ée]\s+(?!par\s|à\s|a\s+respons|anonyme|civile|en\s|absorb|apport|b[ée]n[ée]f|sus)[«"“\s]*[^,;:()«»"”]{2,90}?)\s*["»”]?\s*,?\s+(?:soci[ée]t[ée]\b|S\.?A\.?S|SARL|SA\b|au capital|\()/gi,
        ),
      ].at(-1);
    if (phrase) {
      const n = nomLu(phrase[1]);
      if (n) return n;
    }
    const N = nu(tete);
    for (const forme of [...tete.matchAll(DITE)].reverse()) {
      const T = tete.slice(0, forme.index),
        debut = Math.max(0, ...[...T.matchAll(AVANT_NOM), ...N.slice(0, forme.index).matchAll(VILLES)].map((m) => m.index + m[0].length)),
        n = nomLu(T.slice(debut));
      if (n) return n;
    }
  }
  return null;
}

// Ce qu'une lecture dit de nous, et de ceux d'en face.
function vuDeNous(L, siren, qui) {
  const vus = [];
  for (const p of L) if (!vus.some((q) => (p.siren && q.siren === p.siren) || (!p.siren && proche(p.lu, q.lu) === 2))) vus.push(p);
  const note = (p) => (p.siren === siren ? 3 : p.siren ? 0 : procheDe(p.lu, qui)),
    haut = Math.max(0, ...vus.map(note)),
    ici = haut ? vus.find((p) => note(p) === haut) : null;
  const autres = vus.filter((p) => p !== ici && note(p) < 2),
    deduit = autres.length === 1 ? EN_FACE[autres[0].role] || null : null;
  let role = ici?.role || (deduit === "est_absorbee" ? null : deduit);
  if (role === "est_absorbee" && haut < 2 && !autres.some((p) => p.role === "absorbe")) role = null; // un nom qui ressemble au nôtre ne suffit pas
  const en = role === "est_absorbee" ? "absorbe" : EN_FACE[role] || null;
  const face = role === "recoit" ? autres.filter((p) => p.role !== "recoit") : autres.filter((p) => p.role === en);
  return { role, face: role === "est_absorbee" ? face.slice(0, 1) : face }; // une seule société absorbe
}

// Les quatre lectures, chacune de son côté.
const LECTURES = { etiquette: parEtiquette, mention: parMention, alternance: parAlternance, phrase: parPhrase };
// « représentée par la SAS X, 999 999 999 », « leur société mère, la société X… » : X ne participe pas à l'opération.
const TIERS =
  /(?:repr[ée]sent[ée]e\s+par|soci[ée]t[ée]\s+m[èe]re|associ[ée]e?\s+unique|d[ée]tenue?s?\s+par)\s*,?\s+(?:son\s+\p{L}+\s*,?\s+)?(?:la\s+)?(?:soci[ée]t[ée]|SASU?|SARL|SA)\s(?:(?!\bet\s+la\s+(?:soci[ée]t[ée]|SAS|SARL)|\bsoci[ée]t[ée]\s+(?:absorb|apport|b[ée]n[ée]f)).)*$/iu;
export function lecturesDe(t, siren, nous) {
  const tous = [...t.matchAll(NUMERO)]
    .map((m) => ({ siren: m[1] + m[2] + m[3], ou: m.index, fin: m.index + m[0].length }))
    .filter((x) => sirenValide(x.siren));
  const numeros = tous.filter((x, i) => x.siren === siren || !TIERS.test(t.slice(tous[i - 1]?.fin || 0, x.ou)));
  const cartes = new Map([...new Set(numeros.map((n) => n.siren))].map((s) => [s, nomAvant(t, numeros, s)]).filter(([, n]) => n)),
    autres = [...cartes].filter(([s]) => s !== siren).map(([, n]) => n);
  // si l'annonce donne « notre » nom à une autre société (cela arrive), il ne sert pas à nous reconnaître
  const qui = { noms: [nous, cartes.get(siren)].filter((n) => n && !autres.some((a) => proche(a, n) === 2)), autres, cartes };
  return {
    numeros,
    V: Object.entries(LECTURES)
      .map(([par, lire]) => ({ par, ...vuDeNous(lire(t, numeros, siren, qui), siren, qui) }))
      .filter((v) => v.role),
  };
}

export function lireProjet(brut, siren, nous) {
  const t = plat(brut);
  if (!PROJET.test(t)) return null;
  const { numeros, V } = lecturesDe(t, siren, nous),
    sens = new Set(V.map((v) => DONNE.has(v.role)));
  // disparaître et n'apporter qu'une branche ne vont pas ensemble, même si les deux donnent quelque chose
  const disparait = V.map((v) => v.role === "est_absorbee");
  const role = sens.size === 1 && (disparait.every(Boolean) || !disparait.some(Boolean)) ? V[0].role : null,
    face = (role && V.find((v) => v.face.length)?.face) || [];
  const projet =
    role === "absorbe" || role === "est_absorbee"
      ? "fusion"
      : /apport partiel|apporteuse/i.test(t)
        ? "apport"
        : role === "scinde" || /soci[ée]t[ée] scind/i.test(t)
          ? "scission"
          : /fusion|absor/i.test(t)
            ? "fusion"
            : "apport";
  const autres = face.map((p) => {
    const lu = p.lu || nomAvant(t, numeros, p.siren);
    return { nom: (lu && nomDePartie(lu, true)) || null, siren: p.siren || null };
  });
  return { projet, role, autres: autres.filter((p) => p.nom || p.siren).slice(0, 4) };
}

/* ---------- Ce qui est déjà décidé ou déjà fait ---------- */
// « dissolution et transmission universelle du patrimoine de la société à l'associé unique DELTA (RCS LYON, 999 999 999) » : tout passe à DELTA.
const DANS =
  /(?:transmission\s+universelle\s+d[ue]\s+(?:son\s+)?patrimoine|patrimoine\s+(?:sera|est)\s+(?:int[ée]gralement\s+)?transmis)(?:[^;:.]{0,90}?)\s(?:à|au\s+profit\s+de|au\s+b[ée]n[ée]fice\s+de)\s+((?:(?:l['’]\s?|son\s+|sa\s+)(?:associ[ée]e?|actionnaire|soci[ée]t[ée]\s+m[èe]re)(?:\s+unique)?\s*[,:]?\s*)?(?:(?:à\s+savoir\s+|qui\s+est\s+)?la\s+(?=soci[ée]t[ée]|SAS|SARL|SA\s))?)(.{2,700})/iu;
// « Sociétés ayant participé à l'opération de fusion : GAMMA SAS RCS B 999999999 » : c'est fait, sans dire qui absorbe qui.
const AVEC =
  /ayant\s+particip[ée]\s+à\s+(?:l['’]\s?op[ée]ration(?:\s+de\s+(?:fusion|scission|l['’]apport))?|la\s+(?:fusion|scission))\s*:\s*(.{2,1500})/iu;
const AVANT_NUMERO = /^(.*?)\s*[,(-]?\s*(?:R\.?C\.?S\.?|immatricul|n°|SIREN)/iu;
export function lireModification(brut, siren) {
  const t = plat(brut).replace(/\bSt[ée]\s+(?=par|à|anonyme|civile|en\s)/giu, "Société "),
    dans = DANS.exec(t),
    avec = dans ? null : AVEC.exec(t);
  if (!dans && !avec) return null;
  const suite = dans ? dans[2] : avec[1],
    tous = [...suite.matchAll(NUMERO)]
      .map((m) => ({ siren: m[1] + m[2] + m[3], ou: m.index, fin: m.index + m[0].length }))
      .filter((x) => sirenValide(x.siren));
  const propre = (lu) => {
    const n = lu && nomLu(lu.replace(/^\s*(?:la\s+)?(?=soci[ée]t[ée]\s)/i, ""));
    return (n && nomDePartie(n, true)) || null;
  };
  if (dans) {
    const un = tous.find((x) => x.siren !== siren) || null;
    if (!dans[1].trim() && !/^\s*soci[ée]t[ée]\s/i.test(suite) && !(un && un.ou < 160)) return null; // « à ses créanciers » n'est pas une société
    const tete = (AVANT_NUMERO.exec(suite.slice(0, un ? un.ou : 160))?.[1] ?? suite.slice(0, 160)).split(
      /\s*[(,;]|\s+-\s|\s+(?:au\s+capital|dont|sise|ayant|domicili|repr[ée]sent|sans\s+(?:qu|liquid)|en\s+date|conform)/iu,
    )[0];
    const nom = propre(tete);
    return nom || un ? { sens: "dans", societes: [{ nom, siren: un?.siren || null }] } : null;
  }
  const societes = [];
  tous.forEach((x, i) => {
    if (x.siren === siren || societes.some((s) => s.siren === x.siren)) return;
    const morceau = suite.slice(i ? tous[i - 1].fin : 0, x.ou),
      debut = i
        ? Math.max(
            0,
            ...[...morceau.matchAll(/\)\s+|(?<![.\s]\p{L})\.\s+/gu)]
              .map((m) => m.index + m[0].length)
              .filter((d) =>
                /(?:Soci[ée]t[ée]\s+(?:par|à|anonyme|civile|en)|\bS\.?A\.?S|\bSARL\b|\bSA\b|R\.?C\.?S)/iu.test(morceau.slice(d)),
              ),
          )
        : 0;
    const tete = (AVANT_NUMERO.exec(morceau.slice(debut))?.[1] ?? morceau.slice(debut))
      .replace(/^d[ée]nomination\s*:\s*/i, "")
      .split(/\s*,\s+(?=soci[ée]t[ée]\s|SAS|SARL|SA\b)|\.\s+Forme|\s*,\s*\d/iu)[0];
    societes.push({ nom: propre(tete), siren: x.siren });
  });
  return societes.length
    ? {
        sens: "avec",
        operation: /apport partiel/i.test(t) ? "apport" : /scission/i.test(t) && !/fusion/i.test(t) ? "scission" : "fusion",
        societes: societes.slice(0, 4),
      }
    : null;
}
