// Les critères : ce que l'espace cherche. Le nombre de sociétés qui les remplissent bouge en direct.
import { MODELES, MOUVEMENTS, sansCritere } from "../criteres.mjs";
import { BORNES, METIERS, REGIONS } from "../metiers.mjs";
import { pluriel } from "../outils.mjs";
import { Html, h } from "../web.mjs";
import { champJeton, gabarit, icone } from "./commun.mjs";

const coche = (v) => (v ? new Html(" checked") : "");
const puce = (nom, valeur, titre, actif, aide = "") =>
  h`<label class="puce"><input type="checkbox" name="${nom}" value="${valeur}"${coche(actif)}><span>${titre}${aide ? h`<small>${aide}</small>` : ""}</span></label>`;
const ecrit = (v, f) => (v == null ? "" : String(Math.round((v / f) * 100) / 100).replace(".", ","));
const saisie = (nom, valeur, unite, etiquette, aide = "") =>
  h`<span class="avec-unite"><input id="${nom}" name="${nom}" inputmode="decimal" value="${valeur}" autocomplete="off" maxlength="12" pattern="[0-9 ]*([.,][0-9]+)?"${etiquette ? new Html(` aria-label="${etiquette}"`) : ""}${aide ? new Html(` aria-describedby="${aide}"`) : ""}><span>${unite}</span></span>`;
const nombre = (nom, titre, valeur, unite, aide = "") =>
  h`<div class="champ"><label for="${nom}">${titre}</label>${saisie(nom, valeur, unite, "", aide ? `${nom}-aide` : "")}${aide ? h`<p id="${nom}-aide">${aide}</p>` : ""}</div>`;
// « de … à … » : les deux bornes d'un même chiffre, sur une seule ligne.
const entre = (titre, a, b, aide = "") =>
  h`<div class="champ" role="group" aria-label="${titre}"><span class="champ-titre">${titre}</span><div class="entre"><span>de</span>${a}<span>à</span>${b}</div>${aide ? h`<p>${aide}</p>` : ""}</div>`;
const borne = (nom, valeurs, valeur, etiquette) =>
  h`<select name="${nom}" aria-label="${etiquette}"><option value="">peu importe</option>${[...new Set([...valeurs, ...(valeur != null ? [valeur] : [])])].sort((x, y) => x - y).map((v) => h`<option value="${v}"${v === valeur ? new Html(" selected") : ""}>${v}</option>`)}</select>`;

export const phraseCompte = (n, exemples, aucun) =>
  aucun
    ? h`<p><strong>Aucun critère posé.</strong> La page du matin restera vide.</p>`
    : h`<p><strong>${n ? pluriel(n, "société remplit", "sociétés remplissent") : "Aucune société ne remplit"} tous ces critères.</strong> ${exemples.length ? h`Par exemple ${exemples.join(", ")}.` : "Assouplissez un chiffre pour voir la différence."}</p>`;

const memes = (a, b) => JSON.stringify(a, Object.keys(a).sort()) === JSON.stringify(b, Object.keys(a).sort());
export function pageCriteres(ctx, c, n, exemples) {
  const vide = sansCritere(c),
    actuel = MODELES.find((m) => memes(m.criteres, c))?.cle;
  const corps = h`<header class="page-tete"><h1>Vos critères</h1><p>Ils décident de ce qui arrive sur la page du matin et dans l'ordre du jour du lundi. Pas de note sur 100 : chaque critère est rempli, non rempli, ou inconnu.</p>${ctx.u.visiteur ? h`<p class="meta">Vous visitez sans compte : vos réglages restent dans ce navigateur.</p>` : ""}</header>
    <form class="modeles" method="post" action="/criteres/modele" aria-labelledby="t-modele">${champJeton(ctx)}<h2 id="t-modele">Partir d'un métier</h2><p>Un clic remplit tout. Vous ajustez ensuite.</p><div class="metiers-choix">${MODELES.map((m) => h`<button name="modele" value="${m.cle}"${actuel === m.cle ? new Html(' aria-pressed="true"') : ""}><strong>${m.nom}${actuel === m.cle ? icone("oui") : ""}</strong><span>${m.aide}</span></button>`)}</div></form>
    <form class="reglages" method="post" action="/criteres" data-criteres>${champJeton(ctx)}
      <fieldset><legend>Chiffres</legend><p>Ceux des derniers comptes publiés. Un champ vide ne filtre rien. Des comptes de plus de trois ans ne comptent plus : le critère passe à inconnu.</p><div class="champs">
        ${entre("EBE", saisie("ebe_min", ecrit(c.ebe_min, 1e6), "M€", "EBE minimum, en millions d'euros"), saisie("ebe_max", ecrit(c.ebe_max, 1e6), "M€", "EBE maximum, en millions d'euros"), "L'excédent brut d'exploitation, proche de l'EBITDA avant retraitements.")}
        ${entre("CA", saisie("ca_min", ecrit(c.ca_min, 1e6), "M€", "CA minimum, en millions d'euros"), saisie("ca_max", ecrit(c.ca_max, 1e6), "M€", "CA maximum, en millions d'euros"))}
        ${entre("Salariés", borne("salaries_min", BORNES.min, c.salaries_min, "Salariés, minimum"), borne("salaries_max", BORNES.max, c.salaries_max, "Salariés, maximum"), "Le registre ne donne qu'une tranche, jamais un nombre exact.")}
        ${nombre("marge_min", "Marge d'EBE minimum", ecrit(c.marge_min, 0.01), "%")}${nombre("ebit_min", "EBIT minimum", ecrit(c.ebit_min, 1e6), "M€")}${nombre("croissance_min", "Croissance du CA minimum", ecrit(c.croissance_min, 0.01), "% par an")}
        ${nombre("investisseur_min", "Investisseur probable depuis au moins", ecrit(c.investisseur_min, 1), "ans", "Supposé quand le capital a monté de 3 à 80 % d'un coup.")}</div></fieldset>
      <fieldset><legend>Métiers</legend><p>Aucun coché veut dire tous.</p><div class="puces-choix">${METIERS.map((m) => puce("metier", m.cle, m.nom, c.metiers.includes(m.cle)))}</div></fieldset>
      <details class="replie"${c.regions.length ? new Html(" open") : ""}><summary><span>Régions</span><span class="nombre">${c.regions.length || "toutes"}</span>${icone("chevron")}</summary><div class="replie-corps"><fieldset><legend class="sr">Régions</legend><div class="puces-choix">${Object.entries(REGIONS).map(([k, v]) => puce("region", k, v, c.regions.includes(k)))}</div></fieldset></div></details>
      <fieldset><legend>À laisser de côté</legend><div class="puces-choix larges">${puce("sans_procedure", "1", "Les sociétés en procédure", c.sans_procedure, "sauvegarde, redressement, liquidation")}${puce("sans_filiale", "1", "Les filiales de groupes étrangers", c.sans_filiale, "présidente étrangère, ou nom en « France »")}</div></fieldset>
      <fieldset><legend>Mouvements qui vous intéressent</legend><p>Les autres restent visibles sur la fiche de chaque société.</p><div class="puces-choix larges">${MOUVEMENTS.map((m) => puce("mouvement", m.cle, m.nom, c.mouvements.includes(m.cle), m.aide))}</div></fieldset>
      <p class="note-bas">Veilleur ne sait pas si une société vend à des entreprises, ni si elle dépend de son dirigeant : aucune source publique ne le dit. Ces deux questions sont dans la fiche d'appel.</p>
      <div class="enregistrer"><div id="compte" aria-live="polite">${phraseCompte(n, exemples, vide)}</div><button class="bouton plein">Enregistrer</button></div>
    </form>`;
  return gabarit(ctx, { titre: "Critères", actif: "criteres", corps, classe: "p-criteres" });
}
