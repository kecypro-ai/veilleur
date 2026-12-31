// Le carnet des nuits : ce qui a été lu, quand, et ce qui a raté.
import { dateLongue, duree, entier, heure, jourDe, jourSemaine, pluriel } from "../outils.mjs";
import { h } from "../web.mjs";
import { champJeton, gabarit, icone, vide } from "./commun.mjs";

const ETAT = {
  complete: ["Complète", "oui"],
  partielle: ["Avec un manque", "alerte"],
  echec: ["Échouée", "alerte"],
  interrompue: ["Interrompue", "alerte"],
  "en cours": ["En cours", "horloge"],
};
export function pageNuits(ctx, { jours, nuits, comptes, enCours }) {
  const editeur = !!ctx.u.editeur,
    etat = (n) => ETAT[n.etat === "en cours" && !enCours ? "interrompue" : n.etat] || ETAT.interrompue;
  const corps = h`<header class="page-tete"><h1>Nuits</h1><p>Chaque nuit, Veilleur lit toutes les annonces légales parues en France, et garde celles des sociétés surveillées. Une journée n'est comptée que si elle a été lue en entier.</p></header>
    ${editeur ? h`<form class="lancer" method="post" action="/nuits/lancer"${enCours ? h` data-encours` : ""}>${champJeton(ctx)}<button class="bouton"${enCours ? h` disabled aria-busy="true"` : ""}>${enCours ? "Lecture en cours" : h`${icone("horloge")}Lancer une lecture maintenant`}</button><p>${enCours ? "Elle dure de vingt secondes à quelques minutes. Cette page se met à jour toute seule." : "Utile après une panne. Sinon, la nuit suivante rattrape tout ce qui manque."}</p></form>` : ""}
    <section class="bloc"><header class="bloc-tete"><h2>Jours de parution</h2></header><div class="defile"><table class="tableau"><thead><tr><th scope="col">Paru le</th><th scope="col" class="num">Annonces<span class="large-seul"> lues</span></th><th scope="col" class="num">Sociétés<span class="large-seul"> touchées</span></th><th scope="col" class="num">Pour vous</th></tr></thead><tbody>
      ${jours.map((j) => h`<tr id="j-${j.date}"><th scope="row">${jourSemaine(j.date)} ${j.date.slice(0, 4) === ctx.aujourdhui.slice(0, 4) ? dateLongue(j.date).replace(/ \d{4}$/, "") : dateLongue(j.date)}</th><td class="num">${entier(j.lues)}</td><td class="num">${entier(j.societes)}</td><td class="num">${j.pour ? h`<strong>${j.pour}</strong>` : vide("0")}</td></tr>`)}</tbody></table></div></section>
    <section class="bloc"><header class="bloc-tete"><h2>Lectures</h2><p>Comptes déposés : fichier public mis à jour le ${dateLongue(comptes)}. <a href="/sources">Toutes les sources et leur date</a></p></header><div class="defile"><table class="tableau"><thead><tr><th scope="col">Lancée</th><th scope="col">État</th><th scope="col" class="num">Durée</th><th scope="col" class="num">Annonces</th><th scope="col" class="num">Mouvements</th></tr></thead><tbody>
      ${nuits.map((n) => {
        const b = JSON.parse(n.bilan),
          e = JSON.parse(n.erreurs),
          [nom, ic] = etat(n);
        return h`<tr><th scope="row">${jourDe(n.debut) === ctx.aujourdhui ? "Aujourd'hui" : dateLongue(n.debut)} à ${heure(n.debut)}<span class="meta">${n.declencheur === "nuit" ? "automatique" : "à la main"}</span></th><td><span class="etat etat-${ic}">${icone(ic)}${nom}</span>${editeur && e.length ? h`<details class="erreurs"><summary>${pluriel(e.length, "erreur")}</summary><ul>${e.slice(0, 12).map((x) => h`<li>${x}</li>`)}</ul></details>` : ""}</td><td class="num">${n.fin ? duree(Date.parse(n.fin) - Date.parse(n.debut)) : vide("–")}</td><td class="num">${b.lues ? entier(b.lues) : vide("0")}</td><td class="num">${b.premiere ? vide("premier remplissage") : b.mouvements ? entier(b.mouvements) : vide("0")}</td></tr>`;
      })}</tbody></table></div></section>`;
  return gabarit(ctx, { titre: "Nuits", actif: "nuits", corps, classe: "p-moyen", vivante: true });
}
