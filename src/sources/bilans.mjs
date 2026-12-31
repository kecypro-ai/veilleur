// Les comptes ligne par ligne : « Données financières détaillées des entreprises », tiré par Signaux Faibles des comptes déposés à l'INPI (Licence Ouverte).
// Un seul fichier de 2,8 Go, rangé par numéro de société : on ne lit que les blocs où se trouvent les nôtres, une dizaine de Mo chacun.
import { ErreurSource, lireJson } from "./http.mjs";
import { blocs as lireTable, colonne, lireColonne, tableau } from "./parquet.mjs";

export const PAGE = "https://www.data.gouv.fr/datasets/donnees-financieres-detaillees-des-entreprises-format-parquet";
const FICHE = "https://www.data.gouv.fr/api/2/datasets/resources/c4ac8f98-2c97-4417-9070-0cbb9de03875/";
const CLES = "liasse.key_value.key",
  VALEURS = "liasse.key_value.value",
  FORMES = new Set(["C", "S", "K"]);

// L'adresse change à chaque publication ; l'empreinte du fichier dit s'il a vraiment changé.
export async function fichier() {
  const r = (await lireJson(FICHE, { essais: 3, delai: 20_000 })).resource;
  if (!/^https:\/\/static\.data\.gouv\.fr\//.test(r?.url || "")) throw new ErreurSource("data.gouv.fr : fichier des bilans introuvable");
  return {
    url: r.url,
    version: r.checksum?.value || r.last_modified || r.url,
    publie: (r.last_modified || "").slice(0, 10),
    taille: r.filesize,
  };
}
// Où se trouve quoi : chaque bloc porte le premier et le dernier numéro qu'il contient.
export async function blocs(url) {
  const l = await lireTable(url);
  if (
    !l.length ||
    l.some(
      (b) => !/^\d{9}$/.test(b.colonnes.siren?.min) || !/^\d{9}$/.test(b.colonnes.siren?.max) || !b.colonnes[CLES] || !b.colonnes[VALEURS],
    )
  )
    throw new ErreurSource("data.gouv.fr : le fichier des bilans a changé de forme");
  return l.map((b) => ({ ...b, min: b.colonnes.siren.min, max: b.colonnes.siren.max }));
}
// Les bilans des sociétés voulues dans un bloc.
export async function lireBloc(url, bloc, voulus) {
  const c = bloc.colonnes,
    [sirens, dates, formes, secrets] = await Promise.all(
      ["siren", "date_cloture_exercice", "type_bilan", "confidentiality"].map(async (n) => colonne(await lireColonne(url, c[n]), c[n])),
    );
  const lignes = new Set();
  sirens.forEach((s, i) => {
    if (voulus.has(s) && FORMES.has(formes[i]) && dates[i] != null) lignes.add(i); // sans date de clôture, un bilan ne se range nulle part
  });
  if ([sirens, dates, formes, secrets].some((l) => l.length !== bloc.lignes))
    throw new ErreurSource("data.gouv.fr : bloc de bilans incomplet");
  if (!lignes.size) return [];
  const [K, V] = await Promise.all([CLES, VALEURS].map(async (n) => tableau(await lireColonne(url, c[n]), c[n], lignes)));
  if (K.lignes !== bloc.lignes || V.lignes !== bloc.lignes) throw new ErreurSource("data.gouv.fr : bloc de bilans incomplet");
  return [...lignes].map((i) => {
    const cles = K.r.get(i) || [],
      valeurs = V.r.get(i) || [];
    if (cles.length !== valeurs.length) throw new ErreurSource("data.gouv.fr : bilan mal découpé");
    return {
      siren: sirens[i],
      cloture: new Date(dates[i] * 864e5).toISOString().slice(0, 10),
      bilan: formes[i],
      confidentialite: secrets[i],
      lignes: Object.fromEntries(cles.map((k, j) => [k, valeurs[j]]).filter(([k, v]) => k != null && v != null)),
    };
  });
}
