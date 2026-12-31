// Les deux portails publics (annonces légales, comptes déposés) parlent la même langue.
// L'export donne tout d'un coup, mais il tombe parfois en panne. La lecture par pages de cent est plus lente et marche encore à ce moment-là.
import { ErreurSource, lireJson } from "./http.mjs";

const PAR_PAGE = 100,
  LIMITE = 10_000,
  PAUSE = 30 * 60e3;
const enPanne = new Map(); // portail → l'export n'est plus essayé avant cette heure-là

// petit : peu de résultats attendus, et souvent quelqu'un qui attend devant son écran.
export async function lireTout(base, { select, where, ordre }, petit = false) {
  if (!petit && !(enPanne.get(base) > Date.now())) {
    try {
      return await lireJson(`${base}/exports/json`, { params: { select, where }, essais: 1, delai: 40_000 });
    } catch {
      enPanne.set(base, Date.now() + PAUSE);
    }
  }
  const tout = [];
  for (let offset = 0; ; offset += PAR_PAGE) {
    if (offset >= LIMITE) throw new ErreurSource(`${new URL(base).hostname} : plus de ${LIMITE} résultats pour une seule question`);
    const r = await lireJson(`${base}/records`, {
      params: { select, where, order_by: ordre, limit: PAR_PAGE, offset },
      essais: petit ? 2 : 4,
      delai: petit ? 12_000 : 30_000,
    });
    tout.push(...r.results);
    if (tout.length >= r.total_count) return tout;
    if (!r.results.length) throw new ErreurSource(`${new URL(base).hostname} : ${tout.length} résultats reçus sur ${r.total_count}`);
  }
}
