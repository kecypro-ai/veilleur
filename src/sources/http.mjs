// Lecture polie des sources publiques : délai maximum, nouvelles tentatives, aucune donnée personnelle envoyée.
import { attendre } from "../outils.mjs";
const ENTETES = { "User-Agent": "Veilleur/1.0", Accept: "application/json" };

export class ErreurSource extends Error {}
export async function demander(url, { params, essais = 5, delai = 60_000, corps, entetes, methode } = {}) {
  const adresse = params ? `${url}?${new URLSearchParams(params)}` : url;
  let derniere;
  for (let i = 0; i < essais; i++) {
    try {
      const r = await fetch(adresse, {
        method: methode,
        body: corps,
        headers: { ...ENTETES, ...entetes },
        signal: AbortSignal.timeout(delai),
      });
      if (r.ok) return r;
      derniere = `réponse ${r.status}`;
      await r.body?.cancel();
      if (r.status !== 429 && r.status < 500) break;
    } catch (e) {
      derniere = e.name === "TimeoutError" ? "pas de réponse à temps" : e.cause?.code || e.message;
    }
    if (i < essais - 1) await attendre(1200 * (i + 1) + Math.random() * 400);
  }
  throw new ErreurSource(`${new URL(url).hostname} : ${derniere}`);
}
// Y a-t-il internet ? N'importe quelle réponse d'une des trois adresses suffit, même une erreur : une seule source en panne ne fait pas attendre les autres.
const TEMOINS = ["https://bodacc-datadila.opendatasoft.com", "https://data.economie.gouv.fr", "https://www.data.gouv.fr"];
export async function joignable() {
  try {
    await Promise.any(
      TEMOINS.map(async (u) => {
        const r = await fetch(u, { method: "HEAD", redirect: "manual", headers: ENTETES, signal: AbortSignal.timeout(10_000) });
        await r.body?.cancel();
      }),
    );
    return true;
  } catch {
    return false;
  }
}
export async function lireJson(url, options = {}) {
  // la coupure peut arriver au milieu du contenu : on relit tout, une fois
  try {
    return await (await demander(url, options)).json();
  } catch (e) {
    if (e instanceof ErreurSource) throw e;
    return (await demander(url, options)).json();
  }
}
// Un résultat par ligne, sans jamais tout garder en mémoire.
export async function* lireLignes(url, options) {
  const r = await demander(url, options),
    decodeur = new TextDecoder();
  let reste = "";
  for await (const morceau of r.body) {
    reste += decodeur.decode(morceau, { stream: true });
    const lignes = reste.split("\n");
    reste = lignes.pop();
    for (const l of lignes) if (l.trim()) yield JSON.parse(l);
  }
  if (reste.trim()) yield JSON.parse(reste);
}
