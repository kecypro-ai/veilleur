// La fiche d'une société : pourquoi la regarder, ce qui cloche, et ce qu'on ne peut pas savoir d'ici.
import { depotPlusRecent, serieDe } from "../appel.mjs";
import { direCloche, direDuree, direEntree, direEvenement, direGroupe, direVerifie, finExercice, INVISIBLE } from "../phrases.mjs";
import { branche, effectif, forme } from "../metiers.mjs";
import { MOTIF, NOM_ETAPE, NOM_PROVENANCE } from "../suivi.mjs";
import { lienRegistre } from "../sources/registre.mjs";
import { lienSociete } from "../sources/bodacc.mjs";
import { cleSociete, estInvestisseur, HAUSSE_MAX, siegesOuverts } from "../calculs.mjs";
import {
  casse,
  dateCourte,
  dateLongue,
  de as deNom,
  ecartJours,
  entier,
  jourDe,
  millions,
  moisAnnee,
  montant,
  part,
  sirenEcrit,
  variation,
} from "../outils.mjs";
import { Html, h } from "../web.mjs";
import {
  champJeton,
  ouTrouver,
  pageInpi,
  pagePappers,
  chiffres,
  direCompte,
  enTete,
  fait,
  lienCompte,
  fonction,
  gabarit,
  icone,
  listeCriteres,
  manque,
  metierNom,
  preuve,
  vide,
} from "./commun.mjs";
import { blocBilan, blocMarches, groupeDeclare, identiteSociale } from "./bilan.mjs";
import { lus } from "../actes.mjs";
import { detteDiverse } from "../liasse.mjs";
import { detenteurs, lusDansUnActe } from "./acte.mjs";
import { direRaison } from "./lundi.mjs";
import { actions, modelesSuivi, phraseRetour } from "./suivi.mjs";
import * as dessin from "./graphiques.mjs";

const bloc = (titre, corps, { id = "", aide = "" } = {}) =>
  h`<section class="bloc"${id ? new Html(` id="${id}"`) : ""}><header class="bloc-tete"><h2>${titre}</h2>${aide ? h`<p>${aide}</p>` : ""}</header>${corps}</section>`;

const margeEbe = (e) => (e.ebe != null && e.ca > 0 && Math.abs(e.ebe) <= e.ca ? e.ebe / e.ca : null);
const LIGNES = [
  ["CA", (e) => millions(e.ca), (e) => e.ca],
  ["Croissance", (e) => (e.croissance == null ? "n.s." : variation(e.croissance)), (e) => e.croissance ?? e.saut ?? e.heurt],
  ["EBE", (e) => millions(e.ebe), (e) => e.ebe],
  ["Marge d'EBE", (e) => part(margeEbe(e)), margeEbe],
  ["EBIT", (e) => millions(e.ebit), (e) => e.ebit],
  ["Marge d'EBIT", (e) => part(e.marge), (e) => e.marge],
  ["Résultat net", (e) => millions(e.rn), (e) => e.rn],
  ["Fonds propres dans le bilan", (e) => part(e.autonomie / 100), (e) => (e.simplifie ? null : e.autonomie)],
  ["Délai de paiement des clients", (e) => `${Math.round(e.clients_jours)} j`, (e) => e.clients_jours],
];
const annees = (l) => l.map((e) => e.cloture.slice(0, 4)).join(", "),
  s_ = (l) => (l.length > 1 ? "s" : "");
// Ce que Veilleur a corrigé ou tu dans les comptes : toujours écrit sous le tableau.
export function notesComptes(S, exercices = [], s = {}) {
  const de = (ok) => S.filter(ok),
    durees = de((e) => e.mois),
    longs = durees.filter((e) => e.mois > 12),
    heurts = de((e) => e.heurt),
    rythme = heurts.findLast((e) => e.rythme),
    sauts = de((e) => e.saut),
    corriges = de((e) => e.corrige),
    illisibles = de((e) => e.illisible),
    ebe = de((e) => e.ebe_illisible),
    groupe = de((e) => e.consolide),
    ajoutes = de((e) => e.du_bilan),
    dessous = de((e) => e.ebe != null && e.ebit > 0 && e.ca > 0 && e.ebe < e.ebit - 0.02 * e.ca);
  const ancien = groupe.length
    ? null
    : exercices
        .filter((e) => e.bilan === "K")
        .map((e) => e.cloture)
        .sort()
        .at(-1);
  return [
    groupe.length
      ? "Comptes consolidés du groupe. Leur EBE est calculé par le fichier public : à vérifier avant de s'en servir."
      : `Comptes de la société seule, sans ses filiales.${ancien ? ` Ses derniers comptes de groupe publics sont ceux de ${finExercice(ancien)}${s.groupe_le === ancien ? ` : ${direGroupe(s)}` : ""}.` : ""}`,
    de((e) => e.masque).length ? "Un tiret veut dire que la société n'a pas rendu le chiffre public." : "",
    sauts.length
      ? `n.s., non significatif : le CA de ${annees(sauts)} fait plus de quatre fois celui d'avant. Une fusion, une activité apportée ou un gros contrat l'explique sans doute.`
      : "",
    durees.length
      ? `${[...durees.filter((e) => e.mois < 12).map(direDuree), longs.length ? `« ${longs.at(-1).mois} mois ? » compte depuis la clôture d'avant : un exercice plus long, ou une année jamais déposée.` : ""].filter(Boolean).join(" ")}${heurts.length ? " D'où n.s., non significatif : la croissance ne se calcule qu'entre deux années pleines." : ""}${rythme ? ` De ${moisAnnee(rythme.rythme.depuis)} à ${moisAnnee(rythme.cloture)}, le CA ${rythme.rythme.taux >= 0 ? "monte" : "baisse"} de ${part(Math.abs(rythme.rythme.taux))} par an.` : ""}`
      : "",
    corriges.length
      ? `Exercice${s_(corriges)} ${annees(corriges)} déposé${s_(corriges)} en milliers d'euros : Veilleur ${corriges.length > 1 ? "les a remis" : "l'a remis"} en euros.`
      : "",
    ajoutes.length
      ? `Exercice${s_(ajoutes)} ${annees(ajoutes)} absent${s_(ajoutes)} du fichier des chiffres clés : repris du bilan détaillé.`
      : "",
    illisibles.length
      ? `Exercice${s_(illisibles)} ${annees(illisibles)} : le montant du fichier public est impossible (${millions(illisibles[0].illisible)}), Veilleur ne s'en sert pas.`
      : "",
    ebe.length ? `EBE de ${annees(ebe)} : le chiffre du fichier public ne colle pas avec l'EBIT, Veilleur ne le montre pas.` : "",
    // redevances reçues, refacturations, reprises : elles comptent dans l'EBIT, jamais dans l'EBE
    dessous.length
      ? `EBE plus bas que l'EBIT en ${annees(dessous)} : des produits comme les redevances ou les refacturations n'entrent pas dans l'EBE.`
      : "",
    "EBE : proche de l'EBITDA avant retraitements. Source : INPI et BCE.",
  ]
    .filter(Boolean)
    .join(" ");
}
function blocComptes(f, serie) {
  const S = serie.slice(-6);
  // des comptes plus récents que le fichier public : le dire, et montrer où les lire
  const depot = depotPlusRecent(f, serie),
    mesure = S.filter((e) => e.ebe != null).length >= 2 ? ["ebe", "EBE"] : ["ebit", "EBIT"];
  const recent = depot
    ? h`<p class="recent">${icone("horloge")}<span>Les comptes ${finExercice(depot.detail.cloture)} ont été déposés, annonce du ${dateLongue(depot.date)}${depot.detail.confidentiel ? ", mais gardés confidentiels" : h`. Ils ne sont pas encore dans le fichier public. Le PDF se cherche ${ouTrouver(f.s)}`}. ${preuve(depot.annonce)}</span></p>`
    : "";
  if (!S.length)
    return bloc(
      "Comptes déposés",
      h`${recent}<p class="vide-bloc">Aucun compte lisible. La société les garde confidentiels, ou ne les dépose pas. Une société de gestion agréée peut demander les comptes confidentiels au greffe.</p>`,
    );
  return bloc(
    "Comptes déposés",
    h`${recent}<div class="mesures">${dessin.comptes(serie, "ca", "CA")}${dessin.comptes(serie, mesure[0], mesure[1], true)}</div>
    <div class="defile" tabindex="0" role="region" aria-label="Comptes déposés, exercice par exercice"><table class="tableau comptes"><thead><tr><th scope="col">Exercice</th>${S.map((e) => h`<th scope="col">${enTete(e)}</th>`)}</tr></thead>
    <tbody>${LIGNES.filter(([, , v]) => S.some((e) => v(e) != null)).map(([nom, dire, v]) => h`<tr><th scope="row">${nom}</th>${S.map((e) => h`<td>${v(e) != null ? dire(e) : vide("–")}</td>`)}</tr>`)}</tbody></table></div>
    <p class="note-bas">${notesComptes(S, f.comptes.exercices, f.s)}</p>`,
  );
}

const fonds = (o) =>
  o.agrement
    ? `, société de gestion agréée par l'AMF${o.agree_depuis ? ` depuis ${o.agree_depuis.slice(0, 4)}` : ""}`
    : estInvestisseur(o)
      ? ", sans doute un investisseur"
      : "";
const entree = (e) => {
  const d = direEntree(e);
  return h`<li><strong>${d.titre}</strong><span>${d.suite}</span>${d.prix || d.calcul ? h`<p>${d.prix ? h`<b>${d.prix}.</b> ` : ""}${d.calcul}</p>` : ""}${preuve(e.annonce)}</li>`;
};
function blocCapital(f, aujourdhui) {
  // une hausse racontée par un acte validé n'est plus une supposition
  const racontees = new Set(
    lus(f)
      .map((o) => o.hausse?.annonce)
      .filter(Boolean),
  );
  const g = dessin.capital(f.evenements, aujourdhui),
    entrees = f.s.entrees.filter((e) => e.variation <= HAUSSE_MAX && !racontees.has(e.annonce));
  const enPlace = f.organes.filter((o) => !o.parti && o.role !== "commissaire"),
    ouverts = siegesOuverts(f.evenements, f.organes);
  return h`${bloc("Mouvements du capital", g || h`<p class="vide-bloc">Le capital n'a pas bougé dans les annonces lues depuis 2010.</p>`, { aide: g ? "Chaque barre est une annonce légale. Un clic dans la chronologie ouvre le texte officiel." : "" })}
    ${bloc(
      "Qui est au capital",
      h`${detenteurs(f)}${lusDansUnActe(f)}<div class="deux"><div><h3>Écrit dans le registre</h3>${enPlace.length ? h`<ul class="simple">${enPlace.map((o) => h`<li><strong>${o.nom}</strong><span>${fonction(o)}${fonds(o)}</span>${o.role === "president" && f.tete[0]?.chef === o.siren_organe ? h`<p>${direEvenement(f.tete[0]).titre}, le ${dateLongue(f.tete[0].date)} : c'est son capital à elle, pas celui ${deNom(f.s.nom)}. ${preuve(f.tete[0].annonce)}</p>` : ""}${o.siren_organe ? h`<a href="/societe/${o.siren_organe}?ajouter=1&amp;depuis=${f.s.siren}" rel="nofollow">Regarder</a>` : ""}</li>`)}</ul>` : h`<p class="vide-bloc">Le registre ne cite aucune société parmi les dirigeants. Les personnes ne sont jamais affichées.</p>`}
        ${ouverts.length ? h`<h3>Lu dans les annonces</h3><ul class="simple">${ouverts.slice(0, 5).map((e) => h`<li><strong>${casse(e.detail.nom)}</strong><span>entrée au conseil en ${moisAnnee(e.date)}${estInvestisseur(e.detail) ? ", sans doute un investisseur" : ""}</span>${preuve(e.annonce)}</li>`)}</ul><p class="meta">Aucune sortie publiée depuis, mais le registre ne ${ouverts.length > 1 ? "les" : "la"} cite pas aujourd'hui.</p>` : ""}</div>
      <div><h3>Supposé d'après le capital</h3>${entrees.length ? h`<ul class="simple entrees">${entrees.map(entree)}</ul>` : h`<p class="vide-bloc">${racontees.size ? "Rien d'autre que ce que disent les actes." : "Aucune hausse de capital qui ressemble à l'entrée d'un investisseur."}</p>`}</div>${groupeDeclare(f)}</div>
      <p class="note-bas">${entrees.some((e) => e.prix) ? "Prix : l'argent entré au bilan, divisé par la part des actions créées. Quand le vrai prix est connu, ce calcul tombe de 3 à 17 % en dessous, d'où « au moins ». Des actions rachetées à un actionnaire ne passent pas par la société, elles ne se voient pas ici. " : ""}En France, aucun registre public ne donne les actionnaires d'une SAS. Ses comptes complets, en PDF, contiennent souvent la liste. Les procès-verbaux disent parfois qui a souscrit, et à quel prix.</p>
      <a class="bouton petit acte-ouvrir" href="/societe/${f.s.siren}/actes">${f.actes.length ? h`Actes et comptes <span class="nombre">${f.actes.length}</span>` : "Lire un acte ou des comptes"}</a>`,
      { id: "actionnaires" },
    )}`;
}

const CONTROLES = [
  ["proces", "Procès : combien, et sur quoi"],
  ["actes", "Statuts et procès-verbaux : qui détient, qui a vendu"],
  ["sanctions", "Sanctions publiques (DGCCRF, CNIL, AMF, ACPR)"],
  ["presse", "Chiffres donnés à la presse, comparés aux comptes"],
  ["avis", "Avis des clients et des salariés"],
];
const ETAT_CONTROLE = [
  ["", "À faire"],
  ["rien", "Rien trouvé"],
  ["probleme", "Un point à creuser"],
];
function blocCloche(ctx, f) {
  const { s } = f;
  return h`${bloc("Ce qui cloche", s.cloche.length ? h`<ul class="cloches">${s.cloche.map((c) => h`<li class="cloche cloche-${c.gravite}">${icone(c.gravite > 1 ? "alerte" : "inconnu")}<span>${direCloche(c)}</span></li>`)}</ul>` : h`<p class="vide-bloc">Rien trouvé dans les sources publiques au ${dateLongue(s.calcule)}. Ça ne veut pas dire que tout va bien.</p>`)}
    <div class="deux serre">${s.verifie.length ? h`<div><h3>Vérifié, rien trouvé</h3><ul class="verifies">${s.verifie.map((v) => h`<li>${icone("oui")}<span>${direVerifie(v)}</span></li>`)}</ul></div>` : ""}<div><h3>Invisible d'ici</h3><ul class="invisibles">${INVISIBLE.map((t) => h`<li>${icone("inconnu")}<span>${t}</span></li>`)}</ul></div></div>
    ${
      ctx.u.visiteur
        ? ""
        : bloc(
            "À vérifier à la main",
            h`<form class="controles" method="post" action="/societe/${s.siren}/controles">${champJeton(ctx)}
      ${CONTROLES.map(([cle, nom]) => {
        const x = f.controles.get(cle);
        return h`<div class="controle"><label for="c-${cle}">${nom}</label><select id="c-${cle}" name="etat_${cle}">${ETAT_CONTROLE.map(([v, t]) => h`<option value="${v}"${(x?.etat || "") === v ? new Html(" selected") : ""}>${t}</option>`)}</select><input name="note_${cle}" value="${x?.note || ""}" maxlength="300" placeholder="Ce que vous avez vu" aria-label="Note : ${nom}">${x ? h`<span class="meta">${x.par}, ${dateLongue(x.le)}</span>` : ""}</div>`;
      })}
      <button class="bouton petit">Enregistrer</button></form>`,
            { aide: "Aucune source gratuite ne permet de le faire automatiquement. Le résultat reste dans votre espace.", id: "verifier" },
          )
    }`;
}

function blocDossier(d) {
  const c = d.contenu,
    L = (titre, l, ic) =>
      l?.length
        ? h`<div><h3>${titre}</h3><ul class="${ic ? "verifies" : "puces"}">${l.map((t) => h`<li>${ic ? icone(ic) : ""}<span>${t}</span></li>`)}</ul></div>`
        : "";
  return h`<section class="dossier" aria-labelledby="t-dossier"><header><h2 id="t-dossier">${c.verdict}</h2><p>${c.resume}</p></header>
    <div class="deux">${L("Pourquoi maintenant", c.pourquoi)}${L("Ce qui cloche", c.cloche)}</div>
    ${c.detient?.length ? h`<div><h3>Qui détient quoi</h3><table class="tableau"><thead><tr><th scope="col">Actionnaire</th><th scope="col">Depuis</th><th scope="col">Part estimée</th></tr></thead><tbody>${c.detient.map((x) => h`<tr><th scope="row">${x.qui}</th><td>${x.depuis || ""}</td><td>${x.part || ""}</td></tr>`)}</tbody></table>${c.detient_note ? h`<p class="note-bas">${c.detient_note}</p>` : ""}</div>` : ""}
    <div class="deux">${L("Vérifié", c.verifie, "oui")}${L("Il reste à lire", c.reste)}</div>
    <footer>${c.sources?.length ? h`<p>Sources : ${c.sources.map((x, i) => h`${i ? ", " : ""}${/^https:\/\//.test(x.url || "") ? h`<a href="${x.url}" target="_blank" rel="noopener noreferrer">${x.titre}</a>` : x.titre}`)}.</p>` : ""}<p class="meta">Lu à la main le ${dateLongue(d.ecrit)}. Ce dossier n'est livré qu'à votre espace.</p></footer></section>`;
}

const MESURES = { installations: "installations actives", avis: "avis", telechargements: "téléchargements", note: "note sur 100" };
function blocCompteur(ctx, f) {
  if (!f.s.extension && !ctx.u.editeur) return "";
  const par = new Map();
  for (const c of f.compteurs) par.set(c.mesure, [...(par.get(c.mesure) || []), c]);
  const debut = f.compteurs[0]?.jour;
  return h`<section class="cote"><h2>Compteur public</h2>${f.s.extension ? h`<p class="meta">Extension WordPress « ${f.s.extension} »${debut ? `, relevée depuis le ${dateLongue(debut)}` : ", premier relevé cette nuit"}.</p>` : ""}
    ${
      par.size
        ? h`<ul class="simple">${["installations", "avis"]
            .filter((m) => par.has(m))
            .map((m) => {
              const l = par.get(m),
                a = l[0].valeur,
                z = l.at(-1).valeur;
              return h`<li><strong>${entier(z)}</strong><span>${MESURES[m]}${l.length > 1 ? `, ${z === a ? "stable" : variation(z / a - 1, 1)} depuis le début` : ""}</span></li>`;
            })}</ul>`
        : ""
    }
    ${ctx.u.editeur ? h`<form class="en-ligne" method="post" action="/societe/${f.s.siren}/extension">${champJeton(ctx)}<input name="extension" value="${f.s.extension || ""}" placeholder="nom de l'extension" aria-label="Nom de l'extension WordPress" maxlength="80"><button class="bouton petit">Relever</button></form>` : ""}</section>`;
}

// Où elle en est chez vous : qui s'en occupe, ce qui vient, et comment elle en est arrivée là.
function blocSuivi(ctx, f) {
  const v = f.suivi,
    suivie = v && v.statut !== "ecartee",
    histoire = f.etapes.filter((e) => e.vers !== e.de || e.vers === "ecartee");
  if (!suivie && !histoire.length) return "";
  return h`<section class="cote"><h2>Chez vous</h2>${suivie ? h`<dl class="identite"><div><dt>Étape</dt><dd>${NOM_ETAPE[v.statut]}</dd></div><div><dt>Qui s'en occupe</dt><dd>${f.membres.get(v.qui) || vide("personne")}</dd></div><div><dt>Prochaine étape</dt><dd>${v.suite || (v.echeance ? "à revoir" : vide("rien de prévu"))}${v.echeance ? `, le ${dateCourte(v.echeance, ctx.aujourdhui)}` : ""}</dd></div>${v.source ? h`<div><dt>D'où elle vient</dt><dd>${NOM_PROVENANCE[v.source] || v.source}</dd></div>` : ""}</dl>` : ""}
    ${histoire.length ? h`<ul class="etapes">${histoire.slice(0, 8).map((e) => h`<li><span>${e.vers === "ecartee" ? `Écartée : ${MOTIF.get(e.motif)?.dit || "sans motif"}` : e.vers === "retiree" ? "Plus suivie" : NOM_ETAPE[e.vers]}</span><span class="meta">${e.par ? `${e.par}, ` : ""}${dateCourte(jourDe(e.quand), ctx.aujourdhui)}</span></li>`)}</ul>` : ""}</section>`;
}

export function pageFiche(ctx, f, examen) {
  const { s } = f,
    serie = serieDe(f),
    caisse = serie.findLast((e) => e.detail?.nette != null && e.cloture === s.bilan_le)?.detail,
    identite = [metierNom(s), s.ville, s.creation ? `créée en ${s.creation.slice(0, 4)}` : "", effectif(s.effectif)]
      .filter(Boolean)
      .join(", ");
  const depuis =
    f.suivi && f.suivi.statut !== "ecartee"
      ? f.evenements.filter((e) => e.lu > f.suivi.depuis && ecartJours(f.suivi.depuis, e.date) >= -10)
      : [];
  const forts = f.evenements.filter((e) => e.poids >= 2),
    tous = f.evenements,
    autreNom = s.enseigne && cleSociete(s.enseigne) !== cleSociete(s.nom) ? s.enseigne : "";
  const corps = h`<header class="fiche-tete" data-societe="${s.siren}"><div><h1>${s.nom}</h1><p>${identite}.</p>${autreNom ? h`<p class="meta">Aussi connue comme ${autreNom}</p>` : ""}</div><div class="fiche-actions">${actions(ctx, s, f.suivi, { retour: f.retour })}<a class="bouton petit" href="/societe/${s.siren}/appel">${icone("appel")}Fiche d'appel</a></div></header>
    ${s.fermee || s.procedure ? h`<p class="annonce annonce-non" role="alert">${icone("alerte")}${s.fermee ? "Cette société est radiée du registre." : s.cloche.some((c) => c.code === "procedure" && /insuffisance d.actif/i.test(c.texte)) ? "Cette société a été liquidée, faute d'actif." : "Une procédure est ouverte contre cette société."}</p>` : ""}
    <div id="de-retour" data-vivante>${f.retour ? h`<div class="annonce annonce-retour">${icone("revenir")}${phraseRetour({ suivi: f.suivi, retour: f.retour }, f.retour.evenement ? preuve(f.retour.evenement.annonce) : "")}</div>` : ""}</div>
    <div class="fiche"><div class="fiche-corps">
      ${f.dossier ? blocDossier(f.dossier) : ""}
      <div class="fiche-chiffres">${chiffres(s, ctx.aujourdhui)}<dl class="chiffres"><div><dt>Marge d'EBE</dt><dd>${s.ebe != null && s.ca > 0 && Math.abs(s.ebe) <= s.ca ? part(s.ebe / s.ca) : vide("inconnue")}</dd></div>${s.nette != null ? h`<div><dt>${s.nette < 0 ? "Dette nette" : "Trésorerie nette"}${s.bilan_le !== s.cloture ? ` ${s.bilan_le.slice(0, 4)}` : ""}</dt><dd>${montant(Math.abs(s.nette))}${s.nette < 0 && detteDiverse(caisse) ? h`<small class="sous-chiffre">dont banques : ${caisse.banques ? montant(caisse.banques) : "rien"}</small>` : ""}</dd></div>` : h`<div><dt>Résultat net</dt><dd>${s.rn != null ? millions(s.rn) : vide(manque(s))}</dd></div>`}<div><dt>Sur 3 ans</dt><dd>${s.croissance3 != null ? h`${variation(s.croissance3)}<small> par an</small>` : vide("inconnue")}</dd></div></dl>${s.groupe_le ? h`<p class="groupe-entier"><strong>Le groupe entier, exercice ${finExercice(s.groupe_le)} : ${direGroupe(s)}.</strong> Les chiffres au-dessus sont ceux de la société seule. Une seule année de comptes de groupe est publique, donc pas de croissance.</p>` : ""}</div>
      ${depuis.length ? bloc("Depuis que vous la suivez", h`<ul class="faits">${depuis.slice(0, 8).map((e) => fait(e, ctx.aujourdhui))}</ul>`) : ""}
      ${bloc(f.dossier ? "Ce que disent les annonces" : "Pourquoi la regarder", f.raisons.length ? h`<ul class="puces raisons">${f.raisons.slice(0, 6).map((r) => h`<li>${direRaison(r, ctx.aujourdhui)}</li>`)}</ul>` : h`<p class="vide-bloc">Rien de particulier en ce moment. Veilleur continue de la lire chaque nuit.</p>`)}
      ${blocCapital(f, ctx.aujourdhui)}${blocComptes(f, serie)}${blocBilan(f, serie, bloc)}${blocMarches(f, bloc)}${blocCloche(ctx, f)}
      ${bloc("Chronologie", tous.length ? h`<div class="chrono"><ul class="faits">${forts.slice(0, 40).map((e) => fait(e, ctx.aujourdhui))}</ul>${tous.length > forts.length ? h`<details class="replie"><summary><span>Tout afficher, avec les annonces courantes</span><span class="nombre">${tous.length}</span>${icone("chevron")}</summary><div class="replie-corps"><ul class="faits">${tous.slice(0, 200).map((e) => fait(e, ctx.aujourdhui, { suite: false }))}</ul></div></details>` : ""}</div>` : h`<p class="vide-bloc">Aucune annonce depuis 2010.</p>`, { id: "chronologie" })}
    </div>
    <aside class="fiche-cote" aria-label="Votre travail sur cette société">
      <div id="chez-vous" data-vivante>${blocSuivi(ctx, f)}</div>
      ${examen?.total ? h`<section class="cote"><h2>Vos critères</h2>${listeCriteres(examen)}</section>` : ""}
      ${
        ctx.u.visiteur
          ? h`<section class="cote pas-imprime"><h2>Pour la garder</h2><p class="meta">Suivre cette société, la noter, l'écarter avec un motif : il faut un compte. Lire n'en demande pas.</p><a class="bouton petit" href="${lienCompte(ctx, { suivre: s.siren })}">${direCompte(ctx)}</a></section>`
          : h`<section class="cote" id="notes"><h2>Notes de l'équipe</h2><form method="post" action="/societe/${s.siren}/note">${champJeton(ctx)}<label class="sr" for="note">Nouvelle note</label><textarea id="note" name="texte" rows="3" maxlength="4000" placeholder="Ce qu'il faut retenir" required></textarea><button class="bouton petit">Ajouter la note</button></form>
        ${f.notes.length ? h`<ul class="notes">${f.notes.map((n) => h`<li><p>${n.texte}</p><div class="meta">${n.auteur}, ${dateLongue(n.cree)}<form method="post" action="/societe/${s.siren}/note-supprimer">${champJeton(ctx)}<input type="hidden" name="note" value="${n.id}"><button class="lien-bouton">Supprimer</button></form></div></li>`)}</ul>` : ""}</section>
      <section class="cote" id="liees"><h2>Sociétés liées</h2><p class="meta">Une holding, ou la société qui porte la part d'un fonds. Quand elle bouge, vous le voyez ici.</p>
        ${f.liees.length ? h`<ul class="simple">${f.liees.map((l) => h`<li><a href="/societe/${l.siren}"><strong>${l.nom}</strong></a><span>${l.baisse_date ? `capital en baisse de ${part(Math.abs(l.baisse), 1)}, ${dateLongue(l.baisse_date)}` : l.dernier ? `dernier mouvement le ${dateLongue(l.dernier)}` : "aucun mouvement lu"}</span><form method="post" action="/societe/${s.siren}/delier">${champJeton(ctx)}<input type="hidden" name="lie" value="${l.siren}"><button class="lien-bouton">Retirer</button></form></li>`)}</ul>` : ""}
        <a class="bouton petit" href="/ajouter?pour=${s.siren}&amp;q=${encodeURIComponent((s.enseigne || s.nom).split(/\s+/).slice(0, 2).join(" "))}">${icone("plus")}Lier une société</a></section>`
      }
      ${blocCompteur(ctx, f)}
      <section class="cote"><h2>Identité</h2><dl class="identite"><div><dt>SIREN</dt><dd>${sirenEcrit(s.siren)}</dd></div>${forme(s.nature) ? h`<div><dt>Forme</dt><dd>${forme(s.nature)}</dd></div>` : ""}<div><dt>Activité</dt><dd>${s.naf ? h`${s.naf}${branche(s.naf) ? h`<span class="meta">${branche(s.naf)}</span>` : ""}` : "inconnue"}</dd></div>${identiteSociale(f)}</dl>
        <ul class="liens"><li><a href="${lienRegistre(s.siren)}" target="_blank" rel="noopener noreferrer">Annuaire des entreprises${icone("dehors")}</a></li><li><a href="${pagePappers(s)}" target="_blank" rel="noopener noreferrer">Actes et comptes en PDF (Pappers)${icone("dehors")}</a></li><li><a href="${pageInpi(s)}" target="_blank" rel="noopener noreferrer">Les mêmes à l'INPI, avec un compte${icone("dehors")}</a></li><li><a href="${lienSociete(s.siren)}" target="_blank" rel="noopener noreferrer">Toutes ses annonces (BODACC)${icone("dehors")}</a></li></ul></section>
    </aside></div>`;
  return gabarit(ctx, { titre: s.nom, actif: "societes", corps, classe: "p-fiche", modeles: modelesSuivi(ctx, f.membres) });
}
export { CONTROLES, ETAT_CONTROLE };
