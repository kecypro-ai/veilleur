// Coller sa propre liste : le vrai point de départ d'une équipe qui a déjà un tableau Excel.
import { ETAPES, MOTIFS } from "../suivi.mjs";
import { pluriel, sirenEcrit } from "../outils.mjs";
import { Html, h } from "../web.mjs";
import { champJeton, gabarit, icone } from "./commun.mjs";

const RATE = {
  introuvable: "numéro inconnu du registre",
  personne: "entreprise individuelle, Veilleur ne suit que des sociétés",
  echec: "une source n'a pas répondu, la prochaine nuit réessaiera",
};
const consigne = (ctx, x = {}) => h`<fieldset class="consigne"><legend>Qu'en faire ?</legend>
  <label class="case"><input type="radio" name="vers" value="a_regarder"${x.vers === "ecartee" ? "" : new Html(" checked")}><span>Les suivre, à l'étape « ${ETAPES[0][1]} »</span></label>
  <label class="case"><input type="radio" name="vers" value="a_contacter"${x.vers === "a_contacter" ? new Html(" checked") : ""}><span>Les suivre, à l'étape « ${ETAPES[1][1]} »</span></label>
  <label class="case"><input type="radio" name="vers" value="ecartee"${x.vers === "ecartee" ? new Html(" checked") : ""}><span>Ce sont des sociétés déjà écartées</span></label>
  <div class="consigne-ecart champs-courts"><div class="champ"><label for="l-motif">Pourquoi</label><select id="l-motif" name="motif">${MOTIFS.map((m) => h`<option value="${m.cle}"${x.motif === m.cle ? new Html(" selected") : ""}>${m.nom}</option>`)}</select></div><div class="champ"><label for="l-ecartee">Vers quelle date</label><input id="l-ecartee" type="date" name="ecartee" max="${ctx.aujourdhui}" min="2010-01-01" value="${x.ecartee || ""}"></div>
    <p>Veilleur compare avec ce qui est arrivé depuis cette date : celles qui ont une raison de revenir reviennent tout de suite.</p></div></fieldset>`;

const avancement = (p) => {
  const faits = p.total - p.attente;
  return h`<section class="avance" data-avance="/liste/etat" aria-live="polite"><div class="avance-dire"><strong>${pluriel(faits, "société lue", "sociétés lues")} sur ${p.total}</strong><span>${p.derniere}</span></div><progress max="${p.total}" value="${faits}">${faits} sur ${p.total}</progress><p class="meta">Comptes et annonces depuis 2010, deux secondes environ par société. Vous pouvez fermer cette page.</p></section>`;
};

export function pageListe(ctx, { pile, bilan, texte = "", erreur = "" }) {
  const ratees = pile.ratees.length
    ? h`<details class="replie"><summary><span>${pluriel(pile.ratees.length, "ligne n'a pas marché", "lignes n'ont pas marché")}</span>${icone("chevron")}</summary><div class="replie-corps"><ul class="simple">${pile.ratees.slice(0, 60).map((x) => h`<li><strong>${sirenEcrit(x.siren)}</strong><span>${RATE[x.etat] || x.etat}</span></li>`)}</ul></div></details>`
    : "";
  const dit = bilan
    ? [
        bilan.rangees && `${pluriel(bilan.rangees, "société rangée", "sociétés rangées")}`,
        bilan.deja && `${pluriel(bilan.deja, "était déjà chez vous", "étaient déjà chez vous")}`,
        bilan.attente && `${pluriel(bilan.attente, "à lire", "à lire")}`,
      ]
        .filter(Boolean)
        .join(", ")
    : "";
  const corps = h`<header class="page-tete"><h1>Collez votre liste</h1><p>Copiez une colonne ou des lignes entières depuis Excel : Veilleur y trouve les SIREN, les SIRET, ou à défaut les noms. Rien d'autre à remplir.</p></header>
    ${dit ? h`<div class="annonce annonce-ok" role="status">${icone("oui")}<p>${dit.charAt(0).toUpperCase() + dit.slice(1)}. <a href="/lundi">Voir votre pipeline</a></p></div>` : ""}
    ${erreur ? h`<div class="annonce annonce-non" role="alert">${icone("alerte")}<p>${erreur}</p></div>` : ""}
    ${pile.attente ? avancement(pile) : pile.total ? h`<div class="avance finie"><div class="avance-dire"><strong>${icone("oui")}${pluriel(pile.rangees, "société lue et rangée", "sociétés lues et rangées")}</strong></div>${ratees}</div>` : ""}
    <form class="pile large" method="post" action="/liste" data-attente="Reconnaissance des sociétés">${champJeton(ctx)}<div class="champ"><label for="texte">Votre liste</label><textarea id="texte" name="texte" rows="10" maxlength="100000" required spellcheck="false" placeholder="403 262 082&#10;Equasens&#10;408024578&#9;Netgem&#9;Paris">${texte}</textarea><p>Une société par ligne, 500 lignes au plus.</p></div>${consigne(ctx)}<button class="bouton plein">Reconnaître les sociétés</button></form>
    ${pile.attente ? new Html('<noscript><meta http-equiv="refresh" content="8"></noscript>') : ""}`;
  return gabarit(ctx, { titre: "Collez votre liste", actif: "lundi", corps, classe: "p-etroit" });
}

export function pageConfirmer(ctx, { sirens, noms, reste, champs }) {
  const corps = h`<header class="page-tete"><h1>${noms.length > 1 ? `${noms.length} noms à confirmer` : "Un nom à confirmer"}</h1><p>${sirens.length ? `${pluriel(sirens.length, "société reconnue par son numéro", "sociétés reconnues par leur numéro")}. ` : ""}Pour un nom, plusieurs sociétés se ressemblent souvent : choisissez la bonne.</p></header>
    <form method="post" action="/liste/confirmer" data-attente="Rangement">${champJeton(ctx)}<input type="hidden" name="sirens" value="${sirens.join(" ")}">${[...champs].map(([k, v]) => h`<input type="hidden" name="${k}" value="${v}">`)}
      <div class="confirmer">${noms.map((x, i) => h`<fieldset><legend>${x.nom}</legend>${x.choix.length ? h`${x.choix.map((c) => h`<label class="case"><input type="radio" name="nom_${i}" value="${c.siren}"${x.sur === c.siren ? new Html(" checked") : ""}><span>${c.nom}<small>${[c.ville, sirenEcrit(c.siren), c.connue ? "déjà surveillée" : ""].filter(Boolean).join(", ")}</small></span></label>`)}<label class="case"><input type="radio" name="nom_${i}" value=""${x.sur ? "" : new Html(" checked")}><span>Aucune</span></label>` : h`<p class="vide">Rien trouvé dans le registre. Son SIREN marchera mieux.</p>`}</fieldset>`)}</div>
      ${reste ? h`<p class="note-bas">${pluriel(reste, "autre nom n'a pas été cherché", "autres noms n'ont pas été cherchés")} : recollez-les ensuite, ou collez leur SIREN.</p>` : ""}
      <div class="enregistrer"><p>Celles que Veilleur ne connaît pas encore seront lues tout de suite.</p><button class="bouton plein">Ranger ces sociétés</button></div></form>`;
  return gabarit(ctx, { titre: "Confirmer les noms", actif: "lundi", corps, classe: "p-etroit" });
}
