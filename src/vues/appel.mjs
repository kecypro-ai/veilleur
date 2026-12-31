// La fiche d'appel : une page, à lire avant de décrocher, faite pour être imprimée.
import { detention, direOperation, lus, prixLu, souscripteursLus } from "../actes.mjs";
import { detteDiverse } from "../liasse.mjs";
import { inconnus, questions, serieDe } from "../appel.mjs";
import { effectif, forme } from "../metiers.mjs";
import { direCloche, direEvenement, direRetour } from "../phrases.mjs";
import { NOM_ETAPE } from "../suivi.mjs";
import { auMoins, dateLongue, millions, moisAnnee, montant, part, sirenEcrit, variation } from "../outils.mjs";
import { h } from "../web.mjs";
import { enTete, fonction, gabarit, icone, metierNom, preuve, quand, vide } from "./commun.mjs";
import { notesComptes } from "./fiche.mjs";
import { direRaison } from "./lundi.mjs";

const LIGNES = [
  ["CA", (e) => e.ca, millions],
  ["Croissance", (e) => e.croissance ?? (e.saut || e.heurt ? "n.s." : null), (x) => (x === "n.s." ? x : variation(x))],
  ["EBE", (e) => e.ebe, millions],
  ["Marge d'EBE", (e) => (e.ebe != null && e.ca > 0 && Math.abs(e.ebe) <= e.ca ? e.ebe / e.ca : null), part],
  ["EBIT", (e) => e.ebit, millions],
  ["Résultat net", (e) => e.rn, millions],
  ["Trésorerie nette", (e) => e.detail?.nette, montant],
];
const partie = (titre, corps, classe = "") => h`<section class="appel-partie ${classe}"><h2>${titre}</h2>${corps}</section>`;

export function pageAppel(ctx, f) {
  const { s, suivi } = f,
    serie = serieDe(f),
    S = serie.slice(-5),
    L = f.raisons.slice(0, f.retour ? 2 : 3),
    revient = f.retour ? direRetour(suivi, f.retour) : null;
  // un prix lu dans un acte validé remplace celui que les bilans laissaient supposer
  const l = lus(f),
    prix = prixLu(f, l),
    sous = souscripteursLus(f, l),
    actes = [...new Set([prix, sous?.op, ...l.filter((o) => o.verse)])].filter(Boolean).slice(0, 2).map(direOperation);
  const detient = detention(f),
    enPlace = f.organes.filter((o) => !o.parti && o.role !== "commissaire"),
    racontes = new Set(l.flatMap((o) => [o.baisse?.annonce, o.hausse?.annonce])),
    bouge = f.evenements
      .filter((e) => ["capital_baisse", "capital_hausse", "capital_croise"].includes(e.nature) && !racontes.has(e.annonce))
      .slice(0, detient ? 0 : 3),
    graves = s.cloche.slice(0, 4);
  const corps = h`<p class="retour"><a href="/societe/${s.siren}">${icone("retour")}La fiche complète</a></p>
    <article class="appel">
      <header class="appel-tete" data-societe="${s.siren}"><div><h1>${s.nom}</h1><p>${[metierNom(s), s.ville, s.creation ? `créée en ${s.creation.slice(0, 4)}` : "", effectif(s.effectif)].filter(Boolean).join(", ")}.</p><p class="meta">${[forme(s.nature), `SIREN ${sirenEcrit(s.siren)}`, s.naf ? `activité ${s.naf}` : ""].filter(Boolean).join(", ")}</p></div>
        <div class="appel-suivi"><button class="bouton petit avec-js" type="button" data-imprimer>${icone("imprimer")}Imprimer</button><p class="meta">Fiche du ${dateLongue(ctx.aujourdhui)}${suivi && suivi.statut !== "ecartee" ? h`<br>${NOM_ETAPE[suivi.statut]}${f.membres.get(suivi.qui) ? `, suivie par ${f.membres.get(suivi.qui)}` : ""}` : ""}</p></div></header>
      ${partie("Pourquoi l'appeler maintenant", revient || L.length ? h`<ul class="appel-raisons">${revient ? h`<li><p><strong>${revient.titre}.</strong> ${revient.suite}</p></li>` : ""}${L.map((r) => h`<li>${direRaison(r, ctx.aujourdhui)}</li>`)}</ul>` : h`<p>Aucun fait récent. Mieux vaut une raison datée : suivez-la, Veilleur vous dira quand quelque chose bouge.</p>`)}
      ${partie(S.length > 1 ? `${["", "", "Deux", "Trois", "Quatre", "Cinq"][S.length]} ans de comptes` : "Comptes", S.length ? h`<div class="defile"><table class="tableau comptes"><thead><tr><th scope="col">Exercice</th>${S.map((e) => h`<th scope="col">${enTete(e)}</th>`)}</tr></thead><tbody>${LIGNES.filter(([, v]) => S.some((e) => v(e) != null)).map(([nom, v, dire]) => h`<tr><th scope="row">${nom}</th>${S.map((e) => h`<td>${v(e) != null ? dire(v(e)) : vide("–")}</td>`)}</tr>`)}</tbody></table></div><p class="note-bas">${notesComptes(S, f.comptes.exercices, s)}${S.some((e) => e.detail?.nette != null) ? ` Trésorerie nette : caisse et placements, moins les dettes financières du bilan.${detteDiverse(S.findLast((e) => e.detail?.nette != null)?.detail) && S.findLast((e) => e.detail?.nette != null).detail.nette < 0 ? " Ici, cette dette est surtout dans la case « divers », pas dans celle des banques." : ""}` : ""}</p>` : h`<p>Aucun compte lisible.</p>`)}
      <div class="deux">
        ${partie(
          "Au capital",
          h`<ul class="simple">${
            detient
              ? h`<li><strong>${detient.lignes
                  .filter((x) => !/non nommée/.test(x.nom))
                  .slice(0, 4)
                  .map((x) => `${x.nom}${x.part != null ? ` ${part(x.part, 1)}` : ""}`)
                  .join(", ")}</strong><span>au ${dateLongue(detient.cloture)}, d'après ses comptes</span></li>`
              : ""
          }${enPlace.slice(0, 5).map((o) => h`<li><strong>${o.nom}</strong><span>${fonction(o)}, d'après le registre</span></li>`)}${s.inv_depuis && !sous && !detient ? h`<li><strong>Un investisseur, ${s.inv_preuve === "aucune" ? "peut-être" : "probablement"}</strong><span>depuis ${moisAnnee(s.inv_depuis)}, quand le capital a monté de ${part(s.inv_hausse, 1)}</span></li>` : ""}${actes.map((d) => h`<li><strong>${d.titre}</strong><span>${d.suite}${d.prix ? `, soit ${d.prix}${d.calcule ? ` (${d.calcule})` : ""}` : ", d'après l'acte"}. ${d.qui}</span></li>`)}${s.prix && !prix ? h`<li><strong>Au moins ${auMoins(s.prix)} pour toute la société</strong><span>en ${moisAnnee(s.prix_le)}, au prix des actions créées alors</span></li>` : ""}${bouge.map((e) => h`<li><strong>${direEvenement(e).titre}</strong><span>${quand(e.date, ctx.aujourdhui)} ${preuve(e.annonce)}</span></li>`)}${!enPlace.length && !s.inv_depuis && !bouge.length && !detient && !actes.length ? h`<li><span>Aucune société dans le registre, aucun mouvement du capital depuis 2010.</span></li>` : ""}</ul>`,
        )}
        ${partie("Ce qui cloche", graves.length ? h`<ul class="cloches">${graves.map((c) => h`<li class="cloche cloche-${c.gravite}">${icone(c.gravite > 1 ? "alerte" : "inconnu")}<span>${direCloche(c)}</span></li>`)}</ul>` : h`<p>Rien trouvé dans les sources publiques au ${dateLongue(s.calcule)}.</p>`)}
      </div>
      <div class="deux">
        ${partie("Questions à poser", h`<ol class="appel-questions">${questions(f, serie, ctx.aujourdhui).map((q) => h`<li>${q}</li>`)}</ol>`)}
        <div class="appel-cote">${partie("Ce qu'on ne sait pas", h`<ul class="puces">${inconnus(f, serie).map((t) => h`<li>${t}</li>`)}</ul>`)}
          <section class="appel-partie appel-notes" aria-hidden="true"><h2>Notes</h2><i></i><i></i><i></i><i></i><i></i></section></div>
      </div>
    </article>`;
  return gabarit(ctx, { titre: `Fiche d'appel, ${s.nom}`, actif: "societes", corps, classe: "p-appel" });
}
