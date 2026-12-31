// Registre mondial des identifiants d'entités (GLEIF, données CC0) : ce que la société y a elle-même déclaré sur sa maison mère.
// Une société n'y est que si une banque ou un marché le lui a demandé : un tiers environ de celles que l'on suit.
import { lireJson } from "./http.mjs";
import { nomDePartie, PORTE_UNE_PERSONNE, sembleUnePersonne } from "../noms.mjs";
import { casse, enParallele, lots } from "../outils.mjs";
const BASE = "https://api.gleif.org/api/v1/lei-records",
  ENTETES = { Accept: "application/vnd.api+json" };
export const lienLei = (lei) => `https://search.gleif.org/#/record/${lei}`;

const jour = (t) => (/^\d{4}-\d\d-\d\d/.test(t || "") ? t.slice(0, 10) : null);
const lire = (params) => lireJson(BASE, { params, entetes: ENTETES, essais: 4, delai: 30_000 });
const MOTIFS = new Set(["NATURAL_PERSONS", "NON_CONSOLIDATING", "NO_KNOWN_PERSON", "NO_LEI", "NON_PUBLIC"]);
const francais = (e) => (e.legalAddress?.country === "FR" && /^\d{9}$/.test(e.registeredAs || "") ? e.registeredAs : null);

export async function groupes(sirens) {
  const pages = await enParallele(lots(sirens, 60), 3, (l) =>
    lire({
      "filter[entity.registeredAs]": l.join(","),
      "filter[entity.legalAddress.country]": "FR",
      "page[size]": "200",
      include: "direct-parent,ultimate-parent",
    }),
  );
  const voulus = new Set(sirens),
    fiches = pages.flatMap((p) => p.data || []).filter((x) => voulus.has(x.attributes?.entity?.registeredAs)),
    inclus = new Map(pages.flatMap((p) => p.included || []).map((x) => [`${x.type}/${x.id}`, x]));
  // les maisons mères arrivent sans leur nom : une seconde question le donne
  const sans = [...new Set([...inclus.values()].filter((x) => x.type === "lei-records").map((x) => x.id))],
    meres = new Map();
  for (const p of await enParallele(lots(sans, 80), 3, (l) => lire({ "filter[lei]": l.join(","), "page[size]": "200" })))
    for (const x of p.data || []) meres.set(x.id, x.attributes);
  const cache = (n) => sembleUnePersonne(n) || PORTE_UNE_PERSONNE(n) || (!/\s/.test(n.trim()) && !nomDePartie(n, true)); // un prénom seul se tait aussi
  const parent = (x, k) => {
    const d = x.relationships?.[k]?.data;
    if (!d) return null;
    if (d.type === "lei-records") {
      const e = meres.get(d.id)?.entity;
      return e?.category === "SOLE_PROPRIETOR"
        ? { raison: "NATURAL_PERSONS" }
        : e
          ? {
              nom: cache(e.legalName.name) ? null : casse(e.legalName.name).slice(0, 160),
              pays: e.legalAddress?.country || null,
              siren: francais(e),
              lei: d.id,
            }
          : null;
    }
    const raison = inclus.get(`${d.type}/${d.id}`)?.attributes?.reason;
    return MOTIFS.has(raison) ? { raison } : null;
  };
  // une société peut avoir deux numéros, l'ancien retiré : on garde celui qui vit, sinon le plus récent
  const par = new Map(),
    rang = (x) =>
      `${x.attributes.registration.status === "ISSUED" ? 2 : x.attributes.registration.status === "LAPSED" ? 1 : 0}${x.attributes.registration.lastUpdateDate}`;
  for (const x of fiches) {
    const s = x.attributes.entity.registeredAs;
    if (!par.has(s) || rang(x) > rang(par.get(s))) par.set(s, x);
  }
  const lignes = [...par].map(([siren, x]) => ({
    siren,
    lei: x.id,
    a_jour: x.attributes.registration.status === "ISSUED" ? 1 : 0,
    maj: jour(x.attributes.registration.lastUpdateDate),
    directe: parent(x, "direct-parent"),
    ultime: parent(x, "ultimate-parent"),
  }));
  return { publie: jour(pages[0]?.meta?.goldenCopy?.publishDate), lignes };
}
