// Ratios financiers INPI/BCE : les comptes déposés, exercice par exercice (Licence Ouverte).
import { lireJson } from "./http.mjs";
import { lireTout } from "./opendatasoft.mjs";
const BASE = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/ratios_inpi_bce";
const CHAMPS =
  "siren,date_cloture_exercice,type_bilan,chiffre_d_affaires,ebe,ebit,resultat_net,autonomie_financiere,taux_d_endettement,credit_clients_jours,confidentiality";

export const dateDuFichier = async () =>
  (await lireJson(BASE, { essais: 3, delai: 20_000 })).metas?.default?.data_processed?.slice(0, 19) || "";
export async function comptes(sirens, depuis = "2015-01-01") {
  const r = await lireTout(
    BASE,
    {
      select: CHAMPS,
      where: `siren in (${sirens.map((s) => `"${s}"`).join(",")}) and date_cloture_exercice>=date'${depuis}'`,
      ordre: "siren,date_cloture_exercice,type_bilan",
    },
    sirens.length < 4,
  );
  return r.map((x) => ({
    siren: x.siren,
    cloture: x.date_cloture_exercice,
    bilan: x.type_bilan || "C",
    ca: x.chiffre_d_affaires,
    ebe: x.ebe,
    ebit: x.ebit,
    rn: x.resultat_net,
    autonomie: x.autonomie_financiere,
    endettement: x.taux_d_endettement,
    clients_jours: x.credit_clients_jours,
    confidentialite: x.confidentiality,
  }));
}
