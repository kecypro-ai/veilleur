// Réglages. Tout a une valeur par défaut : le logiciel marche sans fichier .env.
import path from "node:path";
import { fileURLToPath } from "node:url";

const env = process.env;
export const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DONNEES = env.VEILLEUR_DONNEES || path.join(RACINE, "data");
export const PORT = Number(env.PORT) || 5240;
export const HOTE = env.VEILLEUR_HOTE || "127.0.0.1";
export const ADRESSE = (env.VEILLEUR_ADRESSE || `http://localhost:${PORT}`).replace(/\/$/, "");
export const EN_LIGNE = ADRESSE.startsWith("https://");
export const DERRIERE_PROXY = EN_LIGNE || env.VEILLEUR_PROXY === "1";   // en ligne, un serveur frontal de confiance est toujours devant
export const HEURE_NUIT = env.VEILLEUR_HEURE || "";            // « 03:30 » : la lecture part du serveur lui-même (hébergement)
export const MINUTES_BILANS = Number(env.VEILLEUR_BILANS ?? 20);   // temps donné chaque nuit au gros fichier des bilans, quand il change (0 : jamais)
export const VISITE = env.VEILLEUR_VISITE !== "non";           // tout se lit sans compte ; « non » : il faut un compte pour entrer
export const PRIX = env.VEILLEUR_PRIX || "";                   // affiché sur la page publique s'il est rempli
export const CONTACT = env.VEILLEUR_CONTACT || "";             // adresse affichée sur la page publique si elle est remplie
export const COURRIER = {                                      // envoi du mot du matin : éteint tant que la clé est vide
  cle: env.VEILLEUR_COURRIER_CLE || "",
  url: env.VEILLEUR_COURRIER_URL || "https://api.brevo.com/v3/smtp/email",
  expediteur: env.VEILLEUR_COURRIER_EXPEDITEUR || "",
};
export const LECTEUR = {                                       // la lecture des actes par l'IA d'Anthropic : avec une clé, ou avec le Claude connecté sur cet ordinateur
  cle: env.VEILLEUR_LECTEUR_CLE || "",
  url: (env.VEILLEUR_LECTEUR_URL || "https://api.anthropic.com").replace(/\/$/, ""),
  modele: env.VEILLEUR_LECTEUR_MODELE || "claude-opus-5-6",
  prix: (env.VEILLEUR_LECTEUR_PRIX || "4,20").split(",").map(Number),   // dollars par million de jetons, lus puis écrits : à changer avec le modèle
  max: Number(env.VEILLEUR_LECTEUR_MAX ?? 40),                 // lectures par équipe et par mois
  local: env.VEILLEUR_LECTEUR_LOCAL !== "non" && !EN_LIGNE && ["127.0.0.1", "localhost", "::1"].includes(HOTE),   // sans clé, chez soi : l'abonnement Claude de la personne, jamais pour quelqu'un d'autre
};

// Ce que le logiciel surveille d'office
export const SEUIL_LOGICIEL = 500_000;      // résultat net minimum, logiciel et informatique
export const SEUIL_AUTRES = 1_000_000;      // résultat net minimum, autres métiers
export const DEBUT_HISTOIRE = "2010-01-01"; // les annonces plus anciennes ne sont pas relues
