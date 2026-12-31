// Compteur public d'une extension WordPress : le passé n'est pas publié, il faut donc le noter chaque nuit.
import { lireJson } from "./http.mjs";
export const extensionValide = (t) => /^[a-z0-9][a-z0-9-]{1,80}$/.test(t || "");
export async function compteurs(extension) {
  const x = await lireJson("https://api.wordpress.org/plugins/info/1.2/", {
    params: { action: "plugin_information", "request[slug]": extension },
    delai: 20_000,
  });
  if (!x || x.error) return null;
  return { installations: x.active_installs, avis: x.num_ratings, note: x.rating, telechargements: x.downloaded };
}
