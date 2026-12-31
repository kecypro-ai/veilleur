// La liste que l'équipe tient déjà dans Excel : on la colle, Veilleur reconnaît les sociétés et les range.
// Celles qu'il connaît déjà sont rangées tout de suite. Les autres attendent dans une pile : un programme à part lit leur passé, et la nuit finit ce qui reste.
import { cleSociete } from "./calculs.mjs";
import { ajouterSociete, SOURCES } from "./moteur.mjs";
import { instant, jourLocal, jourValide, sirenValide } from "./outils.mjs";
import { cleRecherche, personneSeule, versSociete } from "./sources/registre.mjs";
import { changerEtape, MOTIF, NOM_ETAPE } from "./suivi.mjs";

export const LIGNES_MAX = 500,
  NOMS_MAX = 25;
const NUMERO =
  /(?<![\d.,])(\d{3})[ .\u00a0\u202f]?(\d{3})[ .\u00a0\u202f]?(\d{3})(?:[ .\u00a0\u202f]?\d{3}[ .\u00a0\u202f]?\d{2})?(?![\d.,]*\d)/g;
const ENTETES =
  /^(?:n° ?)?(?:siren|siret|soci[ée]t[ée]s?|nom|raison sociale|entreprises?|cibles?|d[ée]nomination)(?: de la soci[ée]t[ée])?s?$/i;

// Chaque ligne collée donne un numéro, ou à défaut un nom : le premier morceau de la ligne qui ressemble à un nom.
export function decouper(texte) {
  const sirens = [],
    noms = [],
    vus = new Set();
  for (const ligne of String(texte)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, LIGNES_MAX)) {
    const n = [...ligne.matchAll(NUMERO)].map((m) => m[1] + m[2] + m[3]).find(sirenValide);
    if (n) {
      if (!vus.has(n)) {
        vus.add(n);
        sirens.push(n);
      }
      continue;
    }
    const cases = ligne.split(/\t|;|\|/).map((x) =>
      x
        .trim()
        .replace(/^["']|["']$/g, "")
        .trim(),
    );
    if (cases.some((x) => ENTETES.test(x))) continue; // la ligne de titres du tableau
    const nom = cases.find((x) => /\p{L}{2}/u.test(x));
    if (!nom) continue;
    const cle = cleSociete(nom) || nom;
    if (!vus.has(cle)) {
      vus.add(cle);
      noms.push(nom.slice(0, 100));
    }
  }
  return { sirens, noms };
}

// Un nom ne suffit jamais : on propose, la personne choisit.
export async function chercherNoms(b, noms) {
  let restant = NOMS_MAX;
  // toutes les questions partent ensemble : la file du registre les espace elle-même
  return Promise.all(
    noms.map(async (nom) => {
      const cle = cleSociete(nom),
        mots = cleRecherche(nom)
          .split(" ")
          .filter((m) => m.length > 1)
          .slice(0, 4),
        trouves = new Map();
      if (mots.length)
        for (const s of b.tous(
          `SELECT siren, nom, ville, naf FROM societe WHERE ${mots.map(() => "recherche LIKE ?").join(" AND ")} LIMIT 6`,
          ...mots.map((m) => `%${m}%`),
        ))
          trouves.set(s.siren, { siren: s.siren, nom: s.nom, ville: s.ville, naf: s.naf, connue: true });
      const sure = [...trouves.values()].filter((x) => cleSociete(x.nom) === cle);
      if (sure.length !== 1 && restant > 0) {
        restant--;
        try {
          for (const x of await SOURCES.registre.chercher(nom, 6))
            if (!personneSeule(x) && !trouves.has(x.siren) && x.etat_administratif !== "C") {
              const { societe: s } = versSociete(x);
              trouves.set(s.siren, { siren: s.siren, nom: s.nom, ville: s.ville, naf: s.naf, connue: false });
            }
        } catch {
          /* le registre ne répond pas : on montre ce qu'on a */
        }
      }
      const l = [...trouves.values()]
          .sort((x, y) => (cleSociete(y.nom) === cle) - (cleSociete(x.nom) === cle) || y.connue - x.connue)
          .slice(0, 5),
        exactes = l.filter((x) => cleSociete(x.nom) === cle);
      return { nom, choix: l, sur: exactes.length === 1 ? exactes[0].siren : null };
    }),
  );
}

// Ce qu'on fait de toute la liste : la suivre à une étape, ou la ranger parmi les écartées avec un motif et une date.
export function lireConsigne(f, u, aujourdhui) {
  const vers = f.get("vers");
  if (vers === "ecartee") {
    const motif = f.get("motif");
    return MOTIF.has(motif) ? { vers, motif, ecartee: jourValide(f.get("ecartee")) || aujourdhui, par: u.nom, criteres: u.criteres } : null;
  }
  return NOM_ETAPE[vers] ? { vers, qui: u.id, par: u.nom } : null;
}
function appliquer(b, espace, siren, consigne) {
  if (b.un("SELECT 1 FROM suivi WHERE espace = ? AND siren = ?", espace, siren)) return false; // une décision déjà prise ne bouge pas
  changerEtape(b, { espace, siren, ...consigne, provenance: "liste", aujourdhui: jourLocal() });
  return true;
}
export function ranger(b, espace, sirens, consigne) {
  const r = { rangees: 0, deja: 0, attente: 0 };
  b.transaction(() => {
    for (const siren of sirens) {
      if (b.un("SELECT 1 FROM societe WHERE siren = ? AND histoire IS NOT NULL", siren)) {
        if (appliquer(b, espace, siren, consigne)) r.rangees++;
        else r.deja++;
        continue;
      }
      b.faire(
        "INSERT INTO pile (espace, siren, consigne, cree) VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET consigne = excluded.consigne, etat = 'attente', cree = excluded.cree, fait = NULL",
        espace,
        siren,
        JSON.stringify(consigne),
        instant(),
      );
      r.attente++;
    }
  });
  return r;
}

// Lit le passé de ce qui attend. Appelé par un programme à part juste après le collage, puis par la nuit.
export async function viderPile(b, { dire = () => {}, battre = () => {} } = {}) {
  let faites = 0;
  const suivante = () => {
    battre(); // avant de prendre une ligne : une place perdue ne doit pas la laisser ouverte
    return b.un(
      "UPDATE pile SET etat = 'lecture', fait = ? WHERE id = (SELECT id FROM pile WHERE etat = 'attente' ORDER BY id LIMIT 1) RETURNING *",
      instant(),
    );
  };
  for (let x; (x = suivante());) {
    let etat;
    try {
      const r = await ajouterSociete(b, x.siren);
      if (!r) etat = "introuvable";
      else if (r.refus) etat = "personne";
      else {
        appliquer(b, x.espace, x.siren, JSON.parse(x.consigne));
        etat = "rangee";
        faites++;
      }
    } catch (e) {
      dire(`${x.siren} : ${e.message}`);
      etat = "echec";
    }
    b.faire("UPDATE pile SET etat = ?, fait = ? WHERE id = ?", etat, instant(), x.id);
  }
  return faites;
}
// Un lecteur arrêté en pleine lecture (ordinateur éteint) laisse sa ligne ouverte : au bout de cinq minutes, elle est à refaire.
export const reprendre = (b) =>
  b.faire("UPDATE pile SET etat = 'attente' WHERE etat = 'lecture' AND fait < ?", new Date(Date.now() - 5 * 60e3).toISOString()).changes;
// Les échecs (une source muette) sont retentés la nuit d'après.
export const retenter = (b) => b.faire("UPDATE pile SET etat = 'attente' WHERE etat = 'echec'").changes;
const EN_ATTENTE = new Set(["attente", "lecture"]);
export function etatPile(b, espace) {
  reprendre(b);
  const l = b.tous(
    "SELECT p.*, s.nom AS societe FROM pile p LEFT JOIN societe s ON s.siren = p.siren WHERE p.espace = ? AND p.cree >= ? ORDER BY p.id",
    espace,
    new Date(Date.now() - 7 * 864e5).toISOString(),
  );
  return {
    total: l.length,
    attente: l.filter((x) => EN_ATTENTE.has(x.etat)).length,
    rangees: l.filter((x) => x.etat === "rangee").length,
    ratees: l.filter((x) => !EN_ATTENTE.has(x.etat) && x.etat !== "rangee"),
    derniere: l.findLast((x) => x.etat === "rangee")?.societe || "",
  };
}
