// Le mot du matin, tel qu'il partirait par mail.
import { dateLongue } from "../outils.mjs";
import { h } from "../web.mjs";
import { gabarit } from "./commun.mjs";

export function pageMot(ctx, { mot, anciens, branche }) {
  const lettre = (c) =>
    h`<article class="lettre"><h2>${c.objet}</h2><p class="meta">${dateLongue(c.jour)}. ${c.lues}.</p>${c.sections.map((s) => h`<h3>${s.titre}</h3>${s.societes.map((x) => h`<div class="lettre-societe"><p><a href="/societe/${x.siren}"><strong>${x.nom}</strong></a><br><span class="meta">${[x.lieu, x.chiffres].filter(Boolean).join(". ")}</span></p>${x.faits.map((f) => h`<p><strong>${f.titre}.</strong> ${f.suite}</p>`)}</div>`)}`)}</article>`;
  const corps = h`<header class="page-tete"><h1>Mot du matin</h1><p>${branche ? "Il part chaque matin où quelque chose a bougé. Rien à dire, rien d'envoyé." : "Ce que votre équipe recevrait par mail les matins où quelque chose a bougé. L'envoi n'est pas branché : pour l'instant, il se lit ici."}</p></header>
    ${mot ? lettre(mot) : h`<div class="creux"><h3>Rien de nouveau ce matin</h3><p>Aucune société dans vos critères ou vos suivis n'a bougé. Dans ce cas, aucun mail ne part.</p></div>`}
    ${anciens.length ? h`<section class="bloc"><header class="bloc-tete"><h2>Les précédents</h2></header>${anciens.map((a) => h`<details class="replie"><summary><span>${dateLongue(a.jour)}, ${a.objet}</span></summary>${lettre(JSON.parse(a.contenu))}</details>`)}</section>` : ""}`;
  return gabarit(ctx, { titre: "Mot du matin", actif: "mot", corps, classe: "p-etroit" });
}
