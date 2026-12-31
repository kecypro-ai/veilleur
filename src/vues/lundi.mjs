// « Lundi » : l'ordre du jour de la réunion, déjà rempli. On relance, on trie, on avance ou on écarte.
import { direEcart, direRetour, titreFait } from "../phrases.mjs";
import { MOTIF, NOM_ETAPE, NOM_PROVENANCE } from "../suivi.mjs";
import { ajouterJours, anciennete, dateCourte, dateLongue, jourDe, jourSemaine, minuscule, pluriel } from "../outils.mjs";
import { Html, h } from "../web.mjs";
import { compteCourt, enUneLigne, gabarit, icone, lieu, metierNom, neuf, pourGarder, preuve, quand } from "./commun.mjs";
import { actions, modelesSuivi, phraseRetour } from "./suivi.mjs";

const sansAnnee = (j) => dateLongue(j).replace(/ \d{4}$/, "");
const PERIODES = [
  [1, "une semaine"],
  [2, "deux semaines"],
  [4, "un mois"],
];

// Une raison d'appeler, en une ligne : le fait, sa date, son annonce.
export const direRaison = (r, aujourdhui) =>
  r
    ? h`<p><strong>${r.titre}</strong>${r.suite ? h`<span class="suite">, ${r.suite}</span>` : ""}. ${r.date ? h`<span class="date">${quand(r.date, aujourdhui)}</span> ` : ""}${r.annonce ? preuve(r.annonce) : ""}</p>`
    : "";

const echeance = (x, aujourdhui) =>
  !x
    ? ""
    : x < aujourdhui
      ? h`<span class="retard">en retard de ${anciennete(x, aujourdhui)}</span>`
      : x === aujourdhui
        ? h`<strong>aujourd'hui</strong>`
        : h`${x <= ajouterJours(aujourdhui, 7) ? `${jourSemaine(x)} ` : "le "}${dateCourte(x, aujourdhui)}`;
function suite(ctx, g) {
  const v = g.suivi,
    vide = !v.suite && !v.echeance;
  return h`<div class="rang-suite">${v.suite || v.echeance ? h`<p><strong>${v.suite || "À revoir"}</strong>${v.echeance ? h`, ${echeance(v.echeance, ctx.aujourdhui)}` : ""}</p>` : h`<p class="vide">Rien de prévu</p>`}${g.qui ? h`<p class="meta">${icone("personne")}${g.qui}</p>` : ""}
    <a class="lien-bouton" href="/societe/${g.s.siren}/prevoir?retour=${encodeURIComponent(ctx.url.pathname + ctx.url.search)}" data-panneau="prevoir" data-valeurs="${JSON.stringify({ suite: v.suite || "", echeance: v.echeance || "", qui: v.qui || "", provenance: v.source || "veilleur" })}">${vide ? "Prévoir" : "Changer"}<span class="sr"> pour ${g.s.nom}</span></a></div>`;
}
const nom = (ctx, g, plus = "") =>
  h`<div class="rang-nom"><h4><a href="/societe/${g.s.siren}">${g.s.nom}</a></h4>${g.neuf ? neuf : ""}<p class="meta">${lieu(g.s)}</p><p class="meta">${enUneLigne(g.s)}</p>${plus}</div>`;
const rang = (ctx, g, milieu, droite, options = {}) =>
  h`<article class="rang" data-societe="${g.s.siren}">${nom(ctx, g, options.plus)}<div class="rang-fait">${milieu}</div>${droite}${actions(ctx, g.s, g.suivi, { retour: g.retour, court: true })}</article>`;
const suivie = (ctx, g) =>
  rang(
    ctx,
    g,
    h`${g.dernier ? h`<p>${g.frais ? h`<strong>${titreFait(g.dernier)}.</strong>` : h`${titreFait(g.dernier)}.`} <span class="date">${quand(g.dernier.date, ctx.aujourdhui)}</span> ${preuve(g.dernier.annonce)}</p>` : h`<p class="vide">Aucun mouvement lu.</p>`}${g.note ? h`<p class="note-courte">${g.note}</p>` : g.dossier ? h`<p class="meta">Dossier : ${minuscule(g.dossier)}</p>` : ""}`,
    suite(ctx, g),
  );

const aTrier = (g, aujourdhui) =>
  h`${direRaison(g.raison || { titre: titreFait(g.fait), date: g.fait.date, annonce: g.fait.annonce }, aujourdhui)}${g.autre ? h`<p class="meta">${g.autre.titre}${g.autre.suite ? `, ${g.autre.suite}` : ""}.${g.autre.date ? h` <span class="date">${quand(g.autre.date, aujourdhui)}</span>` : ""}</p>` : ""}`;
const deRetour = (g, aujourdhui) => {
  const r = g.retour;
  return phraseRetour(
    g,
    h`${r.cause === "comptes" || !r.date ? "" : h`<span class="date">${quand(r.date, aujourdhui)}</span> `}${r.cause === "mouvement" ? preuve(r.evenement.annonce) : ""}`,
  );
};
const bloc = (id, titre, n, texte, corps) =>
  h`<section class="bloc" aria-labelledby="${id}"><header class="bloc-tete"><h2 id="${id}">${titre} <span class="nombre">${n}</span></h2>${texte ? h`<p>${texte}</p>` : ""}</header>${corps}</section>`;

export function pageLundi(ctx, l) {
  const { aujourdhui, url } = ctx,
    encours = l.encours.reduce((n, [, x]) => n + x.length, 0),
    periode = PERIODES.find(([n]) => n === l.semaines)[1];
  const compte = [
      [l.prevues.length, "à relancer"],
      [l.revenues.length, "de retour"],
      [l.atrier.length, "à trier"],
      [encours, "en cours"],
    ].filter(([n]) => n),
    n = compte.reduce((a, [x]) => a + x, 0);
  const corps = h`<header class="page-tete lundi-tete"><div><h1>Lundi ${sansAnnee(l.jour)}</h1><p>${n ? h`L'ordre du jour de votre réunion : ${compte.map(([x, t], i) => h`${i ? (i === compte.length - 1 ? " et " : ", ") : ""}<strong>${x}</strong> ${t}`)}.` : "L'ordre du jour de votre réunion. Il est vide pour le moment."}</p></div>
      <div class="cote-a-cote"><button class="bouton petit avec-js" type="button" data-imprimer>${icone("imprimer")}Imprimer</button><a class="bouton petit" href="/lundi.csv${l.semaines > 1 ? `?semaines=${l.semaines}` : ""}">${icone("sortir")}Exporter vers Excel</a></div></header>
    ${l.prevues.length ? bloc("t-prevues", "À relancer", l.prevues.length, "", h`<div class="rangs">${l.prevues.map((g) => suivie(ctx, g))}</div>`) : ""}
    ${l.revenues.length ? bloc("t-revenues", "De retour", l.revenues.length, "Vous les aviez écartées. Ce qui vous gênait a changé.", h`<div class="rangs">${l.revenues.map((g) => rang(ctx, g, deRetour(g, aujourdhui), h`<div class="rang-suite">${compteCourt(g.examen)}</div>`))}</div>`) : ""}
    ${bloc(
      "t-atrier",
      "À trier",
      l.atrier.length,
      h`Elles remplissent vos critères et ont bougé depuis <span class="periodes">${PERIODES.map(([x, t]) => h`<a href="/lundi${x > 1 ? `?semaines=${x}` : ""}"${x === l.semaines ? new Html(' aria-current="true"') : ""}>${t}</a>`)}</span>`,
      l.atrier.length
        ? h`<div class="rangs">${l.atrier.map((g) => rang(ctx, g, aTrier(g, aujourdhui), h`<div class="rang-suite">${compteCourt(g.examen)}</div>`))}</div>`
        : h`<div class="creux"><p>${l.aucun ? h`Posez vos critères : les sociétés à trier arriveront ici toutes seules. <a class="pas-imprime" href="/criteres">Poser mes critères</a>` : h`Aucune nouvelle société dans vos critères depuis ${periode}.${l.semaines < 4 ? h` <a class="pas-imprime" href="/lundi?semaines=4">Regarder sur un mois</a>` : h` <a class="pas-imprime" href="/societes?criteres=1&amp;chez=neuves">Voir celles qui n'ont pas bougé</a>`}`}</p></div>`,
    )}
    ${bloc(
      "t-encours",
      "En cours",
      encours,
      "",
      encours || l.conclues.length
        ? h`${l.encours.filter(([, x]) => x.length).map(([cle, x]) => h`<div class="etape-groupe"><h3>${NOM_ETAPE[cle]} <span class="nombre">${x.length}</span></h3><div class="rangs">${x.map((g) => suivie(ctx, g))}</div></div>`)}${l.conclues.length ? h`<div class="etape-groupe"><h3>${NOM_ETAPE.conclue}${l.conclues.length > 1 ? "s" : ""} <span class="nombre">${l.conclues.length}</span></h3><p class="noms">${l.conclues.map((g, i) => h`${i ? ", " : ""}<a href="/societe/${g.s.siren}">${g.s.nom}</a>`)}</p></div>` : ""}`
        : ctx.u.visiteur
          ? pourGarder(
              ctx,
              "Votre pipeline tiendra ici",
              "Les sociétés que vous suivez, leur étape, qui s'en occupe et ce qui vient. La feuille se remplit toute seule pour la réunion. Il faut un compte pour les garder.",
            )
          : h`<div class="creux"><h3>${l.suivies ? "Tout est à relancer" : "Votre pipeline est vide"}</h3><p>${l.suivies ? "Vos sociétés suivies ont toutes une étape prévue cette semaine : elles sont plus haut." : h`Le bouton « Suivre » ajoute une société ici. Si vous tenez déjà une liste dans Excel, <a href="/liste">collez-la</a> : Veilleur la prend telle quelle.`}</p></div>`,
    )}
    ${l.changees.length ? bloc("t-decide", "Décidé depuis lundi dernier", l.changees.length, "", h`<ul class="decisions">${l.changees.map((x) => h`<li><a href="/societe/${x.siren}">${x.nom}</a> <span>${x.vers === "ecartee" ? `écartée : ${MOTIF.get(x.motif)?.dit || "sans motif"}` : x.vers === "retiree" ? "n'est plus suivie" : x.de && x.de !== "retiree" ? h`${minuscule(NOM_ETAPE[x.de])} ${icone("vers")} <strong>${minuscule(NOM_ETAPE[x.vers])}</strong>` : h`suivie, <strong>${minuscule(NOM_ETAPE[x.vers])}</strong>`}</span> <span class="meta">${x.par ? `${x.par}, ` : ""}${dateCourte(jourDe(x.quand), aujourdhui)}</span></li>`)}</ul>`) : ""}
    ${l.ecartees ? h`<p class="note-bas pas-imprime">${pluriel(l.ecartees, "société écartée reste surveillée", "sociétés écartées restent surveillées")}. <a href="/societes?chez=ecartees">Les voir</a></p>` : ""}`;
  return gabarit(ctx, {
    titre: `Lundi ${sansAnnee(l.jour)}`,
    actif: "lundi",
    corps,
    classe: "p-lundi",
    modeles: modelesSuivi(ctx, l.membres),
    vivante: true,
  });
}

/* La même feuille pour Excel : une ligne par société, dans l'ordre de la réunion. */
export const ENTETE_LUNDI = [
  "Rubrique",
  "SIREN",
  "Société",
  "Métier",
  "Ville",
  "CA (€)",
  "EBE (€)",
  "Comptes clos le",
  "Étape",
  "Qui",
  "Fait ou raison",
  "Date du fait",
  "Prochaine étape",
  "Pour le",
  "Source",
  "Note",
];
export function lignesLundi(l) {
  const n = (v) => (v == null ? "" : String(Math.round(v)));
  const base = (rubrique, g, etape, fait, date) => [
    rubrique,
    g.s.siren,
    g.s.nom,
    metierNom(g.s),
    g.s.ville,
    n(g.s.ca),
    n(g.s.ebe),
    g.s.cloture,
    etape,
    g.qui || "",
    fait || "",
    date || "",
    g.suivi?.suite || "",
    g.suivi?.echeance || "",
    g.suivi?.source ? NOM_PROVENANCE[g.suivi.source] || "" : "",
    g.note || "",
  ];
  const suivie = (rubrique, g) => base(rubrique, g, NOM_ETAPE[g.suivi.statut], g.dernier && titreFait(g.dernier), g.dernier?.date);
  return [
    ...l.prevues.map((g) => suivie("À relancer", g)),
    ...l.revenues.map((g) => {
      const d = direRetour(g.suivi, g.retour);
      return base("De retour", g, direEcart(g.suivi), d.titre, g.retour.date);
    }),
    ...l.atrier.map((g) =>
      base(
        "À trier",
        g,
        "",
        [
          g.raison ? [g.raison.titre, g.raison.suite].filter(Boolean).join(", ") : titreFait(g.fait),
          g.autre && [g.autre.titre, g.autre.suite].filter(Boolean).join(", "),
        ]
          .filter(Boolean)
          .join(". "),
        g.fait.date,
      ),
    ),
    ...l.encours.flatMap(([, x]) => x.map((g) => suivie("En cours", g))),
    ...l.conclues.map((g) => suivie("Conclue", g)),
  ];
}
