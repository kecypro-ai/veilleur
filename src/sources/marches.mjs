// Marchés publics : les « données essentielles de la commande publique », publiées par les acheteurs et réunies par le ministère de l'Économie (Licence Ouverte).
// Chaque acheteur déclare lui-même : des marchés manquent, et beaucoup de montants sont des plafonds. On les liste, on ne les additionne jamais.
import { citeUnePersonne, PERSONNE } from "../noms.mjs";
import { ErreurSource, lireJson } from "./http.mjs";
const BASE = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/decp-2022-marches-valides";
export const PAGE = "https://data.economie.gouv.fr/explore/dataset/decp-2022-marches-valides/";
export const lienMarches = (siren) => `${PAGE}table/?q=${siren}`;
const CHAMPS =
  "id,nature,objet,codecpv,procedure,dureemois,datenotification,datepublicationdonnees,montant,acheteur_id,titulaire_id_1,titulaire_typeidentifiant_1,titulaire_id_2,titulaire_typeidentifiant_2,titulaire_id_3,titulaire_typeidentifiant_3,idaccordcadre";
const PAR_PAGE = 100,
  LIMITE = 9_900,
  RANGS = [1, 2, 3];

export const dateDuFichier = async () =>
  (await lireJson(BASE, { essais: 3, delai: 20_000 })).metas?.default?.data_processed?.slice(0, 19) || "";
const jour = (t) => (/^20\d\d-\d\d-\d\d/.test(t || "") ? t.slice(0, 10) : null),
  dit = (t) => (t && t !== "CDL" ? String(t).trim() : null); // « CDL » : le fichier dit ainsi qu'une case est vide

// Les logiciels des acheteurs laissent leurs traces dans l'objet : balises, codes de caractères, retours à la ligne écrits en toutes lettres, marque « INX ».
const SIGNES = {
  amp: "&",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  laquo: "«",
  raquo: "»",
  ndash: "–",
  mdash: "–",
  hellip: "…",
  eacute: "é",
  egrave: "è",
  ecirc: "ê",
  agrave: "à",
  acirc: "â",
  ccedil: "ç",
  ocirc: "ô",
  icirc: "î",
  ucirc: "û",
  ugrave: "ù",
  oelig: "œ",
  deg: "°",
  euro: "€",
};
// Les accents arrivent abîmés de quatre façons : écrits deux fois (« Ã© »), dans l'alphabet de Windows, changés en « ? », ou perdus. On rétablit ce qui se rétablit sans deviner.
const LATIN9 = { "€": 0xa4, Š: 0xa6, š: 0xa8, Ž: 0xb4, ž: 0xb8, Œ: 0xbc, œ: 0xbd, Ÿ: 0xbe },
  WINDOWS = new TextDecoder("windows-1252");
export const accents = (t) =>
  t
    .replace(/([ÃÂ])([\u0080-\u00bf€ŠšŽžŒœŸ’])/g, (_, a, c) => {
      const n = LATIN9[c] ?? c.charCodeAt(0);
      return n > 255 ? "?" : String.fromCharCode((a === "Ã" ? 0xc0 : 0x80) | (n & 0x3f));
    })
    .replace(/[\u0080-\u009f]/g, (c) => WINDOWS.decode(Uint8Array.of(c.charCodeAt(0))))
    .replace(/ï¿[¿½]|\ufffd/g, "?")
    .replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, "")
    .replace(/(?<!\p{L})([cdjlmnst]|(?:jus|lors|puis|quel)?qu)\?(?=\p{L})/giu, "$1’")
    .replace(/(?<!\p{L})\?(uvre|UVRE)/gu, (_, x) => (x === "UVRE" ? "Œ" : "œ") + x);
export const intitule = (t) =>
  accents(String(t))
    .replace(/&#(\d{2,5});/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]{2,4});/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(\w{2,6});/g, (m, n) => SIGNES[n] ?? m)
    .replace(/<\/?[a-z][^<>]{0,80}>/gi, " ")
    .replace(/\\[rn]/g, " ")
    .replace(/(?<=\p{L})¿(?=\p{L})/gu, "’")
    .replace(/ ¿ /g, " – ")
    .replace(/^INX\s+/, "")
    .replace(/@[A-Z]\d[A-Z]\d{4}\s*$/, "")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])(?=\s|$)/g, "$1")
    .trim();

export async function marches(sirens) {
  const where = sirens.flatMap((s) => RANGS.map((i) => `startswith(titulaire_id_${i},"${s}")`)).join(" or "),
    tout = [];
  for (let offset = 0; ; offset += PAR_PAGE) {
    if (offset > LIMITE) throw new ErreurSource("data.economie.gouv.fr : trop de marchés pour une seule question");
    const r = await lireJson(`${BASE}/records`, {
      params: { select: CHAMPS, where, limit: PAR_PAGE, offset, order_by: "datenotification desc,id" },
      essais: 4,
      delai: 45_000,
    });
    tout.push(...r.results);
    if (tout.length >= r.total_count) break;
    if (!r.results.length) throw new ErreurSource(`data.economie.gouv.fr : ${tout.length} marchés reçus sur ${r.total_count}`);
  }
  const voulus = new Set(sirens),
    par = new Map();
  for (const x of tout) {
    const acheteur = dit(x.acheteur_id),
      le = jour(x.datenotification),
      titulaires = RANGS.filter((i) => dit(x[`titulaire_id_${i}`]));
    if (!/^\d{14}$/.test(acheteur || "") || !le) continue;
    for (const i of titulaires) {
      const siren = x[`titulaire_id_${i}`].slice(0, 9);
      if (!voulus.has(siren) || (dit(x[`titulaire_typeidentifiant_${i}`]) || "SIRET").toUpperCase() !== "SIRET") continue;
      // le même marché est souvent publié plusieurs fois : même acheteur, même numéro, même titulaire
      const cle = `${siren}/${acheteur}/${dit(x.id) || le}`,
        publie = jour(x.datepublicationdonnees),
        deja = par.get(cle);
      if (deja && (deja.publie || "") >= (publie || "")) continue;
      const objet = intitule(dit(x.objet) || "").slice(0, 300);
      par.set(cle, {
        cle,
        siren,
        date: le,
        publie,
        acheteur,
        objet: PERSONNE.test(objet) || citeUnePersonne(objet, false) ? "" : objet,
        montant: x.montant > 0 ? x.montant : null,
        mois: x.dureemois > 0 && x.dureemois < 600 ? x.dureemois : null,
        a_plusieurs: titulaires.length > 1 ? 1 : 0,
        cadre: dit(x.idaccordcadre) ? 1 : 0,
      });
    }
  }
  return [...par.values()];
}
