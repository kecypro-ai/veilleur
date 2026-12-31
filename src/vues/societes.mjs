// La liste des sociétés : filtrer, trier, exporter, et ajouter celle qui manque.
import { comptesVieux, MOUVEMENTS } from "../criteres.mjs";
import { METIERS, REGIONS, tranche } from "../metiers.mjs";
import { CHEZ_VOUS, TRIS } from "../selection.mjs";
import { direEcart, direEvenement } from "../phrases.mjs";
import { NOM_ETAPE } from "../suivi.mjs";
import { entier, millions, part, pluriel, sirenEcrit, variation } from "../outils.mjs";
import { Html, h } from "../web.mjs";
import { an, champJeton, compteCourt, gabarit, icone, lieu, manque, quand, vide } from "./commun.mjs";

const PAR_PAGE = 50;
const choix = (nom, titre, valeur, options) =>
  h`<label class="filtre${String(valeur ?? "") ? " filtre-actif" : ""}"><span>${titre}</span><select name="${nom}" data-envoi>${options.map(([v, t]) => h`<option value="${v}"${String(valeur ?? "") === String(v) ? new Html(" selected") : ""}>${t}</option>`)}</select></label>`;
const case_ = (nom, titre, coche) =>
  h`<label class="case"><input type="checkbox" name="${nom}" value="1"${coche ? new Html(" checked") : ""} data-envoi><span>${titre}</span></label>`;
const avec = (p, change) => {
  const n = new URLSearchParams(p);
  for (const k of ["ok", "erreur", "sur"]) n.delete(k);
  for (const [k, v] of Object.entries(change)) v == null ? n.delete(k) : n.set(k, v);
  const t = n.toString();
  return `/societes${t ? `?${t}` : ""}`;
};
const MILLIONS = (l, tous = "Tous") => [["", tous], ...l.map((n) => [String(n), `${String(n).replace(".", ",")} M€ et plus`])];

export function pageSocietes(ctx, r, dernierMouvement) {
  const p = ctx.url.searchParams,
    { filtres: f, lignes, tri, montant } = r,
    pages = Math.max(1, Math.ceil(lignes.length / PAR_PAGE)),
    page = Math.min(Math.max(1, Number(p.get("page")) || 1), pages),
    vues = lignes.slice((page - 1) * PAR_PAGE, page * PAR_PAGE);
  const filtree = [...p.keys()].some((k) => !["tri", "sens", "page", "ok", "erreur", "sur"].includes(k) && p.get(k));
  const entete = (cle, num) => {
    const actif = tri === cle,
      sens = actif ? (montant ? "desc" : "asc") : null;
    return h`<th scope="col" class="${num ? "num" : ""}"${actif ? new Html(` aria-sort="${montant ? "ascending" : "descending"}"`) : ""}><a href="${avec(p, { tri: cle, sens, page: null })}">${TRIS[cle][0]}${actif ? icone(montant ? "monter" : "descendre") : ""}</a></th>`;
  };
  const nombre = (cle, valeur, dire, absent = "–") =>
    h`<td class="num" data-nom="${TRIS[cle][0]}">${valeur != null ? dire(valeur) : vide(absent)}</td>`;
  const corps = h`<header class="page-tete"><h1>Sociétés</h1><p>${entier(r.total)} sociétés françaises rentables, dans le logiciel, l'informatique et les métiers voisins. Une société manque ? <a href="/ajouter${f.q ? `?q=${encodeURIComponent(f.q)}` : ""}">Ajoutez-la</a>, ou <a href="/liste">collez toute votre liste</a>.</p></header>
    <form class="filtres" action="/societes" method="get" data-filtres>
      ${f.q ? h`<label class="filtre filtre-q filtre-actif"><span>Nom ou SIREN</span><input type="search" name="q" value="${f.q}" maxlength="80"></label>` : ""}
      ${choix("metier", "Métier", f.metier, [["", "Tous"], ...METIERS.map((m) => [m.cle, m.nom])])}
      ${choix("ca", "CA", p.get("ca"), MILLIONS([2, 5, 10, 20, 50, 100]))}
      ${choix("ebe", "EBE", p.get("ebe"), MILLIONS([0.5, 1, 2, 5, 10, 20]))}
      ${choix("croissance", "Croissance", p.get("croissance"), [
        ["", "Toutes"],
        ["0", "En hausse"],
        ["10", "10 % et plus"],
        ["20", "20 % et plus"],
        ["30", "30 % et plus"],
        ["50", "50 % et plus"],
      ])}
      ${choix("investisseur", "Investisseur probable", p.get("investisseur"), [
        ["", "Peu importe"],
        ["0", "Oui"],
        ["3", "Depuis 3 ans"],
        ["5", "Depuis 5 ans"],
        ["7", "Depuis 7 ans"],
      ])}
      ${choix("mouvement", "Mouvement récent", f.mouvement, [["", "Peu importe"], ...MOUVEMENTS.map((m) => [m.cle, m.nom])])}
      ${
        f.mouvement
          ? choix("depuis", "Depuis", f.depuis, [
              ["30", "30 jours"],
              ["90", "3 mois"],
              ["180", "6 mois"],
              ["365", "1 an"],
              ["730", "2 ans"],
            ])
          : ""
      }
      ${choix("region", "Région", f.region, [["", "Toutes"], ...Object.entries(REGIONS).map(([k, v]) => [k, v])])}
      ${ctx.u.visiteur ? "" : choix("chez", "Chez vous", f.chez, CHEZ_VOUS)}
      <div class="cases">${r.sans ? "" : case_("criteres", "Seulement celles qui remplissent tous mes critères", f.criteres)}${case_("filiales", "Montrer aussi les filiales probables", f.filiales)}</div>
      ${p.get("tri") ? h`<input type="hidden" name="tri" value="${tri}">` : ""}${p.get("sens") ? h`<input type="hidden" name="sens" value="${p.get("sens")}">` : ""}
      <button class="bouton petit sans-js">Filtrer</button>
    </form>
    <div class="resultat"><p role="status"><strong>${pluriel(lignes.length, "société")}</strong>${tri === "criteres" && lignes.length > 1 ? h`<span class="meta">, d'abord celles qui remplissent le plus de critères</span>` : ""}${filtree ? h` <a href="/societes">Effacer les filtres</a>` : ""}</p>
      <div class="resultat-actions"><a class="bouton petit" href="${avec(p, { page: null }).replace("/societes", "/societes.csv")}">${icone("sortir")}Exporter vers Excel</a></div></div>
    ${
      vues.length
        ? h`<div class="defile liste"><table class="tableau societes"><thead><tr>${entete("nom")}${entete("cloture", 1)}${entete("ca", 1)}${entete("croissance", 1)}${entete("ebe", 1)}${entete("marge_ebe", 1)}${entete("ebit", 1)}${entete("investisseur")}${entete("dernier")}${r.sans ? h`<th scope="col">Chez vous</th>` : entete("criteres")}</tr></thead><tbody>
      ${vues.map((s) => {
        const e = dernierMouvement(s.siren),
          suivi = r.suivis.get(s.siren),
          vieux = comptesVieux(s, ctx.aujourdhui);
        return h`<tr data-societe="${s.siren}"${vieux ? new Html(' class="vieux"') : ""}>
        <th scope="row"><a href="/societe/${s.siren}">${s.nom}</a><span class="meta">${lieu(s)}${s.filiale ? ", filiale probable" : ""}</span></th>
        <td class="num" data-nom="Comptes">${s.cloture ? h`${an(s.cloture)}${s.mois ? h`<span class="meta">${s.mois} mois</span>` : ""}` : vide("–")}</td>${nombre("ca", s.ca, millions, manque(s))}${nombre("croissance", s.croissance, variation)}${nombre("ebe", s.ebe, millions)}${nombre("marge_ebe", s.marge_ebe, part)}${nombre("ebit", s.ebit, millions)}
        <td data-nom="Investisseur probable" class="investisseur">${s.inv_depuis ? `depuis ${s.inv_depuis.slice(0, 4)}` : vide("aucun repéré")}</td>
        <td data-nom="Dernier mouvement" class="mouvement">${e ? h`<span>${direEvenement(e).titre}</span> ${quand(e.date, ctx.aujourdhui)}` : vide("aucun")}</td>
        <td data-nom="${r.sans ? "Chez vous" : "Vos critères"}" class="chez">${suivi ? h`<span class="etiquette">${suivi.statut === "ecartee" ? direEcart(suivi) : NOM_ETAPE[suivi.statut]}</span>` : ""}${suivi?.statut === "ecartee" ? "" : compteCourt(r.examens.get(s.siren))}</td></tr>`;
      })}</tbody></table></div>
      ${pages > 1 ? h`<nav class="pages" aria-label="Pages">${page > 1 ? h`<a class="bouton petit" rel="prev" href="${avec(p, { page: page - 1 })}">Précédente</a>` : ""}<span>Page ${page} sur ${pages}</span>${page < pages ? h`<a class="bouton petit" rel="next" href="${avec(p, { page: page + 1 })}">Suivante</a>` : ""}</nav>` : ""}`
        : h`<div class="creux"><h3>Aucune société ne correspond</h3><p>${f.q ? h`Rien pour « ${f.q} » parmi les sociétés surveillées. Elle existe peut-être dans le registre national : ajoutez-la, Veilleur relira tout son passé.` : "Enlevez un filtre pour en voir plus."}</p>${f.q ? h`<a class="bouton" href="/ajouter?q=${encodeURIComponent(f.q)}">Chercher dans le registre</a>` : h`<a class="bouton" href="/societes">Effacer les filtres</a>`}</div>`
    }`;
  return gabarit(ctx, { titre: "Sociétés", actif: "societes", corps, classe: "p-liste" });
}

export const ENTETE_CSV = [
  "SIREN",
  "Société",
  "Métier",
  "Ville",
  "Région",
  "Salariés",
  "Comptes clos le",
  "Durée (mois)",
  "CA (€)",
  "Croissance (%)",
  "Facturé dans l'année (€)",
  "Hausse du facturé (%)",
  "EBE (€)",
  "Marge d'EBE (%)",
  "EBIT (€)",
  "Résultat net (€)",
  "CA du groupe entier (€)",
  "Comptes du groupe clos le",
  "Trésorerie nette (€)",
  "Bilan clos le",
  "Investisseur probable depuis",
  "Dernier prix payé, au moins (€)",
  "Prix payé le",
  "Dernière baisse de capital",
  "Baisse (%)",
  "Points à vérifier",
  "Filiale probable",
  "Critères remplis",
  "Étape",
  "Prochaine étape",
  "Pour le",
  "Fiche officielle",
];
const n = (v, d = 0) => (v == null ? "" : String(Number(v.toFixed(d))).replace(".", ",")),
  pc = (v) => n(v == null ? null : v * 100, 1);
export const ligneCsv = (s, x, suivi, lien) => [
  s.siren,
  s.nom,
  METIERS.find((m) => m.cle === s.metier)?.nom || "",
  s.ville,
  REGIONS[s.region],
  tranche(s.effectif)?.court || "",
  s.cloture,
  s.cloture ? s.mois || 12 : "",
  n(s.ca),
  pc(s.croissance),
  n(s.facture),
  pc(s.facture_hausse),
  n(s.ebe),
  pc(s.marge_ebe),
  n(s.ebit),
  n(s.rn),
  n(s.groupe_ca),
  s.groupe_le,
  n(s.nette),
  s.bilan_le,
  s.inv_depuis,
  n(s.prix),
  s.prix_le,
  s.baisse_date,
  pc(s.baisse),
  s.nb_cloche,
  s.filiale ? "oui" : "",
  x?.total ? `${x.oui} sur ${x.total}` : "",
  suivi ? (suivi.statut === "ecartee" ? direEcart(suivi) : NOM_ETAPE[suivi.statut]) : "",
  suivi?.suite || "",
  suivi?.echeance || "",
  lien,
];

/* Ajouter une société, ou en lier une à une fiche. */
export function pageAjouter(ctx, { q, resultats, pour, propositions, erreur, personnes }) {
  const ligne = (x) =>
    h`<li><div><strong>${x.nom}</strong><span>${[x.metier, x.ville, sirenEcrit(x.siren), x.etat === "C" ? "fermée" : ""].filter(Boolean).join(", ")}</span></div><form method="post" action="/ajouter" data-attente="Lecture de ses annonces depuis 2010">${champJeton(ctx)}<input type="hidden" name="siren" value="${x.siren}">${pour ? h`<input type="hidden" name="pour" value="${pour.siren}">` : ""}<button class="bouton petit">${pour ? "Lier" : x.connue ? "Ouvrir" : "Ajouter"}<span class="sr"> ${x.nom}</span></button></form></li>`;
  const corps = h`<header class="page-tete"><h1>${pour ? h`Lier une société à ${pour.nom}` : "Ajouter une société"}</h1><p>${pour ? "La holding d'un fondateur, ou la société qui porte la part d'un fonds. Chaque nuit, Veilleur regardera aussi celle-là." : h`N'importe quelle société française, quelle que soit sa taille. Veilleur relit ses annonces depuis 2010, puis la surveille chaque nuit. Vous en avez plusieurs ? <a href="/liste">Collez votre liste</a>.`}</p></header>
    <form class="grande-recherche" action="/ajouter" method="get" role="search">${pour ? h`<input type="hidden" name="pour" value="${pour.siren}">` : ""}<label for="q">Nom ou SIREN</label><div><input id="q" name="q" type="search" value="${q}" maxlength="80" autocomplete="off" required${q ? "" : new Html(" autofocus")}><button class="bouton plein">Chercher</button></div></form>
    ${erreur ? h`<p class="annonce annonce-non" role="alert">${icone("alerte")}${erreur}</p>` : ""}
    ${propositions?.length ? h`<section class="bloc"><header class="bloc-tete"><h2>Écrites dans le registre</h2><p>Les sociétés qui président ou siègent chez ${pour.nom}.</p></header><ul class="resultats">${propositions.map(ligne)}</ul></section>` : ""}
    ${resultats ? (resultats.length ? h`<section class="bloc"><header class="bloc-tete"><h2>Dans le registre national</h2></header><ul class="resultats">${resultats.map(ligne)}</ul></section>` : h`<div class="creux"><h3>Rien trouvé</h3><p>Vérifiez l'orthographe, ou collez les neuf chiffres du SIREN.</p></div>`) : ""}
    ${personnes ? h`<p class="note-bas">${pluriel(personnes, "entreprise individuelle n'est pas montrée", "entreprises individuelles ne sont pas montrées")} : elles portent le nom d'une personne.</p>` : ""}`;
  return gabarit(ctx, { titre: pour ? "Lier une société" : "Ajouter une société", actif: "societes", corps, classe: "p-etroit" });
}
