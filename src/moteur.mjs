// Fait entrer les données publiques dans la base et recalcule ce qui a changé.
import { DEBUT_HISTOIRE, MINUTES_BILANS, SEUIL_AUTRES, SEUIL_LOGICIEL } from "./config.mjs";
import { ANNEES_ANCIEN, BAISSE_MAX, BAISSE_MIN, deriver, synthetiser } from "./calculs.mjs";
import { PlacePrise } from "./base.mjs";
import { lireAnnonces } from "./lecture.mjs";
import { citeUnePersonne, PERSONNE, PORTE_UNE_PERSONNE, sansNumeroTue } from "./noms.mjs";
import { CONTROLES, emballer, jugerUnite, lireLiasse } from "./liasse.mjs";
import { sourcesComptes } from "./serie.mjs";
import { METIERS, PAR_CLE, metier } from "./metiers.mjs";
import { casseVille, ecartAnnees, enParallele, instant, jourLocal, lots, rendreSigles } from "./outils.mjs";
import * as amf from "./sources/amf.mjs";
import * as bilans from "./sources/bilans.mjs";
import * as bodacc from "./sources/bodacc.mjs";
import * as ratios from "./sources/comptes.mjs";
import * as gleif from "./sources/gleif.mjs";
import * as commande from "./sources/marches.mjs";
import * as registre from "./sources/registre.mjs";
import * as travail from "./sources/travail.mjs";
import { compteurs } from "./sources/extensions.mjs";

export const SOURCES = { bodacc, ratios, registre, extensions: compteurs, bilans, gleif, commande, travail, amf }; // remplaçables dans les essais
const CHAMPS = [
  "siren",
  "nom",
  "enseigne",
  "recherche",
  "naf",
  "naf25",
  "metier",
  "region",
  "departement",
  "ville",
  "nature",
  "creation",
  "effectif",
  "categorie",
  "etat",
  "finances",
  "effectif_annee",
  "conventions",
  "declare_index",
];

export function enregistrerFiche(b, x, origine) {
  const { societe, organes } = registre.versSociete(x),
    t = instant(),
    jour = jourLocal();
  return b.transaction(() => {
    const nouvelle = !b.un("SELECT 1 FROM societe WHERE siren = ?", societe.siren);
    // au changement de nomenclature de 2027, une société déjà classée garde son métier
    if (!nouvelle && societe.metier === "autre") societe.metier = b.valeur("SELECT metier FROM societe WHERE siren = ?", societe.siren);
    b.faire(
      `INSERT INTO societe (${CHAMPS.join(",")}, origine, ajout, maj) VALUES (${CHAMPS.map(() => "?").join(",")}, ?, ?, ?)
      ON CONFLICT (siren) DO UPDATE SET ${CHAMPS.slice(1)
        .map((c) => `${c} = excluded.${c}`)
        .join(", ")}, maj = excluded.maj`,
      ...CHAMPS.map((c) => societe[c] ?? null),
      origine,
      t,
      t,
    );
    const vus = new Set();
    for (const o of organes) {
      vus.add(`${o.cle}/${o.role}`);
      b.faire(
        `INSERT INTO organe (siren, cle, nom, siren_organe, qualite, role, vu) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT DO UPDATE SET nom = excluded.nom, siren_organe = excluded.siren_organe, qualite = excluded.qualite, parti = NULL`,
        societe.siren,
        o.cle,
        o.nom,
        o.siren_organe,
        o.qualite,
        o.role,
        jour,
      );
    }
    for (const o of b.tous("SELECT cle, role FROM organe WHERE siren = ? AND parti IS NULL", societe.siren))
      if (!vus.has(`${o.cle}/${o.role}`))
        b.faire("UPDATE organe SET parti = ? WHERE siren = ? AND cle = ? AND role = ?", jour, societe.siren, o.cle, o.role);
    return nouvelle;
  });
}

// Garde les annonces qui concernent une société suivie. Relire deux fois la même annonce ne change rien.
export function enregistrerAnnonces(b, brutes, connues) {
  const t = instant(),
    touchees = new Set();
  let retenues = 0;
  b.transaction(() => {
    for (const x of brutes.flatMap(lireAnnonces)) {
      if (!connues.has(x.siren)) continue;
      const r = b.faire(
        "INSERT INTO annonce (id, siren, date, famille, type, precedente, faits, lu) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
        x.id,
        x.siren,
        x.date,
        x.famille,
        x.type,
        x.precedente,
        JSON.stringify(x.faits),
        t,
      );
      if (r.changes) {
        retenues++;
        touchees.add(x.siren);
      }
    }
  });
  return { retenues, touchees };
}

// Remplace d'un coup tout ce qu'on sait d'un lot de sociétés. Une annonce déjà connue garde le jour où elle a été lue : relire ne la rend pas nouvelle.
// Toute société a au moins une annonce. Si la source n'en rend aucune, ou moins de la moitié de celles qu'on a, elle en oublie : rien n'est effacé, et la société reste à relire.
export function remplacerAnnonces(b, brutes, sirens) {
  const t = instant(),
    ici = new Set(sirens),
    vues = new Set(),
    rendues = new Set(brutes.map((x) => x.id));
  b.transaction(() => {
    // ce qu'on avait se compte avant d'ajouter les nouvelles : sinon elles cacheraient un oubli
    const connues = new Map(sirens.map((s) => [s, b.tous("SELECT id FROM annonce WHERE siren = ?", s).map((a) => a.id)]));
    for (const x of brutes.flatMap(lireAnnonces)) {
      if (!ici.has(x.siren)) continue;
      vues.add(x.id);
      b.faire(
        "INSERT INTO annonce (id, siren, date, famille, type, precedente, faits, lu) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (id) DO UPDATE SET siren = excluded.siren, date = excluded.date, famille = excluded.famille, type = excluded.type, precedente = excluded.precedente, faits = excluded.faits",
        x.id,
        x.siren,
        x.date,
        x.famille,
        x.type,
        x.precedente,
        JSON.stringify(x.faits),
        t,
      );
    }
    for (const s of sirens) {
      const l = connues.get(s),
        absentes = new Set(l.filter((id) => !rendues.has(id.replace(/~.*/, "")))),
        oublie = absentes.size > l.length / 2 || !b.un("SELECT 1 FROM annonce WHERE siren = ?", s);
      for (const id of l) if (!vues.has(id) && !(oublie && absentes.has(id))) b.faire("DELETE FROM annonce WHERE id = ?", id);
      if (!oublie) b.faire("UPDATE societe SET histoire = ? WHERE siren = ?", jourLocal(), s);
    }
  });
}

// Les sociétés qui président, siègent ou contrôlent, avec leur numéro d'agrément quand l'AMF les a autorisées à gérer des fonds.
export const organesDe = (b, siren) =>
  b.tous(
    "SELECT o.*, g.numero AS agrement, g.depuis AS agree_depuis FROM organe o LEFT JOIN gestion g ON g.siren = o.siren_organe WHERE o.siren = ? ORDER BY o.parti IS NOT NULL, o.role, o.nom",
    siren,
  );

export function recalculer(b, siren, aujourdhui = jourLocal()) {
  const s = b.un("SELECT siren, nom, finances FROM societe WHERE siren = ?", siren);
  if (!s) return 0;
  const annonces = b
    .tous("SELECT id, date, famille, type, precedente, faits FROM annonce WHERE siren = ?", siren)
    .map((a) => ({ ...a, faits: JSON.parse(a.faits) }));
  const { evenements, mouvements } = deriver(annonces);
  const g = b.un("SELECT directe, ultime FROM groupe WHERE siren = ?", siren),
    meres = [g?.directe, g?.ultime]
      .filter(Boolean)
      .map((x) => JSON.parse(x))
      .filter((x) => !x.raison),
    mere = meres[0] || null,
    francaise = !!mere && meres.every((x) => x.pays === "FR");
  const x = synthetiser({
    nom: s.nom,
    ...sourcesComptes(b, siren, evenements),
    evenements,
    mouvements,
    organes: organesDe(b, siren),
    mere,
    francaise,
    aujourdhui,
  });
  // « Un investisseur est là depuis… » : la même date dans l'annonce d'une baisse et en haut de la fiche, une fois les bilans lus
  for (const { detail: d } of evenements)
    if (d.investisseur && x.inv_depuis > d.investisseur) {
      if (d.apres != null && ecartAnnees(x.inv_depuis, evenements.find((e) => e.detail === d).date) >= ANNEES_ANCIEN)
        d.investisseur = x.inv_depuis;
      else delete d.investisseur;
    }
  b.version++;
  return b.transaction(() => {
    const t = instant(),
      voulus = new Set(evenements.map((e) => e.id));
    let neufs = 0;
    for (const e of b.tous("SELECT id FROM evenement WHERE siren = ?", siren))
      if (!voulus.has(e.id)) b.faire("DELETE FROM evenement WHERE id = ?", e.id);
    for (const e of evenements) {
      const r = b.faire(
        "INSERT INTO evenement (id, siren, date, nature, poids, detail, annonce, lu) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
        e.id,
        siren,
        e.date,
        e.nature,
        e.poids,
        JSON.stringify(e.detail),
        e.annonce,
        t,
      );
      if (r.changes) neufs++;
      else b.faire("UPDATE evenement SET date = ?, poids = ?, detail = ? WHERE id = ?", e.date, e.poids, JSON.stringify(e.detail), e.id);
    }
    const cles = Object.keys(x);
    b.faire(
      `INSERT INTO synthese (siren, ${cles.join(",")}, calcule) VALUES (?, ${cles.map(() => "?").join(",")}, ?) ON CONFLICT (siren) DO UPDATE SET ${cles.map((c) => `${c} = excluded.${c}`).join(", ")}, calcule = excluded.calcule`,
      siren,
      ...cles.map((c) => x[c]),
      t,
    );
    return neufs;
  });
}

export async function lireHistoire(b, sirens, suivi = () => {}) {
  const erreurs = [];
  let faits = 0;
  await enParallele(lots(sirens, 20), 4, async (lot) => {
    try {
      remplacerAnnonces(b, await SOURCES.bodacc.histoire(lot, DEBUT_HISTOIRE), lot);
    } catch (e) {
      erreurs.push(e.message);
    }
    suivi((faits += lot.length), sirens.length);
  });
  return erreurs;
}
/* ---------- Les sociétés qui président celles qu'on suit ----------
   Un actionnaire peut être racheté un étage plus haut, dans la holding : les annonces de la société suivie n'en disent rien. On lit donc aussi le capital de celle qui préside.
   Ce n'est jamais mélangé aux faits de la société : pas d'investisseur supposé, pas de prix, pas de double signe. Une présidente déjà suivie a ses propres mouvements. */
const PRESIDENTES = "role = 'president' AND parti IS NULL AND siren_organe IS NOT NULL AND siren_organe <> siren";
const NATURES_TETE = new Set(["capital_baisse", "capital_croise", "capital_hausse"]);
export function accorderTetes(b) {
  b.transaction(() => {
    b.faire(
      `DELETE FROM tete WHERE siren IN (SELECT siren FROM societe) OR siren NOT IN (SELECT siren_organe FROM organe WHERE ${PRESIDENTES})`,
    );
    b.faire(
      `INSERT INTO tete (siren, nom) SELECT siren_organe, min(nom) FROM organe WHERE ${PRESIDENTES} AND siren_organe NOT IN (SELECT siren FROM societe) GROUP BY siren_organe ON CONFLICT DO UPDATE SET nom = excluded.nom`,
    );
  });
  return new Set(b.tous("SELECT siren FROM tete").map((x) => x.siren));
}
export function enregistrerAnnoncesTetes(b, brutes) {
  const t = instant(),
    touchees = new Set();
  b.transaction(() => {
    for (const x of brutes.flatMap(lireAnnonces)) {
      const { capital, variable } = x.faits, // rien d'autre n'est gardé, sauf que l'annonce parle elle-même du capital : un vrai aller et retour n'est pas une faute de frappe
        objet = x.faits.objet?.includes("capital") ? ["capital"] : undefined;
      if (!b.un("SELECT 1 FROM tete WHERE siren = ?", x.siren) || !(capital || x.type === "annulation" || x.type === "rectificatif"))
        continue;
      const r = b.faire(
        "INSERT INTO annonce_tete VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
        x.id,
        x.siren,
        x.date,
        x.famille,
        x.type,
        x.precedente,
        JSON.stringify({ capital, variable, objet }),
        t,
      );
      if (r.changes) touchees.add(x.siren);
    }
    for (const s of touchees) recalculerTete(b, s);
  });
}
function recalculerTete(b, siren) {
  const t = instant(),
    { evenements } = deriver(
      b.tous("SELECT * FROM annonce_tete WHERE siren = ?", siren).map((a) => ({ ...a, faits: JSON.parse(a.faits) })),
    ),
    gardes = evenements.filter((e) => NATURES_TETE.has(e.nature)),
    voulus = new Set(gardes.map((e) => e.id));
  for (const e of b.tous("SELECT id FROM evenement_tete WHERE siren = ?", siren))
    if (!voulus.has(e.id)) b.faire("DELETE FROM evenement_tete WHERE id = ?", e.id);
  for (const e of gardes)
    b.faire(
      "INSERT INTO evenement_tete VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET date = excluded.date, poids = excluded.poids, detail = excluded.detail",
      e.id,
      siren,
      e.date,
      e.nature,
      e.poids,
      JSON.stringify(e.detail),
      e.annonce,
      t,
    );
  b.version++;
}
// Leur passé, une seule fois. `filles` : seulement celles qui président ces sociétés-là.
export async function lireTetes(b, filles, battre = () => {}) {
  accorderTetes(b);
  const erreurs = [],
    qui = b
      .tous("SELECT siren FROM tete WHERE histoire IS NULL ORDER BY siren")
      .map((x) => x.siren)
      .filter(
        (s) =>
          !filles || b.tous(`SELECT siren FROM organe WHERE siren_organe = ? AND ${PRESIDENTES}`, s).some((x) => filles.includes(x.siren)),
      );
  await enParallele(lots(qui, 20), 4, async (lot) => {
    battre();
    try {
      enregistrerAnnoncesTetes(b, await SOURCES.bodacc.histoire(lot, DEBUT_HISTOIRE));
      b.transaction(() => {
        for (const s of lot) b.faire("UPDATE tete SET histoire = ? WHERE siren = ?", jourLocal(), s);
      });
    } catch (e) {
      erreurs.push(e.message);
    }
  });
  return [...new Set(erreurs)];
}
// Les vrais signes seulement : une baisse de la taille d'un rachat, ou un croisement. Une hausse, chez une holding, vient le plus souvent d'actions apportées.
export function faitsDeTete(b, { siren = null, depuis = "2010-01-01" } = {}) {
  const lignes = ["evenement", "evenement_tete"].flatMap((t) =>
    b.tous(
      `SELECT e.*, o.siren AS pour, o.nom AS liee, o.siren_organe AS chef FROM organe o JOIN ${t} e ON e.siren = o.siren_organe WHERE o.role = 'president' AND o.parti IS NULL AND o.siren_organe <> o.siren AND e.nature IN ('capital_baisse','capital_croise') AND e.date >= ?${siren ? " AND o.siren = ?" : ""}`,
      ...[depuis, siren].filter(Boolean),
    ),
  );
  return lignes
    .map((e) => {
      const { investisseur, ...detail } = JSON.parse(e.detail);
      return { ...e, detail, poids: 2, tete: true };
    })
    .filter((e) => e.nature === "capital_croise" || (e.detail.variation <= -BAISSE_MIN && e.detail.variation >= -BAISSE_MAX))
    .sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
}
export async function lireComptes(b, sirens, suivi = () => {}) {
  const jour = jourLocal(),
    erreurs = [];
  let faits = 0;
  await enParallele(lots(sirens, 120), 4, async (lot) => {
    try {
      const l = await SOURCES.ratios.comptes(lot);
      b.transaction(() => {
        for (const e of l)
          b.faire(
            `INSERT INTO exercice (siren, cloture, bilan, ca, ebe, ebit, rn, autonomie, endettement, clients_jours, confidentialite) VALUES (?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT DO UPDATE SET ca = excluded.ca, ebe = excluded.ebe, ebit = excluded.ebit, rn = excluded.rn, autonomie = excluded.autonomie, endettement = excluded.endettement, clients_jours = excluded.clients_jours, confidentialite = excluded.confidentialite`,
            e.siren,
            e.cloture,
            e.bilan,
            e.ca ?? null,
            e.ebe ?? null,
            e.ebit ?? null,
            e.rn ?? null,
            e.autonomie ?? null,
            e.endettement ?? null,
            e.clients_jours ?? null,
            e.confidentialite ?? null,
          );
        for (const s of lot) b.faire("UPDATE societe SET comptes = ? WHERE siren = ?", jour, s);
      });
    } catch (e) {
      erreurs.push(e.message);
    }
    suivi((faits += lot.length), sirens.length);
  });
  return erreurs;
}

/* ---------- Les autres sources : chacune se lit quand elle change, et pour chaque société nouvelle ---------- */
const tousLesSirens = (b) => b.tous("SELECT siren FROM societe ORDER BY siren").map((x) => x.siren);
// Une source en panne répond parfois « rien ». Si elle oublie d'un coup la moitié de ce qu'elle savait, on garde ce qu'on a.
const amputee = (avant, apres) => avant > 40 && apres < avant / 2;

export function controlerBilans(b) {
  const r = { bilans: 0, justes: 0, capitaux: 0, confirmes: 0 };
  for (const { siren } of b.tous("SELECT DISTINCT siren FROM liasse")) {
    const { liasses, capitaux } = sourcesComptes(b, siren);
    for (const l of liasses) {
      const u = jugerUnite(l, capitaux);
      r.bilans++;
      if (lireLiasse(l.lignes, l.bilan, { bilan: u.ub, resultat: u.ur }).controles.every((c) => c.ok)) r.justes++;
      if (u.capital) {
        r.capitaux++;
        if (u.capital.ok) r.confirmes++;
      }
    }
  }
  return r;
}
// Un bloc du fichier des bilans (10 Mo) sert toutes les sociétés qui s'y trouvent. Ce qui est lu est gardé : coupée, la lecture reprend au bloc suivant.
// Le compte des bilans justes se refait quand le fichier change, quand un contrôle s'ajoute, et chaque nuit : les capitaux annoncés bougent aussi.
const LES_CONTROLES = Object.keys(CONTROLES).join(" ");
export async function lireBilans(b, { sirens, minutes = MINUTES_BILANS, recompter = false, dire = () => {}, battre = () => {} } = {}) {
  const f = await SOURCES.bilans.fichier(),
    fin = Date.now() + minutes * 60e3,
    erreurs = [],
    touchees = [];
  const lues = new Set(b.tous("SELECT siren FROM societe WHERE bilans = ?", f.version).map((x) => x.siren)),
    aLire = (sirens || tousLesSirens(b)).filter((s) => !lues.has(s));
  let connues = 0,
    oubliees = 0;
  const finir = (restants) => {
    if (amputee(connues, connues - oubliees)) erreurs.push("data.gouv.fr : fichier des bilans incomplet, les anciens bilans sont gardés");
    const avant = b.source("bilans")?.detail || {},
      compte =
        !sirens && (touchees.length || recompter || avant.controles !== LES_CONTROLES)
          ? { ...controlerBilans(b), controles: LES_CONTROLES }
          : {
              bilans: avant.bilans,
              justes: avant.justes,
              capitaux: avant.capitaux,
              confirmes: avant.confirmes,
              controles: avant.controles,
            };
    b.noterSource("bilans", {
      publie: f.publie,
      societes: b.valeur("SELECT count(DISTINCT siren) FROM liasse"),
      erreur: erreurs[0] || null,
      detail: { restants: sirens ? (avant.restants ?? 0) : restants, ...compte },
    });
    return { touchees, restants, erreurs: [...new Set(erreurs)] };
  };
  if (!aLire.length || !(minutes > 0)) return finir(aLire.length);
  const travaux = (await SOURCES.bilans.blocs(f.url))
      .map((bloc) => ({ bloc, qui: aLire.filter((s) => s >= bloc.min && s <= bloc.max) }))
      .filter((t) => t.qui.length),
    reste = new Map(aLire.map((s) => [s, { blocs: 0, lignes: [] }]));
  for (const t of travaux) for (const s of t.qui) reste.get(s).blocs++;
  // un fichier qui rend moins de la moitié des bilans d'une société n'efface pas les autres : les siens s'y ajoutent
  const ranger = (s) => {
    const connus = b.valeur("SELECT count(*) FROM liasse WHERE siren = ?", s),
      oublie = reste.get(s).lignes.length < connus / 2;
    if (connus) connues++;
    if (oublie) oubliees++;
    else b.faire("DELETE FROM liasse WHERE siren = ?", s);
    for (const l of reste.get(s).lignes)
      b.faire(
        "INSERT INTO liasse VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET confidentialite = excluded.confidentialite, lignes = excluded.lignes",
        s,
        l.cloture,
        l.bilan,
        l.confidentialite,
        emballer(l.lignes),
      );
    b.faire("UPDATE societe SET bilans = ? WHERE siren = ?", f.version, s);
    reste.delete(s);
    touchees.push(s);
  };
  b.transaction(() => {
    for (const [s, r] of [...reste]) if (!r.blocs) ranger(s);
  });
  let faits = 0;
  await enParallele(travaux, 4, async (t) => {
    if (Date.now() > fin) return;
    battre();
    try {
      const l = await SOURCES.bilans.lireBloc(f.url, t.bloc, new Set(t.qui));
      b.transaction(() => {
        for (const s of t.qui) {
          const r = reste.get(s);
          r.lignes.push(...l.filter((x) => x.siren === s));
          if (!--r.blocs) ranger(s);
        }
      });
      if (++faits % 25 === 0) dire(`${faits} blocs de bilans lus sur ${travaux.length}`);
    } catch (e) {
      erreurs.push(e.message);
    }
  });
  return finir(reste.size);
}
export async function lireGroupes(b, sirens) {
  const tout = !sirens,
    qui = sirens || tousLesSirens(b),
    { publie, lignes } = await SOURCES.gleif.groupes(qui);
  if (tout && amputee(b.valeur("SELECT count(*) FROM groupe"), lignes.length))
    throw new Error("api.gleif.org : réponse incomplète, les anciennes données sont gardées");
  b.transaction(() => {
    for (const s of qui) b.faire("DELETE FROM groupe WHERE siren = ?", s);
    for (const g of lignes)
      b.faire(
        "INSERT INTO groupe VALUES (?,?,?,?,?,?)",
        g.siren,
        g.lei,
        g.a_jour,
        g.maj,
        g.directe && JSON.stringify(g.directe),
        g.ultime && JSON.stringify(g.ultime),
      );
  });
  if (tout) b.noterSource("groupes", { publie, societes: lignes.length });
}
// Les sociétés de gestion agréées : la liste entière, une fois par semaine. Elle dit lesquelles, parmi celles qui siègent quelque part, sont de vrais fonds.
export async function lireGerants(b) {
  const { publie, lignes } = await SOURCES.amf.gerants();
  if (!lignes.length || amputee(b.valeur("SELECT count(*) FROM gestion"), lignes.length))
    throw new Error("data.gouv.fr : liste des sociétés de gestion incomplète, l'ancienne est gardée");
  b.transaction(() => {
    b.faire("DELETE FROM gestion");
    for (const g of lignes) b.faire("INSERT INTO gestion VALUES (?,?,?,?)", g.siren, g.numero, g.nom, g.depuis);
  });
  b.noterSource("gerants", {
    publie,
    societes: b.valeur("SELECT count(DISTINCT o.siren) FROM organe o JOIN gestion g ON g.siren = o.siren_organe WHERE o.parti IS NULL"),
    detail: { gerants: lignes.length },
  });
}
export async function lireMarches(b, sirens, battre = () => {}) {
  const tout = !sirens,
    erreurs = [],
    avant = b.valeur("SELECT count(*) FROM marche"),
    recus = [];
  const publie = tout ? await SOURCES.commande.dateDuFichier() : null;
  await enParallele(lots(sirens || tousLesSirens(b), 30), 4, async (lot) => {
    battre();
    try {
      recus.push([lot, await SOURCES.commande.marches(lot)]);
    } catch (e) {
      erreurs.push(e.message);
    }
  });
  if (
    tout &&
    !erreurs.length &&
    amputee(
      avant,
      recus.reduce((n, [, l]) => n + l.length, 0),
    )
  )
    erreurs.push("data.economie.gouv.fr : réponse incomplète, les anciens marchés sont gardés");
  else
    b.transaction(() => {
      for (const [lot, l] of recus) {
        for (const s of lot) b.faire("DELETE FROM marche WHERE siren = ?", s);
        for (const m of l)
          b.faire(
            "INSERT INTO marche VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
            m.cle,
            m.siren,
            m.date,
            m.publie,
            m.acheteur,
            m.objet,
            m.montant,
            m.mois,
            m.a_plusieurs,
            m.cadre,
          );
      }
    });
  if (tout)
    b.noterSource("marches", {
      publie: publie.slice(0, 10),
      societes: b.valeur("SELECT count(DISTINCT siren) FROM marche"),
      erreur: erreurs[0] || null,
      detail: { marches: b.valeur("SELECT count(*) FROM marche"), version: erreurs.length ? null : publie },
    });
  return erreurs;
}
// Les marchés donnent le numéro de l'acheteur, pas son nom. Le registre le dit, une seule fois par acheteur.
export async function lireAcheteurs(b, { sirens, battre = () => {} } = {}) {
  const l = b
      .tous(
        `SELECT DISTINCT substr(acheteur, 1, 9) AS s FROM marche WHERE substr(acheteur, 1, 9) NOT IN (SELECT siren FROM acheteur)${sirens ? ` AND siren IN (${sirens.map(() => "?").join(",")})` : ""}`,
        ...(sirens || []),
      )
      .map((x) => x.s),
    erreurs = [];
  await enParallele(l, 5, async (s) => {
    if (erreurs.length > 20) return;
    battre();
    try {
      b.faire("INSERT INTO acheteur VALUES (?, ?) ON CONFLICT DO UPDATE SET nom = excluded.nom", s, await SOURCES.registre.nomPublic(s));
    } catch (e) {
      erreurs.push(e.message);
    }
  });
  return [...new Set(erreurs)];
}
export async function lireEffectifs(b, sirens, battre = () => {}) {
  const tout = !sirens,
    qui = b
      .tous("SELECT siren FROM societe WHERE declare_index = 1 ORDER BY siren")
      .map((x) => x.siren)
      .filter((s) => tout || sirens.includes(s)),
    erreurs = [];
  await enParallele(qui, 3, async (s) => {
    battre();
    try {
      const e = await SOURCES.travail.effectifDeclare(s);
      if (e) b.faire("INSERT OR REPLACE INTO effectif_declare VALUES (?,?,?,?)", s, e.annee, e.min, e.max);
    } catch (e) {
      // rien rendu : le dernier connu reste, avec son année
      erreurs.push(e.message);
    }
  });
  if (tout) b.noterSource("effectifs", { societes: b.valeur("SELECT count(*) FROM effectif_declare"), erreur: erreurs[0] || null });
  return [...new Set(erreurs)];
}
// Une société qui vient d'arriver : toutes ces sources d'un coup, pour elle seule. Ce qui échoue est refait la nuit suivante.
export const aCompleter = (b) => b.tous("SELECT siren FROM societe WHERE complete IS NULL ORDER BY siren").map((x) => x.siren);
export async function completer(b, sirens, { dire = () => {}, battre = () => {} } = {}) {
  const erreurs = [];
  if (!sirens.length) return erreurs;
  const essayer = async (f) => {
    battre();
    try {
      erreurs.push(...((await f()) || []));
    } catch (e) {
      if (e instanceof PlacePrise) throw e;
      erreurs.push(e.message);
    }
  };
  // toutes finissent avant qu'on s'arrête : aucune ne doit écrire après coup
  const finies = await Promise.allSettled([
    essayer(() => lireGroupes(b, sirens)),
    essayer(async () => [...(await lireMarches(b, sirens, battre)), ...(await lireAcheteurs(b, { sirens, battre }))]),
    essayer(() => lireEffectifs(b, sirens, battre)),
    essayer(async () => {
      const r = await lireBilans(b, { sirens, dire, battre });
      return r.restants ? [...r.erreurs, "bilans à finir"] : r.erreurs;
    }),
    essayer(() => lireTetes(b, sirens, battre)),
  ]);
  const arret = finies.find((x) => x.status === "rejected");
  if (arret) throw arret.reason;
  b.transaction(() => {
    for (const s of sirens) {
      if (!erreurs.length) b.faire("UPDATE societe SET complete = ? WHERE siren = ?", jourLocal(), s);
      recalculer(b, s);
    }
  });
  return erreurs;
}

// Repart des annonces d'origine, quand la façon de les lire s'améliore. Interrompue, la prochaine nuit la termine.
export async function relireTout(b, dire = () => {}, battre = () => {}) {
  b.transaction(() => {
    b.faire("UPDATE societe SET histoire = NULL");
    b.faire("DELETE FROM tete");
    // le filtre des noms s'améliore : ce qui était déjà rangé y repasse aussi. Un numéro suffit à suivre une société qui porte le nom de quelqu'un
    for (const o of b.tous("SELECT rowid, nom, siren_organe FROM organe"))
      if (PORTE_UNE_PERSONNE(o.nom) || (!o.siren_organe && sansNumeroTue(o.nom))) {
        if (o.siren_organe)
          b.faire("UPDATE OR REPLACE organe SET nom = ?, cle = ? WHERE rowid = ?", `Société ${o.siren_organe}`, o.siren_organe, o.rowid);
        else b.faire("DELETE FROM organe WHERE rowid = ?", o.rowid);
      }
    for (const m of b.tous("SELECT cle, objet FROM marche"))
      if (PERSONNE.test(m.objet) || citeUnePersonne(m.objet, false)) b.faire("UPDATE marche SET objet = '' WHERE cle = ?", m.cle);
    for (const [table, cle] of [
      ["societe", "siren"],
      ["organe", "rowid"],
    ])
      for (const x of b.tous(`SELECT ${cle} AS cle, nom FROM ${table}`)) {
        const n = rendreSigles(x.nom);
        if (n !== x.nom) b.faire(`UPDATE ${table} SET nom = ? WHERE ${cle} = ?`, n, x.cle);
      }
    for (const x of b.tous("SELECT siren, ville FROM societe WHERE ville IS NOT NULL")) {
      const v = casseVille(x.ville);
      if (v !== x.ville) b.faire("UPDATE societe SET ville = ? WHERE siren = ?", v, x.siren);
    }
  });
  const sirens = b.tous("SELECT siren FROM societe ORDER BY siren").map((x) => x.siren);
  let palier = 0;
  const erreurs = await lireHistoire(b, sirens, (n, total) => {
    battre();
    if (n / total >= palier) {
      dire(`${n} sociétés relues sur ${total}`);
      palier += 0.25;
    }
  });
  erreurs.push(...(await lireTetes(b, null, battre)));
  battre();
  for (const s of sirens) recalculer(b, s);
  return { societes: sirens.length, erreurs };
}

const seuil = (cle) => (PAR_CLE.get(cle)?.coeur ? SEUIL_LOGICIEL : SEUIL_AUTRES);
// Toutes les sociétés rentables des métiers surveillés : au départ, puis une fois par semaine.
export async function lireUnivers(b, suivi = () => {}) {
  const nouvelles = [],
    erreurs = [],
    codes = METIERS.flatMap((m) => m.codes.map((c) => [c, seuil(m.cle)]));
  let vues = 0,
    faits = 0;
  await enParallele(codes, 5, async ([code, min]) => {
    try {
      for await (const page of SOURCES.registre.univers(code, min))
        for (const x of page)
          if (registre.suivable(x)) {
            vues++;
            if (enregistrerFiche(b, x, "registre")) nouvelles.push(x.siren);
          }
    } catch (e) {
      erreurs.push(`${code} : ${e.message}`);
    }
    suivi(++faits, codes.length);
  });
  if (!erreurs.length) b.noter("univers", jourLocal());
  return { vues, nouvelles, erreurs };
}
// Parmi des sociétés inconnues dont le capital vient de bouger : lesquelles sont rentables et dans nos métiers ?
export async function decouvrir(b, candidats, battre = () => {}) {
  const erreurs = [],
    rentables = [],
    ajoutees = [];
  await enParallele(lots(candidats, 120), 4, async (lot) => {
    battre();
    try {
      const der = new Map();
      for (const e of await SOURCES.ratios.comptes(lot, "2023-01-01"))
        if (!der.has(e.siren) || der.get(e.siren).cloture < e.cloture) der.set(e.siren, e);
      for (const [s, e] of der)
        if (Math.max(e.ebit || 0, e.rn || 0) >= SEUIL_LOGICIEL) rentables.push([s, Math.max(e.ebit || 0, e.rn || 0)]);
    } catch (e) {
      erreurs.push(e.message);
    }
  });
  await enParallele(rentables, 5, async ([s, gain]) => {
    battre();
    try {
      const x = await SOURCES.registre.fiche(s);
      if (!x || !registre.suivable(x)) return;
      const m = metier(x.activite_principale, x.activite_principale_naf25);
      if (m.cle !== "autre" && gain >= seuil(m.cle) && enregistrerFiche(b, x, "annonce")) ajoutees.push(s);
    } catch (e) {
      erreurs.push(e.message);
    }
  });
  return { ajoutees, erreurs };
}
// Ajoute une société à la main (n'importe quel métier, n'importe quelle taille) et relit tout son passé.
// Si une source ne répond pas, la société est là quand même : la nuit suivante lit ce qui manque.
export async function ajouterSociete(b, siren, origine = "main") {
  const deja = b.un("SELECT histoire, comptes FROM societe WHERE siren = ?", siren);
  if (deja?.histoire && deja.comptes) return { siren, nouvelle: false };
  const x = await SOURCES.registre.fiche(siren, true);
  if (!x) return null;
  if (registre.personneSeule(x)) return { siren, refus: "personne" }; // une entreprise individuelle porte le nom de quelqu'un
  enregistrerFiche(b, x, origine);
  const erreurs = (await Promise.all([lireComptes(b, [siren]), lireHistoire(b, [siren])])).flat();
  recalculer(b, siren);
  return { siren, nouvelle: !deja, erreurs };
}
