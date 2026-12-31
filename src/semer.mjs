// Pose dans le tout premier espace ce qui a été relevé dans des documents officiels (seme/premier-espace.json) : des faits, avec leur page. Jamais un avis, jamais un suivi décidé d'avance.
import fs from "node:fs";
import path from "node:path";
import { nettoyer } from "./actes.mjs";
import { RACINE } from "./config.mjs";
import { instant } from "./outils.mjs";

export const LIVRE = "Veilleur"; // la signature de ces relevés : personne de l'équipe ne les a validés
const FICHIER = path.join(RACINE, "seme", "premier-espace.json");
export const lireSemence = () => (fs.existsSync(FICHIER) ? JSON.parse(fs.readFileSync(FICHIER, "utf8")) : null);

export function semerEspace(b, espace, x = lireSemence()) {
  let n = 0;
  b.transaction(() => {
    for (const a of x?.actes || [])
      if (b.un("SELECT 1 FROM societe WHERE siren = ?", a.siren))
        n += b.faire(
          "INSERT INTO acte (espace, siren, empreinte, taille, pages, depot, etat, contenu, par, cree, valide_par, valide) VALUES (?,?,?,0,?,?,'valide',?,?,?,?,?) ON CONFLICT DO NOTHING",
          espace,
          a.siren,
          a.empreinte,
          a.pages,
          a.depot,
          JSON.stringify(nettoyer(a.contenu).contenu),
          LIVRE,
          instant(),
          LIVRE,
          a.releve,
        ).changes;
  });
  return n;
}
