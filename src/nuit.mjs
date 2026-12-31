// La lecture de nuit. Elle reprend toujours là où la dernière s'est arrêtée : une nuit manquée est rattrapée.
import { VENTE, sirenDe, sirensDe } from "./lecture.mjs";
import { ajouterJours, attendre, duree, instant, jourDe, jourLocal } from "./outils.mjs";
import { oublierVieux } from "./actes.mjs";
import { PlacePrise } from "./base.mjs";
import { MINUTES_BILANS } from "./config.mjs";
import {
  SOURCES,
  aCompleter,
  completer,
  decouvrir,
  enregistrerAnnonces,
  enregistrerFiche,
  lireAcheteurs,
  lireBilans,
  lireComptes,
  lireEffectifs,
  lireGerants,
  lireGroupes,
  lireHistoire,
  lireMarches,
  lireTetes,
  lireUnivers,
  accorderTetes,
  enregistrerAnnoncesTetes,
  recalculer,
} from "./moteur.mjs";
import { preparerCourriers } from "./courrier.mjs";
import { retenter, reprendre, viderPile } from "./liste.mjs";
import { joignable } from "./sources/http.mjs";

const JOURS_AU_DEPART = 34,
  RELECTURE = 7,
  FICHE_VIEILLE = 30,
  FICHES_PAR_NUIT = 400,
  UNIVERS_TOUS_LES = 7,
  GROUPES_TOUS_LES = 7,
  GERANTS_TOUS_LES = 7,
  EFFECTIFS_TOUS_LES = 30,
  BEAUCOUP = 200;

// Les autres sources publiques, chacune à son rythme. Une source muette n'arrête pas la nuit : son erreur est notée, elle est relue la nuit suivante.
async function lireAutres(b, { etape, noterErreurs, dire, longue, jourMeme }) {
  const neuves = aCompleter(b),
    tout = neuves.length > BEAUCOUP,
    battre = () => b.tenir();
  let ratees = 0;
  const source = (cle, nom, f) =>
    etape(nom, async () => {
      try {
        const e = await f();
        if (e?.length) ratees++;
        noterErreurs(e);
      } catch (e) {
        if (e instanceof PlacePrise) throw e;
        ratees++;
        b.noterSource(cle, { erreur: e.message });
        throw e;
      }
    });
  const due = (cle, jours) => {
    const lu = b.source(cle)?.lu;
    return tout || !lu || ajouterJours(jourDe(lu), jours) <= jourMeme;
  };
  if (due("groupes", GROUPES_TOUS_LES)) await source("groupes", "Maisons mères, registre mondial", () => lireGroupes(b));
  if (due("gerants", GERANTS_TOUS_LES)) await source("gerants", "Sociétés de gestion agréées", () => lireGerants(b));
  await source("marches", "Marchés publics", async () => {
    const change = tout || (await SOURCES.commande.dateDuFichier()) !== b.source("marches")?.detail.version;
    return [...(change ? await lireMarches(b, null, battre) : []), ...(await lireAcheteurs(b, { battre }))];
  });
  if (due("effectifs", EFFECTIFS_TOUS_LES)) await source("effectifs", "Effectifs déclarés", () => lireEffectifs(b, null, battre));
  await source("bilans", "Bilans ligne par ligne", async () => {
    // lancée à la main, la lecture doit finir vite : le gros du fichier attend la nuit
    const r = await lireBilans(b, { minutes: longue ? MINUTES_BILANS : Math.min(2, MINUTES_BILANS), recompter: longue, dire, battre });
    if (r.restants) dire(`Bilans : encore ${r.restants} sociétés à lire, la nuit prochaine continue`);
    return r.erreurs;
  });
  if (tout) {
    if (!ratees) b.faire("UPDATE societe SET complete = ? WHERE complete IS NULL", jourMeme);
  } else if (neuves.length)
    await etape(`Autres sources pour ${neuves.length} sociétés nouvelles`, async () =>
      noterErreurs(await completer(b, neuves, { dire, battre })),
    );
}

// Lit une journée d'annonces en entier, ou échoue : jamais de journée à moitié lue.
export async function lireJour(b, jour, attendues, connues, candidats, nuit, tetes = new Set()) {
  const gardees = [],
    pourTetes = [];
  let lues = 0;
  for await (const a of SOURCES.bodacc.annoncesDuJour(jour)) {
    lues++;
    const s = sirenDe(a);
    if (!s) continue;
    if (tetes.has(s)) pourTetes.push(a);
    if (a.familleavis_lib === VENTE ? sirensDe(a).some((x) => connues.has(x)) : connues.has(s)) gardees.push(a);
    else if (a.familleavis_lib === "Modifications diverses" && /capital/i.test(a.modificationsgenerales || "")) candidats.add(s);
  }
  if (lues < attendues) throw new Error(`${lues} annonces reçues sur ${attendues}, la journée sera relue`);
  const { retenues, touchees } = enregistrerAnnonces(b, gardees, connues);
  enregistrerAnnoncesTetes(b, pourTetes);
  const societes = b.valeur("SELECT count(DISTINCT siren) FROM annonce WHERE date = ?", jour),
    total = b.valeur("SELECT count(*) FROM annonce WHERE date = ?", jour);
  b.faire(
    "INSERT INTO jour VALUES (?,?,?,?,?,?) ON CONFLICT DO UPDATE SET lues = excluded.lues, retenues = excluded.retenues, societes = excluded.societes",
    jour,
    lues,
    total,
    societes,
    instant(),
    nuit,
  );
  return { lues, retenues, touchees };
}

export async function lireNuit(b, { declencheur = "manuel", dire = () => {}, courriers = true, sauvegarde = true } = {}) {
  if (!b.verrouiller()) return { occupe: true };
  const debut = Date.now(),
    jourMeme = jourLocal(),
    erreurs = [],
    touchees = new Set();
  const bilan = { jours: [], lues: 0, retenues: 0, societes: 0, mouvements: 0, nouvelles: 0, premiere: false };
  const nuit = Number(
    b.faire("INSERT INTO nuit (debut, etat, declencheur) VALUES (?, 'en cours', ?)", instant(), declencheur).lastInsertRowid,
  );
  const etape = async (nom, f) => {
    const t = Date.now();
    b.tenir();
    try {
      const r = await f();
      dire(`${nom} : fait en ${duree(Date.now() - t)}`);
      return r;
    } catch (e) {
      if (e instanceof PlacePrise) throw e; // la place est à un autre lecteur : celui-ci s'arrête là, sans rien écrire de plus
      erreurs.push(`${nom} : ${e.message}`);
      dire(`${nom} : ÉCHEC, ${e.message}`);
      return null;
    }
  };
  const relireFiches = async (l) => {
    for (const s of l) {
      b.tenir();
      const x = await SOURCES.registre.fiche(s);
      if (x) enregistrerFiche(b, x, "registre");
    }
  };
  const noterErreurs = (l) => {
    for (const e of new Set(l || [])) erreurs.push(e);
  };
  let etat = "echec";
  try {
    const vide = !b.valeur("SELECT count(*) FROM societe");
    bilan.premiere = vide;
    const univers = b.etat("univers");
    if (vide || !univers || ajouterJours(univers, UNIVERS_TOUS_LES) <= jourMeme) {
      const r = await etape("Registre, toutes les sociétés rentables", () => lireUnivers(b, () => b.tenir()));
      if (r) {
        bilan.nouvelles += r.nouvelles.length;
        noterErreurs(r.erreurs);
      }
    }

    // celles que cette liste ne contient plus, moins rentables ou ajoutées à la main, se relisent une par une
    const vieilles = b
      .tous(
        "SELECT siren FROM societe WHERE maj IS NULL OR maj < ? ORDER BY maj LIMIT ?",
        ajouterJours(jourMeme, -FICHE_VIEILLE),
        FICHES_PAR_NUIT,
      )
      .map((x) => x.siren);
    if (vieilles.length) await etape(`Registre, ${vieilles.length} fiches à rafraîchir`, () => relireFiches(vieilles));

    const dernier = b.etat("bodacc"),
      depuis = dernier ? ajouterJours(dernier, -RELECTURE) : ajouterJours(jourMeme, -JOURS_AU_DEPART);
    const jours = (await etape("Annonces légales, calendrier", () => SOURCES.bodacc.joursParus(depuis))) || [];
    const connues = new Set(b.tous("SELECT siren FROM societe").map((x) => x.siren)),
      candidats = new Set(),
      tetes = accorderTetes(b);
    let sansTrou = jours.length > 0;
    for (const { jour, n } of jours) {
      if (b.valeur("SELECT lues FROM jour WHERE date = ?", jour) >= n) continue; // déjà lue, rien d'ajouté depuis
      const r = await etape(`Annonces du ${jour}`, () => lireJour(b, jour, n, connues, candidats, nuit, tetes));
      if (!r) {
        sansTrou = false;
        continue;
      }
      bilan.jours.push(jour);
      bilan.lues += r.lues;
      bilan.retenues += r.retenues;
      for (const s of r.touchees) touchees.add(s);
      if (sansTrou) b.noter("bodacc", jour);
    }
    bilan.societes = touchees.size;

    if (candidats.size) {
      const r = await etape(`Sociétés inconnues dont le capital bouge (${candidats.size})`, () =>
        decouvrir(b, [...candidats], () => b.tenir()),
      );
      if (r) {
        bilan.nouvelles += r.ajoutees.length;
        noterErreurs(r.erreurs);
      }
    }

    const toutes = () => b.tous("SELECT siren FROM societe ORDER BY siren").map((x) => x.siren);
    await etape("Comptes déposés", async () => {
      const version = await SOURCES.ratios.dateDuFichier();
      const sansComptes = b.tous("SELECT siren FROM societe WHERE comptes IS NULL").map((x) => x.siren);
      const aLire = version && version !== b.etat("comptes") ? toutes() : sansComptes;
      if (aLire.length) {
        const e = await lireComptes(b, aLire, () => b.tenir());
        noterErreurs(e);
        if (!e.length && version) b.noter("comptes", version);
      }
    });
    const sansPasse = b.tous("SELECT siren FROM societe WHERE histoire IS NULL").map((x) => x.siren);
    if (sansPasse.length)
      noterErreurs(await etape(`Passé de ${sansPasse.length} sociétés`, () => lireHistoire(b, sansPasse, () => b.tenir())));

    // Ce qui reste des listes collées par les équipes : sources muettes, ordinateur éteint en route.
    retenter(b);
    reprendre(b);
    if (b.un("SELECT 1 FROM pile WHERE etat = 'attente'"))
      await etape("Listes collées", async () => {
        bilan.nouvelles += await viderPile(b, { dire, battre: () => b.tenir() });
      });

    await lireAutres(b, { etape, noterErreurs, dire, longue: declencheur === "nuit" || bilan.premiere, jourMeme });

    // Le registre dit qui préside et qui siège aujourd'hui : on relit les sociétés dont l'annonce en parle.
    const aRelire = bilan.premiere
      ? []
      : [...touchees].filter((s) =>
          b.un(`SELECT 1 FROM annonce WHERE siren = ? AND lu >= ? AND famille <> 'Dépôts des comptes'`, s, new Date(debut).toISOString()),
        );
    if (aRelire.length) await etape(`Registre, ${aRelire.length} sociétés touchées`, () => relireFiches(aRelire));

    const suivies = b.tous("SELECT siren, extension FROM societe WHERE extension IS NOT NULL");
    if (suivies.length)
      await etape("Compteurs publics", async () => {
        for (const { siren, extension } of suivies) {
          const c = await SOURCES.extensions(extension);
          if (c)
            b.transaction(() => {
              for (const [m, v] of Object.entries(c))
                if (Number.isFinite(v))
                  b.faire(
                    "INSERT INTO compteur VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET valeur = excluded.valeur",
                    siren,
                    m,
                    jourMeme,
                    v,
                  );
            });
          await attendre(300);
        }
      });

    // celles qui président les sociétés suivies : leur capital bouge parfois à la place du leur
    accorderTetes(b);
    const sansTete = b.valeur("SELECT count(*) FROM tete WHERE histoire IS NULL");
    if (sansTete) noterErreurs(await etape(`Passé de ${sansTete} sociétés présidentes`, () => lireTetes(b, null, () => b.tenir())));

    await etape("Calculs", async () => {
      let i = 0;
      for (const s of toutes()) {
        bilan.mouvements += recalculer(b, s, jourMeme);
        if (++i % 200 === 0) await attendre(0);
      }
    });
    if (bilan.premiere) bilan.mouvements = 0;
    if (courriers === "complete" ? !erreurs.length : courriers) await etape("Mot du matin", () => preparerCourriers(b, jourMeme));
    oublierVieux(b, jourMeme);
    if (sauvegarde) await etape("Sauvegarde", () => b.sauvegarder());
    etat = erreurs.length ? "partielle" : "complete";
  } catch (e) {
    if (e instanceof PlacePrise) etat = "interrompue";
    erreurs.push(e.message);
    dire(`ÉCHEC : ${e.message}`);
  } finally {
    b.faire(
      "UPDATE nuit SET fin = ?, etat = ?, bilan = ?, erreurs = ? WHERE id = ?",
      instant(),
      etat,
      JSON.stringify(bilan),
      JSON.stringify(erreurs.slice(0, 40)),
      nuit,
    );
    b.liberer();
  }
  return { nuit, etat, bilan, erreurs, ms: Date.now() - debut };
}

/* La lecture automatique. Un ordinateur qui se réveille n'a pas encore internet, et il peut se rendormir au milieu d'une lecture.
   Elle attend donc une réponse avant de commencer, et recommence dans l'heure tant qu'il manque quelque chose. Ce qui a été lu ne se relit pas.
   Rien n'est verrouillé pendant l'attente : une lecture lancée à la main passe devant. */
const ESSAIS_INTERNET = 55,
  RELANCES = [10, 20, 25]; // en minutes
export async function veiller(
  b,
  { dire = () => {}, enLigne = joignable, pause = attendre, aujourdhui = jourLocal, lire = lireNuit, ...options } = {},
) {
  let reste = ESSAIS_INTERNET; // une heure d'attente en tout, pas une par essai
  const internet = async () => {
    for (let attendu = false; ; reste--) {
      if (await enLigne()) {
        if (attendu) dire("Internet est là");
        return;
      }
      if (reste <= 0) break;
      if (!attendu) dire("Pas encore d'internet : Veilleur attend");
      attendu = true;
      await pause(60e3);
    }
    dire("Toujours pas d'internet : la lecture se fait sans, et le dira");
  };
  for (let i = 0; ; i++) {
    await internet();
    const jour = aujourdhui(),
      derniere = i >= RELANCES.length;
    const r = await lire(b, { ...options, dire, courriers: derniere || "complete" });
    const endormi = aujourdhui() !== jour; // l'ordinateur a dormi pendant la lecture : d'autres annonces ont paru
    if (r.occupe || derniere || (r.etat === "complete" && !endormi)) return r;
    dire(
      endormi
        ? "La lecture a fini un autre jour : une nouvelle commence"
        : `Lecture ${r.etat}, ${r.erreurs.length} erreur(s) : nouvel essai dans ${RELANCES[i]} minutes`,
    );
    if (!endormi) await pause(RELANCES[i] * 60e3);
  }
}
