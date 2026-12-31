// BODACC : les annonces légales des sociétés françaises (Licence Ouverte).
import { lireJson, lireLignes } from "./http.mjs";
import { lireTout } from "./opendatasoft.mjs";
const BASE = "https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales";
const CHAMPS =
  "id,dateparution,typeavis,familleavis_lib,registre,listepersonnes,modificationsgenerales,jugement,acte,depot,parutionavisprecedent,listeetablissements,listeprecedentproprietaire";

export const lienAnnonce = (id) =>
  `https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:${encodeURIComponent(id.replace(/~.*/, ""))}`;
export const lienSociete = (siren) => `https://www.bodacc.fr/pages/annonces-commerciales/?q.registre=registre:${siren}`;

// Les jours de parution depuis une date, avec le nombre d'annonces de chacun.
export async function joursParus(depuis) {
  const r = await lireJson(`${BASE}/records`, {
    params: {
      select: "dateparution,count(*) as n",
      where: `dateparution>=date'${depuis}'`,
      group_by: "dateparution",
      order_by: "dateparution",
      limit: 100,
    },
    essais: 3,
    delai: 30_000,
  });
  return r.results.map((x) => ({ jour: x.dateparution.slice(0, 10), n: x.n }));
}
export const annoncesDuJour = (jour) =>
  lireLignes(`${BASE}/exports/jsonl`, { params: { select: CHAMPS, where: `dateparution=date'${jour}'` }, delai: 120_000 });

export async function histoire(sirens, depuis) {
  const qui = sirens.map((s) => `registre="${s}"`).join(" or ");
  return lireTout(BASE, { select: CHAMPS, where: `(${qui}) and dateparution>=date'${depuis}'`, ordre: "id" }, sirens.length < 4);
}
