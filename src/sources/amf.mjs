// Les sociétés de gestion agréées par l'Autorité des marchés financiers : la liste officielle, mise à jour chaque jour ouvré (Licence Ouverte).
// On n'en garde que le numéro, le nom et la date d'agrément. Le fichier donne aussi des téléphones : ils ne sont pas lus.
import { casse } from "../outils.mjs";
import { demander, ErreurSource } from "./http.mjs";

const FICHIER = "https://www.data.gouv.fr/api/1/datasets/r/2220f808-8908-4afc-98e3-cf74a25678e2";
export const PAGE = "https://www.data.gouv.fr/datasets/651427eaf6eab90fa3db2da3";

// Un champ entre guillemets peut contenir un point-virgule, un retour à la ligne, ou des guillemets doublés.
export function lireCsv(texte, separateur = ";") {
  const lignes = [];
  let ligne = [],
    champ = "",
    dedans = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (dedans) {
      if (c !== '"') champ += c;
      else if (texte[i + 1] === '"') {
        champ += c;
        i++;
      } else dedans = false;
    } else if (c === '"') dedans = true;
    else if (c === separateur) {
      ligne.push(champ);
      champ = "";
    } else if (c === "\n") {
      ligne.push(champ);
      lignes.push(ligne);
      ligne = [];
      champ = "";
    } else if (c !== "\r") champ += c;
  }
  if (champ || ligne.length) lignes.push([...ligne, champ]);
  return lignes.filter((l) => l.length > 1);
}

const jour = (t) => (/^\d{4}-\d\d-\d\d$/.test(t || "") ? t : null);
export async function gerants() {
  const texte = (await (await demander(FICHIER, { essais: 4, delai: 60_000, entetes: { Accept: "text/csv" } })).text()).replace(
    /^\uFEFF/,
    "",
  );
  const [tete = [], ...lignes] = lireCsv(texte),
    rang = (nom) => tete.indexOf(nom),
    [numero, nom, siret, rcs, depuis, statut, publie] = [
      "no_amf",
      "entite_nom",
      "siret",
      "no_registre_national",
      "date_debut_autorisation",
      "statut",
      "date_de_publication",
    ].map(rang);
  if ([numero, nom, siret, statut].some((i) => i < 0))
    throw new ErreurSource("data.gouv.fr : la liste des sociétés de gestion a changé de forme");
  const par = new Map();
  for (const l of lignes) {
    const siren = [l[rcs], l[siret]].map((t) => (t || "").replace(/\D/g, "").slice(0, 9)).find((t) => t.length === 9); // « Sans objet » d'un côté, le numéro de l'autre
    if (siren && l[statut] === "Vivant" && !par.has(siren))
      par.set(siren, { siren, numero: l[numero], nom: casse(l[nom]).slice(0, 160), depuis: jour(l[depuis]) });
  }
  return {
    publie:
      lignes
        .map((l) => jour(l[publie]))
        .filter(Boolean)
        .sort()
        .at(-1) || null,
    lignes: [...par.values()],
  };
}
