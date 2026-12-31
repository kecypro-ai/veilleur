// Dessins faits sur le serveur, en SVG : lisibles sans JavaScript, à l'impression et en thème sombre.
import { HAUSSE_MAX, HAUSSE_MIN } from "../calculs.mjs";
import { dateLongue, ecartJours, millions, part, variation } from "../outils.mjs";
import { h } from "../web.mjs";

const r = (n) => Math.round(n * 10) / 10;
// Barre à bout arrondi du côté de la donnée, droite sur la ligne de base.
function barre(x, l, base, haut, classe) {
  const y = Math.min(base, haut),
    H = Math.abs(base - haut),
    a = Math.min(4, l / 2, H),
    dessus = haut < base;
  if (H < 0.5) return h`<path class="${classe}" d="M${r(x)} ${r(base)}h${r(l)}"/>`;
  return dessus
    ? h`<path class="${classe}" d="M${r(x)} ${r(base)}V${r(y + a)}q0 ${-r(a)} ${r(a)} ${-r(a)}h${r(l - 2 * a)}q${r(a)} 0 ${r(a)} ${r(a)}V${r(base)}z"/>`
    : h`<path class="${classe}" d="M${r(x)} ${r(base)}V${r(y + H - a)}q0 ${r(a)} ${r(a)} ${r(a)}h${r(l - 2 * a)}q${r(a)} 0 ${r(a)} ${-r(a)}V${r(base)}z"/>`;
}

/* Les hausses et les baisses du capital dans le temps. Au-delà de 80 %, la barre est coupée et son étiquette dit la vraie valeur. */
export function capital(evenements, aujourdhui) {
  const M = evenements
    .filter((e) => e.nature === "capital_baisse" || e.nature === "capital_hausse")
    .map((e) => ({ date: e.date, v: e.detail.variation, id: e.annonce }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const P = evenements.filter((e) => e.nature === "presidence_societe").map((e) => ({ date: e.date, nom: e.detail.nom }));
  if (!M.length) return null;
  const premiere = [...M, ...P].map((x) => x.date).sort()[0],
    an0 = Math.min(Number(premiere.slice(0, 4)), Number(aujourdhui.slice(0, 4)) - 4),
    debut = `${an0}-01-01`,
    total = ecartJours(debut, aujourdhui) + 40;
  const PLAFOND = 0.8,
    monte = Math.min(PLAFOND, Math.max(0.1, ...M.map((m) => m.v))),
    descend = Math.min(PLAFOND, Math.max(0, ...M.map((m) => -m.v)));
  const dessiner = (L, classe) => {
    const g = 8,
      d = 14,
      haut = 26,
      H = 190,
      bas = H - 34 - (descend ? 16 : 0),
      X = (j) => g + (ecartJours(debut, j) / total) * (L - g - d);
    const base = haut + (bas - haut) * (monte / (monte + descend || 1)),
      Y = (v) =>
        v >= 0 ? base - (Math.min(v, PLAFOND) / monte) * (base - haut) : base + (Math.min(-v, PLAFOND) / (descend || 1)) * (bas - base);
    const annees = [];
    for (let a = an0; a <= Number(aujourdhui.slice(0, 4)); a++) annees.push(a);
    const pas = Math.ceil(annees.length / (L < 400 ? 5 : 10)),
      l = L < 400 ? 9 : 12;
    const pose = []; // une étiquette seulement là où elle ne touche pas une autre
    const etiquettes = [...M]
      .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
      .filter((m) => Math.abs(m.v) >= 0.02)
      .filter((m) => {
        const x = X(m.date),
          sens = m.v > 0;
        if (pose.some(([q, s]) => s === sens && Math.abs(q - x) < 50)) return false;
        pose.push([x, sens]);
        return true;
      });
    return h`<svg class="graphique ${classe}" viewBox="0 0 ${L} ${H}" role="img" aria-label="Mouvements du capital : ${M.map((m) => `${variation(m.v, 1)} le ${dateLongue(m.date)}`).join(", ")}">
      ${annees.filter((a, i) => i % pas === 0).map((a) => h`<path class="axe" d="M${r(X(`${a}-01-01`))} ${haut - 8}V${H - 24}"/><text class="graduation" x="${r(X(`${a}-01-01`)) + 4}" y="${H - 10}">${a}</text>`)}
      <path class="base" d="M${g} ${r(base)}H${L - d}"/>
      ${P.map((p) => h`<g class="point" data-bulle="${dateLongue(p.date)}|${p.nom} devient présidente"><rect class="cible" x="${r(X(p.date)) - 12}" y="${r(base) - 12}" width="24" height="24"/><path class="losange" d="M${r(X(p.date))} ${r(base) - 6}l6 6-6 6-6-6z"/><title>${p.nom} devient présidente, ${dateLongue(p.date)}</title></g>`)}
      ${M.map((m) => h`<g class="point" data-bulle="${dateLongue(m.date)}|${variation(m.v, 1)}"><rect class="cible" x="${r(X(m.date)) - 12}" y="${haut - 14}" width="24" height="${bas - haut + 24}"/>${barre(X(m.date) - l / 2, l, base, Y(m.v), m.v < 0 ? "baisse" : m.v >= HAUSSE_MIN && m.v <= HAUSSE_MAX ? "hausse" : "hausse pale")}<title>${variation(m.v, 1)}, ${dateLongue(m.date)}</title></g>`)}
      ${etiquettes.map((m) => {
        const x = X(m.date),
          fin = x > L - 40;
        return h`<text class="valeur" x="${r(fin ? L - d + 6 : x)}" y="${r(m.v > 0 ? Y(m.v) - 6 : Y(m.v) + 15)}" text-anchor="${fin ? "end" : x < 24 ? "start" : "middle"}">${variation(m.v, m.v < 0.995 ? 1 : 0)}</text>`;
      })}
    </svg>`;
  };
  return h`<figure class="figure">${dessiner(720, "large")}${dessiner(340, "etroit")}
    <figcaption class="legende"><span><i class="pastille hausse"></i>Hausse de 3 à 80 %, un investisseur a pu entrer</span>${M.some((m) => m.v > HAUSSE_MAX || (m.v > 0 && m.v < HAUSSE_MIN)) ? h`<span><i class="pastille hausse pale"></i>Autre hausse</span>` : ""}${descend ? h`<span><i class="pastille baisse"></i>Baisse</span>` : ""}${P.length ? h`<span><i class="pastille losange"></i>Une société devient présidente</span>` : ""}</figcaption></figure>`;
}

/* Une mesure des comptes, un exercice par barre. Plus pâle quand l'exercice ne fait pas une année. */
const duree = (e) => (e.mois ? `, ${e.mois} mois` : "");
export function comptes(serie, cle, nom, enPourcentCa = false) {
  const S = serie.slice(-7);
  if (S.filter((e) => e[cle] != null).length < 1) return null;
  const L = 330,
    H = 158,
    haut = 22,
    vals = S.map((e) => e[cle] ?? 0),
    max = Math.max(...vals, 0),
    min = Math.min(...vals, 0),
    bas = H - (min < 0 ? 38 : 24), // sous une barre négative, son montant puis l'année
    base = haut + (bas - haut) * (max / (max - min || 1)),
    Y = (v) => haut + (bas - haut) * ((max - v) / (max - min || 1));
  const pas = L / S.length,
    l = Math.min(24, pas * 0.56),
    der = S.findLastIndex((e) => e[cle] != null),
    sommet = vals.indexOf(max);
  return h`<figure class="figure mesure"><figcaption>${nom}</figcaption><svg class="graphique" viewBox="0 0 ${L} ${H}" role="img" aria-label="${nom} : ${S.map((e) => `${e.cloture.slice(0, 4)}${duree(e)}, ${e[cle] != null ? millions(e[cle]) : "non publié"}`).join(" ; ")}">
    <path class="base" d="M0 ${r(base)}H${L}"/>
    ${S.map((e, i) => {
      const x = pas * i + pas / 2,
        v = e[cle],
        an = e.cloture.slice(0, 4);
      return h`<g class="point" data-bulle="Exercice ${an}${duree(e)}|${v != null ? millions(v) + (enPourcentCa && e.ca ? `, ${part(v / e.ca)} du CA` : "") : "non publié"}"><rect class="cible" x="${r(x - pas / 2)}" y="0" width="${r(pas)}" height="${bas}"/>${v != null ? barre(x - l / 2, l, base, Y(v), `${v < 0 ? "baisse" : "hausse"}${e.mois ? " partiel" : ""}`) : h`<path class="absent" d="M${r(x - 5)} ${r(base) - 5}h10"/>`}<title>${an}${duree(e)} : ${v != null ? millions(v) : "non publié"}</title></g>
      ${v != null && (i === der || i === sommet) ? h`<text class="valeur" x="${r(x)}" y="${r(v >= 0 ? Y(v) - 6 : Y(v) + 14)}" text-anchor="middle">${millions(v)}</text>` : ""}<text class="graduation" x="${r(x)}" y="${H - 7}" text-anchor="middle">${an}</text>`;
    })}
  </svg></figure>`;
}
