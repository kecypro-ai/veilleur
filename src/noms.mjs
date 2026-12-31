// Trier les noms : une société peut s'afficher, une personne jamais.
// Dans le doute, on ne garde rien. C'est la règle la plus importante de tout le logiciel.
import { PRENOMS, PRENOMS_RARES } from "./prenoms.mjs";

// Certaines annonces de 2018 ont été abîmées par un mauvais encodage : « prÃ©sident ».
// D'autres portent des signes codés pour une page web : « GAMMA &amp; CO ».
const SIGNES = { amp: "&", quot: '"', apos: "'", "#39": "'", "#039": "'", lt: "<", gt: ">", nbsp: " " };
export const reparer = (t) =>
  (/Ã.|â€/.test(t)
    ? Buffer.from(t, "latin1")
        .toString("utf8")
        .replace(/\uFFFD/g, "")
    : String(t)
  ).replace(/&(amp|quot|apos|#0?39|lt|gt|nbsp);/g, (m, k) => SIGNES[k] ?? m);

const FORMES_LONGUES =
  /^(?:(?:soci[ée]t[ée]|st[ée])(?:\s+(?:à|par|en|de|d'exercice|d'économie|europ[ée]enne|civile|anonyme|commerciale|étrang[èe]re|responsabilit[ée]|limit[ée]e|actions|simplifi[ée]es?|unipersonnelle|associ[ée]|unique|nom|collectif|commandite|simple|directoire|conseil|d'administration|participation|libéral|coop[ée]rative|droit|sociale|mixte|capital|variable|étranger|professionnelle|agricole|européen|libre|partenariat|commissaires?\s+aux\s+comptes|et))*|Association\s+(?:r[ée]gie\s+par\s+la\s+)?loi\s+(?:de\s+)?1901|SA à conseil d'administration(?:\s*\(s\.i\.\))?|SA à directoire(?: et (?:à )?conseil de s\p{L}*)?|Entreprise unipersonnelle à responsabilit[ée] limit[ée]e|Groupement d'int[ée]r[êe]t [ée]conomique|Union d'[ée]conomie sociale en SA|(?:SARL|SASU?|SA|SPRL)\s+de\s+droit|(?:SARL|SASU?|EURL|SNC|SCI|SCA)(?:\s+à capital variable|\s+de\s+commissaires?\s+aux\s+comptes)?)\s+(?=\S)/iu;
// « \b » ne connaît que les lettres sans accent : il manquait « SOCIÉTÉ », et voyait « CO » dans « SÉCO ».
export const MOTS_SOCIETE =
  /(?<![\p{L}\d_])(SAS|SASU|SARL|EURL|SA|SNC|SCI|SCA|SCS|SCP|SELARL|SELAS|SE|GIE|EI|HOLDING|HOLDCO|TOPCO|BIDCO|MIDCO|MANCO|NEWCO|GROUPE?|INVEST\w*|PARTICIPATIONS?|CAPITAL|FINANCE\w*|FINANCI[EÈ]RE?S?|VENTURES?|PARTNERS|MANAGEMENT|GESTION|CONSEILS?|CONSULTING|AUDIT\w*|EXPERTS?|EXPERTISE|ASSOCI[EÉ]S|ASSOCIATES|SERVICES?|SOLUTIONS?|SYSTEMS?|TECHNOLOG\w+|SOFTWARE|DIGITAL|M[EÉ]DIAS?|INTERNATIONAL|INTERACTIVE|EUROPE|FRANCE|D[EÉ]VELOPPEMENT|DEVELOPMENT|ENTERPRISES?|ENTREPRISES?|LIMITED|LTD|PLC|LLP|LLC|INC|CORP\w*|GMBH|AG|BV|B\.V|NV|N\.V|SPA|S\.P\.A|SRL|S\.R\.L|SARLU|SCOP|SOCI[EÉ]T[EÉAÀ]|COMPAGNIE|COMPANY|CO|FPCI|FCPR|FCPI|FIP|FUND|FONDS|TRUST|BANQUE|BANK|BPIFRANCE|CDC|KPMG|DELOITTE|MAZARS|FORVIS|PRICEWATERHOUSECOOPERS|PWC|ERNST(?=\s*(?:&|ET|AND)\s*YOUNG)|GRANT(?=\s+THORNTON)|BDO|RSM|CABINET|OFFICE|STUDIOS?|LAB|LABS|LABORATOIRES?|SHARED|UK|USA|BIDCO\w*|DISTRIBUTION|LOGISTI\w+|PHARMACIE|COMMUNICATIONS?|MARKETING|INFORMATIQUE|[EÉ]LECTRONI(?:QUE|CS?)|[EÉ]DUCATION|FORMATION|PRODUCTIONS?|PARTENAIRES|EXPANSION|CROISSANCE|ADVISORY|ASSURANCES?|MUTUELLE|CR[EÉ]DIT|[EÉ]DITIONS|EQUITY|INNOVATIONS?|T[EÉ]L[EÉ]COMS?|VOYAGES?|TRAVEL|S[EÉ]CURIT[EÉ]|STRAT[EÉ]GIE|PATRIMOINE|NETWORKS?|GLOBAL|ONLINE|[EÉ]NERG\w+|INDUSTRIES?|PHARMA|M[EÉ]DICAL|FIDUCIAIRE|COMMISSARIATS?|COMPTAB\w+|[EÉ]TABLISSEMENTS|TRANSPORTS?|MAISON|VACANCES|TOURISME|M[EÉ]DIA\w*|ING[EÉ]NIERIE|SEMENCES|FRANCHISES?|G[EÉ]N[EÉ]TI(?:CS?|QUE)|IMMOBILIER\w*|HOLDINGS|VILLE|COMMUNE|MAIRIE|R[EÉ]GION|M[EÉ]TROPOLE|AGGLOM[EÉ]RATION|UNIVERSIT[EÉ]|COLL[EÈ]GE|INSTITUT|BAKER\s+TILLY|IN\s+EXTENSO|EXCO|ORCOM|TALENZ|NEXIA|PKF|ASSOCIATION|F[EÉ]D[EÉ]RATION|SYNDICAT|CAISSES?|GROUPEMENT|CO[OÖ]P[EÉ]RATI(?:VES?|EF)|MUTUALIT[EÉ]|CONSORTIUM|FONDATION|AUTRES|CNRS|INRIA|INSERM)(?![\p{L}\d_])/iu;
// Un nom écrit tout en capitales qui contient un prénom connu est traité comme une personne.
const sansAccent = (t) => t.normalize("NFD").replace(/\p{M}/gu, "");

const nomPuisPrenom = (t) =>
  [...t.matchAll(/[A-ZÀ-Ý'’-]{2,}\s+([A-ZÀ-Ý][a-zà-ÿ]+(?:-[A-ZÀ-Ý]?[a-zà-ÿ]+)?)/g)].some((m) =>
    m[1].split("-").some((x) => PRENOMS.has(sansAccent(x).toUpperCase())),
  );

// L'annonce colle souvent le représentant au nom de la société : « Inc.DURAND Camille », « PartnersDurand Camille, Paul », « ASSURDupont Jean ».
// Quand la couture se voit et que le début est à coup sûr une société, on garde la société et on jette la personne.
const estPrenom = (t) => t.split("-").some((x) => PRENOMS.has(sansAccent(x).toUpperCase()));
const LIMITES =
  "LIMITED|LTD|INC(?!UB|EPT|LU|ORP|OG)|LLC|PLC|GMBH|HOLDINGS|HOLDING(?!S)|INVESTISSEMENTS|INVESTISSEMENT(?!S)|INVEST(?!I|M|OR|A)|SARL|SASU|TECHNOLOGIES|TECHNOLOGIE(?!S)|TECHNOLOGY|SYSTEMS|SYSTEMES|PARTICIPATIONS|PARTICIPATION(?!S)|" +
  "VENTURES|PARTNERS(?!H)|CAPITAL(?!I)|TELEVISIONS|TELEVISION(?!S)|FRANCE(?!S|Z)|EUROPE(?!A|E)|GROUPE(?!M|S)|SERVICES|SOLUTIONS|SOFTWARE|DEVELOPPEMENT(?!S)|MANAGEMENT|GESTION(?!N|S)|FINANCES|FINANCE(?!S|M|R)|CONSIGNATIONS|COOPERATIF(?!S)|MUTUEL(?!L)|INTERNATIONAL(?!E)|INDUSTRIES|ASSOCIES|ASSURANCES|IARD|CONSEILS|CONSEIL(?!S|L)|TELECOM(?!S)|DIGITAL(?!E|I)";
const COUTURES = [
  new RegExp(
    `^(?!(?:DE|DU|DES|LE|LA|DI|DA|DEL|DELLA|VAN|VANDEN|VON|EL|AL|BEN|SAN|DOS|MAC)\\s+\\S+\\s)(\\S.*?\\s(?:${LIMITES}))(\\p{Lu}[\\p{Lu}'’-]+(?:\\s+\\p{Lu}[\\p{Lu}'’-]+)*)\\s+(\\p{Lu}\\p{Ll}[\\p{L}'’-]*)`,
    "u",
  ), // « ALPHA INCDURAND Camille »
  /^(.*?(?:\p{Ll}|[.)"»\d]))(\p{Lu}[\p{Lu}'’-]+(?:\s+\p{Lu}[\p{Lu}'’-]*)*)\s+(\p{Lu}\p{Ll}[\p{L}'’-]*)/u, // minuscule ou point, puis NOM Prénom
  /^(.*?(?:\p{Ll}|[.)"»\d]|\p{Lu}{2}))(\p{Lu}\p{Ll}[\p{L}'’-]*)\s+(\p{Lu}\p{Ll}[\p{L}-]*)/u, // puis Nom Prénom
  /^(.*?\p{Ll})\s+(\p{Lu}[\p{Lu}'’-]+(?:\s+\p{Lu}[\p{Lu}'’-]*)*)\s+(\p{Lu}\p{Ll}[\p{L}-]*)/u, // « alpha services DURAND Camille » : une espace, mais le changement de casse se voit
];
export function decoudre(t) {
  for (const [i, r] of COUTURES.entries()) {
    const m = r.exec(t);
    if (!m || MOTS_SOCIETE.test(m[2]) || MOTS_SOCIETE.test(m[3])) continue;
    // les deux premières coutures se voient à l'œil ; les autres demandent un vrai prénom
    if (i < 2 || estPrenom(m[3]) || (i === 2 ? estPrenom(m[2]) : PRENOMS_RARES.has(cle(m[3]))))
      return MOTS_SOCIETE.test(m[1]) ? m[1] : null;
  }
  return t;
}

// « ASSURDupont Jean », « HOLDING LIMITEDSMITH Ben » : capitales suivies d'un ou deux mots en minuscules qui ne sont pas des mots de société.
function nomColle(t) {
  const bord = /[A-ZÀ-Ý]{2,}([A-ZÀ-Ý][a-zà-ÿ]+)(?:\s+([A-ZÀ-Ý][a-zà-ÿ]+))?/.exec(t); // « ALPHA TECHNOLOGIEDupont Aurélie »
  if (bord && [bord[1], bord[2]].some((x) => x && PRENOMS.has(sansAccent(x).toUpperCase()))) return true;
  if (/[a-zà-ÿ]{3,}[A-ZÀ-Ý]{3,}(?:-[A-ZÀ-Ý]+)?\s+[A-ZÀ-Ý][a-zà-ÿ]+/.test(t)) return true; // « Alpha GestionDUPONT Jean »
  if (/[A-ZÀ-Ý]{3,}[a-zà-ÿ]{2,}/.test(t) && !/^[A-ZÀ-Ý]?[a-zà-ÿ]/.test(t))
    return !MOTS_SOCIETE.test(/\S*[A-ZÀ-Ý]{3,}[a-zà-ÿ]{2,}\S*/.exec(t)[0]);
  const m = /^([^a-zà-ÿ]{8,}?)\s+((?:[A-ZÀ-Ý]?[a-zà-ÿ'’-]+\s*){1,3})$/.exec(t);
  return !!m && /[a-zà-ÿ]/.test(m[2]) && !MOTS_SOCIETE.test(m[2]) && !/associ|autres|compagnie|\bet\b|&/i.test(m[2]);
}

const SAINT = /^(?:SAINTE?S?|STE?|SANTA?|SAN)$/; // « Saint-Denis » est un lieu
// « DE SA Nuno », « CO Weiwei » : ces deux lettres sont une forme de société, mais aussi un nom de famille. Un prénom derrière, même rare, tranche.
const formeOuNom = (t) => {
  const m = /^((?:DE|DA|DOS|LE)\s+)?(?:SA|SE|CO|EI|AG)\s+(\p{Lu}\p{Ll}+)/u.exec(t);
  return !!m && (!!m[1] || estPrenom(m[2]) || PRENOMS_RARES.has(cle(m[2])));
};

// Le registre range parfois une personne parmi les sociétés, sans numéro : deux ou trois mots, dont un prénom, et aucun mot de société. Au-delà, jusqu'à cinq, le prénom ouvre ou ferme le nom.
// large : regarde aussi la liste longue. À éviter quand une forme juridique est écrite (« FRONT LINE SARL » : Line est aussi un prénom).
export const sembleUnePersonne = (t, large = true) => {
  const nu = sansAccent(t).toUpperCase(),
    m = nu.split(/[^A-Z]+/).filter(Boolean),
    l = nu.split(/[^A-Z-]+/).filter(Boolean);
  return (
    (m.length < 4
      ? m.length > 1 && (m.some((x) => PRENOMS.has(x)) || (large && m.slice(1).some((x) => PRENOMS_RARES.has(x))))
      : l.length > 1 && l.length < 6 && (estPrenom(l[0]) || (estPrenom(l.at(-1)) && !SAINT.test(l.at(-2))))) &&
    !MOTS_SOCIETE.test(t) &&
    !/&/.test(t)
  );
};

// Tout en capitales, sans mot de société : « DURAND CAMILLE », « J. MARTIN », « LE DURAND DE LA TOUR » se lisent comme des personnes.
const INITIALES = /^(?:\p{Lu}\.\s?){1,2}(?:(?:DE|DI|VAN|VANDEN|VON|LE|LA)\s+)*\p{Lu}[\p{L}'’-]{2,}$/u,
  PARTICULE = /^(?:(?:LE|LA|DU|DE)\s+)?\p{Lu}{3,}\s+DE\s+(?:LA\s+)?\p{Lu}{4,}$/u,
  FAMILLE = /^(?:(?:DE|DI|DA|VAN|VANDEN|VON)\s+\p{Lu}{3,}|D['’]\s?\p{Lu}{4,})$/u;
const cle = (m) =>
  sansAccent(m)
    .toUpperCase()
    .replace(/[^A-Z-]/g, "");
const rare = (n, mots) =>
  mots.length > 1 &&
  mots.length < 5 &&
  !/[&\d]|\b(?:ET|AND)\b/i.test(n) &&
  n
    .split(/\s+/)
    .slice(1)
    .some(
      (m) =>
        PRENOMS_RARES.has(cle(m)) ||
        cle(m)
          .split("-")
          .some((x) => PRENOMS_RARES.has(x)),
    );

const REPRESENTANT = /,?\s*(?:repr[ée]sent[ée]e?s?|repr\.|ayant pour repr[ée]sentant|dont le repr[ée]sentant)(?!\p{L}).*$/iu,
  PAR = /\brepr[ée]sent[ée]e?s?(?:\(e\))?\s+par\s/i;
// Ce qui traîne derrière le nom : « KPMG SA - SOCIETE ANONYME », « SPOTIFY LTD - registre public : Cardiff 6436047 », « IODA S.A. Immatriculée au RCS du Luxembourg… ».
const QUEUE =
  /^(.*?)\s*(?:-+\s*|,\s*|\(\s*)?\b(?:(?:soci[ée]t[ée]|st[ée])\s+(?:anonyme|[àa]\s+responsabilit[ée]|par\s+actions|civile|en\s+nom|en\s+commandite|coop[ée]rative|de\s+droit|droit\s+[ée]tranger|d['’ ]\s?expertise|expertise|de\s+commissa|d['’ ]exercice)|(?:sarl|sasu?|sa|sprl)\s+de\s+droit|immatricul|registre\s+(?:public|du\s+commerce)|rcs\s|n\.?\s?i\.?\s+au\s+rc|autre\s+forme\s+juridique|en\s+abr[ée]g[ée]|n°\s?(?:d['’ ]\s?i|\d))[^]*$/i;

// « Société » + un adjectif : le mot fait partie du nom.
const QUALIFICATIF =
  /^(?:\p{L}+(?:AISE|OISE|I?ENNE|LANE|AINE|ALE|ELLE|I[EÈ]RE|TRICE|ERNE|IQUE)|FIDUCIAIRE|MUTUELLE|AUXILIAIRE|ANONYME)\s*(?=\S|$)/iu;

// Nom d'une société, ou null si c'est (ou si ça peut être) une personne.
export const nomDeSociete = (brut) => {
  const n = lireNom(brut);
  return n && !FIN_DE_PERSONNE(n) && !PORTE_UNE_PERSONNE(n) && !PRENOM_FRANCE(n) ? n : null;
};
// France est aussi un prénom : « DURAND France », « DURAND France Marie » et « France DURAND » se taisent. « RSM France », « KAPPA FRANCE » et « DURAND France Conseil » sont des sociétés.
const PRENOM_FRANCE = (n) => {
  const m =
    /^((?:(?:LE|LA|DE|DU|VAN|VON|EL|BEN)\s+)*\p{Lu}[\p{Lu}'’-]{3,})\s+France((?:[ -]\p{Lu}\p{Ll}+)*)$|^France\s+(\p{Lu}[\p{Lu}'’-]{3,})$/u.exec(
      n,
    );
  return !!m && !m.slice(1).some((x) => x && MOTS_SOCIETE.test(x));
};
// « CABINET PAUL DURAND », « PAUL DURAND & ASSOCIÉS », « SCP PAUL DURAND » : une société, mais son nom est celui d'une personne. Veilleur ne l'affiche pas.
const LIBERAL = /(?<!\p{L})(?:SEL|SELARL|SELAS|SELAFA|SCP|SC|EI|EIRL|CABINET|[ÉE]TUDE|DOCTEURS?|DR|MA[IÎ]TRE|ME|PHARMACIE)(?!\p{L})\.?/iu,
  LIBERAUX = new RegExp(LIBERAL.source, "giu");
export const PORTE_UNE_PERSONNE = (n) => {
  const nu = n
    .replace(QUEUE, "$1")
    .replace(/(?<!\p{L})de\s+commissaires?\s+aux\s+comptes(?!\p{L})/iu, " ")
    .replace(LIBERAUX, " ")
    .replace(/(?<!\p{L})(?:SASU?|S\.A\.S\.?|SARL|EURL|SA|SNC|SCI|SCA|SCS|ST[EÉ]|SOCI[EÉ]T[EÉ])(?!\p{L})\.?/giu, " ")
    .replace(/\([^)]*\)?/g, " ")
    .replace(/\s(?:ET|&)\s+(?:ASSOCI[ÉE]E?S?|FILS|CIE|COMPAGNIE)\b.*$/i, " ")
    .replace(/\sDITE?\b.*$/i, " ")
    .replace(/\s+/g, " ")
    .trim();
  const mots = nu.split(" "),
    prenom = cle(mots[0].split("-")[0]),
    fin = cle(mots.at(-1)),
    aLaFin = fin.split("-").every((x) => PRENOMS.has(x)) && !SAINT.test(cle(mots.at(-2) || ""));
  // « EVA KZ » et « PAUL & LOLA » ne sont pas quelqu'un ; « CABINET DURAND PAUL » et « SARL DURAND PAUL » le sont, prénom à la fin.
  return (
    mots.length > 1 &&
    mots.length < 5 &&
    mots[1] !== "&" &&
    !MOTS_SOCIETE.test(nu) &&
    !/\bENGINEERING\b/i.test(nu) &&
    mots.slice(1).some((m) => /[AEIOUY]/.test(cle(m))) &&
    (PRENOMS.has(prenom) || (aLaFin && !/\d/.test(nu)) || (LIBERAL.test(n) && PRENOMS_RARES.has(prenom)))
  );
};
// Dernier filet, après toutes les règles : une longue capitale suivie d'un mot en minuscules, tout au bout, qui n'est pas un mot de société ; ou un prénom seul.
const FIN_DE_PERSONNE = (n) => {
  const m = /\p{Lu}{5,}[\p{Lu}'’-]*,?\s+((?:\p{Lu}\p{Ll}+(?:-\p{Lu}?\p{Ll}+)?(?:,?\s+|$)){1,4})$/u.exec(n);
  return (!!m && !MOTS_SOCIETE.test(m[1])) || (/^\p{L}+$/u.test(n) && /\p{Ll}/u.test(n) && PRENOMS.has(cle(n)));
};
function lireNom(brut) {
  // vieux format : « DUPONT Jean modification le 05 Mars 2013 Président », « X en fonction le 02 Novembre 2011 »
  let n = brut
    .replace(/\s+/g, " ")
    .replace(
      /(?:\s+|(?<=[.)"»\d]))(?:modification|nomination|démission|en fonction|à compter|depuis|jusqu'au)\s+(?:le |du |au )?\d.*$/i,
      "",
    )
    .trim();
  const seule = n.replace(REPRESENTANT, "").trim(),
    representee = seule.length > 1 && seule !== n && PAR.test(n); // une personne ne se fait pas représenter
  if (representee) n = seule;
  if (/^(?:M\.|Mme|Mlle|Monsieur|Madame)\s|(?:^|\s)née?(?:\(e\))?\s|nom d'usage|nom de naissance|pseudonyme/i.test(n)) return null;
  const forme = FORMES_LONGUES.exec(n);
  let annonce = representee; // « Société à responsabilité limitée X » : c'est dit, X est une société
  if (forme && forme[0].length < n.length) {
    const reste = n.slice(forme[0].length).trim(),
      mot = /^\S*\p{Ll}/u.test(reste) ? "Société" : "SOCIETE";
    annonce = true;
    if (/^(?:soci[ée]t[ée]|st[ée])(?:\s+(?:de|en|et))+\s$/i.test(forme[0]))
      n = `${mot} ${forme[0].trim().split(/\s+/).slice(1).join(" ")} ${reste}`; // « Société de distribution de X »
    else if (
      /^(?:D['’]|DE\s|DES\s|DU\s|D\s|POUR\s)/i.test(reste) ||
      (/^(?:soci[ée]t[ée]|st[ée])\s$/i.test(forme[0]) && QUALIFICATIF.test(reste))
    )
      n = `${mot} ${reste}`; // « Société des rédacteurs du Monde », « Société générale »
    else n = /droit\s$/i.test(forme[0]) ? reste.replace(/^\p{L}+\s+(?=\S)/u, "") : reste; // « Société de droit monégasque X »
  }
  n = n
    .replace(QUEUE, (tout, avant) => {
      if (avant.trim().length < 2) return tout;
      annonce = true;
      return avant;
    })
    .trim();
  n = n
    .replace(REPRESENTANT, "")
    .replace(/\s*\bAdresse\s*:.*$/i, "")
    .trim();
  n = n
    .replace(/\s+et commissaire aux comptes\b.*$/i, "")
    .replace(
      /\s+(?:Directeur g[ée]n[ée]ral(?: d[ée]l[ée]gu[ée])?|Administrateur|Pr[ée]sident(?: du (?:conseil|directoire)[^,;]*)?|Membre du (?:conseil|directoire)[^,;]*|G[ée]rant)$/,
      "",
    )
    .replace(/^as\s+/, "");
  n = decoudre(n);
  if (!n) return null;
  n = n
    .replace(/["«»“”]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/\s(?:n'est plus|devient)\s/.test(n) || nomPuisPrenom(n) || nomColle(n) || formeOuNom(n)) return null; // « SA XMARTIN Paul » : société et personne collées dans l'annonce, on ne garde rien
  const parenthese = /\s*\(([^)]*)\)?\s*$/.exec(n);
  if (parenthese) {
    if (MOTS_SOCIETE.test(parenthese[1]) && !/[a-zà-ÿ]{3}/.test(parenthese[1])) annonce = true;
    else if (/[a-zà-ÿ]/.test(parenthese[1]) && !MOTS_SOCIETE.test(n)) return null; // « DUPONT (Jean, Marie) »
    n = n.slice(0, parenthese.index).trim();
  }
  n = n.replace(/^["'«\s.,:;-]+|["'»\s.,:;-]+$/g, "").slice(0, 120);
  if (n.length < 2 || /[:;]/.test(n)) return null;
  const mots = n.split(/[\s-]+/).filter(Boolean);
  if (!representee && INITIALES.test(n) && !MOTS_SOCIETE.test(n)) return null;
  // « Saint-Valéry » est une ville, pas un prénom
  const prenom = mots.some(
    (m, i) =>
      PRENOMS.has(
        sansAccent(m)
          .toUpperCase()
          .replace(/[^A-Z]/g, ""),
      ) && !/^(?:SAINTE?|STE?)$/i.test(mots[i - 1] || ""),
  );
  // un cabinet qui porte le nom de son fondateur (« Société CAMILLE DURAND ») se lit comme une personne : on ne le garde pas
  if (
    annonce &&
    mots.length === 1 &&
    /\p{Ll}/u.test(n) &&
    [...PRENOMS].some((x) => x.length > 4 && n.length > x.length + 3 && sansAccent(n).toUpperCase().startsWith(x))
  )
    return null;
  if (annonce)
    return (prenom || (mots.length < 4 && mots.some((m) => m.length > 3 && PRENOMS_RARES.has(cle(m))))) &&
      mots.length > 1 &&
      mots.length < 6 &&
      !MOTS_SOCIETE.test(n) &&
      !/&|\bet\b/i.test(n)
      ? null
      : n;
  // « SARL Jean Dupont » : la forme juridique mise à part, il ne reste qu'une personne
  const nu = n
    .replace(/\b(?:SASU?|S\.A\.S\.?|SARL|EURL|SA|SNC|SCI|SCA|SCS|SCP|SELARL|SELAS|EI)\b\.?/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (nu !== n && sembleUnePersonne(nu, false)) return null;
  if (MOTS_SOCIETE.test(n) && !(/,/.test(n) && prenom)) return n;
  if (/,/.test(n)) return null; // « Dupont, Jean »
  if (/(?:^|\s)\d+(?:\s|$)/.test(n) && !prenom) return n; // « SoftNext 2 » : une personne n'a pas de numéro
  if (/[a-zà-ÿ]/.test(n))
    return mots.length === 1 && n.length > 2 && ![...PRENOMS].some((x) => x.length > 4 && sansAccent(n).toUpperCase().startsWith(x))
      ? n
      : null; // « Contentsquare » oui, « DUPONT Jean » non
  return prenom || rare(n, mots) || PARTICULE.test(n) || FAMILLE.test(n) ? null : n; // tout en capitales, et rien qui ressemble à quelqu'un
}

// Dans une vente ou une fusion, les parties sont presque toujours des sociétés : on garde aussi « Act For Sport ».
// Un prénom sans mot de société, ou « NOM Prénom », reste tu.
// sure : l'annonce dit elle-même que c'est une société (elle fusionne, ou elle est rangée parmi les personnes morales) ; seul un prénom courant la fait taire.
export function nomDePartie(brut, sure = false) {
  const n = String(brut || "").trim(),
    garde = nomDeSociete(n),
    mots = n.split(/[\s-]+/).filter(Boolean);
  if (garde && (sure || MOTS_SOCIETE.test(garde) || /[&\d]/.test(garde) || mots.length < 2 || !PRENOMS_RARES.has(cle(mots[0]))))
    return garde; // « LI WEI » : rien ne dit que c'est une société, le premier mot compte aussi
  if (mots.length < 2 || mots.length > 7 || /[,:;()"«»]/.test(n) || /^(?:M\.|Mme|Mlle|Monsieur|Madame)\s|(?:^|\s)née?(?:\s|$)/i.test(n))
    return null;
  if (mots.some((m) => PRENOMS.has(cle(m))) || FIN_DE_PERSONNE(n) || PORTE_UNE_PERSONNE(n)) return null;
  if (sure) return n;
  if (mots.some((m) => PRENOMS_RARES.has(cle(m))) || INITIALES.test(n) || FAMILLE.test(n)) return null; // « ENVIE DE FRAISE » est une société : ici, « X DE Y » passe
  if (/\p{Lu}{2}['’-]?\s+\p{Lu}\p{Ll}|\p{Lu}\p{Ll}+\s+\p{Lu}['’]?\p{Lu}|\p{Ll}\p{Lu}{2}/u.test(n)) return null; // « NOM Prénom », « Prénom NOM », « AlphaNOM »
  return n;
}

// Une « société » que le registre donne sans numéro : rien ne prouve que c'en est une. « J. DURAND » ou « Tao DURAND » s'y taisent aussi.
export const sansNumeroTue = (n) =>
  sembleUnePersonne(n) ||
  (!MOTS_SOCIETE.test(n) &&
    (INITIALES.test(n) || /^(?:\p{Lu}{2,}['’-]?\s+\p{Lu}\p{Ll}[\p{L}'’-]*|\p{Lu}\p{Ll}[\p{L}'’-]*\s+\p{Lu}['’]?\p{Lu}{2,})$/u.test(n)));

export const PERSONNE =
  /(?<![\p{L}\d_])(?:(?:M\.|Mme|Mlle|Mr|Monsieur|Madame|Mademoiselle)\s|née?(?:\(e\))?\s(?:le|à)(?!\p{L})|épou[sx]e?(?!\p{L}))|demeurant/iu;

/* ---------- Un texte libre cite-t-il quelqu'un ? ---------- */
// Oui si un prénom ou un titre touche un nom propre : « Jean Dupont », « DUPONT JEAN », « Li Wei », « Paul de La Tour », « Maître Dupont ». Non pour « rue Jean Durand », « lycée Jean Durand », « Saint Jean », « la Marine de Brest ».
const LIEUX =
  /^(?:RUE|AVENUE|AVE?|BOULEVARD|BL?V?D|PLACE|ALLEES?|IMPASSE|CHEMIN|QUAI|COURS|ROUTE|SQUARE|PASSAGE|CITE|ESPLANADE|VOIE|FAUBOURG|LIEU|LOTISSEMENT|RESIDENCE|BAT(?:IMENT)?|IMMEUBLE|TOUR|PARC|ZONE|Z[AEI]|ZAC|TECHNOPOLE|CAMPUS|PORT|PONT|GARE|QUARTIER|VILLE|COMMUNES?|SITE|ESPACES?|CENTRES?|HOPITAL|HOPITAUX|CH[RU]?|CHRU|GH|CLCC|CLINIQUE|CASERNE|FOYER|LYCEES?|COLLEGES?|ECOLES?|SCOLAIRE|UNIVERSITE|INSTITUT|LABORATOIRE|FONDATION|MUSEE|MEDIATHEQUE|BIBLIOTHEQUE|THEATRE|SALLE|STADE|GYMNASE|PISCINE|ABBE)$/;
// « le parc de la Marne », mais « l'entretien du parc par Paul Durand » : après ces mots, on ne parle plus du lieu.
const HORS_LIEU = /^(?:PAR|POUR|AVEC|CHEZ|ENTRE|(?:ASSURE|REALISE|CONFIE|ANIME|DIRIGE|PILOTE|SOUSCRIT)E?S?)$/;
const PAS_UN_NOM =
    /^(?:ET|DE|DU|DES|LAS?|LES?|EN|AUX?|OU|UNE?|SUR|SOUS|PAR|POUR|AVEC|SANS|DANS|EST|SOIT|SA|SON|SES|II|III|IV|RCS|CEDEX|SIREN|SIRET|APE|TVA|TTC|ADP|AGA|BSA|BSPCE|OCA|EBITDA?|EURIBOR|LBO|SPV|IPO|ESG|RSE|KITS?|LOTS?|WEB|AW|TV|MS|OPUS|SOURCE|LOGICIELS?|PROGICIELS?|GRANDE?|COMMUNAUTE)$/,
  DEBUTS_DE_NOM = /^(?:DE|DU|DES|D|LE|LA|L|O|VAN|VON|DER|DEN|DI|DA|DEL|DELLA|EL|AL|BEN)$/;
const TITRES = /^(?:MAITRE|ME|DR|DOCTEUR|PROFESSEUR)$/,
  ARTICLES = /^(?:la|le|les|l|du|au|une?)$/,
  PAS_UN_PRENOM =
    /^(?:ALPHA|NEO|LINE|PER|VAN|ANONYME|GERANT|CONCEPTION|JUNIOR|JANVIER|AVRIL|MAI|RAMAN|URBAIN|VOLTAIRE|VENUS|SANG|META|MAC|MS|WIM)$/;
// « J. Dupont », « J.-P. DUPONT », « J. de La Tour » ; mais pas « S.A. ALPHA », ni « actions de catégorie A. Toute vente… »
const AVEC_INITIALE =
  /(?<![\p{L}.]|(?<!\p{L})(?i:cat[ée]gories?|classes?|s[ée]ries?|actions?|parts?|lots?|et|ou) )(?!S\. ?A\.|R\. ?C\.|C\. ?H\.|[NB]\. ?V\.)\p{Lu}\.(?:[ -]?\p{Lu}\.)?(?: ?(?:(?:[Dd][eu]|L[ea]|V[ao]n) |[DdLlO]['’])*\p{Lu}\p{Ll}{2,}| (?:(?:D[EU]|L[EA]|V[AO]N) |[DLO]['’])*\p{Lu}{3,})/u;
// large : regarde aussi les paires tout en capitales et les prénoms inconnus. Pas pour les marchés publics, où « LOGICIEL MARCO » et « Logiciel SEDIT » sont partout.
export function citeUnePersonne(t, large = true) {
  const J = [...t.matchAll(/\p{L}+(?:-\p{L}+)*/gu)].map((m) => ({
    m: m[0],
    k: cle(m[0]),
    ou: m.index,
    fin: m.index + m[0].length,
    bas: /\p{Ll}/u.test(m[0]),
  }));
  const colle = (i) => i > 0 && i < J.length && /^(?:\s+|['’]\s?)$/.test(t.slice(J[i - 1].fin, J[i].ou)),
    propre = (x) => /^\p{Lu}\p{L}/u.test(x.m) && !PAS_UN_NOM.test(x.k) && !SAINT.test(x.k) && !LIEUX.test(x.k) && !MOTS_SOCIETE.test(x.m);
  const connu = (y) => PRENOMS.has(y) || PRENOMS_RARES.has(y),
    prenom = (x) => !PAS_UN_PRENOM.test(x.k) && !SAINT.test(x.k) && (connu(x.k) || (x.k.includes("-") && x.k.split("-").every(connu)));
  const enLieu = (i) => {
    for (let j = i - 1; j >= 0 && j > i - 7 && !/[.,;:()\d]/.test(t.slice(J[j].fin, J[j + 1].ou)); j--) {
      if (HORS_LIEU.test(J[j].k)) return false;
      if (LIEUX.test(J[j].k)) return true;
    }
    return false;
  };
  return (
    AVEC_INITIALE.test(t) ||
    J.some((x, i) => {
      const avant = colle(i) ? J[i - 1] : null,
        titre = TITRES.test(x.k),
        compte = (v, k) => (propre(v) || (/^L[Ee]$/.test(v.m) && !titre)) && (large || x.bas || v.bas || J[k]?.k === "PAR");
      if (!/^\p{Lu}/u.test(x.m) || (avant && (SAINT.test(avant.k) || ARTICLES.test(avant.m))) || enLieu(i)) return false;
      let g = i - 1;
      while (colle(g + 1) && !J[g].bas && DEBUTS_DE_NOM.test(J[g].k)) g--;
      if (large && colle(g + 1) && J[g].bas && propre(J[g]) && J[g].m.length > 2 && propre(x) && /^\p{Lu}{3}/u.test(x.m)) return true; // « Tao DUPONT », « Tao DE LA TOUR » : la casse les trahit
      if (large && avant?.k === "PAR" && propre(x) && colle(i + 1) && propre(J[i + 1]) && !(colle(i + 2) && MOTS_SOCIETE.test(J[i + 2].m)))
        return true; // « souscrites par Tao Dupont »
      if (!titre && !prenom(x)) return false;
      for (let j = i + 1; colle(j) && j < i + 5; j++) {
        if (compte(J[j], i - 1)) return true;
        if (titre || !DEBUTS_DE_NOM.test(J[j].k)) break;
      }
      return !titre && !!avant && compte(avant, i - 2);
    })
  );
}
// Un prénom que la liste ne connaît pas se trahit par ce qui l'entoure : « DUPONT Tao », « administrateur : Dupont Tao », « Dupont Tao est nommé président », « le nom du gérant est Dupont ». (?i:…) : ce morceau se lit sans regarder la casse.
const ROLE = "(?i:pr[ée]sident|administrat(?:eur|rice)|g[ée]rant|direct(?:eur|rice)|liquidateur|commissaire|repr[ée]sentant)",
  NOM_PROPRE = "(?:(?:[Dd][eu]|[Ll][ea]|[Vv][ao]n)\\s+|[DdLlO]['’])*\\p{Lu}[\\p{L}'’-]*";
const MISES_EN_PAGE = [
  /(?<!\p{L})\p{Lu}{3,}\s+(?!Sté)\p{Lu}\p{Ll}{2,}(?!\p{L})/u,
  ...[
    `(?<!\\p{L})${ROLE}[^.;:]{0,60}:\\s*(?:M\\W\\s*)?(?:${NOM_PROPRE}\\s+${NOM_PROPRE}|\\p{Lu}{3})`,
    `(?<!\\p{L})\\p{Lu}\\p{L}+,?\\s+(?:est|a [ée]t[ée]|devient|restant|reste|n['’]est plus|en qualit[ée] de)\\s+(?:nomm[ée]e?\\s+|d[ée]sign[ée]e?\\s+)?${ROLE}`,
    `(?i:nom (?:de l['’]|du |de la ))${ROLE}`,
  ].map((r) => new RegExp(r, "u")),
];
// Le texte de l'annonce, seulement s'il ne parle pas d'une personne.
export function texteSansPersonne(t) {
  if (!t) return null;
  const propre = reparer(String(t)).replace(/\s+/g, " ").trim();
  if (!propre || PERSONNE.test(propre) || MISES_EN_PAGE.some((r) => r.test(propre)) || citeUnePersonne(propre)) return null;
  return propre.slice(0, 300);
}
