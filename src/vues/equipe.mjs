// L'équipe, le compte et les données de l'espace. Puis, pour l'éditeur : les clients.
import { MODELES } from "../criteres.mjs";
import { LONGUEUR_MIN } from "../acces.mjs";
import { dateLongue, jourDe, pluriel, sirenEcrit } from "../outils.mjs";
import { Html, h } from "../web.mjs";
import { champJeton, gabarit, icone, quand, vide } from "./commun.mjs";

const lienUnique = (l, texte) =>
  l
    ? h`<div class="lien-unique" role="status"><p>${texte}</p><div class="copie"><input readonly value="${l.lien}" aria-label="Lien d'invitation" data-copie><button class="bouton petit avec-js" type="button" data-copier>Copier</button></div><p class="meta">Il marche une seule fois, pendant sept jours. Il ne sera plus affiché.${/^https?:\/\/(?:localhost|127\.|\[::1\])/.test(l.lien) ? " Tant que Veilleur n'est pas hébergé, il ne s'ouvre que sur cet ordinateur." : ""}</p></div>`
    : "";

export function pageEquipe(ctx, { membres, invitations, lien }) {
  const { u } = ctx,
    chef = u.role === "responsable";
  const corps = h`<header class="page-tete"><h1>${u.espace_nom}</h1><p>Tout ce que vous écrivez ici, suivis, notes et critères, n'est visible que par votre équipe.</p></header>
    ${lienUnique(lien, h`Invitation prête pour <strong>${lien?.pour}</strong>. Envoyez-lui ce lien vous-même.`)}
    <section class="bloc"><header class="bloc-tete"><h2>Équipe</h2></header><div class="defile"><table class="tableau"><thead><tr><th scope="col">Nom</th><th scope="col">Rôle</th><th scope="col">Dernière visite</th><th scope="col"><span class="sr">Action</span></th></tr></thead><tbody>
      ${membres.map((m) => h`<tr><th scope="row">${m.nom}<span class="meta">${m.courriel}</span></th><td>${m.role === "responsable" ? "Responsable" : "Membre"}</td><td>${m.activite ? quand(jourDe(m.activite), ctx.aujourdhui) : vide("jamais")}</td><td>${chef && m.id !== u.id ? h`<form method="post" action="/equipe/retirer" data-confirmer="Retirer ${m.nom} ?">${champJeton(ctx)}<input type="hidden" name="membre" value="${m.id}"><button class="lien-bouton">Retirer</button></form>` : ""}</td></tr>`)}
      ${invitations.map((i) => h`<tr><th scope="row">${i.courriel}<span class="meta">invitation créée le ${dateLongue(i.cree)}</span></th><td>${i.role === "responsable" ? "Responsable" : "Membre"}</td><td>${vide("en attente")}</td><td>${chef ? h`<form method="post" action="/equipe/invitation-annuler">${champJeton(ctx)}<input type="hidden" name="courriel" value="${i.courriel}"><button class="lien-bouton">Annuler</button></form>` : ""}</td></tr>`)}</tbody></table></div>
      ${chef ? h`<form class="en-ligne" method="post" action="/equipe/inviter">${champJeton(ctx)}<label for="i-courriel">Inviter une personne</label><input id="i-courriel" type="email" name="courriel" required maxlength="190" placeholder="prenom@societe.fr" autocomplete="off"><select name="role" aria-label="Rôle"><option value="membre">Membre</option><option value="responsable">Responsable</option></select><button class="bouton petit">Créer l'invitation</button></form>` : ""}</section>
    <div class="deux">
      <section class="bloc"><header class="bloc-tete"><h2>Votre compte</h2></header><form class="pile" method="post" action="/equipe/nom">${champJeton(ctx)}<div class="champ"><label for="nom">Nom affiché</label><input id="nom" name="nom" value="${u.nom}" required maxlength="80" autocomplete="name"></div>
        <label class="case"><input type="checkbox" name="matin" value="1"${u.matin ? new Html(" checked") : ""}><span>Recevoir le mot du matin, quand l'envoi sera branché</span></label><button class="bouton petit">Enregistrer</button></form></section>
      <section class="bloc"><header class="bloc-tete"><h2>Mot de passe</h2></header><form class="pile" method="post" action="/equipe/mdp">${champJeton(ctx)}<input type="hidden" name="username" value="${u.courriel}" autocomplete="username">
        <div class="champ"><label for="ancien">Mot de passe actuel</label><input id="ancien" type="password" name="ancien" required autocomplete="current-password" maxlength="200"></div><div class="champ"><label for="nouveau">Nouveau mot de passe</label><input id="nouveau" type="password" name="nouveau" required minlength="${LONGUEUR_MIN}" maxlength="200" autocomplete="new-password" aria-describedby="aide-mdp"><p id="aide-mdp">${LONGUEUR_MIN} caractères au moins.</p></div><button class="bouton petit">Changer</button></form></section>
    </div>
    <section class="bloc"><header class="bloc-tete"><h2>Vos données</h2><p>Critères, suivis, notes, vérifications et dossiers, dans un seul fichier.</p></header><div class="cote-a-cote"><a class="bouton petit" href="/equipe/export">${icone("sortir")}Tout exporter</a></div>
      ${chef && !u.editeur ? h`<details class="replie danger"><summary><span>Supprimer cet espace</span>${icone("chevron")}</summary><p>Tout ce que votre équipe a écrit sera effacé, ainsi que ses comptes. Ce n'est pas réversible.</p><form class="en-ligne" method="post" action="/equipe/supprimer">${champJeton(ctx)}<label for="confirme">Pour confirmer, écrivez « ${u.espace_nom} »</label><input id="confirme" name="confirme" required autocomplete="off"><button class="bouton petit rouge">Supprimer définitivement</button></form></details>` : ""}</section>`;
  return gabarit(ctx, { titre: "Équipe et compte", actif: "equipe", corps, classe: "p-moyen" });
}

/* ---------- Éditeur : les clients ---------- */
export function pageClients(ctx, { espaces, lien }) {
  const corps = h`<header class="page-tete"><h1>Clients</h1><p>Un espace par client. Aucun ne voit ce que fait un autre, et un dossier n'est livré qu'à un seul espace.</p></header>
    ${lienUnique(lien, h`Lien prêt pour <strong>${lien?.pour}</strong>. Envoyez-le vous-même : Veilleur n'envoie rien.`)}
    <div class="defile"><table class="tableau"><thead><tr><th scope="col">Espace</th><th scope="col" class="num">Personnes</th><th scope="col" class="num">Suivies</th><th scope="col" class="num">Dossiers</th><th scope="col">Dernière visite</th><th scope="col">État</th></tr></thead><tbody>
      ${espaces.map((e) => h`<tr><th scope="row"><a href="/admin/${e.id}">${e.nom}</a><span class="meta">depuis le ${dateLongue(e.cree)}</span></th><td class="num">${e.personnes}</td><td class="num">${e.suivies}</td><td class="num">${e.dossiers}</td><td>${e.activite ? dateLongue(e.activite) : vide("jamais")}</td><td>${e.suspendu ? h`<span class="etat etat-alerte">${icone("alerte")}Suspendu</span>` : "Ouvert"}</td></tr>`)}</tbody></table></div>
    <section class="bloc"><header class="bloc-tete"><h2>Ouvrir un espace</h2></header><form class="pile" method="post" action="/admin/espace">${champJeton(ctx)}<div class="champs"><div class="champ"><label for="e-nom">Nom du client</label><input id="e-nom" name="nom" required maxlength="80" autocomplete="off"></div><div class="champ"><label for="e-courriel">Adresse de la personne responsable</label><input id="e-courriel" type="email" name="courriel" required maxlength="190" autocomplete="off"></div><div class="champ"><label for="e-modele">Critères de départ</label><select id="e-modele" name="modele">${MODELES.map((m) => h`<option value="${m.cle}">${m.nom}</option>`)}</select></div></div><button class="bouton">Créer l'espace et son invitation</button></form></section>`;
  return gabarit(ctx, { titre: "Clients", actif: "admin", corps, classe: "p-moyen" });
}
export function pageClient(ctx, { espace: e, membres, dossiers, resume, lien }) {
  const corps = h`<p class="retour"><a href="/admin">${icone("retour")}Clients</a></p><header class="page-tete"><h1>${e.nom}</h1><p>${resume.length ? `${resume.join(", ")}.` : "Aucun critère posé."}</p></header>
    ${lienUnique(lien, h`Lien prêt pour <strong>${lien?.pour}</strong>. Envoyez-le vous-même : Veilleur n'envoie rien.`)}
    <section class="bloc"><header class="bloc-tete"><h2>Personnes</h2></header>${membres.length ? h`<ul class="resultats">${membres.map((m) => h`<li><div><strong>${m.nom}</strong><span>${m.courriel}, ${m.role}</span></div><form method="post" action="/admin/${e.id}/acces">${champJeton(ctx)}<input type="hidden" name="membre" value="${m.id}"><button class="bouton petit">Nouveau mot de passe<span class="sr"> pour ${m.nom}</span></button></form></li>`)}</ul>` : h`<p class="vide-bloc">Personne n'a encore accepté l'invitation.</p>`}
      <form class="en-ligne" method="post" action="/admin/${e.id}/inviter">${champJeton(ctx)}<label for="a-courriel">Inviter une personne responsable</label><input id="a-courriel" type="email" name="courriel" required maxlength="190" autocomplete="off"><button class="bouton petit">Créer l'invitation</button></form></section>
    <section class="bloc"><header class="bloc-tete"><h2>Dossiers livrés</h2><p>Lus à la main, livrés à ce client seulement.</p></header>${dossiers.length ? h`<ul class="resultats">${dossiers.map((d) => h`<li><div><strong>${d.nom}</strong><span>${d.verdict}</span></div><a class="bouton petit" href="/admin/${e.id}/dossier/${d.siren}">Modifier</a></li>`)}</ul>` : h`<p class="vide-bloc">Aucun dossier.</p>`}
      <form class="en-ligne" method="post" action="/admin/${e.id}/dossier">${champJeton(ctx)}<label for="d-siren">Écrire un dossier</label><input id="d-siren" name="siren" required inputmode="numeric" placeholder="SIREN de la société" autocomplete="off"><button class="bouton petit">Commencer</button></form></section>
    ${e.id === ctx.u.espace ? "" : h`<section class="bloc"><header class="bloc-tete"><h2>Accès</h2><p>${e.suspendu ? "Cet espace est fermé. Ses données sont gardées." : "Suspendre ferme l'accès tout de suite, sans rien effacer."}</p></header><form method="post" action="/admin/${e.id}/suspendre">${champJeton(ctx)}<button class="bouton petit" name="etat" value="${e.suspendu ? "0" : "1"}">${e.suspendu ? "Rouvrir l'espace" : "Suspendre l'espace"}</button></form></section>`}`;
  return gabarit(ctx, { titre: e.nom, actif: "admin", corps, classe: "p-moyen" });
}
const LISTES = [
  ["pourquoi", "Pourquoi maintenant", "Un fait par ligne, avec sa date"],
  ["cloche", "Ce qui cloche", "Une réserve par ligne"],
  ["verifie", "Vérifié", "Une vérification par ligne"],
  ["reste", "Il reste à lire", "Ce qui manque encore"],
];
export function pageDossier(ctx, { espace: e, societe: s, dossier, autres }) {
  const c = dossier?.contenu || {},
    zone = (cle, titre, aide, valeur, lignes = 5) =>
      h`<div class="champ"><label for="${cle}">${titre}</label><textarea id="${cle}" name="${cle}" rows="${lignes}" maxlength="6000" aria-describedby="${cle}-aide">${valeur}</textarea><p id="${cle}-aide">${aide}</p></div>`;
  const corps = h`<p class="retour"><a href="/admin/${e.id}">${icone("retour")}${e.nom}</a></p><header class="page-tete"><h1>${s.nom}</h1><p>Dossier pour ${e.nom}, SIREN ${sirenEcrit(s.siren)}. <a href="/societe/${s.siren}">Voir la fiche</a></p></header>
    ${autres ? h`<p class="annonce annonce-non" role="alert">${icone("alerte")}Un dossier sur cette société est déjà livré à un autre client (${autres}). L'exclusivité ne serait plus vraie.</p>` : ""}
    <form class="pile large" method="post" action="/admin/${e.id}/dossier/${s.siren}">${champJeton(ctx)}
      <div class="champ"><label for="verdict">Verdict</label><input id="verdict" name="verdict" required maxlength="200" value="${c.verdict || ""}"></div>${zone("resume", "En deux phrases", "Ce que fait la société, et l'essentiel.", c.resume || "", 3)}
      ${LISTES.map(([cle, titre, aide]) => zone(cle, titre, aide, (c[cle] || []).join("\n")))}
      ${zone("detient", "Qui détient quoi", "Une ligne par actionnaire : nom | depuis quand | part", (c.detient || []).map((x) => [x.qui, x.depuis, x.part].join(" | ")).join("\n"), 4)}<div class="champ"><label for="detient_note">Comment vous le savez</label><input id="detient_note" name="detient_note" maxlength="400" value="${c.detient_note || ""}"></div>
      ${zone("sources", "Sources", "Une ligne par source : titre | adresse", (c.sources || []).map((x) => [x.titre, x.url].filter(Boolean).join(" | ")).join("\n"), 5)}
      <div class="cote-a-cote"><button class="bouton plein">Livrer à ${e.nom}</button>${dossier ? h`<button class="bouton" name="effacer" value="1" formnovalidate>Retirer le dossier</button>` : ""}</div></form>`;
  return gabarit(ctx, { titre: `Dossier ${s.nom}`, actif: "admin", corps, classe: "p-moyen" });
}
export { LISTES, pluriel };
