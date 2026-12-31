// Le mot du matin : ce qui est nouveau pour un espace, en quelques lignes. Rien à dire, rien d'écrit.
// L'envoi est éteint tant que la clé du service de mail est vide : le mot se lit alors dans le logiciel.
import { ADRESSE, COURRIER } from "./config.mjs";
import { direEvenement, direRetour, titreFait } from "./phrases.mjs";
import { matin } from "./selection.mjs";
import { PAR_CLE } from "./metiers.mjs";
import { ajouterJours, attendre, dateLongue, entier, instant, jourSemaine, millions, pluriel, variation } from "./outils.mjs";
import { h } from "./web.mjs";

export function composer(b, espace, jour) {
  const dernier = b.un("SELECT cree, contenu FROM courrier WHERE espace = ? AND jour < ? ORDER BY jour DESC LIMIT 1", espace.id, jour),
    avant = dernier?.cree || new Date(Date.now() - 26 * 3600e3).toISOString();
  const m = matin(b, { espace: espace.id, criteres: espace.criteres, visite_precedente: avant }, jour);
  const neufs = (l) =>
    l
      .map((g) => ({ ...g, montre: g.montre.filter((e) => e.lu > avant && e.date >= ajouterJours(jour, -10)) }))
      .filter((g) => g.montre.length);
  // une société écartée qui revient est dite une fois, le premier matin
  const dites = new Set(dernier ? JSON.parse(dernier.contenu).revenues || [] : []),
    reviennent = m.revenues
      .filter((g) => !dites.has(g.s.siren))
      .map((g) => {
        const d = direRetour(g.suivi, g.retour);
        return { ...g, montre: [], faits: [{ date: g.retour.date, titre: d.titre, suite: d.suite }] };
      });
  const resumer = (g) => ({
    siren: g.s.siren,
    nom: g.s.nom,
    lieu: [PAR_CLE.get(g.s.metier)?.nom, g.s.ville].filter(Boolean).join(", "),
    chiffres: [
      g.s.ca != null && `CA ${millions(g.s.ca)}${g.s.mois ? ` sur ${g.s.mois} mois` : ""}`,
      g.s.croissance != null && variation(g.s.croissance),
      g.s.ebe != null ? `EBE ${millions(g.s.ebe)}` : g.s.ebit != null && `EBIT ${millions(g.s.ebit)}`,
    ]
      .filter(Boolean)
      .join(", "),
    faits: g.faits || g.montre.slice(0, 4).map((e) => ({ date: e.date, titre: titreFait(e), suite: direEvenement(e).suite })),
  });
  const sections = [
    [reviennent.length > 1 ? "Elles reviennent" : "Elle revient", reviennent],
    ["Dans vos critères", neufs(m.dans)],
    ["Vous les suivez", neufs(m.suivies)],
  ]
    .filter(([, l]) => l.length)
    .map(([titre, l]) => ({ titre, societes: l.slice(0, 20).map(resumer) }));
  if (!sections.length) return null;
  const noms = sections.flatMap((s) => s.societes.map((x) => x.nom)),
    j = m.jours.at(-1);
  const seule = noms.length === 1,
    revient = reviennent.length === noms.length;
  return {
    objet: seule
      ? `${noms[0]} ${revient ? "revient" : "a bougé"}`
      : `${noms[0]} et ${pluriel(noms.length - 1, "autre")} ${revient ? "reviennent" : "ont bougé"}`,
    jour,
    revenues: m.revenues.map((g) => g.s.siren),
    lues: j ? `${entier(j.lues)} annonces lues, parues le ${jourSemaine(j.date)} ${dateLongue(j.date)}` : "",
    sections,
  };
}
// Un mail lisible partout : une colonne, des liens, aucune image.
export const enHtml = (c) =>
  String(
    h`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${c.objet}</title></head><body style="margin:0;padding:24px;background:#f5f7fa;color:#141925;font:15px/1.5 Arial,Helvetica,sans-serif"><div style="max-width:600px;margin:0 auto;background:#ffffff;padding:28px 28px 20px;border-radius:12px"><p style="margin:0 0 20px;color:#565f70">${dateLongue(c.jour)}. ${c.lues}.</p>${c.sections.map((s) => h`<h2 style="margin:24px 0 8px;font-size:18px">${s.titre}</h2>${s.societes.map((x) => h`<div style="padding:14px 0;border-top:1px solid #dfe4ec"><p style="margin:0"><a href="${ADRESSE}/societe/${x.siren}" style="color:#141925;font-weight:bold">${x.nom}</a><br><span style="color:#565f70">${[x.lieu, x.chiffres].filter(Boolean).join(". ")}</span></p>${x.faits.map((f) => h`<p style="margin:8px 0 0"><strong>${f.titre}.</strong> ${f.suite}</p>`)}</div>`)}`)}<p style="margin:24px 0 0;padding-top:14px;border-top:1px solid #dfe4ec;color:#565f70;font-size:13px">Vous recevez ce mot parce que quelque chose a bougé. <a href="${ADRESSE}/equipe" style="color:#565f70">Ne plus le recevoir</a></p></div></body></html>`,
  );

export async function envoyer(c, destinataire) {
  const r = await fetch(COURRIER.url, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json", "api-key": COURRIER.cle },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      sender: { name: "Veilleur", email: COURRIER.expediteur },
      to: [{ email: destinataire.courriel, name: destinataire.nom }],
      subject: c.objet,
      htmlContent: enHtml(c),
    }),
  });
  if (!r.ok) throw new Error(`le service de mail répond ${r.status}`);
}
export const envoiBranche = () => !!(COURRIER.cle && COURRIER.expediteur);

// Un mot par espace et par jour, au plus. Appelé à la fin de chaque nuit.
export async function preparerCourriers(b, jour) {
  let n = 0;
  const rates = []; // un client dont le mot échoue n'en prive pas les autres
  for (const e of b.tous("SELECT * FROM espace WHERE suspendu = 0 ORDER BY id"))
    try {
      if (await preparerMot(b, e, jour)) n++;
    } catch (x) {
      rates.push(`espace ${e.id} : ${x.message}`);
    }
  if (rates.length) throw new Error(`${n} mot(s) écrit(s), ${rates.length} raté(s). ${rates.join(" ; ")}`);
  return n;
}
async function preparerMot(b, e, jour) {
  if (b.un("SELECT 1 FROM courrier WHERE espace = ? AND jour = ?", e.id, jour)) return false;
  const c = composer(b, e, jour);
  if (!c) return false;
  b.faire(
    "INSERT INTO courrier (espace, jour, objet, contenu, etat, cree) VALUES (?,?,?,?,'prêt',?) ON CONFLICT DO NOTHING",
    e.id,
    jour,
    c.objet,
    JSON.stringify(c),
    instant(),
  );
  if (!envoiBranche()) return true;
  let rates = 0;
  for (const u of b.tous("SELECT nom, courriel FROM utilisateur WHERE espace = ? AND matin = 1", e.id)) {
    try {
      await envoyer(c, u);
    } catch {
      rates++;
    }
    await attendre(120);
  }
  b.faire("UPDATE courrier SET etat = ? WHERE espace = ? AND jour = ?", rates ? "envoi incomplet" : "envoyé", e.id, jour);
  return true;
}
