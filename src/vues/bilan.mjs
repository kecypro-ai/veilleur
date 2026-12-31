// Ce que disent les autres sources publiques : le bilan ligne par ligne, la maison mère déclarée, les marchés publics, l'effectif.
// Chaque chiffre porte sa date de clôture et la case du formulaire d'où il vient. Ce qui manque est dit, jamais deviné.
import { convention } from "../conventions.mjs";
import { CONTROLES, detteDiverse, tableauDetaille, unitesDe } from "../liasse.mjs";
import { tranche } from "../metiers.mjs";
import { direDettes, finExercice, indicesDette, reserveDettes } from "../phrases.mjs";
import { lienLei } from "../sources/gleif.mjs";
import { PAGE as PAGE_BILANS } from "../sources/bilans.mjs";
import { lienMarches } from "../sources/marches.mjs";
import { lienTravail } from "../sources/travail.mjs";
import { calmer, colonne, dateLongue, entier, euros, montant, part, pluriel, variation } from "../outils.mjs";
import { h } from "../web.mjs";
import { enTete, icone, vide } from "./commun.mjs";

const dehors = (url, texte) => h`<a href="${url}" target="_blank" rel="noopener noreferrer">${texte}</a>`;

// [nom, cases du formulaire, valeur, écriture, ligne forte]
const LIGNES = [
  ["Trésorerie et placements", "CF + CD", (d) => d.tresorerie, montant],
  ["Dettes financières", "DS à DV", (d) => d.dettes, montant],
  ["dont banques", "DU", (d) => (d.dettes ? d.banques : null), montant, "sous"],
  ["dont obligations", "DS + DT", (d) => d.obligations || null, montant, "sous"],
  ["dont divers", "DV", (d) => (d.dettes ? d.divers : null), montant, "sous"],
  ["Intérêts payés, par an", "GR", (d) => (d.dettes >= 1e5 ? d.taux : null), (v) => part(v, 1), "sous"],
  ["Trésorerie nette", "", (d) => d.nette, montant, "forte"],
  ["Encaissé d'avance", "EB", (d) => d.avance || null, montant],
  ["Facturé dans l'année", "FL + hausse de EB", (d) => d.facture, montant],
  ["Hausse du facturé", "", (d) => d.facture_hausse, (v) => variation(v)],
  ["Fonds propres", "DL", (d) => d.propres, montant],
  ["Capital et primes", "DA + DB", (d) => d.apports, montant],
  ["Sorti vers les actionnaires", "estimé", (d) => (d.flux < 0 ? -d.flux : null), montant],
  ["Entré par les actionnaires", "estimé", (d) => (d.flux > 0 ? d.flux : null), montant],
  ["Titres d'autres sociétés", "CU", (d) => (d.titres_nets > 0.05 * d.total ? d.titres_nets : null), montant],
  ["Prêté à d'autres sociétés", "BB + BF", (d) => (d.prets > 0.02 * d.total ? d.prets : null), montant],
  ["Autres créances", "BZ", (d) => (d.creances > 0.15 * d.total ? d.creances : null), montant],
  ["Part de l'export", "FK / FL", (d) => d.export, (v) => part(v)],
  ["Salaires et charges sociales", "FY + FZ", (d) => (Math.abs(d.salaires) >= 1000 ? d.salaires : null), montant],
  ["Développement mis à l'actif", "FN", (d) => d.immobilisee || null, montant],
  ["EBE sans ce développement", "", (d) => (d.immobilisee && d.ebe != null ? d.ebe - d.immobilisee : null), montant],
];

// Le dernier exercice où des titres d'autres sociétés sont entrés au bilan pour un gros montant : souvent ce qui explique la dette.
function achatDeTitres(S) {
  for (let i = S.length - 1; i > 0; i--) {
    const a = S[i - 1].detail,
      z = S[i].detail,
      plus = (z.titres || 0) - (a.titres || 0);
    if (a.forme === "C" && z.forme === "C" && a.titres != null && plus >= Math.max(1e6, 0.2 * (z.total || Infinity)))
      return { e: S[i], plus, dettes: z.dettes != null && a.dettes != null ? z.dettes - a.dettes : 0 };
  }
  return null;
}
// Ce que l'équipe a lu dans des comptes complets : la dernière clôture, et celle du bilan affiché si elle est différente.
const lectures = (f, cloture = null) =>
  [...new Set([f.dettesLues[0], f.dettesLues.find((l) => l.cloture === cloture)])]
    .filter((l) => l && direDettes(l).length)
    .map((l) => {
      const [un, ...suite] = direDettes(l);
      return h`<p class="bilan-suite">D'après ses comptes complets au ${dateLongue(l.cloture)}, lus par votre équipe, <strong>${un}</strong>. ${[...suite.map((t) => `${t}.`), reserveDettes(l)].filter(Boolean).join(" ")} <a class="preuve" href="/societe/${f.s.siren}/acte/${l.acte}">les comptes${l.page ? `, p. ${l.page}` : ""}</a></p>`;
    });
function phraseBilan(e, S, chef, f) {
  // une petite dette n'a pas besoin d'explication
  const d = e.detail,
    pese = d.dettes >= Math.max(1e5, 0.02 * (d.total || 0)),
    diverse = pese && detteDiverse(d),
    autres = pese && (d.divers || 0) + (d.obligations || 0) > 0,
    achat = achatDeTitres(S),
    repondu = f.dettesLues.some((l) => l.cloture === e.cloture && l.groupe != null && l.accord === "juste");
  return h`<p class="bilan-phrase${diverse || achat ? " serree" : ""}">Au ${dateLongue(e.cloture)}, <strong>${montant(d.tresorerie)}</strong> de trésorerie et <strong>${d.dettes ? montant(d.dettes) : "aucune"}</strong> ${d.dettes ? "de dettes financières" : "dette financière"}${d.dettes && d.banques != null && autres ? h`, dont ${d.banques ? h`<strong>${montant(d.banques)}</strong>${diverse ? " seulement" : ""}` : "rien"} dans la case des banques` : ""}${d.nette < 0 ? h`, soit <strong>${montant(-d.nette)}</strong> de dette nette${d.ebe > 0 && !e.mois && !diverse ? `, ${(-d.nette / d.ebe).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} fois l'EBE du même exercice` : ""}` : ""}.${d.avance > 0.05 * (e.ca || Infinity) ? h` <strong>${montant(d.avance)}</strong> étaient déjà encaissés pour des services pas encore rendus.` : ""}</p>
    ${lectures(f, e.cloture)}
    ${diverse && !repondu ? h`<p class="bilan-suite">Le reste est dans la case « divers », qui mélange prêts du groupe, comptes d'associés, emprunts participatifs, et parfois des emprunts mal rangés. ${indicesDette({ montant: d.divers, participatifs: d.participatifs, taux: d.taux, chef })} Le bilan ne nomme pas le prêteur. La part du groupe et des associés est dans le PDF des comptes, page « État des échéances ». <a class="pas-imprime" href="/societe/${f.s.siren}/actes?genre=comptes">Relever cette page</a></p>` : ""}
    ${achat ? h`<p class="bilan-suite">Sur l'exercice ${finExercice(achat.e.cloture)}, <strong>${montant(achat.plus)}</strong> de titres d'autres sociétés sont entrés au bilan${achat.dettes >= 0.3 * achat.plus ? h`, et <strong>${montant(achat.dettes)}</strong> de dettes financières en plus` : ""}.</p>` : ""}`;
}
const etatControles = (c) => {
  const faux = c.filter((x) => !x.ok);
  return h`<span class="etat${faux.length ? " etat-alerte" : ""}">${icone(faux.length ? "alerte" : "oui")}${c.length - faux.length} sur ${c.length}</span>`;
};

// Une somme fausse retire les chiffres qui en dépendent. Un capital différent de celui des annonces ne retire rien : il se signale.
const direFaux = (e, c) =>
  c.cle === "capital"
    ? `Exercice ${finExercice(e.cloture)} : le capital est de ${euros(c.annonce + c.ecart)} au bilan et de ${euros(c.annonce)} dans la dernière annonce légale. Une opération n'a peut-être pas été publiée.`
    : `Exercice ${finExercice(e.cloture)} : ${CONTROLES[c.cle]}, sauf ici, à ${montant(Math.abs(c.ecart))} près. Veilleur ne montre pas les chiffres qui en dépendent.`;

export function blocBilan(f, serie, bloc) {
  const S = serie.filter((e) => e.detail).slice(-6),
    lu = f.sources.get("bilans"),
    publie = lu?.publie ? dateLongue(lu.publie) : "",
    aide = "Les postes que le tableau des comptes ne donne pas, tirés du bilan lui-même.";
  const zone = (corps, options) => h`<div id="bilan" data-vivante>${bloc("Trésorerie et dettes", corps, options)}</div>`;
  // elle vient d'être ajoutée : un programme à part lit le reste, la page attend avec lui
  if (!S.length && !f.s.bilans)
    return zone(
      !f.s.complete && Date.now() - Date.parse(f.s.ajout) < 10 * 60e3
        ? h`<p class="recent" data-encours>${icone("horloge")}<span>Lecture du bilan, des marchés publics et de la maison mère. Comptez une minute, la page se met à jour toute seule.</span></p>`
        : h`<p class="vide-bloc">Son bilan détaillé n'a pas encore été lu. Il le sera cette nuit.</p>${lectures(f)}`,
    );
  if (!S.length)
    return zone(
      h`<p class="vide-bloc">Aucun bilan détaillé de cette société dans le fichier public${publie ? ` du ${publie}` : ""}. Elle les garde confidentiels, ou son dernier dépôt est plus récent que le fichier.</p>${lectures(f)}`,
    );
  const fin = S.findLast((e) => e.detail.nette != null),
    dernier = serie.at(-1),
    faux = S.flatMap((e) => e.detail.controles.filter((c) => !c.ok).map((c) => [e, c])),
    preteurs = S.some((e) => (e.detail.divers || 0) + (e.detail.obligations || 0) > 0),
    lignes = LIGNES.filter(([, , v, , genre]) => (genre !== "sous" || preteurs) && S.some((e) => v(e.detail) != null)),
    sansCaisse = S.filter((e) => e.detail.tresorerie == null);
  const notes = [
    dernier.cloture > S.at(-1).cloture ? `L'exercice ${finExercice(dernier.cloture)} n'est pas encore dans ce fichier.` : "",
    sansCaisse.length
      ? `Trésorerie absente en ${sansCaisse.map((e) => e.cloture.slice(0, 4)).join(", ")} : ${sansCaisse.every((e) => e.detail.forme === "S") ? "le fichier public ne la donne pas pour les comptes simplifiés" : "la case manque, ou ses sommes ne tombent pas juste"}.`
      : "",
    lignes.some(([, c]) => c === "estimé")
      ? "Flux avec les actionnaires : estimés, c'est la variation des fonds propres que le résultat n'explique pas (dividende ou rachat d'actions en sortie, apport ou fusion en entrée)."
      : "",
    lignes.some(([n]) => n.startsWith("Facturé"))
      ? "Facturé dans l'année : le CA, plus la hausse des abonnements déjà payés pour la suite."
      : "",
    lignes.some(([, c]) => c === "FN")
      ? "Le développement mis à l'actif, ce sont des salaires inscrits comme un investissement : l'EBE en est gonflé d'autant."
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  const T = tableauDetaille(f.comptes.liasses, unitesDe(serie), f.comptes.capitaux);
  return zone(
    h`${fin ? phraseBilan(fin, S.slice(0, S.indexOf(fin) + 1), f.organes.find((o) => !o.parti && o.role === "president")?.nom || [f.groupe?.directe, f.groupe?.ultime].find((x) => x && !x.raison)?.nom || null, f) : lectures(f)}
    <div class="defile" tabindex="0" role="region" aria-label="Trésorerie et dettes, exercice par exercice"><table class="tableau comptes"><thead><tr><th scope="col">Exercice</th>${S.map((e) => h`<th scope="col">${enTete(e)}</th>`)}</tr></thead>
    <tbody>${lignes.map(([nom, code, v, dire, fort]) => h`<tr${fort ? h` class="${fort}"` : ""}><th scope="row">${nom}${code ? h` <small>${code}</small>` : ""}</th>${S.map((e) => h`<td>${v(e.detail) != null ? dire(v(e.detail)) : vide("–")}</td>`)}</tr>`)}
      <tr><th scope="row">Contrôles réussis</th>${S.map((e) => h`<td>${etatControles(e.detail.controles)}</td>`)}</tr></tbody></table></div>
    ${faux.length ? h`<ul class="cloches controles-faux">${faux.slice(0, 4).map(([e, c]) => h`<li class="cloche cloche-1">${icone("alerte")}<span>${direFaux(e, c)}</span></li>`)}</ul>` : ""}
    <p class="note-bas">Les lettres renvoient aux cases du formulaire officiel. Contrôles : Veilleur refait les additions du bilan, et compare son capital à celui des annonces légales. ${notes} Source : ${dehors(PAGE_BILANS, `comptes déposés à l'INPI, fichier public${publie ? ` du ${publie}` : ""}`)}.</p>
    ${
      T.parties.length
        ? h`<details class="replie detail-bilan"><summary><span>Tout le bilan, poste par poste</span><span class="nombre">${T.parties.reduce((n, [, p]) => n + p.length, 0)}</span>${icone("chevron")}</summary><div class="replie-corps"><p><a class="bouton petit" href="/societe/${f.s.siren}/bilan.csv" download>${icone("sortir")}Télécharger pour Excel</a></p>
      ${T.parties.map(([titre, postes]) => h`<h3>${titre}</h3><div class="defile" tabindex="0" role="region" aria-label="${titre}"><table class="tableau comptes"><thead><tr><th scope="col">En euros</th>${T.clotures.map((c) => h`<th scope="col">${colonne(c)}</th>`)}</tr></thead><tbody>${postes.map((p) => h`<tr${p.gras ? h` class="forte"` : ""}><th scope="row">${p.nom} <small>${p.code}</small></th>${p.valeurs.map((v) => h`<td>${v == null ? vide("–") : entier(v)}</td>`)}</tr>`)}</tbody></table></div>`)}</div></details>`
        : ""
    }`,
    { aide },
  );
}

// Les cases, les sommes et les contrôles, tels quels, pour le tableur.
export function lignesBilan(f, serie) {
  const T = tableauDetaille(f.comptes.liasses, unitesDe(serie), f.comptes.capitaux),
    faits = new Map(serie.filter((e) => e.detail?.forme === "C").map((e) => [e.cloture, e.detail.controles])),
    nombre = (v) => (v == null ? "" : String(v).replace(".", ","));
  return [
    ["Société", f.s.nom, "SIREN", f.s.siren],
    [
      "Source",
      "Comptes déposés à l'INPI, fichier public « Données financières détaillées des entreprises » (Signaux Faibles)",
      "Publié le",
      f.sources.get("bilans")?.publie || "",
    ],
    [],
    ["Partie", "Poste", "Case", ...T.clotures.map((c) => `Clos le ${c}`)],
    ...T.parties.flatMap(([titre, postes]) => postes.map((p) => [titre, p.nom, p.code, ...p.valeurs.map(nombre)])),
    ...Object.entries(CONTROLES).map(([cle, nom]) => [
      "Contrôle",
      nom,
      "",
      ...T.clotures.map((jour, i) => {
        const c = (faits.get(jour) || T.controles[i]).find((x) => x.cle === cle);
        return !c ? "non vérifiable" : c.ok ? "juste" : `faux de ${nombre(c.ecart)}`;
      }),
    ]),
  ];
}

/* ---------- La maison mère, telle que la société l'a déclarée au registre mondial ---------- */
const DECLARE = {
  NATURAL_PERSONS: ["Contrôlée par des personnes", "directement, sans société au-dessus d'elle"],
  NON_CONSOLIDATING: ["Contrôlée par une société", "qui n'établit pas de comptes de groupe, et qu'elle ne nomme pas"],
  NO_KNOWN_PERSON: ["Personne ne la contrôle seul", "à sa connaissance"],
  NO_LEI: ["Une maison mère existe", "mais n'a pas voulu être inscrite, elle n'est donc pas nommée"],
  NON_PUBLIC: ["Maison mère non dite", "elle déclare ne pas pouvoir la rendre publique"],
};
const PAYS = new Intl.DisplayNames(["fr"], { type: "region" });
const pays = (c) => {
  try {
    return c && c !== "FR" ? PAYS.of(c) : "";
  } catch {
    return "";
  }
};
export function groupeDeclare(f) {
  const g = f.groupe;
  if (!g || !(g.directe || g.ultime)) return "";
  const mere = (x, role) => (x?.raison ? DECLARE[x.raison] : [x.nom || "Une société", `${role}${pays(x.pays) ? `, ${pays(x.pays)}` : ""}`]);
  const L = [],
    a = g.directe,
    z = g.ultime;
  if (a) L.push([mere(a, "maison mère, qui intègre ses comptes"), a]);
  if (z && !z.raison && z.lei !== a?.lei) L.push([mere(z, "tête du groupe"), z]);
  else if (z && !a) L.push([mere(z, "tête du groupe"), z]);
  // les deux registres se contredisent parfois : on montre les deux, et pourquoi c'est possible
  const preside = f.organes.find((o) => !o.parti && o.role === "president" && o.siren_organe),
    ecart = preside && ["NATURAL_PERSONS", "NO_KNOWN_PERSON"].includes(a?.raison);
  return h`<div><h3>Déclaré au registre mondial</h3><ul class="simple">${L.map(([[titre, suite], x]) => h`<li><strong>${titre}</strong><span>${suite}</span>${x.siren ? h`<a href="/societe/${x.siren}?ajouter=1&amp;depuis=${f.s.siren}" rel="nofollow">Regarder</a>` : ""}</li>`)}</ul>
    <p class="meta">Déclaré par la société elle-même${!g.a_jour ? ". Cette inscription n'est plus renouvelée, l'information a pu changer" : g.maj ? `, mis à jour le ${dateLongue(g.maj)}` : ""}. ${dehors(lienLei(g.lei), "Voir la fiche")}</p>${ecart ? h`<p class="meta">${preside.nom} la préside pourtant. Présider n'est pas détenir : les statuts trancheront.</p>` : ""}</div>`;
}

/* ---------- Les marchés publics gagnés ---------- */
const COUPE = 290; // les acheteurs publics coupent l'intitulé vers 300 signes, parfois au milieu d'un mot
const intitule = (o) => {
  const t = calmer(o);
  return t && o.length >= COUPE && !/[.!?…)]$/.test(t) ? t.replace(/\s*\S*$/, "…") : t;
};
const ligneMarche = (m) =>
  h`<li><div><strong>${intitule(m.objet) || "Objet non précisé"}</strong><span>${[m.acheteur_nom || "acheteur public", dateLongue(m.date), m.mois ? `${m.mois} mois` : "", m.a_plusieurs ? "à plusieurs" : ""].filter(Boolean).join(", ")}</span></div><span class="montant">${m.montant ? euros(m.montant) : vide("sans montant")}</span></li>`;
export function blocMarches(f, bloc) {
  const L = f.marches;
  if (!L.length) return "";
  const acheteurs = new Set(L.map((m) => m.acheteur.slice(0, 9))).size,
    an = f.marches.filter((m) => m.date >= `${Number(f.jour.slice(0, 4)) - 1}${f.jour.slice(4)}`).length;
  return bloc(
    "Marchés publics",
    h`<p class="bilan-phrase"><strong>${pluriel(L.length, "marché", "marchés")}</strong> ${L.length > 1 ? "gagnés" : "gagné"} depuis ${L.at(-1).date.slice(0, 4)}, auprès de <strong>${pluriel(acheteurs, "acheteur")}</strong>${an ? `, dont ${an} sur les douze derniers mois` : ", aucun sur les douze derniers mois"}.</p>
    <ul class="marches">${L.slice(0, 5).map(ligneMarche)}</ul>
    ${L.length > 5 ? h`<details class="replie"><summary><span>${L.length > 60 ? "Les 60 derniers" : "Tous les marchés"}</span><span class="nombre">${L.length}</span>${icone("chevron")}</summary><div class="replie-corps"><ul class="marches">${L.slice(5, 60).map(ligneMarche)}</ul></div></details>` : ""}
    <p class="note-bas">Un montant est souvent un plafond ou une estimation, parfois partagé entre plusieurs entreprises : il ne dit pas ce qui a été facturé. Chaque acheteur publie lui-même, il en manque. Source : ${dehors(lienMarches(f.s.siren), "données de la commande publique, ministère de l'Économie")}.</p>`,
    { id: "marches" },
  );
}

/* ---------- Effectif et convention, dans « Identité » ---------- */
export function identiteSociale(f) {
  const t = tranche(f.s.effectif),
    d = f.declare,
    codes = f.s.conventions ? JSON.parse(f.s.conventions) : [];
  // deux sources indépendantes : l'Insee compte les fiches de paie, le ministère reçoit la déclaration de l'entreprise
  const proches = t && d && f.s.effectif_annee && Math.abs(Number(d.annee) - Number(f.s.effectif_annee)) <= 1,
    accord = proches && (d.max == null || t.min <= d.max) && (t.max == null || t.max >= d.min);
  const dit = d ? (d.max == null ? "1 000 et plus" : `${d.min} à ${d.max}`) : "";
  return h`${t ? h`<div><dt>Salariés</dt><dd>${t.court}${f.s.effectif_annee ? h` <span class="meta">Insee ${f.s.effectif_annee}</span>` : ""}${d ? h`<span class="meta">${accord ? "confirmé" : "déclaré"} : ${dit} en ${d.annee}, ${dehors(lienTravail(f.s.siren), "ministère du Travail")}</span>` : ""}</dd></div>` : ""}
    ${codes.length ? h`<div><dt>${codes.length > 1 ? "Conventions" : "Convention"}</dt><dd>${codes.slice(0, 3).map((c, i) => h`${i ? h`<br>` : ""}${convention(c)}`)}</dd></div>` : ""}`;
}
