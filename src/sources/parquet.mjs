// Lit un fichier Parquet public à distance, sans le télécharger en entier : la table des matières, puis les seuls blocs utiles.
// Fait pour ce que Veilleur rencontre : compression « snappy », valeurs simples, un tableau clé/valeur par ligne.
// Tout ce qui n'est pas prévu s'arrête avec un message : un chiffre mal lu serait pire qu'un chiffre absent.
import { ErreurSource, demander } from "./http.mjs";
import { attendre } from "../outils.mjs";

export async function tranche(url, debut, fin) {
  for (let i = 0; ; i++) {
    try {
      const r = await demander(url, { entetes: { Range: `bytes=${debut}-${fin}`, Accept: "*/*" }, delai: 120_000 });
      const b = Buffer.from(await r.arrayBuffer());
      if (r.status !== 206 || b.length !== fin - debut + 1) throw new ErreurSource(`${new URL(url).hostname} : morceau incomplet`);
      return b;
    } catch (e) {
      if (i >= 3) throw e;
      await attendre(1500 * (i + 1));
    }
  }
}

/* ---------- Les briques du format ---------- */
// Un fichier abîmé ferait lire à côté, tourner sans fin, ou garder des octets que personne n'a écrits : tout ce qui sort des bornes s'arrête ici.
const borner = (sain) => {
  if (!sain) throw new ErreurSource("Parquet : page abîmée");
};
// « Thrift compact » : la table des matières et l'en-tête de chaque page.
class Thrift {
  constructor(b, p = 0) {
    this.b = b;
    this.p = p;
  }
  entier() {
    let r = 0,
      m = 1;
    for (;;) {
      borner(this.p < this.b.length);
      const o = this.b[this.p++];
      r += (o & 127) * m;
      if (o < 128) return r;
      m *= 128;
    }
  }
  signe() {
    const n = this.entier();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  }
  octets() {
    const n = this.entier();
    borner(this.p + n <= this.b.length);
    const s = this.b.subarray(this.p, this.p + n);
    this.p += n;
    return s;
  }
  valeur(type) {
    if (type === 1) return true;
    if (type === 2) return false;
    if (type === 3) return this.b.readInt8(this.p++);
    if (type >= 4 && type <= 6) return this.signe();
    if (type === 7) {
      this.p += 8;
      return this.b.readDoubleLE(this.p - 8);
    }
    if (type === 8) return this.octets();
    if (type === 9 || type === 10) {
      const o = this.b[this.p++],
        t = o & 15,
        n = o >> 4 === 15 ? this.entier() : o >> 4;
      return Array.from({ length: n }, () => (t < 3 ? this.b[this.p++] === 1 : this.valeur(t)));
    }
    if (type === 11) {
      const n = this.entier();
      if (!n) return [];
      const o = this.b[this.p++];
      return Array.from({ length: n }, () => [this.valeur(o >> 4), this.valeur(o & 15)]);
    }
    if (type === 12) return this.objet();
    throw new ErreurSource(`Parquet : type ${type} inattendu`);
  }
  objet() {
    const r = {};
    for (let id = 0; ;) {
      borner(this.p < this.b.length);
      const o = this.b[this.p++];
      if (!o) return r;
      id = o >> 4 ? id + (o >> 4) : this.signe();
      r[id] = this.valeur(o & 15);
    }
  }
}
export function snappy(e) {
  let p = 0,
    n = 0,
    m = 1,
    d = 0;
  for (;;) {
    borner(p < e.length);
    const o = e[p++];
    n += (o & 127) * m;
    if (o < 128) break;
    m *= 128;
  }
  borner(n <= 64 * e.length); // trois octets en recopient soixante-quatre, jamais plus
  const s = Buffer.allocUnsafe(n);
  while (p < e.length) {
    const o = e[p++],
      sorte = o & 3;
    let l, recul;
    if (!sorte) {
      l = o >> 2;
      if (l >= 60) {
        const k = l - 59;
        l = 0;
        for (let i = 0; i < k; i++) l += e[p + i] * 2 ** (8 * i);
        p += k;
      }
      l++;
      borner(p + l <= e.length && d + l <= n);
      e.copy(s, d, p, p + l);
      p += l;
      d += l;
      continue;
    }
    if (sorte === 1) {
      l = ((o >> 2) & 7) + 4;
      recul = ((o >> 5) << 8) | e[p++];
    } else {
      l = (o >> 2) + 1;
      if (sorte === 2) {
        recul = e[p] | (e[p + 1] << 8);
        p += 2;
      } else {
        borner(p + 4 <= e.length);
        recul = e.readUInt32LE(p);
        p += 4;
      }
    }
    borner(p <= e.length && recul > 0 && recul <= d && d + l <= n);
    if (recul >= l) {
      s.copy(s, d, d - recul, d - recul + l);
      d += l;
    } else for (let i = 0; i < l; i++, d++) s[d] = s[d - recul];
  }
  borner(d === n);
  return s;
}
// Suites de petits nombres, répétés ou serrés bit à bit.
function suites(b, p, fin, bits, n) {
  const r = new Uint32Array(n),
    octets = (bits + 7) >> 3;
  let i = 0;
  borner(fin <= b.length);
  while (i < n && p < fin) {
    let h = 0,
      m = 1;
    for (;;) {
      borner(p < fin);
      const x = b[p++];
      h += (x & 127) * m;
      if (x < 128) break;
      m *= 128;
    }
    if (h & 1) {
      let a = 0,
        q = 0;
      for (let j = (h >> 1) * 8; j && i < n; j--) {
        while (q < bits) {
          borner(p < fin);
          a += b[p++] * 2 ** q;
          q += 8;
        }
        r[i++] = a % 2 ** bits;
        a = Math.floor(a / 2 ** bits);
        q -= bits;
      }
    } else {
      let v = 0;
      borner(p + octets <= fin);
      for (let j = 0; j < octets; j++) v += b[p++] * 2 ** (8 * j);
      for (let j = h >> 1; j && i < n; j--) r[i++] = v;
    }
  }
  borner(i === n || !bits);
  return r;
}
const DEBALLER = { 0: (x) => x, 1: snappy };
function* pages(b, codec) {
  const ouvrir = DEBALLER[codec];
  if (!ouvrir) throw new ErreurSource(`Parquet : compression ${codec} inattendue`);
  for (let p = 0; p < b.length;) {
    const t = new Thrift(b, p),
      e = t.objet();
    p = t.p + e[3];
    if (e[1] !== 0 && e[1] !== 2) throw new ErreurSource(`Parquet : page de sorte ${e[1]} inattendue`);
    yield { dictionnaire: e[1] === 2, n: (e[5] || e[7])[1], codage: (e[5] || e[7])[2], d: ouvrir(b.subarray(t.p, p)) };
  }
}
const texte = (d, p, n) =>
  Array.from({ length: n }, () => {
    const l = d.readUInt32LE(p),
      s = d.toString("utf8", p + 4, p + 4 + l);
    p += 4 + l;
    return s;
  });
const nombre = (d, p, n) => Array.from({ length: n }, (_, i) => d.readInt32LE(p + 4 * i));
const TYPES = { 1: nombre, 6: texte };
// Une case peut manquer, une ligne peut porter plusieurs valeurs : le format le dit par des « niveaux », écrits devant les valeurs.
function niveaux(d, p, max, n) {
  if (!max) return { l: null, suite: p };
  const suite = p + 4 + d.readUInt32LE(p);
  return { l: suites(d, p + 4, suite, 32 - Math.clz32(max), n), suite };
}
const DICO = new Set([2, 8]);
const parDico = (d, p, n, dico) => {
  if (!dico) throw new ErreurSource("Parquet : dictionnaire absent");
  return Array.from(suites(d, p + 1, d.length, d[p], n), (i) => {
    borner(i < dico.length);
    return dico[i];
  });
};

// Une colonne ordinaire : une valeur par ligne, ou rien.
export function colonne(b, { codec, type, def, rep }) {
  const lire = TYPES[type],
    v = [];
  if (!lire || rep) throw new ErreurSource("Parquet : colonne d'une forme inattendue");
  let dico;
  for (const { dictionnaire, n, codage, d } of pages(b, codec)) {
    if (dictionnaire) {
      dico = lire(d, 0, n);
      continue;
    }
    if (codage !== 0 && !DICO.has(codage)) throw new ErreurSource(`Parquet : codage ${codage} inattendu`);
    const { l, suite } = niveaux(d, 0, def, n),
      presents = l ? l.reduce((k, x) => k + (x === def), 0) : n,
      valeurs = codage === 0 ? lire(d, suite, presents) : parDico(d, suite, presents, dico);
    if (!l) for (const x of valeurs) v.push(x);
    else {
      let i = 0;
      for (const x of l) v.push(x === def ? valeurs[i++] : null);
    }
  }
  return v;
}
// Une colonne de tableau : plusieurs valeurs par ligne. Celles des lignes non voulues sont sautées sans être décodées.
export function tableau(b, { codec, type, def, rep, vide = def }, voulues) {
  if (!TYPES[type] || rep !== 1) throw new ErreurSource("Parquet : tableau d'une forme inattendue");
  const r = new Map();
  let ligne = -1,
    liste = null,
    dico;
  for (const { dictionnaire, n, codage, d } of pages(b, codec)) {
    if (dictionnaire) {
      dico = TYPES[type](d, 0, n);
      continue;
    }
    if (codage !== 0 && !DICO.has(codage)) throw new ErreurSource(`Parquet : codage ${codage} inattendu`);
    const R = niveaux(d, 0, rep, n),
      D = niveaux(d, R.suite, def, n),
      presente = (i) => D.l[i] === def,
      indexees =
        codage === 0
          ? null
          : parDico(
              d,
              D.suite,
              D.l.reduce((k, x) => k + (x === def), 0),
              dico,
            );
    for (let i = 0, q = D.suite, k = 0; i < n; i++) {
      if (!R.l[i]) {
        ligne++;
        liste = voulues.has(ligne) ? [] : null;
        if (liste) r.set(ligne, liste);
      }
      if (!presente(i)) {
        if (liste && D.l[i] >= vide) liste.push(null); // la clé est là, sa valeur manque : sa place est gardée
        continue;
      }
      if (indexees) {
        const x = indexees[k++];
        if (liste) liste.push(x);
      } else if (type === 6) {
        const l = d.readUInt32LE(q);
        if (liste) liste.push(d.toString("utf8", q + 4, q + 4 + l));
        q += 4 + l;
      } else {
        if (liste) liste.push(d.readInt32LE(q));
        q += 4;
      }
    }
  }
  return { r, lignes: ligne + 1 };
}

/* ---------- La table des matières ---------- */
// Le plan du fichier dit, pour chaque colonne, si elle peut manquer (1) ou se répéter (2).
function plan(schema) {
  const r = new Map();
  let i = 0;
  const descendre = (chemin, def, rep, vide) => {
    const e = schema[i++],
      nom = e[4].toString("latin1"),
      racine = !chemin,
      c = racine ? [] : [...chemin, nom],
      d = def + (!racine && e[3] ? 1 : 0),
      p = rep + (!racine && e[3] === 2 ? 1 : 0),
      v = p > rep ? d : vide; // le niveau à partir duquel la ligne a bien un élément à cet endroit
    if (e[5]) for (let k = 0; k < e[5]; k++) descendre(c, d, p, v);
    else r.set(c.join("."), { def: d, rep: p, ...(p ? { vide: v } : {}) });
  };
  descendre(null, 0, 0, 0);
  return r;
}
export function decrire(pied) {
  const m = new Thrift(pied).objet(),
    dire = (b) => b?.toString("latin1"),
    P = plan(m[2]);
  return m[4].map((g) => {
    const colonnes = Object.fromEntries(
      g[1].map(({ 3: c }) => {
        const nom = c[3].map(dire).join(".");
        return [
          nom,
          {
            type: c[1],
            codec: c[4],
            n: c[5],
            debut: Math.min(c[9], c[11] ?? Infinity),
            taille: c[7],
            min: dire(c[12]?.[6] ?? c[12]?.[2]),
            max: dire(c[12]?.[5] ?? c[12]?.[1]),
            ...P.get(nom),
          },
        ];
      }),
    );
    return { lignes: g[3], colonnes };
  });
}
export async function blocs(url) {
  const r = await demander(url, { entetes: { Range: "bytes=-8", Accept: "*/*" } }),
    fin = Buffer.from(await r.arrayBuffer()),
    taille = Number(/\/(\d+)$/.exec(r.headers.get("content-range") || "")?.[1]);
  if (r.status !== 206 || fin.length !== 8 || fin.toString("latin1", 4) !== "PAR1" || !taille)
    throw new ErreurSource(`${new URL(url).hostname} : ce n'est pas un fichier Parquet lisible par morceaux`);
  return decrire(await tranche(url, taille - 8 - fin.readUInt32LE(0), taille - 9));
}
export const lireColonne = (url, c) => tranche(url, c.debut, c.debut + c.taille - 1);
