// Ce que des actions neuves ont été payées, lu dans deux bilans qui encadrent une hausse de capital.
// Qui entre au capital paie d'habitude ses actions plus cher que leur valeur inscrite : l'écart, la « prime », reste au bilan.
// Argent entré (capital + prime) ÷ part créée = le prix de toute la société, au prix payé cette année-là.
// Comparé à six opérations dont le vrai prix est public (tests/prix.test.mjs) : toujours en dessous, de 3 à 17 %. Les frais sont déduits de la prime, et des salariés achètent parfois moins cher la même année. D'où « au moins ».
import { jugerUnite, lireLiasse } from "./liasse.mjs";
import { ajouterJours, ecartJours } from "./outils.mjs";

export const HAUSSE = 0.03,
  HAUSSE_FORTE = 0.8; // en dessous, des actions de salariés ; au-dessus, un changement de contrôle ou un capital de départ
const DELAI_ANNONCE = 200,
  COMPTES_ATTENDUS = 700; // une hausse décidée avant la clôture est souvent publiée après ; les comptes paraissent jusqu'à deux ans plus tard
const ECART_MAX = 3.2 * 365; // entre deux bilans plus éloignés, trop de choses ont pu arriver
const ARGENT_MIN = 1e5,
  SEULE = 0.95,
  ACCORD = 0.1,
  BENEFICES_MIN = 6;
const egal = (a, b) => Math.abs(a - b) <= Math.max(2, 0.005 * Math.abs(b)); // sous 0,5 %, une variation du capital n'est pas comptée comme un mouvement
const brouille = (evenements, debut, fin) =>
  evenements.some((e) => ["capital_croise", "fusion"].includes(e.nature) && e.date > debut && e.date <= fin);

// Une ligne par hausse de capital d'au moins 3 %. `prix` n'est rempli que si tout concorde ; sinon `raison` dit ce qui empêche de le calculer.
// `preuve` : « prime » si des actions ont été payées plus que leur valeur inscrite, « aucune » si le bilan montre le contraire, rien si aucun bilan ne le dit.
// `groupe` : la date depuis laquelle la société appartient à une autre (« » si on ne sait pas depuis quand, null si elle est seule). L'argent d'une maison mère n'est pas un prix.
export function entreesAuCapital({
  liasses = [],
  exercices = [],
  capitaux = [],
  mouvements = [],
  evenements = [],
  groupe = null,
  irreguliers = new Set(),
  aujourdhui,
}) {
  const B = liasses
    .filter((l) => l.bilan === "C")
    .sort((a, b) => (a.cloture < b.cloture ? -1 : 1))
    .map((l) => {
      const u = jugerUnite(l, capitaux),
        d = lireLiasse(l.lignes, "C", { bilan: u.ub, resultat: u.ur }),
        v = (c) => (l.lignes[c] || 0) * u.ub;
      return {
        cloture: l.cloture,
        v,
        capital: v("DA"),
        bon: d.controles.some((c) => c.cle === "propres" && c.ok),
        ca: d.ca,
        milliers: u.ub > 1,
      };
    });
  // les mouvements publiés entre deux bilans, quand ils mènent du capital de l'un à celui de l'autre
  const paires = B.slice(1)
    .map((z, k) => {
      const a = B[k],
        i = mouvements.findIndex((m) => m.date > a.cloture && egal(m.avant, a.capital)),
        j = mouvements.findLastIndex((m) => m.date <= ajouterJours(z.cloture, DELAI_ANNONCE) && egal(m.apres, z.capital));
      return i >= 0 && j >= i && a.capital > 0 && !egal(z.capital, a.capital) && ecartJours(a.cloture, z.cloture) <= ECART_MAX
        ? { a, z, suite: mouvements.slice(i, j + 1) }
        : null;
    })
    .filter(Boolean);
  // la somme des résultats entre deux bilans ; rien si l'un d'eux manque
  const resultats = (a, z) => {
    const ans = Math.round(ecartJours(a.cloture, z.cloture) / 365.25),
      vus = new Map(
        exercices.filter((e) => e.bilan !== "K" && e.cloture > a.cloture && e.cloture < z.cloture && e.rn).map((e) => [e.cloture, e.rn]),
      );
    return ans <= 1 ? z.v("DI") : ans <= 3 && vus.size === ans - 1 ? z.v("DI") + [...vus.values()].reduce((s, x) => s + x, 0) : null;
  };

  // Le prix vaut pour tout le groupe, il se rapporte donc au CA du groupe. Des comptes de groupe d'autres années et pas de celle-là : aucun rapport n'est donné.
  const G = exercices.filter((e) => e.bilan === "K" && e.ca > 0),
    caDe = (z) => {
      const k = G.find((e) => e.cloture === z.cloture);
      return irreguliers.has(z.cloture) ? {} : k ? { ca: k.ca, ca_groupe: true } : !G.length && z.ca > 0 ? { ca: z.ca } : {};
    };

  return mouvements
    .filter((m) => m.variation >= HAUSSE)
    .map((m) => {
      const e = { date: m.date, annonce: m.annonce, variation: m.variation },
        cree = m.apres - m.avant,
        paire = paires.find((p) => p.suite.includes(m) && p.a.bon && p.z.bon);
      const non = (raison) => ({ ...e, raison });
      if (!paire) {
        const avant = B.some((x) => x.cloture < m.date && egal(x.capital, m.avant)),
          apres = B.find((x) => x.bon && x.cloture >= ajouterJours(m.date, -DELAI_ANNONCE) && x.capital > m.avant * 1.005);
        // sans bilan d'avant, la prime encore inscrite plus tard dit quand même que des actions ont été payées cher
        if (
          apres &&
          !mouvements.some((x) => x.variation < 0 && x.date > m.date && x.date <= apres.cloture) &&
          !brouille(evenements, ajouterJours(m.date, -400), apres.cloture)
        )
          e.preuve = apres.v("DB") > 0.1 * cree ? "prime" : egal(apres.capital, m.apres) ? "aucune" : undefined;
        return non(!avant ? "avant" : !apres && ecartJours(m.date, aujourdhui) < COMPTES_ATTENDUS ? "a_venir" : "bilan");
      }
      const { a, z, suite } = paire,
        d = (c) => z.v(c) - a.v(c),
        dA = a.milliers || z.milliers ? suite.at(-1).apres - suite[0].avant : d("DA"),
        dB = d("DB"),
        argent = dA + dB,
        prime = dB > 0.1 * dA;
      e.bilan_le = z.cloture;
      if (dB < -1) return non("prime_utilisee");
      if (!prime) {
        e.preuve = "aucune";
        return non("aucune_prime");
      }
      if (suite.some((x) => x.variation < 0) || brouille(evenements, a.cloture, ajouterJours(z.cloture, DELAI_ANNONCE)))
        return non("operation");
      if (d("CU") + d("AF") + d("AH") + d("AJ") > argent / 2) return non("titres");
      e.preuve = "prime";
      if (groupe != null && m.date >= groupe) return non("filiale");
      if (m.variation > HAUSSE_FORTE) return non("forte");
      if (d("DS") + d("DT") + d("DV") < -argent / 2) return non("dette");
      const rn = resultats(a, z);
      if (rn != null && Math.abs((d("DL") - rn - d("DJ") - d("DK")) / argent - 1) > ACCORD) return non("propres");
      if (cree !== Math.max(...suite.map((x) => x.apres - x.avant)) || cree < SEULE * dA) return non("plusieurs");
      if (argent < ARGENT_MIN) return non("petit");
      const part = dA / (z.milliers ? suite.at(-1).apres : z.capital),
        prix = argent / part;
      // moins que la part des fonds propres, ou que six ans de bénéfices : des salariés ou des proches, pas un prix de marché
      if (prix < Math.max(z.v("DL"), BENEFICES_MIN * z.v("DI"))) {
        delete e.preuve;
        return non("preferentiel");
      }
      return { ...e, argent: Math.round(argent), part, prix: Math.round(prix), ...caDe(z), ...(rn == null ? { reserve: true } : {}) };
    });
}
// Ce que l'ensemble des hausses laisse penser : quelqu'un a payé une prime, personne n'en a payé, ou on ne sait pas.
export const preuveDe = (entrees) =>
  entrees.some((e) => e.preuve === "prime") ? "prime" : entrees.length && entrees.every((e) => e.preuve === "aucune") ? "aucune" : null;
