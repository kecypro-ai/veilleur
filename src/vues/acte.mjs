// Les actes déposés au greffe : en déposer un, relire le tableau en face du PDF, puis valider.
import {
  ACTIONNAIRES,
  appris,
  detention,
  DETENTEURS_MAX,
  CHAMPS,
  CLAUSES,
  corrections,
  DETTES,
  direLigne,
  direOperation,
  estVide,
  exact,
  JOURS_GARDE,
  LIGNES_MAX,
  lus,
  NOM_CLAUSE,
  OPERATIONS_MAX,
  PAGES_MAX,
  PAR_SENS,
  SENS,
  TAILLE_MAX,
} from "../actes.mjs";
import { ajouterJours, dateLongue, de, entier, euros, jourDe, moisAnnee, montant, part, pluriel, variation } from "../outils.mjs";
import { Html, h, SECURITE } from "../web.mjs";
import { direDettes } from "../phrases.mjs";
import { LIVRE } from "../semer.mjs";
import { champJeton, gabarit, icone, ouTrouver, preuve, vide as sans_ } from "./commun.mjs";

const bloc = (titre, corps, { id = "", aide = "" } = {}) =>
  h`<section class="bloc"${id ? new Html(` id="${id}"`) : ""}><header class="bloc-tete"><h2>${titre}</h2>${aide ? h`<p>${aide}</p>` : ""}</header>${corps}</section>`;
const coche = (oui) => (oui ? new Html(" checked") : ""),
  choisi = (oui) => (oui ? new Html(" selected") : "");
const lieu = (a) => `/societe/${a.siren}/acte/${a.id}`;
const deComptes = (a) => a.contenu.genre === "comptes";
const clotureDe = (a) => a.contenu.dettes?.cloture || a.contenu.actionnaires?.cloture,
  livre = (a) => a.valide_par === LIVRE;
const nomActe = (a) =>
  deComptes(a)
    ? clotureDe(a)
      ? `Comptes clos le ${dateLongue(clotureDe(a))}`
      : `Comptes ajoutés le ${dateLongue(a.cree)}`
    : a.depot
      ? `Acte déposé le ${dateLongue(a.depot)}`
      : livre(a) && a.contenu.operations[0]?.date
        ? `Acte du ${dateLongue(a.contenu.operations[0].date)}`
        : a.taille
          ? `Acte ajouté le ${dateLongue(a.cree)}`
          : `Tableau rempli à la main, ${dateLongue(a.cree)}`;
const ETATS = {
  a_lire: () => "à lire",
  lecture: () => "l'IA le lit",
  a_relire: () => "à relire",
  valide: (a) => (livre(a) ? "déjà relevé, livré avec Veilleur" : `validé par ${a.valide_par} le ${dateLongue(a.valide)}`),
};

/* ---------- Tous les actes d'une société ---------- */
export function pageActes(ctx, f) {
  const { s } = f,
    comptes = ctx.url.searchParams.get("genre") === "comptes",
    sans = s.cloche.find((c) => ["divers", "creances"].includes(c.code) && !c.lu),
    bouge = f.evenements.filter((e) => ["capital_hausse", "capital_baisse", "capital_croise"].includes(e.nature)).slice(0, 8);
  const corps = h`<p class="retour"><a href="/societe/${s.siren}#actionnaires">${icone("retour")}${s.nom}</a></p>
    <header class="page-tete"><h1>Actes et comptes ${de(s.nom)}</h1><p>Un procès-verbal dit combien d'actions, à quel prix, et souvent qui les a prises. Des comptes complets disent à qui la société doit de l'argent, et souvent qui la détient. Tout cela n'existe qu'en PDF. Déposez-en un : Veilleur refait les calculs, et c'est vous qui validez.</p></header>
    ${f.actes.length ? bloc("Déjà là", h`<ul class="simple">${f.actes.map((a) => h`<li><a class="acte-lien" href="${lieu(a)}"><strong>${nomActe(a)}</strong></a><span>${ETATS[a.etat](a)}${a.pages ? `, ${pluriel(a.pages, "page")}` : ""}</span></li>`)}</ul>`) : ""}
    ${bloc(
      "Déposer un PDF",
      h`<form class="pile large" method="post" action="/societe/${s.siren}/actes" enctype="multipart/form-data" data-attente="Envoi du PDF">${champJeton(ctx)}
        <div class="champ acte-genre"><label for="genre">Ce que c'est</label><select id="genre" name="genre"><option value="acte">Un acte : procès-verbal, statuts</option><option value="comptes"${comptes ? new Html(" selected") : ""}>Des comptes annuels complets</option></select></div>
        <div class="champ"><label for="pdf">Le PDF</label><input id="pdf" type="file" name="pdf" accept="application/pdf,.pdf" required><p>${TAILLE_MAX / 1e6} Mo au plus. Il se télécharge ${ouTrouver(s)}.</p></div>
        <div class="champ acte-depot"><label for="depot">Date du dépôt au greffe</label><input id="depot" type="date" name="depot" min="1990-01-01" max="${ctx.aujourdhui}"><p>Facultative. Elle aide à retrouver l'annonce légale qui va avec.</p></div>
        <button class="bouton plein">Déposer</button></form>
      <form class="acte-main" method="post" action="/societe/${s.siren}/actes/main">${champJeton(ctx)}<p class="meta">Sans PDF, à la main : <button class="lien-bouton" name="genre" value="acte">un acte</button> ou <button class="lien-bouton" name="genre" value="comptes">des comptes</button></p></form>
      <p class="note-bas">Personne d'autre que votre équipe ne voit ce PDF. Il est effacé dès que vous validez, ou au bout de ${JOURS_GARDE} jours. Veilleur garde les chiffres et la page où ils se lisent.</p>`,
    )}
    ${bloc("Lesquels chercher", sans || bouge.length ? h`<ul class="simple">${detention(f) ? "" : h`<li><strong>Ses derniers comptes complets</strong><span>leur page « Composition du capital social » dit quelles sociétés la détiennent, et pour combien</span></li>`}${sans ? h`<li><strong>Les comptes clos le ${dateLongue(sans.cloture)}</strong><span>leur « état des échéances » dit ${sans.code === "divers" ? `à qui sont dus les ${montant(sans.montant)} de la case « divers »` : `si une partie des ${montant(sans.montant)} d'« autres créances » est prêtée au groupe`}</span></li>` : ""}${bouge.map((e) => h`<li><strong>${dateLongue(e.date)}</strong><span>le capital passe de ${euros(e.detail.avant)} à ${euros(e.detail.apres)}${e.detail.variation != null ? ` (${variation(e.detail.variation, 1)})` : ""}</span>${e.annonce ? preuve(e.annonce) : ""}</li>`)}</ul>${bouge.length ? h`<p class="note-bas">Dates des annonces légales. L'acte, lui, a été déposé quelques jours à deux mois plus tôt.</p>` : ""}` : h`<p class="vide-bloc">Aucun mouvement du capital dans les annonces lues depuis 2010. Les derniers statuts restent utiles : ils disent à quelles conditions les actions se vendent.</p>`)}`;
  return gabarit(ctx, { titre: `Actes et comptes ${de(s.nom)}`, actif: "societes", corps, classe: "p-etroit" });
}

/* ---------- Un acte ---------- */
// Une page du PDF : à côté sur un grand écran, dans un onglet sur un petit.
const VUE = "navpanes=0&view=FitH"; // le lecteur de PDF sans ses vignettes, à la largeur de la page
const page = (a, n) =>
  !n
    ? ""
    : !a.pdf
      ? h`<span class="preuve">p. ${n}</span>`
      : h`<a class="preuve acte-cote" href="${lieu(a)}.pdf?p=${n}#page=${n}&${VUE}" target="pdf-acte">p. ${n}</a><a class="preuve acte-onglet" href="${lieu(a)}.pdf#page=${n}" target="_blank" rel="noopener">p. ${n}${icone("dehors")}<span class="sr">(nouvel onglet)</span></a>`;
// Le PDF s'ouvre à la page qui compte, dès qu'on la connaît.
const ouvreA = (a) => {
  const n = a.contenu.actionnaires?.page || a.contenu.dettes?.page || a.contenu.operations.find((o) => o.page)?.page;
  return n && (!a.pages || n <= a.pages) ? `page=${n}&` : "";
};
const SIGNE = { oui: ["oui", "Juste"], non: ["alerte", "Ne colle pas"], inconnu: ["inconnu", "Pas vérifiable"] };
const calculs = (l) =>
  l.length
    ? h`<ul class="calculs">${l.map((c) => h`<li class="calcul-${c.etat}">${icone(SIGNE[c.etat][0])}<span><span class="sr">${SIGNE[c.etat][1]} : </span>${c.texte} ${c.annonce ? preuve(c.annonce) : ""}</span></li>`)}</ul>`
    : "";
const resultat = (d) =>
  d.prix || d.suite
    ? h`<p class="acte-resultat"><strong>${d.titre}</strong> : ${d.suite}.${d.prix ? h` <strong>${d.prix}.</strong>` : ""}${d.avant ? ` ${d.avant}` : ""}${d.note ? ` ${d.note}` : ""}</p>`
    : "";

const TYPE = { compte: "text", jour: "date", entier: "text", euros: "text", solde: "text", page: "text", texte: "text" },
  ecrit = (c, v) =>
    v == null ? "" : c.sorte === "euros" || c.sorte === "solde" || c.sorte === "entier" || c.sorte === "compte" ? exact(v) : String(v);
function champ(c, i, v, id = `o${i}_${c.cle}`) {
  if (c.sorte === "ouinon")
    return h`<div class="champ"><label for="${id}">${c.nom}</label><select id="${id}" name="${id}"><option value="">Pas écrit</option><option value="oui"${choisi(v === true)}>Oui, actions de préférence</option><option value="non"${choisi(v === false)}>Non, actions ordinaires</option></select></div>`;
  return h`<div class="champ"><label for="${id}">${c.nom}${c.indice ? h` <small>${c.indice}</small>` : ""}</label><input id="${id}" name="${id}" type="${TYPE[c.sorte]}"${c.sorte === "jour" ? "" : new Html(` autocomplete="off" maxlength="60"${c.sorte === "texte" ? "" : ` inputmode="${c.sorte === "euros" || c.sorte === "solde" ? "decimal" : "numeric"}"`}`)} value="${ecrit(c, v)}"></div>`;
}
// D'abord ce qui sert au prix, ensuite ce qui sert à le vérifier.
const PREMIERS = ["date", "actions", "prix", "capital_avant", "capital_apres"],
  EN_TETE = CHAMPS.filter((c) => PREMIERS.includes(c.cle)),
  ENSUITE = CHAMPS.filter((c) => !PREMIERS.includes(c.cle));
const BLANCHE = { sens: "souscription", lignes: [], extrait: null },
  RIEN = { qui: "inconnu", actions: null, page: null };
function operation(a, o, i, n, { calcul, dit }) {
  const lignes = [...o.lignes, RIEN, RIEN].slice(0, LIGNES_MAX),
    qui = PAR_SENS.get(o.sens).qui;
  return h`<fieldset class="operation" id="o${i}"><legend>${n > 1 ? `Opération ${i + 1}` : "L'opération"}</legend>
    <div class="champ acte-sens"><label for="o${i}_sens">Ce qui s'est passé</label><select id="o${i}_sens" name="o${i}_sens">${SENS.map((x) => h`<option value="${x.cle}"${choisi(x.cle === o.sens)}>${x.nom}</option>`)}</select></div>
    ${o.extrait ? h`<div class="champ acte-citation"><div><label for="o${i}_extrait">Ce que dit l'acte</label>${page(a, o.page)}</div><textarea id="o${i}_extrait" name="o${i}_extrait" rows="2" maxlength="300">${o.extrait}</textarea></div>` : ""}
    <div class="champs-acte">${EN_TETE.map((c) => champ(c, i, o[c.cle]))}</div>
    <p class="acte-aide">Et si l'acte le dit, ce qui permet de vérifier :</p>
    <div class="champs-acte">${ENSUITE.map((c) => champ(c, i, o[c.cle]))}</div>
    <div class="defile"><table class="acte-lignes"><caption>${qui || "Qui"}</caption><thead><tr><th scope="col">Société ou fonds, ou « 3 personnes »</th><th scope="col">Actions</th><th scope="col">Page</th></tr></thead><tbody>${lignes.map((l, j) => h`<tr><td><input name="o${i}_l${j}_nom" value="${direLigne(l)}" maxlength="90" autocomplete="off" aria-label="Nom, ligne ${j + 1}"></td><td><input name="o${i}_l${j}_actions" value="${l.actions == null ? "" : exact(l.actions)}" inputmode="numeric" maxlength="20" autocomplete="off" aria-label="Nombre d'actions, ligne ${j + 1}"></td><td><input name="o${i}_l${j}_page" value="${l.page ?? ""}" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="Page, ligne ${j + 1}"></td></tr>`)}</tbody></table></div>
    ${dit || calcul.length ? h`<div class="acte-calculs" id="calculs-${i}">${dit}${calculs(calcul)}</div>` : ""}
    ${n > 1 ? h`<button class="lien-bouton" name="geste" value="retirer-${i}">Retirer cette opération</button>` : ""}</fieldset>`;
}
const clause = (c, i) =>
  h`<tr><td><select name="c${i}_type" aria-label="Clause ${i + 1}">${CLAUSES.map(([cle, nom]) => h`<option value="${cle}"${choisi(c?.type === cle)}>${nom}</option>`)}</select></td><td><textarea name="c${i}_resume" rows="2" maxlength="240" aria-label="Ce qu'elle dit, clause ${i + 1}">${c?.resume || ""}</textarea></td><td><input name="c${i}_page" value="${c?.page ?? ""}" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="Page, clause ${i + 1}"></td></tr>`;

// À qui la société doit : quelques cases, recopiées d'une seule page des comptes.
const bilanDit = (d) => {
  const [un, ...suite] = direDettes(d);
  return un
    ? `${un.charAt(0).toUpperCase()}${un.slice(1)}. ${suite.map((t) => `${t}.`).join(" ")}`.trim()
    : "Ni la ligne du groupe ni celle des emprunts divers n'est remplie.";
};
const dettes = (a, x) => h`<fieldset class="operation" id="dettes"><legend>À qui elle doit</legend>
    <p class="acte-aide">Cherchez la page « État des échéances des créances et des dettes » (imprimé 2057) et recopiez les montants bruts, la première colonne. Une case vide vaut 0. ${page(a, a.contenu.dettes?.page)}</p>
    <div class="champs-acte">${DETTES.map((c) => champ(c, 0, a.contenu.dettes?.[c.cle], `d_${c.cle}`))}</div>
    ${a.contenu.dettes ? h`<div class="acte-calculs"><p class="acte-resultat">${bilanDit(a.contenu.dettes)}</p>${calculs(x.dettes)}</div>` : ""}</fieldset>`;
// Qui la détient : cinq cases, puis les sociétés nommées. Des personnes, seulement leur nombre.
const VIERGE = {},
  actionnaires = (a, x) => {
    const c = a.contenu.actionnaires,
      L = [...(c?.lignes || []), VIERGE, VIERGE, ...(c?.lignes.length ? [] : [VIERGE])].slice(0, DETENTEURS_MAX);
    return h`<fieldset class="operation" id="actionnaires"><legend>Qui la détient</legend>
    <p class="acte-aide">Cherchez la page « Composition du capital social » (imprimé 2059-F). Les cases P1 à P6 sont en haut, les sociétés en dessous. Ne recopiez aucun nom de personne : leur nombre et leur total suffisent. ${page(a, c?.page)}</p>
    <div class="champs-acte">${ACTIONNAIRES.map((k) => champ(k, 0, c?.[k.cle], `a_${k.cle}`))}</div>
    <div class="defile"><table class="acte-lignes acte-detient"><caption>Les sociétés nommées</caption><thead><tr><th scope="col">Société ou fonds</th><th scope="col">SIREN</th><th scope="col">Actions</th><th scope="col">Part, %</th></tr></thead><tbody>${L.map((l, j) => h`<tr><td><input name="a_l${j}_nom" value="${l.nom || ""}" maxlength="90" autocomplete="off" aria-label="Société, ligne ${j + 1}"></td><td><input name="a_l${j}_siren" value="${l.siren || ""}" inputmode="numeric" maxlength="14" autocomplete="off" aria-label="SIREN, ligne ${j + 1}"></td><td><input name="a_l${j}_actions" value="${l.actions == null ? "" : exact(l.actions)}" inputmode="numeric" maxlength="20" autocomplete="off" aria-label="Actions, ligne ${j + 1}"></td><td><input name="a_l${j}_part" value="${l.part == null ? "" : String(l.part).replace(".", ",")}" inputmode="decimal" maxlength="8" autocomplete="off" aria-label="Part, ligne ${j + 1}"></td></tr>`)}</tbody></table></div>
    ${c ? h`<div class="acte-calculs">${calculs(x.actionnaires)}</div>` : ""}</fieldset>`;
  };
function tableau(ctx, f, a, x) {
  const { contenu } = a,
    O = contenu.operations.length ? contenu.operations : deComptes(a) ? [] : [BLANCHE],
    dits = contenu.operations.length ? appris(a, f) : [],
    vide = estVide(contenu),
    c = corrections(a);
  const compte = [
    x.justes && pluriel(x.justes, "calcul juste", "calculs justes"),
    x.faux && pluriel(x.faux, "qui ne colle pas", "qui ne collent pas"),
  ]
    .filter(Boolean)
    .join(", ");
  return h`<form class="acte-tableau" method="post" action="${lieu(a)}">${champJeton(ctx)}<button class="sr" name="geste" value="enregistrer" tabindex="-1" aria-hidden="true">Enregistrer</button><input type="hidden" name="siren" value="${contenu.siren || ""}"><input type="hidden" name="marque" value="${x.marque}">
    ${deComptes(a) ? h`<input type="hidden" name="depot" value="${a.depot || ""}">${actionnaires(a, x)}${dettes(a, x)}` : h`<div class="champ acte-depot"><label for="depot">Date du dépôt au greffe</label><input id="depot" type="date" name="depot" min="1990-01-01" max="${ctx.aujourdhui}" value="${a.depot || ""}"></div>`}
    ${O.map((o, i) => operation(a, o, i, O.length, { calcul: vide ? [] : x.operations[i] || [], dit: dits[i] && !vide ? resultat(direOperation(dits[i])) : "" }))}
    ${
      deComptes(a)
        ? ""
        : h`${O.length < OPERATIONS_MAX ? h`<button class="bouton petit" name="geste" value="operation">${icone("plus")}Une autre opération</button>` : ""}
    <details class="replie acte-clauses"${contenu.clauses.length ? new Html(" open") : ""}><summary><span>Clauses à retenir</span>${contenu.clauses.length ? h`<span class="nombre">${contenu.clauses.length}</span>` : ""}${icone("chevron")}</summary><div class="replie-corps"><p>Agrément, préemption, sortie forcée, partage du prix : ce qui change ce que vaut une action.</p><div class="defile"><table class="acte-lignes acte-clause"><thead><tr><th scope="col">Clause</th><th scope="col">Ce qu'elle dit</th><th scope="col">Page</th></tr></thead><tbody>${[...contenu.clauses, null].map(clause)}</tbody></table></div></div></details>`
    }
    ${vide ? h`<p class="meta acte-genre-faux">${deComptes(a) ? "Ce ne sont pas des comptes ?" : "Ce n'est pas un acte ?"} <button class="lien-bouton" name="geste" value="genre">${deComptes(a) ? "C'est un acte" : "Ce sont des comptes annuels"}</button></p>` : ""}
    ${!vide && x.ensemble.length ? h`<section class="acte-ensemble" id="ensemble"><h2>Comparé à ce que Veilleur sait déjà</h2>${calculs(x.ensemble)}</section>` : ""}
    <div class="enregistrer"><div>${vide ? h`<p>Rien n'est obligatoire. Plus il y a de chiffres, plus Veilleur peut en vérifier.</p>` : h`<p><strong>${compte || "Aucun calcul possible pour l'instant"}.</strong>${c?.changees ? ` ${pluriel(c.changees, "valeur lue par l'IA corrigée", "valeurs lues par l'IA corrigées")} sur ${c.lues}.` : ""}</p>`}
      ${x.faux && !vide ? h`<label class="case"><input type="checkbox" name="accepte" value="1"${coche(false)}><span>J'ai relu ${deComptes(a) ? "les comptes" : "l'acte"} : ${x.faux > 1 ? "ces écarts sont normaux" : "cet écart est normal"}</span></label>` : ""}</div>
      <div class="cote-a-cote"><button class="bouton" name="geste" value="enregistrer">Enregistrer et recalculer</button><button class="bouton plein" name="geste" value="valider">Valider</button></div></div></form>`;
}

// L'IA : ce qu'elle fait, où part le document, ce qu'il en reste.
const EMPECHE = {
  protege: "Ce PDF est protégé par un mot de passe : l'IA ne peut pas l'ouvrir. Remplissez le tableau à la main.",
  long: `Ce PDF fait plus de ${PAGES_MAX} pages : l'IA ne le lira pas en entier. Gardez les pages utiles, ou remplissez le tableau à la main.`,
};
const dollars = (n) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
function panneauIA(ctx, a, ia) {
  if (!a.pdf) return "";
  if (!ia.branchee)
    return h`<section class="acte-ia"><h2>La lecture par l'IA est éteinte</h2><p>Le tableau se remplit à la main, les calculs marchent pareil.${ctx.u.editeur ? h` Pour l'allumer sur votre ordinateur, installez Claude Code et connectez-vous avec <code>claude auth login</code>. Pour une équipe, écrivez une clé Anthropic dans le fichier <code>.env</code>, à la ligne <code>VEILLEUR_LECTEUR_CLE=</code>.` : ""}</p></section>`;
  if (EMPECHE[ia.empeche]) return h`<section class="acte-ia"><h2>L'IA ne lira pas ce document</h2><p>${EMPECHE[ia.empeche]}</p></section>`;
  const deja = !estVide(a.contenu);
  return h`<section class="acte-ia"><h2>${a.lu ? "Relire avec l'IA" : "Faire lire par l'IA"}</h2><p>${a.lu ? "Si le tableau est loin du compte, l'IA reprend le PDF depuis le début et remplace tout." : "Elle recopie les chiffres écrits dans le PDF, avec la page de chacun. Elle ne calcule rien et ne conclut rien. Essayée sur trois vrais documents, elle n'a pas fait d'erreur de chiffre. Relisez quand même chaque ligne."}</p>
    <p class="meta">${ia.branchee === "ici" ? "C'est le Claude connecté sur cet ordinateur qui lit, avec votre abonnement : rien à payer en plus. Le PDF part chez Anthropic, avec les réglages de confidentialité de votre compte." : "Le PDF part chez Anthropic, qui fournit l'IA. Il y est gardé 30 jours et ne sert pas à l'entraîner."} ${ia.reste ? `Il vous reste ${pluriel(ia.reste, "lecture")} ce mois-ci.` : "Les lectures du mois sont toutes faites, le compte repart le 1er."}${ia.branchee === "cle" && ctx.u.editeur && a.pages ? ` Coût estimé : ${dollars(ia.cout[0])} à ${dollars(ia.cout[1])}.` : ""}</p>
    ${ia.reste ? h`<form method="post" action="${lieu(a)}/lire"${deja ? new Html(' data-confirmer="Le tableau actuel sera remplacé."') : ""}>${champJeton(ctx)}<button class="bouton${deja ? "" : " plein"}">${deja ? "Relire et remplacer le tableau" : "Lire ce document"}</button></form>` : ""}</section>`;
}

function lu(ctx, f, a, x) {
  return h`${appris(a, f).map((o, i) => {
    const d = direOperation(o);
    return bloc(
      d.titre,
      h`<p class="acte-resultat">${d.suite.charAt(0).toUpperCase() + d.suite.slice(1)}.${d.prix ? h` <strong>${d.prix}.</strong>` : ""}${d.avant ? ` ${d.avant}` : ""}</p>${d.qui ? h`<p>${d.qui}</p>` : ""}${d.note ? h`<p class="meta">${d.note}</p>` : ""}${o.extrait ? h`<blockquote class="extrait-acte"><p>« ${o.extrait} »</p>${page(a, o.page)}</blockquote>` : o.page ? h`<p>${page(a, o.page)}</p>` : ""}${calculs(x.operations[i])}`,
    );
  })}
    ${a.contenu.actionnaires ? bloc("Qui la détient", h`${listeDetenteurs(detention({ actes: [a], evenements: f.evenements }))}<p>${page(a, a.contenu.actionnaires.page)}</p>${calculs(x.actionnaires)}`) : ""}
    ${a.contenu.dettes ? bloc("À qui elle doit", h`<p class="acte-resultat">${bilanDit(a.contenu.dettes)} ${page(a, a.contenu.dettes.page)}</p>${calculs(x.dettes)}`) : ""}
    ${a.contenu.clauses.length ? bloc("Clauses à retenir", h`<ul class="simple">${a.contenu.clauses.map((c) => h`<li><strong>${NOM_CLAUSE.get(c.type)}</strong><span>${c.resume}</span>${page(a, c.page)}</li>`)}</ul>`) : ""}
    ${x.ensemble.length ? bloc("Comparé à ce que Veilleur sait déjà", calculs(x.ensemble)) : ""}
    <div class="cote-a-cote acte-fin"><form method="post" action="${lieu(a)}">${champJeton(ctx)}<button class="bouton petit" name="geste" value="rouvrir">Corriger le tableau</button></form>${effacer(ctx, a)}</div>`;
}
const effacer = (ctx, a) =>
  h`<form method="post" action="${lieu(a)}/effacer" data-confirmer="${a.pdf ? "Le PDF et le tableau seront effacés." : "Le tableau sera effacé."}">${champJeton(ctx)}<button class="lien-bouton">Effacer ${deComptes(a) ? "ces comptes" : "cet acte"}</button></form>`;

export function pageActe(ctx, f, a, { calculs: x, ia, mal = [] }) {
  const { s } = f,
    c = corrections(a),
    valide = a.etat === "valide";
  const etat =
    valide && livre(a)
      ? h`Relevé dans le document officiel le ${dateLongue(a.valide)}, et livré avec Veilleur. Le PDF n'est pas gardé : il se retrouve ${ouTrouver(s)}.`
      : valide
        ? h`Validé par ${a.valide_par} le ${dateLongue(a.valide)}.${a.taille ? " Le PDF a été effacé." : ""}${a.accepte ? " Un calcul ne collait pas : la personne qui a validé a jugé l'écart normal." : ""}${c?.changees ? ` ${pluriel(c.changees, "valeur lue par l'IA a été corrigée", "valeurs lues par l'IA ont été corrigées")} à la main.` : ""}`
        : a.pdf
          ? h`${a.pages ? `${pluriel(a.pages, "page")}. ` : ""}Déposé par ${a.par}. Effacé quand vous validez, sinon le ${dateLongue(ajouterJours(jourDe(a.pdf_depuis), JOURS_GARDE))}. <a class="acte-onglet" href="${lieu(a)}.pdf" target="_blank" rel="noopener">Ouvrir le PDF</a>`
          : a.taille
            ? h`Le PDF a été effacé. Le tableau, lui, reste. Pour les revoir côte à côte, <a href="/societe/${s.siren}/actes">déposez-le de nouveau</a>.`
            : deComptes(a)
              ? "Vous avez les comptes sous les yeux : recopiez cette page, Veilleur la compare au bilan public."
              : "Vous avez l'acte sous les yeux : recopiez ce qu'il dit, Veilleur refait les calculs.";
  const lecture = a.etat === "lecture";
  const corps = h`<p class="retour"><a href="/societe/${s.siren}/actes">${icone("retour")}Actes et comptes ${de(s.nom)}</a></p>
    <header class="page-tete"><h1>${s.nom}</h1><p class="acte-quoi">${nomActe(a)}</p><p>${etat}</p></header>
    <div class="${a.pdf ? "acte-deux" : "acte-seul"}">${a.pdf ? h`<div class="acte-pdf"><iframe name="pdf-acte" src="${lieu(a)}.pdf#${ouvreA(a)}${VUE}" title="Le PDF" loading="lazy"></iframe></div>` : ""}
      <div class="acte-corps" id="acte-corps" data-vivante>
        ${lecture ? h`<section class="acte-ia" data-encours aria-live="polite"><h2 class="lit"><i aria-hidden="true"></i>L'IA lit le document</h2><p>La page se met à jour toute seule. Vous pouvez la fermer et revenir plus tard.</p></section>${new Html('<noscript><meta http-equiv="refresh" content="8"></noscript>')}` : ""}
        ${a.erreur && !lecture ? h`<div class="annonce annonce-non" role="alert">${icone("alerte")}<p>${a.erreur}</p></div>` : ""}
        ${mal.length ? h`<div class="annonce annonce-non" role="alert">${icone("alerte")}<p>Pas compris, donc pas gardé : ${mal.join(", ")}. Le reste est enregistré.</p></div>` : ""}
        ${
          lecture
            ? ""
            : valide
              ? lu(ctx, f, a, x)
              : h`${estVide(a.contenu) || !a.pdf ? panneauIA(ctx, a, ia) : ""}
          ${a.lu && !estVide(a.contenu) ? h`<p class="acte-lu" role="status">${a.lu.operations.length || deComptes(a) ? "L'IA a rempli ce tableau" : "L'IA n'a trouvé aucune opération sur le capital, seulement des clauses"}${ctx.u.editeur && a.cout ? `, pour ${dollars(a.cout)}` : ""}. Relisez ${a.lu.operations.length || deComptes(a) ? "chaque chiffre" : "chaque ligne"} en face du PDF : tant que vous n'avez pas validé, rien n'apparaît sur la fiche.</p>` : ""}
          ${tableau(ctx, f, a, x)}
          ${estVide(a.contenu) || !a.pdf ? "" : panneauIA(ctx, a, ia)}
          <div class="acte-fin">${effacer(ctx, a)}</div>`
        }
      </div></div>`;
  const r = gabarit(ctx, { titre: `${nomActe(a)}, ${s.nom}`, actif: "societes", corps, classe: `p-acte${a.pdf ? "" : " p-moyen"}` });
  if (a.pdf) r.entetes["Content-Security-Policy"] = `${SECURITE["Content-Security-Policy"]}; frame-src 'self'`; // le PDF s'affiche à côté du tableau
  return r;
}

/* ---------- Ce que la fiche en montre ---------- */
const listeDetenteurs = (d) =>
  d
    ? h`<table class="tableau detient"><thead><tr><th scope="col">Actionnaire</th><th scope="col" class="num">Actions</th><th scope="col" class="num">Part</th></tr></thead><tbody>${d.lignes.map((l) => h`<tr><th scope="row">${l.nom}</th><td class="num">${l.actions ? entier(l.actions) : sans_("–")}</td><td class="num">${l.part != null ? part(l.part, 1) : sans_("–")}</td></tr>`)}</tbody></table>`
    : "";
export function detenteurs(f) {
  const d = detention(f);
  if (!d) return "";
  const e = d.depuis[0];
  return h`<div class="acte-fiche"><h3>Lu dans ses comptes au ${dateLongue(d.cloture)}</h3>${listeDetenteurs(d)}<p class="note-bas">${d.total ? `${entier(d.total)} actions en tout. ` : ""}${e ? `Le capital a bougé depuis, la dernière fois en ${moisAnnee(e.date)} : ces parts ont changé. ` : ""}Les personnes ne sont jamais nommées. <a class="preuve" href="${lieu(d.de)}">Ses comptes${d.page ? `, p. ${d.page}` : ""}</a></p></div>`;
}
const MONTREES = 6;
export function lusDansUnActe(f) {
  const l = lus(f);
  if (!l.length) return "";
  return h`<div class="acte-fiche"><h3>Lu dans les actes</h3><ul class="simple entrees">${[...l]
    .sort((x, y) => (y.jour || "").localeCompare(x.jour || "") || !!y.valeur - !!x.valeur)
    .slice(0, MONTREES)
    .map((o) => {
      const d = direOperation(o);
      return h`<li><strong>${d.titre}</strong><span>${d.suite}</span>${d.prix || d.qui || d.note ? h`<p>${d.prix ? h`<b>${d.prix}.</b> ` : ""}${[d.avant, d.qui, d.note].filter(Boolean).join(" ")}</p>` : ""}<a class="preuve" href="${lieu(o.de)}">${o.de.depot ? `acte du ${dateLongue(o.de.depot)}` : "l'acte"}${o.page ? `, p. ${o.page}` : ""}</a></li>`;
    })}</ul>${l.length > MONTREES ? h`<p class="note-bas"><a href="/societe/${f.s.siren}/actes">Voir les ${l.length} opérations lues</a></p>` : ""}</div>`;
}
