// La fiche d'appel : ce qu'il faut avoir sous les yeux pour appeler. Que des faits publics, et des questions toutes faites selon ces faits.
import { detention, resumerActes, souscripteursLus } from "./actes.mjs";
import { serieComplete } from "./serie.mjs";
import { aNom, finExercice, nomsRachetes } from "./phrases.mjs";
import { auMoins, casse, dateLongue, ecartAnnees, millions, moisAnnee, montant, part } from "./outils.mjs";

export const serieDe = (f) => serieComplete(f.comptes);
// Les comptes les plus récents, quand le fichier public n'a pas encore les chiffres.
export const depotPlusRecent = (f, serie) =>
  f.evenements.find((e) => e.nature === "comptes" && e.detail.cloture && e.detail.cloture > (serie.at(-1)?.cloture || "")) || null;

export function questions(f, serie, aujourdhui, combien = 7) {
  const { s, evenements } = f,
    L = [],
    ev = (n, ans, ok = () => true) => evenements.find((e) => e.nature === n && ecartAnnees(e.date, aujourdhui) <= ans && ok(e)),
    le = (e) => dateLongue(e.date);
  const baisse = ev("capital_baisse", 2, (e) => e.detail.variation <= -0.01) || ev("capital_croise", 2);
  if (baisse)
    L.push(`Qui a vendu lors de l'opération sur le capital annoncée le ${le(baisse)} ? Reste-t-il quelqu'un qui voudrait vendre ?`);
  const { prix: lu, souscripteurs: qui } = resumerActes(f),
    le_prix = lu?.jour || s.prix_le;
  if ((lu || s.prix) && ecartAnnees(le_prix, aujourdhui) <= 8)
    L.push(
      `En ${moisAnnee(le_prix)}, des actions ${lu?.sens === "rachat" ? "ont été rachetées" : "nouvelles ont été payées"} sur la base ${lu ? `de ${montant(lu.valeur_avant ?? lu.valeur)}` : `d'au moins ${auMoins(s.prix)}`} pour toute la société. Quel prix les actionnaires ont-ils en tête aujourd'hui ?`,
    );
  const presidente = ev("presidence_societe", 2);
  if (presidente) L.push(`Qui est derrière ${casse(presidente.detail.nom)}, devenue présidente (annonce du ${le(presidente)}) ?`);
  const absorbee = ev("fusion", 1.5, (e) => e.detail.role === "est_absorbee");
  if (absorbee) L.push(`Où en est le projet de fusion annoncé le ${le(absorbee)}, et pourquoi maintenant ?`);
  const dissoute = !absorbee && ev("dissolution", 1.5);
  if (dissoute) L.push(`Où en est la dissolution annoncée le ${le(dissoute)}, et que devient l'activité ?`);
  if (s.inv_depuis && ecartAnnees(s.inv_depuis, aujourdhui) >= 3 && !baisse)
    L.push(
      qui
        ? `${qui.qui} ${qui.ont} souscrit en ${moisAnnee(qui.op.jour)} : ${qui.noms.length > 1 ? "sont-ils toujours là ? Souhaitent-ils" : "est-il toujours là ? Souhaite-t-il"} sortir ?`
        : `L'investisseur sans doute entré en ${moisAnnee(s.inv_depuis)} est-il toujours là ? Souhaite-t-il sortir ?`,
    );
  const depot = depotPlusRecent(f, serie);
  if (depot)
    L.push(
      `Quel CA et quel EBITDA sur l'exercice ${finExercice(depot.detail.cloture)} ? Les comptes sont déposés${depot.detail.confidentiel ? ", mais confidentiels" : ", pas encore lisibles dans le fichier public"}.`,
    );
  else if (s.ca == null) L.push("Quel CA et quel EBITDA sur le dernier exercice ? Rien n'est publié.");
  const lent = s.cloche.find((x) => x.code === "facture"),
    rachat = s.cloche.find((x) => x.code === "rachat"),
    saut = s.cloche.find((x) => x.code === "perimetre");
  if (saut)
    L.push(
      `Pourquoi le CA passe-t-il de ${millions(saut.avant)} à ${millions(saut.apres)} sur l'exercice ${finExercice(saut.cloture)} : une fusion, une activité apportée, un gros contrat ?`,
    );
  else if (rachat)
    L.push(
      `Quelle part de la hausse de ${part(rachat.valeur)} du CA vient ${{ absorbe: nomsRachetes(rachat.rachats), recoit: `de l'activité reçue ${nomsRachetes(rachat.rachats)}`, achete: `du fonds acheté ${nomsRachetes(rachat.rachats, aNom)}` }[rachat.rachats[0].sens]}${rachat.rachats[0].sens === "absorbe" ? `, absorption annoncée en ${moisAnnee(rachat.rachats.at(-1).date)}` : ""} ?`,
    );
  if (lent)
    L.push(
      `Sur l'exercice ${finExercice(lent.cloture)}, le facturé ${lent.valeur < 0 ? "a baissé" : `n'a monté que de ${part(lent.valeur)}`} quand le CA montait de ${part(lent.ca)}. La croissance ralentit-elle ?`,
    );
  else if (s.croissance <= -0.05) L.push(`Pourquoi le CA a-t-il baissé de ${part(Math.abs(s.croissance))}, et est-ce fini ?`);
  const divers = s.cloche.find((x) => x.code === "divers"),
    creances = s.cloche.find((x) => x.code === "creances");
  if (divers?.lu?.groupe)
    L.push(
      `Les ${montant(divers.lu.groupe)} dus au groupe et aux associés : à quel taux, et que deviennent-ils si le capital change de mains ?`,
    );
  else if (divers)
    L.push(
      `Qui a prêté les ${montant((divers.lu?.groupe === 0 && divers.lu.divers) || divers.montant)} rangés dans « dettes diverses », à quel taux, et à rembourser quand ?`,
    );
  if (creances)
    L.push(
      creances.lu?.prete
        ? `Les ${montant(creances.lu.prete)} que lui doivent le groupe et les associés : quand sont-ils remboursés ?`
        : `Les ${montant(creances.montant)} d'« autres créances » sont dus par qui ?${creances.lu?.prete === 0 ? "" : " Une partie est-elle prêtée au groupe ?"}`,
    );
  if (!lent && !rachat && s.croissance >= 0.15)
    L.push(`D'où vient la hausse de ${part(s.croissance)} du CA : nouveaux clients, prix, ou rachat ?`);
  if (s.clients_jours > 90)
    L.push(`Les clients paient en ${Math.round(s.clients_jours)} jours : est-ce une habitude du métier, ou un gros client ?`);
  const toujours = [
    "Quelle part du CA vient des trois premiers clients ? Et quelle part revient chaque année ?",
    "Qu'est-ce qui s'arrête si le dirigeant s'absente trois mois ?",
    `Quel est l'EBITDA après retraitements (salaire du dirigeant, loyers, dépenses exceptionnelles) ? ${s.nette != null ? `Et la ${s.nette < 0 ? "dette" : "trésorerie"} nette, qui était de ${montant(Math.abs(s.nette))} au ${dateLongue(s.bilan_le)} ?` : "Et la dette nette ?"}`,
    "Les actionnaires ont-ils déjà réfléchi à la suite ?",
  ];
  // « Ont-ils réfléchi à la suite ? » ne sert plus quand une question parle déjà de vendre ou de prix.
  const generales = baisse || lu || s.prix || s.inv_depuis ? toujours.slice(0, -1) : toujours;
  return [...L.slice(0, combien - generales.length), ...generales, ...toujours.slice(generales.length)].slice(0, combien);
}

// Ce qui manque pour cette société-là, avant les généralités.
export function inconnus(f, serie) {
  const { s } = f,
    L = [],
    S = serie.slice(-5);
  const caches = S.filter((e) => e.masque).map((e) => e.cloture.slice(0, 4)),
    illisibles = S.filter((e) => e.illisible).map((e) => e.cloture.slice(0, 4));
  if (!serie.length) L.push("Ses comptes : elle ne les publie pas, ou les garde confidentiels.");
  else if (caches.length) L.push(`Le CA et l'EBE de ${caches.join(", ")} : comptes confidentiels.`);
  if (illisibles.length) L.push(`Les comptes de ${illisibles.join(", ")} : illisibles dans le fichier public.`);
  if (S.some((e) => e.ebe_illisible)) L.push("L'EBE de certaines années : le chiffre publié est impossible, Veilleur ne le montre pas.");
  const qui = souscripteursLus(f),
    detient = detention(f);
  L.push(
    detient
      ? `Qui détient quoi aujourd'hui : ses comptes le disent au ${dateLongue(detient.cloture)}${detient.depuis.length ? `, et le capital a bougé depuis` : ", pas après"}.`
      : qui
        ? `Qui détient quoi aujourd'hui : l'acte dit qui a souscrit en ${moisAnnee(qui.op.jour)}, pas ce qui s'est vendu depuis.`
        : s.inv_depuis
          ? "Qui détient quoi : l'entrée d'un investisseur est une supposition. Les statuts déposés à l'INPI le disent parfois."
          : "Qui détient quoi : aucun registre public ne donne les actionnaires d'une SAS.",
  );
  L.push(
    `${s.nette != null ? `La trésorerie depuis le ${dateLongue(s.bilan_le)}` : "La dette nette"}, le pacte d'actionnaires, le poids des premiers clients.`,
  );
  return L;
}
