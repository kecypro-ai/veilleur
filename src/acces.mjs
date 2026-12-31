// Comptes, sessions, invitations. Aucun mot de passe ni jeton n'est gardé en clair.
import crypto from "node:crypto";
import { promisify } from "node:util";
import { MODELES } from "./criteres.mjs";
import { instant } from "./outils.mjs";

const scrypt = promisify(crypto.scrypt);
const REGLAGE = { N: 2 ** 15, r: 8, p: 3, maxmem: 96 * 1024 * 1024 };
export const LONGUEUR_MIN = 12;
const JOURS_SESSION = 30,
  JOURS_INVITATION = 7;

// Deux calculs de mot de passe à la fois au plus : une rafale de connexions ne peut pas vider la mémoire.
export class Occupe extends Error {}
let enCours = 0;
const file = [];
async function unTour(f) {
  if (enCours >= 2) {
    if (file.length > 40) throw new Occupe("Trop de connexions en même temps. Réessayez dans un instant.");
    await new Promise((r) => file.push(r));
  }
  enCours++;
  try {
    return await f();
  } finally {
    enCours--;
    file.shift()?.();
  }
}
export const hacher = (mdp) =>
  unTour(async () => {
    const sel = crypto.randomBytes(16),
      cle = await scrypt(mdp.normalize("NFKC"), sel, 32, REGLAGE);
    return `scrypt$${REGLAGE.N}$${REGLAGE.r}$${REGLAGE.p}$${sel.toString("base64")}$${cle.toString("base64")}`;
  });
export const verifier = (mdp, garde) =>
  unTour(async () => {
    const [, N, r, p, sel, cle] = garde.split("$"),
      attendu = Buffer.from(cle, "base64");
    const recu = await scrypt(mdp.normalize("NFKC"), Buffer.from(sel, "base64"), attendu.length, { ...REGLAGE, N: +N, r: +r, p: +p });
    return crypto.timingSafeEqual(recu, attendu);
  });
// même durée de calcul quand l'adresse n'existe pas : un mot de passe gardé que rien n'ouvre
const leurre = `scrypt$${REGLAGE.N}$${REGLAGE.r}$${REGLAGE.p}$${crypto.randomBytes(16).toString("base64")}$${crypto.randomBytes(32).toString("base64")}`;
const empreinte = (t) => crypto.createHash("sha256").update(t).digest("base64url");
const jeton = () => crypto.randomBytes(32).toString("base64url");
const dansJours = (n) => instant(new Date(Date.now() + n * 864e5));

export const courrielValide = (c) => /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[^\s@<>"']{2,}$/.test(c);
export function refusMdp(mdp, courriel = "") {
  if (mdp.length < LONGUEUR_MIN) return `Le mot de passe doit faire au moins ${LONGUEUR_MIN} caractères.`;
  if (mdp.length > 200) return "Le mot de passe est trop long.";
  if (courriel && mdp.toLowerCase().includes(courriel.split("@")[0].toLowerCase()) && courriel.split("@")[0].length > 3)
    return "Le mot de passe ne doit pas contenir votre adresse.";
  if (new Set(mdp).size < 5) return "Ce mot de passe est trop simple.";
  return "";
}

// Frein aux essais, par quart d'heure.
export function tropDEssais(b, cles) {
  const depuis = Date.now() - 15 * 60e3;
  b.faire("DELETE FROM essai WHERE quand < ?", depuis);
  return cles.some(([cle, max]) => b.valeur("SELECT count(*) FROM essai WHERE cle = ? AND quand >= ?", cle, depuis) >= max);
}
const noterEssai = (b, cles) => cles.map(([cle]) => Number(b.faire("INSERT INTO essai VALUES (?, ?)", cle, Date.now()).lastInsertRowid));

export async function connecter(b, courriel, mdp, machine) {
  // 8 essais pour une adresse depuis une machine, 30 par machine, 100 pour une adresse d'où que ce soit : une seule machine ne peut pas enfermer quelqu'un dehors
  const c = courriel.toLowerCase().slice(0, 200),
    cles = [
      [`c:${machine}:${c}`, 8],
      [`m:${machine}`, 30],
      [`a:${c}`, 100],
    ];
  if (tropDEssais(b, cles)) return { erreur: "Trop d'essais. Réessayez dans un quart d'heure." };
  const essais = noterEssai(b, cles); // compté avant le calcul : une rafale en parallèle ne passe pas au travers
  const u = b.un("SELECT u.id, u.mdp, e.suspendu FROM utilisateur u JOIN espace e ON e.id = u.espace WHERE u.courriel = ?", courriel);
  const ok = await verifier(mdp.slice(0, 200), u?.mdp || leurre);
  if (!u || !ok) return { erreur: "Adresse ou mot de passe incorrect." };
  if (u.suspendu) return { erreur: "Cet espace est suspendu. Contactez la personne qui vous a invité." };
  b.faire("DELETE FROM essai WHERE cle = ? OR rowid IN (?, ?)", cles[0][0], essais[1], essais[2]); // réussir n'use pas les essais des collègues
  return { utilisateur: u.id };
}
export function ouvrirSession(b, utilisateur) {
  const j = jeton();
  b.faire("DELETE FROM session WHERE expire < ?", instant());
  b.faire("INSERT INTO session VALUES (?,?,?,?)", empreinte(j), utilisateur, instant(), dansJours(JOURS_SESSION));
  return { jeton: j, secondes: JOURS_SESSION * 86400 };
}
export function lireSession(b, j) {
  if (!j || j.length > 100) return null;
  const u = b.un(
    `SELECT u.id, u.espace, u.nom, u.courriel, u.role, u.editeur, u.activite, u.visite_precedente, u.matin, u.theme, e.nom AS espace_nom, e.criteres, e.suspendu
    FROM session s JOIN utilisateur u ON u.id = s.utilisateur JOIN espace e ON e.id = u.espace WHERE s.empreinte = ? AND s.expire > ?`,
    empreinte(j),
    instant(),
  );
  if (!u || u.suspendu) return null;
  // une nouvelle visite commence après trois heures sans rien faire
  const maintenant = Date.now(),
    ecart = u.activite ? maintenant - Date.parse(u.activite) : Infinity;
  if (ecart > 3 * 3600e3) {
    b.faire("UPDATE utilisateur SET visite_precedente = activite, activite = ? WHERE id = ?", instant(), u.id);
    u.visite_precedente = u.activite;
  } else if (ecart > 60e3) b.faire("UPDATE utilisateur SET activite = ? WHERE id = ?", instant(), u.id);
  return u;
}
export const fermerSession = (b, j) => b.faire("DELETE FROM session WHERE empreinte = ?", empreinte(j || ""));
export const fermerToutes = (b, utilisateur, sauf) =>
  b.faire("DELETE FROM session WHERE utilisateur = ? AND empreinte <> ?", utilisateur, sauf ? empreinte(sauf) : "");
// Jeton de formulaire lié à la session : une page étrangère ne peut pas le deviner.
export const jetonFormulaire = (j) => crypto.createHmac("sha256", j).update("formulaire").digest("base64url").slice(0, 32);
export const memeTexte = (a, b) => {
  const x = Buffer.from(String(a)),
    y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export function creerEspace(b, nom, modele = "vide") {
  const c = (MODELES.find((m) => m.cle === modele) || MODELES.at(-1)).criteres;
  return Number(b.faire("INSERT INTO espace (nom, cree, criteres) VALUES (?,?,?)", nom, instant(), JSON.stringify(c)).lastInsertRowid);
}
export async function creerUtilisateur(b, { espace, nom, courriel, mdp, role = "membre", editeur = 0 }) {
  const h = await hacher(mdp);
  return Number(
    b.faire(
      "INSERT INTO utilisateur (espace, nom, courriel, mdp, role, editeur, cree) VALUES (?,?,?,?,?,?,?)",
      espace,
      nom,
      courriel,
      h,
      role,
      editeur,
      instant(),
    ).lastInsertRowid,
  );
}
export function inviter(b, espace, courriel, role = "membre", utilisateur = null) {
  const j = jeton();
  b.faire("DELETE FROM invitation WHERE espace = ? AND courriel = ? AND utilisee IS NULL", espace, courriel);
  b.faire(
    "INSERT INTO invitation (empreinte, espace, courriel, role, cree, expire, utilisateur) VALUES (?,?,?,?,?,?,?)",
    empreinte(j),
    espace,
    courriel,
    role,
    instant(),
    dansJours(JOURS_INVITATION),
    utilisateur,
  );
  return j;
}
export const lireInvitation = (b, j) =>
  j && j.length < 100
    ? b.un(
        "SELECT i.*, e.nom AS espace_nom FROM invitation i JOIN espace e ON e.id = i.espace WHERE i.empreinte = ? AND i.utilisee IS NULL AND i.expire > ?",
        empreinte(j),
        instant(),
      )
    : null;
export async function accepterInvitation(b, j, { nom, mdp }) {
  const i = lireInvitation(b, j);
  if (!i) return null;
  const h = await hacher(mdp);
  return b.transaction(() => {
    // l'invitation ne sert qu'une fois, même si deux demandes arrivent ensemble
    if (!b.faire("UPDATE invitation SET utilisee = ? WHERE empreinte = ? AND utilisee IS NULL", instant(), i.empreinte).changes)
      return null;
    if (i.utilisateur) {
      b.faire("UPDATE utilisateur SET mdp = ? WHERE id = ?", h, i.utilisateur);
      fermerToutes(b, i.utilisateur);
      return i.utilisateur;
    }
    return Number(
      b.faire(
        "INSERT INTO utilisateur (espace, nom, courriel, mdp, role, cree) VALUES (?,?,?,?,?,?)",
        i.espace,
        nom,
        i.courriel,
        h,
        i.role,
        instant(),
      ).lastInsertRowid,
    );
  });
}
export async function changerMdp(b, utilisateur, ancien, nouveau, sessionCourante) {
  const u = b.un("SELECT mdp FROM utilisateur WHERE id = ?", utilisateur);
  if (!u || !(await verifier(ancien.slice(0, 200), u.mdp))) return false;
  b.faire("UPDATE utilisateur SET mdp = ? WHERE id = ?", await hacher(nouveau), utilisateur);
  fermerToutes(b, utilisateur, sessionCourante);
  return true;
}
