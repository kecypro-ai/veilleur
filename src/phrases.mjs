// Met les faits en français simple. Un fait se dit au présent, une supposition se dit « probablement ».
import {
  auMoins,
  casse,
  dateLongue,
  de,
  euros,
  millions,
  minuscule,
  moisAnnee,
  montant,
  part,
  seuil,
  sirenEcrit,
  variation,
} from "./outils.mjs";
import { BAISSE_MAX, HAUSSE_MAX, HAUSSE_MIN } from "./calculs.mjs";
import { MOTIF } from "./suivi.mjs";

const pct = (v) => (v < 0 ? variation(v, 1).replace(/^\u2212/, "") : part(v, v < 0.995 ? 1 : 0));
const FORMES = [
  [/simplifi/i, "SAS"],
  [/anonyme/i, "SA"],
  [/responsabilit/i, "SARL"],
  [/europ/i, "société européenne"],
  [/commandite/i, "société en commandite"],
  [/nom collectif/i, "SNC"],
];
const formeCourte = (f) => (FORMES.find(([r]) => r.test(f)) || [, f])[1];
export const finExercice = (c) => (c.endsWith("-12-31") ? c.slice(0, 4) : `clos le ${dateLongue(c)}`);
const premiereMaj = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// « Absorption de Cyllene Troyes annoncée en novembre 2023 » : ce que l'annonce dit, sans affirmer ce que ça a rapporté.
const enumerer = (L) => (L.length > 1 ? `${L.slice(0, -1).join(", ")} et ${L.at(-1)}` : L[0]);
export const nomsRachetes = (L, avant = de) => {
  const noms = [...new Set(L.map((x) => (x.homonyme ? "une société du même nom" : nomme(x))).filter(Boolean))];
  return enumerer((noms.length > 3 ? [...noms.slice(0, 2), `${noms.length - 2} autres`] : noms).map(avant));
};
export const aNom = (nom) => `à ${nom}`;
export function direRachats(L) {
  const s = L.length > 1 ? "s" : "",
    a = moisAnnee(L[0].date),
    z = moisAnnee(L.at(-1).date);
  return `${{ absorbe: `Absorption${s} ${nomsRachetes(L)}`, recoit: `Apport${s} d'activité ${nomsRachetes(L)}`, achete: `Achat${s} de fonds ${nomsRachetes(L, aNom)}` }[L[0].sens]} ${L[0].sens === "absorbe" ? "annoncée" : "annoncé"}${s} ${a === z ? `en ${z}` : `depuis ${a}`}`;
}
const nomme = (x) => (x?.nom ? casse(x.nom) : x?.siren ? `la société ${sirenEcrit(x.siren)}` : null),
  nommees = (L) => (L || []).map(nomme).filter(Boolean).slice(0, 2).join(" et ");
// Qui absorbe, qui disparaît : c'est écrit dans l'annonce, avant que ce soit fait.
function direProjet(d) {
  const noms = nommees(d.autres),
    autre = noms || "une autre société";
  const titre =
    {
      est_absorbee: `Va être absorbée par ${autre}`,
      absorbe: `Va absorber ${autre}`,
      apporte: `Va apporter une activité à ${autre}`,
      recoit: `Va recevoir une activité de ${autre}`,
      scinde: `Va transmettre une activité à ${autre}`,
    }[d.role] ||
    (d.projet === "fusion" ? "Projet de fusion" : d.projet === "scission" ? "Projet de scission" : "Projet d'apport d'une activité");
  if (d.corrigee)
    return {
      titre: `${titre}${noms ? ` avec ${noms}` : ""}`,
      suite: `Annonce corrigée le ${dateLongue(d.corrigee)} : elle donnait les rôles à l'envers.`,
    };
  return {
    titre,
    suite: !d.role
      ? "Le rôle de chaque société est à lire dans l'annonce."
      : d.role === "est_absorbee"
        ? "Projet de fusion : la société disparaîtra dans l'autre."
        : d.projet === "fusion"
          ? "Projet de fusion."
          : d.projet === "scission"
            ? "Projet de scission."
            : "Projet d'apport.",
  };
}
function direVente(d) {
  if (!d.role) return { titre: "Achat ou vente d'une activité", suite: "" };
  const autre = d.autre?.nom ? casse(d.autre.nom) : null,
    achete = d.role === "achete";
  const titre = d.apport
    ? achete
      ? `Reçoit une activité${autre ? ` de ${autre}` : ""}`
      : `Apporte une activité${autre ? ` à ${autre}` : ""}`
    : achete
      ? `Rachète une activité${autre ? ` de ${autre}` : ""}`
      : `Vend une activité${autre ? ` à ${autre}` : ""}`;
  const suite = [
    d.prix ? `${d.apport ? "Valeur" : "Prix"} : ${euros(d.prix)}.` : "",
    d.activite ? `${premiereMaj(d.activite).replace(/[.…]$/, (m) => (m === "…" ? "…" : ""))}${d.activite.endsWith("…") ? "" : "."}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return { titre, suite };
}

export function direEvenement(e) {
  const d = e.detail;
  if (e.dit && e.nature === "capital_baisse") return { titre: `Le capital baisse de ${pct(d.variation)}`, suite: e.dit };
  switch (e.nature) {
    case "capital_baisse":
      return {
        titre: `Le capital baisse de ${pct(d.variation)}`,
        suite:
          d.variation < -BAISSE_MAX
            ? "Une baisse aussi forte sert souvent à effacer des pertes, ou à rendre du capital à la maison mère."
            : d.investisseur
              ? `Un investisseur est probablement là depuis ${moisAnnee(d.investisseur)} : il a pu vendre une partie de ses actions.`
              : `Il passe de ${euros(d.avant)} à ${euros(d.apres)}. Un actionnaire a pu être racheté.`,
      };
    case "capital_hausse":
      if (d.variation > HAUSSE_MAX)
        return {
          titre:
            d.variation >= 1
              ? `Le capital est multiplié par ${variation(d.variation).startsWith("×") ? variation(d.variation).slice(1) : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(1 + d.variation)}`
              : `Le capital monte de ${pct(d.variation)}`,
          suite: "Une hausse aussi forte vient souvent de bénéfices mis au capital, ou d'un changement de contrôle.",
        };
      return {
        titre: `Le capital monte de ${pct(d.variation)}`,
        suite:
          d.variation >= HAUSSE_MIN
            ? "Cette taille ressemble à l'entrée d'un investisseur."
            : "Une petite hausse vient souvent d'actions données aux salariés.",
      };
    case "capital_croise":
      return {
        titre: "Le capital baisse et remonte le même jour",
        suite: `Mouvements du jour : ${d.pas.map((v) => variation(v, 1)).join(", puis ")}. Les actions ont pu changer de mains.`,
      };
    case "presidence_societe":
      return { titre: `${casse(d.nom)} devient présidente`, suite: "C'est souvent la holding d'un fondateur, ou celle d'un acheteur." };
    case "presidence_personne":
      return {
        titre: "La présidence change",
        suite: "Sans doute une personne, ou une société qui en porte le nom : Veilleur n'affiche pas ce nom.",
      };
    case "conseil_entree":
      return { titre: `${casse(d.nom)} entre au conseil`, suite: "" };
    case "conseil_sortie":
      return { titre: `${casse(d.nom)} quitte le conseil`, suite: "" };
    case "commissaire":
      return d.nom
        ? { titre: `Nouveau commissaire aux comptes : ${casse(d.nom)}`, suite: "" }
        : {
            titre: "Nouveau commissaire aux comptes",
            suite: "Une personne, ou un cabinet qui en porte le nom : Veilleur n'affiche pas ce nom.",
          };
    case "direction":
      return {
        titre: d.arrive && d.part ? "La direction change" : d.arrive ? "Un dirigeant est nommé" : "Un dirigeant s'en va",
        suite: "",
      };
    case "comptes":
      return {
        titre: `Comptes ${d.consolide ? "du groupe " : ""}${finExercice(d.cloture)} déposés${d.confidentiel ? ", gardés confidentiels" : ""}`,
        suite: "",
      };
    case "procedure":
      return { titre: premiereMaj(d.nature), suite: d.date ? `Décision du ${dateLongue(d.date)}.` : "" };
    case "dissolution":
      return nomme(d.dans)
        ? {
            titre: `Va disparaître dans ${nomme(d.dans)}`,
            suite: "Dissolution sans liquidation : tout son patrimoine passe à son associé unique.",
          }
        : d.sans_liquidation
          ? { titre: "Dissolution sans liquidation", suite: "Tout son patrimoine passe à son associé unique, que l'annonce ne nomme pas." }
          : { titre: "Dissolution de la société", suite: "" };
    case "radiation":
      return { titre: "Radiée du registre", suite: "" };
    case "fusion":
      if (d.projet) return direProjet(d);
      if (d.faite && nommees(d.autres))
        return {
          titre: `${{ apport: "Apport d'une activité fait", scission: "Scission faite" }[d.faite] || "Fusion faite"} avec ${nommees(d.autres)}`,
          suite: "",
        };
      if (/^\s*transmission universelle du patrimoine\s*\.?\s*$/i.test(d.texte || ""))
        return {
          titre: "Transmission universelle de patrimoine",
          suite: "Une société et sa maison mère n'en font plus qu'une. L'annonce ne dit pas laquelle des deux disparaît.",
        };
      return {
        titre: "Fusion, apport ou scission",
        suite: d.texte && d.texte.length < 220 ? premiereMaj(d.texte.replace(/\.?$/, ".")) : "",
      };
    case "cession":
      return direVente(d);
    case "forme":
      return {
        titre: `Passe de ${formeCourte(d.avant)} à ${formeCourte(d.apres)}`,
        suite: /anonyme/i.test(d.apres) ? "Ce changement précède parfois une entrée en bourse." : "",
      };
    case "nom":
      return { titre: `Change de nom : ${casse(d.avant)} devient ${casse(d.apres)}`, suite: "" };
    case "siege":
      return { titre: "Le siège déménage", suite: "" };
  }
  return { titre: e.nature, suite: "" };
}

// Le fait d'une société liée porte son nom : « Exemple Holding : le capital baisse de 25,0 % ». Les titres qui commencent par un nom gardent leur capitale.
const PAR_UN_NOM = new Set(["presidence_societe", "conseil_entree", "conseil_sortie"]);
export const titreFait = (e) => {
  const t = direEvenement(e).titre;
  return !e.liee ? t : `${e.liee}${e.tete ? ", qui la préside" : ""} : ${PAR_UN_NOM.has(e.nature) ? t : minuscule(t)}`;
};

/* ---------- Ce qu'une hausse du capital a coûté à ceux qui sont entrés ---------- */
// Pourquoi un prix manque : toujours dit, jamais deviné.
export const SANS_PRIX = {
  avant: "Aucun bilan public d'avant cette date : prix inconnu.",
  a_venir: "Le prix se lira dans les comptes, une fois déposés.",
  bilan: "Il manque un bilan pour calculer le prix.",
  operation: "Une fusion ou une baisse du capital au même moment brouille le calcul du prix.",
  propres: "Un dividende ou une perte passée au même moment brouille le calcul du prix.",
  prime_utilisee: "La prime a servi à autre chose la même année : prix inconnu.",
  plusieurs: "Plusieurs hausses la même année : leurs prix se mélangent.",
  forte: "Une hausse trop forte pour en tirer un prix.",
  petit: "Trop peu d'argent pour en tirer un prix.",
  titres: "La société a sans doute reçu des titres ou des marques, pas de l'argent : pas de prix.",
  dette: "Une dette a sans doute été changée en actions : pas de prix.",
  filiale: "L'argent vient sans doute de son propre groupe : ce n'est pas un prix.",
  aucune_prime: "Aucune prime au bilan : plutôt des actionnaires déjà là, ou des bénéfices mis au capital.",
  preferentiel: "Actions payées très bas au regard des bénéfices ou des fonds propres : sans doute des salariés ou des proches.",
};
const MULTIPLE = [0.3, 30]; // au-delà, le CA est trop petit pour que le rapport veuille dire quelque chose
export function direEntree(e) {
  const titre = `${e.preuve === "aucune" || ["preferentiel", "filiale"].includes(e.raison) ? "Hausse" : "Entrée possible"} en ${moisAnnee(e.date)}`,
    fois = e.ca >= 1e6 ? e.prix / e.ca : 0;
  if (!e.prix) return { titre, suite: `le capital monte de ${part(e.variation, 1)}`, prix: "", calcul: SANS_PRIX[e.raison] || "" };
  return {
    titre,
    suite: `${montant(e.argent)} ${e.argent >= 2e6 ? "entrés" : "entré"} pour ${part(e.part, 1)} d'actions nouvelles`,
    prix: `Au moins ${auMoins(e.prix)} pour toute la société`,
    calcul: [
      fois >= MULTIPLE[0] && fois <= MULTIPLE[1]
        ? `Soit ${fois.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} fois le CA ${e.ca_groupe ? "du groupe, " : "de l'"}exercice ${finExercice(e.bilan_le)}.`
        : "",
      e.reserve ? "Un bilan manque dans l'intervalle : le calcul n'a pas pu être vérifié." : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/* ---------- Une société écartée : ce qui la ferait revenir, puis pourquoi elle revient ---------- */
const MESURE = { ebe: "EBE", ebit: "EBIT", ca: "CA" };
export function direCondition(suivi) {
  const r = suivi.repere ? JSON.parse(suivi.repere) : null,
    le = suivi.retour ? `le ${dateLongue(suivi.retour)}` : "";
  const quand = {
    petite: r && `quand son ${MESURE[r.cle]} passera ${seuil(r.seuil)}`,
    pas_vendeur: "si son capital, son conseil ou sa présidence bouge",
    fonds: "dès que son capital ou sa présidence bouge",
    sans_fonds: "si un investisseur semble entrer",
    filiale: "si sa présidence change",
  }[suivi.motif];
  if (suivi.motif === "jamais" || (!quand && !le)) return "Elle ne reviendra pas.";
  return `Elle reviendra ${quand ? `${quand}${le ? `, sinon ${le}` : ""}` : le}.`;
}
export const direEcart = (suivi) =>
  `Écartée en ${moisAnnee(suivi.ecartee)} : ${MOTIF.get(suivi.motif)?.dit || "sans motif noté"}${suivi.precision ? ` (${suivi.precision})` : ""}`;
// « Écartée en mars 2025 car trop petite, elle fait maintenant 3,2 M€ d'EBE. »
export function direRetour(suivi, r) {
  const avant = direEcart(suivi);
  if (r.cause === "comptes")
    return {
      titre: `Elle fait maintenant ${millions(r.valeur)} ${r.cle === "ca" ? "de CA" : `d'${MESURE[r.cle]}`}${r.mois ? ` sur ${r.mois} mois` : ""}`,
      suite: `${avant}${r.avant != null ? `, à ${millions(r.avant)} ${finExercice(r.avant_cloture).startsWith("clos") ? `sur l'exercice ${finExercice(r.avant_cloture)}` : `en ${finExercice(r.avant_cloture)}`}` : ""}.`,
    };
  if (r.cause === "mouvement") return { titre: titreFait(r.evenement), suite: `${avant}.` };
  return { titre: "La date que vous aviez fixée est passée", suite: `${avant}. À revoir depuis le ${dateLongue(r.date)}.` };
}

// Le groupe entier, une seule année : « CA 126,5 M€, EBIT 9,4 M€, résultat net 7,2 M€ ».
export const direGroupe = (s) =>
  [
    ["CA", s.groupe_ca],
    ["EBIT", s.groupe_ebit],
    ["résultat net", s.groupe_rn],
  ]
    .filter(([, v]) => v != null)
    .map(([n, v]) => `${n} ${millions(v)}`)
    .join(", ");

const jours = (n) => `${Math.round(n)} jours`;
const sansPoint = (nom) => casse(nom).replace(/\.$/, "");
// Les indices qu'on a vraiment sur une dette sans nom de prêteur. Jamais une conclusion.
export const indicesDette = (c) =>
  [
    c.participatifs >= 0.5 * c.montant ? "La société la déclare comme emprunt participatif" : "",
    c.taux == null
      ? ""
      : c.taux < 0.005
        ? "Elle ne paie presque pas d'intérêts : sans doute pas une banque"
        : `Elle paie environ ${part(c.taux, 1)} d'intérêts par an`,
    c.chef ? `Un prêt ${de(sansPoint(c.chef))}, au-dessus d'elle, est possible` : "",
  ]
    .filter(Boolean)
    .map((t) => `${t}.`)
    .join(" ");
// Ce que disent les comptes complets, une fois lus : une phrase par constat, la première commence au milieu d'une autre.
export const direDettes = (d) =>
  [
    d.groupe == null
      ? ""
      : d.groupe
        ? `elle doit ${montant(d.groupe)} au groupe et aux associés`
        : "elle ne doit rien au groupe ni aux associés",
    d.divers ? `${montant(d.divers)} sont d'autres emprunts, ou des dépôts reçus` : "",
    d.personnes ? `en tout, ${montant(d.personnes)} sont dus à des associés, personnes physiques` : "",
    d.prete ? `le groupe et les associés lui doivent ${montant(d.prete)}` : "",
  ]
    .filter(Boolean)
    .map((t, i) => (i ? t.charAt(0).toUpperCase() + t.slice(1) : t));
// Ce que vaut cette lecture, quand elle ne redonne pas le bilan public.
export const reserveDettes = (l) =>
  l.accord === "juste"
    ? ""
    : l.accord === "faux"
      ? "Ces lignes ne redonnent pas le bilan public : la personne qui a validé a jugé l'écart normal."
      : l.public
        ? "La page n'a pas été recopiée en entier : rien n'a pu être comparé au bilan public."
        : "Il n'y a pas encore de bilan public à cette date pour vérifier.";
const aCote = (l) =>
  l?.groupe == null
    ? ""
    : ` Votre équipe a lu ${l.groupe ? `${montant(l.groupe)} dus` : "que rien n'est dû"} au groupe et aux associés, dans ses comptes au ${dateLongue(l.cloture)}.${l.accord === "juste" ? "" : ` ${reserveDettes(l)}`}`;
// Six mois, c'est sûr ; dix-huit, c'est un exercice plus long ou une année qui manque : on dit ce qu'on voit.
export const direDuree = (e) =>
  e.mois < 12
    ? `L'exercice ${finExercice(e.cloture)} dure ${e.mois} mois.`
    : `${e.mois} mois séparent l'exercice ${finExercice(e.cloture)} de la clôture d'avant : un exercice plus long, ou une année jamais déposée.`;
export function direCloche(c) {
  switch (c.code) {
    case "radiation":
      return `Radiée du registre le ${dateLongue(c.date)}.`;
    case "dissolution":
      return `Dissolution annoncée le ${dateLongue(c.date)}${c.nom ? ` : la société passe tout entière à ${casse(c.nom)}` : ""}.`;
    case "absorption":
      return `Doit être absorbée par ${c.nom ? casse(c.nom) : "une autre société"} : projet de fusion annoncé le ${dateLongue(c.date)}.`;
    case "procedure":
      return `${premiereMaj(c.texte)}, annonce du ${dateLongue(c.date)}.`;
    case "procedure_passee":
      return `Une procédure dans son passé : ${minuscule(c.texte)}, annonce du ${dateLongue(c.date)}.`;
    case "retard":
      return `Aucun compte publié depuis l'exercice ${finExercice(c.cloture)}. Les suivants devraient déjà être parus.`;
    case "rattrapage":
      return `Plusieurs années de comptes déposées d'un coup en ${moisAnnee(c.date)} (${c.annees.join(", ")}).`;
    case "confidentiel":
      return `Les comptes ${finExercice(c.cloture)} ont été déposés, mais gardés confidentiels.`;
    case "ventes":
      return `Le CA baisse de ${pct(c.valeur)} sur l'exercice ${finExercice(c.cloture)}.`;
    case "duree":
      return `${direDuree(c)}${c.apres ? ` La croissance de l'exercice ${finExercice(c.apres)} n'est pas calculée.${c.taux != null ? ` De ${moisAnnee(c.depuis)} à ${moisAnnee(c.apres)}, le CA ${c.taux >= 0 ? "monte" : "baisse"} de ${pct(c.taux)} par an.` : ""}` : " Ses montants ne se comparent pas à ceux d'une année pleine."}`;
    case "divers":
      if (c.lu?.groupe != null) return `D'après ses comptes complets au ${dateLongue(c.lu.cloture)}, ${direDettes(c.lu).join(". ")}.`;
      return `${montant(c.montant)} de dettes sans nom de prêteur, dans la case « divers » du bilan. ${indicesDette(c) || "Groupe, associé ou autre : à demander."}${aCote(c.a_cote)}`;
    case "creances":
      if (c.lu?.prete != null)
        return `Peu de caisse (${montant(c.caisse)}). D'après ses comptes complets au ${dateLongue(c.lu.cloture)}, le groupe et les associés ${c.lu.prete ? `lui doivent ${montant(c.lu.prete)}` : "ne lui doivent rien"}.`;
      return `Peu de caisse (${montant(c.caisse)}), mais ${montant(c.montant)} d'« autres créances », ${part(c.part)} du bilan. Cette case mélange la TVA, les avances et l'argent placé ${c.chef ? `chez ${sansPoint(c.chef)} ou ailleurs dans le groupe` : "chez une société du groupe"}.`;
    case "perimetre":
      return `Le CA passe de ${millions(c.avant)} à ${millions(c.apres)} sur l'exercice ${finExercice(c.cloture)}. ${c.rachats.length ? `${direRachats(c.rachats)}.` : "Fusion, activité apportée ou gros contrat : à vérifier."} Ce n'est pas un rythme de croissance.`;
    case "rachat":
      return `${direRachats(c.rachats)} : une part de la hausse de ${pct(c.valeur)} du CA peut venir de là.`;
    case "facture":
      return `Le facturé ${c.valeur < 0 ? `baisse de ${pct(c.valeur)}` : `monte de ${pct(c.valeur)}`} sur l'exercice ${finExercice(c.cloture)}, le CA de ${pct(c.ca)}. La croissance ralentit peut-être.`;
    case "ebit":
      return `L'EBIT recule : ${millions(c.apres)} sur l'exercice ${finExercice(c.cloture)}, contre ${millions(c.avant)} avant.`;
    case "fonds_propres":
      return `Les fonds propres ne pèsent que ${Math.round(c.valeur)}\u00a0% du bilan.`;
    case "clients":
      return c.avant != null
        ? `Les clients paient en ${jours(c.valeur)}, contre ${jours(c.avant)} l'exercice d'avant.`
        : `Les clients paient en ${jours(c.valeur)}.`;
    case "exceptionnel":
      return c.ebit > 0
        ? `Le résultat net (${millions(c.rn)}) dépasse largement l'EBIT (${millions(c.ebit)}) : un gain exceptionnel ou financier gonfle l'année.`
        : `Le résultat net est positif (${millions(c.rn)}) alors que l'activité perd de l'argent (EBIT ${millions(c.ebit)}) : un gain exceptionnel ou financier fait l'année.`;
    case "perte":
      return `Perte nette de ${millions(Math.abs(c.valeur))} sur l'exercice ${finExercice(c.cloture)}.`;
    case "commissaire":
      return `Nouveau commissaire aux comptes en ${moisAnnee(c.date)}${c.nom ? ` : ${casse(c.nom)}` : ""}.`;
    case "filiale":
      if (c.mere) return `La filiale d'un groupe étranger : au registre mondial, elle a déclaré pour maison mère ${c.mere}.`;
      return c.chef
        ? `Sans doute la filiale d'un groupe : sa présidente, ${c.chef}, n'est pas une société française.`
        : "Sans doute la filiale d'un groupe étranger : son nom finit par « France ».";
    case "presidence":
      return `${casse(c.nom)} est devenue présidente en ${moisAnnee(c.date)}. Les investisseurs entrés avant sont peut-être déjà sortis.`;
  }
  return c.code;
}
export function direVerifie(v) {
  switch (v.code) {
    case "procedure":
      return "Aucune annonce de procédure collective depuis 2010";
    case "retard":
      return `Comptes déposés dans les temps, dernier exercice ${finExercice(v.cloture)}`;
    case "ventes":
      return "CA stable ou en hausse";
    case "ebit":
      return "EBIT stable ou en hausse";
    case "fonds_propres":
      return `Fonds propres : ${Math.round(v.valeur)}\u00a0% du bilan`;
    case "clients":
      return `Les clients paient en ${jours(v.valeur)}`;
    case "commissaire":
      return "Pas de nouveau commissaire aux comptes depuis 18 mois";
  }
  return v.code;
}
// Ce qu'aucune source publique gratuite ne montre : toujours écrit, jamais sous-entendu.
export const INVISIBLE = [
  "Les litiges en cours",
  "Le départ des clients",
  "La dépendance à un gros client, ou au dirigeant",
  "Le pacte d'actionnaires",
  "La dette nette du jour",
  "Les dettes à l'URSSAF, plus publiées depuis juillet 2026",
];
