// Pourquoi appeler cette société maintenant : des faits datés, le plus fort d'abord. Une supposition est toujours dite comme telle.
// Sert à la fiche, à la page du lundi et à la fiche d'appel : la même raison, partout, dans les mêmes mots.
import { rachatsDe } from "./calculs.mjs";
import { direEvenement, finExercice } from "./phrases.mjs";
import { anciennete, auMoins, casse, ecartAnnees, entier, euros, minuscule, moisAnnee, montant, part } from "./outils.mjs";

// `acte` : ce que l'équipe a validé dans un acte, le prix et qui a souscrit. Un fait lu passe avant ce que Veilleur supposait.
export function raisons(s, evenements, aujourdhui, acte = {}) {
  const L = [],
    recent = (e, ans) => e && ecartAnnees(e.date, aujourdhui) <= ans,
    ev = (n, ok = () => true) => evenements.find((e) => e.nature === n && !e.liee && ok(e));
  const dire = (e, plus = {}) => L.push({ cle: e.nature, titre: direEvenement(e).titre, date: e.date, annonce: e.annonce, ...plus });
  const baisse = ev("capital_baisse", (e) => e.detail.variation <= -0.01),
    croise = ev("capital_croise");
  // un acte validé dit ce qui s'est passé : le fait passe devant la supposition
  const { prix: lu, souscripteurs: qui, rachats = [] } = acte,
    achat = baisse && rachats.find((o) => o.baisse.annonce === baisse.annonce);
  if (recent(baisse, 2) && achat)
    L.push({
      cle: baisse.nature,
      titre: `${s.nom} a racheté ${entier(achat.actions)} de ses actions${achat.prix_action ? ` à ${euros(achat.prix_action)}` : ""}${achat.verse ? `, soit ${montant(achat.verse)}` : ""}`,
      suite: `${achat.part ? `${part(achat.part, 1)} de la société, ` : ""}d'après l'acte`,
      date: baisse.date,
      annonce: baisse.annonce,
    });
  else if (recent(baisse, 2))
    dire(baisse, {
      suite: s.inv_depuis && s.inv_depuis < baisse.date ? "un actionnaire a pu vendre sa part" : "un actionnaire a pu être racheté",
    });
  if (recent(croise, 2) && !(recent(baisse, 2) && baisse.date === croise.date))
    dire(croise, { suite: "des actions ont pu changer de mains" });
  for (const e of evenements.filter((e) => e.liee && !e.tete && e.nature === "capital_baisse" && recent(e, 2)).slice(0, 1))
    L.push({ cle: "liee", titre: `${e.liee}, société liée : ${minuscule(direEvenement(e).titre)}`, date: e.date, annonce: e.annonce });
  const sortie = ev("conseil_sortie");
  if (recent(sortie, 2)) dire(sortie);
  const presidente = ev("presidence_societe");
  if (recent(presidente, 2))
    L.push({
      cle: "presidence",
      titre: `${casse(presidente.detail.nom)} est devenue présidente`,
      date: presidente.date,
      annonce: presidente.annonce,
    });
  const personne = ev("presidence_personne");
  if (recent(personne, 1.5)) dire(personne);
  const absorbee = ev("fusion", (e) => e.detail.role === "est_absorbee");
  if (recent(absorbee, 1.5)) dire(absorbee);
  const dissoute = ev("dissolution");
  if (recent(dissoute, 1.5)) dire(dissoute);
  const vend = ev("cession", (e) => e.detail.role === "vend");
  if (recent(vend, 1.5)) dire(vend);
  const achete = ev("cession", (e) => e.detail.role === "achete" && e.detail.autre);
  if (recent(achete, 1)) dire(achete);
  const absorbe = ev("fusion", (e) => e.detail.role === "absorbe");
  if (recent(absorbe, 1)) dire(absorbe);
  const forme = ev("forme", (e) => /anonyme/i.test(e.detail.apres));
  if (recent(forme, 2)) L.push({ cle: "forme", titre: "La société est devenue une SA", date: forme.date, annonce: forme.annonce });
  // un étage plus haut : dit à part, après ce qui arrive à la société elle-même
  const tete = evenements.find((e) => e.tete && recent(e, 2));
  if (tete)
    L.push({
      cle: "tete",
      titre: `${tete.liee}, la société qui la préside : ${minuscule(direEvenement(tete).titre)}`,
      suite: "c'est au-dessus d'elle que des actions ont pu changer de mains",
      date: tete.date,
      annonce: tete.annonce,
    });
  // sans prime au bilan, la hausse ressemble moins à une entrée : le mot change, la date reste
  if (qui)
    L.push({
      cle: "investisseur",
      titre: `${qui.qui} ${qui.ont} souscrit en ${moisAnnee(qui.op.jour)}`,
      suite: `il y a ${anciennete(qui.op.jour, aujourdhui)}${qui.op.part ? ` : ${part(qui.op.part, 1)} d'actions nouvelles` : ""}, d'après l'acte`,
    });
  else if (s.inv_depuis)
    L.push({
      cle: "investisseur",
      titre: `Un investisseur est ${s.inv_preuve === "aucune" ? "peut-être" : "probablement"} là depuis ${moisAnnee(s.inv_depuis)}`,
      suite: `soit ${anciennete(s.inv_depuis, aujourdhui)} : le capital avait alors monté de ${part(s.inv_hausse, 1)}${s.inv_preuve === "aucune" ? ", mais personne n'a payé de prime" : ""}`,
      suppose: true,
    });
  if (lu?.valeur_avant)
    L.push({
      cle: "prix",
      titre: `${montant(lu.valeur_avant)} pour toute la société en ${moisAnnee(lu.jour)}`,
      suite: `avant le rachat, ${montant(lu.valeur)} après, au prix payé par action d'après l'acte`,
    });
  else if (lu)
    L.push({
      cle: "prix",
      titre: `${montant(lu.valeur)} pour toute la société en ${moisAnnee(lu.jour)}`,
      suite: `au prix payé alors pour des actions nouvelles, d'après l'acte`,
    });
  else if (s.prix)
    L.push({
      cle: "prix",
      titre: `Au moins ${auMoins(s.prix)} pour toute la société en ${moisAnnee(s.prix_le)}`,
      suite: "au prix payé alors pour des actions nouvelles, d'après ses bilans",
      suppose: true,
    });
  if (s.investisseur) {
    const noms = s.investisseur.split(" ; ");
    L.push({
      cle: "conseil",
      titre: `${noms.join(" et ")} ${s.investisseur === s.president ? "préside la société" : noms.length > 1 ? "siègent au conseil" : "siège au conseil"}`,
      suite: s.inv_agree && noms.length === 1 ? "une société de gestion agréée par l'AMF" : "d'après le registre",
    });
  }
  const entree = ev("conseil_entree");
  if (recent(entree, 1)) dire(entree);
  if (s.croissance >= 0.2 && s.cloture)
    L.push({
      cle: "croissance",
      titre: `Le CA a monté de ${part(s.croissance)}`,
      suite: `sur l'exercice ${finExercice(s.cloture)}${
        rachatsDe(
          evenements.filter((e) => !e.liee),
          s.cloture,
          s.ca - s.ca / (1 + s.croissance),
        ).length
          ? ", peut-être en partie par rachat"
          : ""
      }`,
    });
  return L;
}
