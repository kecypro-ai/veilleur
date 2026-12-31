// « Ce matin » : la première page de la journée.
import { criteresDe, phraseCriteres } from "../criteres.mjs";
import { ajouterJours, dateCourte, dateLongue, entier, heure, jourDe, jourSemaine, pluriel } from "../outils.mjs";
import { h } from "../web.mjs";
import { chiffres, compteCriteres, fait, gabarit, icone, lieu, neuf, pourGarder, preuve, quand } from "./commun.mjs";
import { actions, modelesSuivi, phraseRetour } from "./suivi.mjs";

const nuitDu = (j) => {
  const la = dateLongue(ajouterJours(j, -1)).split(" "),
    lb = dateLongue(j).split(" ");
  return la[1] === lb[1] ? `Nuit du ${la[0]} au ${lb[0]} ${lb[1]}` : `Nuit du ${la[0]} ${la[1]} au ${lb[0]} ${lb[1]}`;
};
const sansAnnee = (j) => dateLongue(j).replace(/ \d{4}$/, "");

// Pourquoi une société écartée revient, avec la date du fait et son annonce.
export const faitRetour = (g, aujourdhui) => {
  const r = g.retour,
    date = r.cause === "comptes" ? null : r.date;
  return h`<li class="fait fait-fort">${date ? quand(date, aujourdhui) : h`<span class="meta">Comptes</span>`}<div>${phraseRetour(g, r.cause === "mouvement" ? preuve(r.evenement.annonce) : "")}</div></li>`;
};
const verdict = (g) =>
  g.dossier ? h`<li class="fait"><span class="meta">Dossier</span><p><a href="/societe/${g.s.siren}">${g.dossier}</a></p></li>` : "";

export function ligne(ctx, g, { max = 3 } = {}) {
  const { s, montre = [] } = g;
  return h`<article class="ligne" data-societe="${s.siren}">
    <div class="ligne-nom"><h3><a href="/societe/${s.siren}">${s.nom}</a></h3>${g.neuf ? neuf : ""}<p class="meta">${lieu(s)}</p>${g.suivi && !g.retour ? "" : compteCriteres(g.examen)}</div>
    <ul class="faits">${g.retour ? faitRetour(g, ctx.aujourdhui) : ""}${verdict(g)}${montre.slice(0, max).map((e) => fait(e, ctx.aujourdhui))}${montre.length > max ? h`<li class="fait"><span></span><a href="/societe/${s.siren}#chronologie">et ${pluriel(montre.length - max, "autre mouvement", "autres mouvements")}</a></li>` : ""}</ul>
    ${chiffres(s, ctx.aujourdhui)}
    ${actions(ctx, s, g.suivi, { retour: g.retour })}
  </article>`;
}
const section = (titre, texte, corps, id) =>
  h`<section class="bloc" aria-labelledby="${id}"><header class="bloc-tete"><h2 id="${id}">${titre}</h2>${texte}</header>${corps}</section>`;

function bandeau(ctx, m) {
  const { aujourdhui, u } = ctx,
    jour = m.jours.at(-1),
    n = m.nuit,
    rate = n && n.etat === "echec",
    vieux = m.retard != null && m.retard > 4;
  const lu = jour
    ? h`${entier(jour.lues)} annonces parues le ${jourSemaine(jour.date)} ${sansAnnee(jour.date)}, toutes lues. ${m.bouge ? h`${pluriel(m.bouge, "société surveillée a", "sociétés surveillées ont")} bougé` : "Aucune société surveillée n'a bougé"}, sur ${entier(m.surveillees)}.`
    : "Aucune annonce lue pour le moment.";
  const dire = (j) => (j.pour ? pluriel(j.pour, "société pour vous", "sociétés pour vous") : "rien pour vous");
  return h`<div class="nuit"><div class="nuit-dedans">
    <div class="nuit-texte"><h1>${nuitDu(aujourdhui)}</h1><p>${lu}</p>
      ${vieux || rate ? h`<p class="nuit-alerte">${icone("alerte")}<span>${rate ? "La dernière lecture a échoué." : `Rien de lu depuis ${pluriel(m.retard, "jour")}.`} La prochaine rattrapera tout ce qui manque.${u.editeur ? h` <a href="/nuits">Voir pourquoi</a>` : ""}</span></p>` : n?.fin ? h`<p class="nuit-fin">Dernière lecture : ${jourDe(n.fin) === aujourdhui ? "aujourd'hui" : sansAnnee(n.fin)} à ${heure(n.fin)}.</p>` : ""}</div>
    ${
      m.jours.length
        ? h`<div class="frise${m.jours.length > 40 ? " longue" : ""}" data-nuit="${aujourdhui}"><ol aria-label="Les ${m.fenetre} derniers jours">${m.jours.map((j) => h`<li><a href="${j.lues == null ? "/nuits" : `/nuits#j-${j.date}`}" class="veilleuse${j.pour ? " allumee" : ""}" data-bulle="${jourSemaine(j.date)} ${sansAnnee(j.date)}|${dire(j)}${j.lues == null ? "" : `, ${entier(j.lues)} annonces lues`}"><span class="sr">${dateLongue(j.date)} : ${dire(j)}</span></a></li>`)}</ol>${m.jours.length > 1 ? h`<div class="frise-bornes" aria-hidden="true"><span>${dateCourte(m.jours[0].date, aujourdhui)}</span><span>${dateCourte(m.jours.at(-1).date, aujourdhui)}</span></div>` : ""}
      <p>Une fenêtre par jour de parution. Elle s'allume quand une société de vos listes a bougé.</p></div>`
        : ""
    }
  </div></div>`;
}

export function pageMatin(ctx, m, membres) {
  const c = criteresDe(ctx.u.criteres),
    voir = h`<a href="/societes?criteres=1">Voir ${m.conformes > 1 ? `les ${entier(m.conformes)}` : "laquelle"}</a>`;
  const rien = m.aucun
    ? h`<div class="creux"><h3>Dites à Veilleur ce que vous cherchez</h3><p>Un métier, une taille, une croissance : dès que vos critères sont posés, cette page ne montre plus que les sociétés qui vous concernent.</p><a class="bouton" href="/criteres">Poser mes critères</a></div>`
    : h`<div class="creux"><h3>Rien de neuf dans vos critères ces ${m.fenetre} derniers jours</h3><p>${m.conformes ? h`${pluriel(m.conformes, "société remplit", "sociétés remplissent")} tous vos critères, mais aucune n'a bougé. ${voir}` : h`Aucune société surveillée ne remplit tous vos critères. <a class="pas-imprime" href="/criteres">Les assouplir</a>`}</p></div>`;
  const compte = m.dans.length
    ? h`<p>${pluriel(m.dans.length, "société a", "sociétés ont")} bougé ces ${m.fenetre} derniers jours, sur ${m.conformes > 1 ? `les ${entier(m.conformes)} qui remplissent` : "celles qui remplissent"} tous vos critères. ${voir}</p>`
    : "";
  const corps = h`
    ${m.revenues.length ? section(m.revenues.length > 1 ? "Elles reviennent" : "Elle revient", h`<p>Vous ${m.revenues.length > 1 ? "les aviez écartées" : "l'aviez écartée"}. Ce qui vous gênait a changé.</p>`, h`<div class="lignes">${m.revenues.map((g) => ligne(ctx, g))}</div>`, "t-revenues") : ""}
    ${section("Dans vos critères", m.aucun ? "" : h`${compte}<p class="meta">${phraseCriteres(c)} <a href="/criteres">Modifier</a></p>`, m.dans.length ? h`<div class="lignes">${m.dans.map((g) => ligne(ctx, g))}</div>` : rien, "t-dans")}
    ${ctx.u.visiteur ? section("Vous les suivez", "", pourGarder(ctx, "Ici, celles que vous gardez", "Suivez une société : tout ce qui lui arrive s'affichera ici chaque matin. Écartez-en une avec un motif : elle reviendra quand ce motif ne tiendra plus. C'est la seule chose qui demande un compte."), "t-suivies") : section("Vous les suivez", "", m.suivies.length ? h`<div class="lignes">${m.suivies.map((g) => ligne(ctx, g))}</div>` : h`<div class="creux"><h3>${m.suivis ? "Rien n'a bougé chez celles que vous suivez" : "Vous ne suivez encore personne"}</h3><p>${m.suivis ? h`${pluriel(m.suivis, "société est surveillée", "sociétés sont surveillées")} pour vous chaque nuit. <a class="pas-imprime" href="/lundi">Voir votre pipeline</a>` : h`Suivez une société pour voir ici tout ce qui lui arrive : capital, présidence, comptes, procédures. Vous avez déjà une liste ? <a href="/liste">Collez-la</a>.`}</p></div>`, "t-suivies")}
    ${m.presque.length ? h`<section class="bloc"><details class="replie"><summary><h2>À un critère près</h2><span class="nombre">${m.presque.length}</span>${icone("chevron")}</summary><div class="replie-corps"><p class="bloc-aide">Il leur manque un seul critère, ou une donnée qui n'est pas publiée.</p><div class="lignes">${m.presque.slice(0, 40).map((g) => ligne(ctx, g, { max: 2 }))}</div></div></details></section>` : ""}`;
  return gabarit(ctx, {
    titre: "Ce matin",
    actif: "matin",
    avant: bandeau(ctx, m),
    corps,
    classe: "p-matin",
    modeles: modelesSuivi(ctx, membres),
  });
}
