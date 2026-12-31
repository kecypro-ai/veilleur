// Index de l'égalité professionnelle (ministère du Travail) : à partir de 50 salariés, l'entreprise déclare elle-même sa tranche d'effectif.
// C'est la seule donnée qui ait deux sources indépendantes : l'Insee la tire des fiches de paie, le ministère de la déclaration de l'entreprise.
import { lireJson } from "./http.mjs";
const BASE = "https://egapro.travail.gouv.fr/api/search";
export const lienTravail = (siren) => `https://egapro.travail.gouv.fr/index-egapro/recherche?query=${siren}`;

const TRANCHES = { "50:250": [50, 250], "251:999": [251, 999], "1000:": [1000, null] };
export async function effectifDeclare(siren) {
  const r = await lireJson(BASE, { params: { q: siren }, essais: 3, delai: 20_000 }),
    x = r.data?.find((y) => y.entreprise?.siren === siren);
  if (!x) return null;
  const annee = Object.keys(x.notes || {})
      .filter((a) => /^20\d\d$/.test(a))
      .sort()
      .at(-1),
    t = TRANCHES[x.entreprise.effectif?.tranche];
  // plusieurs sociétés déclarées ensemble (« UES ») : le chiffre est celui du groupe, il ne dit rien de celle-ci
  if (!annee || !t || x.entreprise.ues) return null;
  return { annee, min: t[0], max: t[1] };
}
