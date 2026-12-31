// Tout ce qu'on voit sans être connecté : page publique, connexion, première installation, invitation, erreurs. Et la page des sources.
import { CONTACT, PRIX } from "../config.mjs";
import { LONGUEUR_MIN } from "../acces.mjs";
import { MODELES } from "../criteres.mjs";
import { REGIONS } from "../metiers.mjs";
import { INVISIBLE, direEvenement } from "../phrases.mjs";
import { PAGE as PAGE_GERANTS } from "../sources/amf.mjs";
import { PAGE as PAGE_BILANS } from "../sources/bilans.mjs";
import { PAGE as PAGE_MARCHES } from "../sources/marches.mjs";
import { dateCourte, dateLongue, entier, millions, part, pluriel } from "../outils.mjs";
import { Html, h } from "../web.mjs";
import { champJeton, chiffres as chiffresDe, gabarit, icone, marque, metierNom, vide } from "./commun.mjs";

const seuil = (ctx, { titre, sous, corps, pied = "", statut = 200 }) =>
  gabarit(ctx, {
    titre,
    statut,
    public: true,
    classe: "p-entree",
    corps: h`<div class="entree"><a class="marque" href="/" aria-label="Veilleur, accueil">${marque}</a><h1>${titre}</h1>${sous ? h`<p>${sous}</p>` : ""}${corps}${pied}</div>`,
  });
const erreurDe = (e) => (e ? h`<p class="annonce annonce-non" role="alert">${icone("alerte")}${e}</p>` : "");
const champMdp = (id, titre, auto) =>
  h`<div class="champ"><label for="${id}">${titre}</label><input id="${id}" type="password" name="mdp" required ${auto === "new-password" ? h`minlength="${LONGUEUR_MIN}" aria-describedby="${id}-aide"` : ""} maxlength="200" autocomplete="${auto}">${auto === "new-password" ? h`<p id="${id}-aide">${LONGUEUR_MIN} caractères au moins. Une phrase est plus simple à retenir.</p>` : ""}</div>`;

// Trois métiers, trois façons de chercher : le bon point de départ, que l'on ajuste ensuite.
const choixMetier = (choisi, propres = false) =>
  h`<fieldset class="metiers-choix"><legend>Vous êtes</legend>${propres ? h`<label><input type="radio" name="modele" value="visite"${choisi === "visite" ? new Html(" checked") : ""}><span><strong>Garder mes critères</strong><small>Ceux que vous avez réglés pendant la visite.</small></span></label>` : ""}${MODELES.map((m) => h`<label><input type="radio" name="modele" value="${m.cle}"${m.cle === choisi ? new Html(" checked") : ""}><span><strong>${m.cle === "vide" ? "Autre chose" : m.nom}</strong><small>${m.cle === "vide" ? "Vous poserez vos critères vous-même." : m.aide}</small></span></label>`)}</fieldset>`;

const reprendre = (suite, suivre) =>
  h`<input type="hidden" name="suite" value="${suite}">${suivre ? h`<input type="hidden" name="suivre" value="${suivre}">` : ""}`;
const sansCompte = (lien) => (lien ? h`<p class="meta"><a href="${lien}">Continuer sans compte</a></p>` : "");
export const pageConnexion = (ctx, { erreur, courriel = "", suite = "", suivre = "", continuer = "" } = {}) =>
  seuil(ctx, {
    titre: "Se connecter",
    statut: erreur ? 401 : 200,
    corps: h`${erreurDe(erreur)}<form class="pile" method="post" action="/connexion">${reprendre(suite, suivre)}<div class="champ"><label for="courriel">Adresse mail</label><input id="courriel" type="email" name="courriel" value="${courriel}" required autocomplete="username" maxlength="190"${courriel ? "" : h` autofocus`}></div>${champMdp("mdp", "Mot de passe", "current-password")}<button class="bouton plein">Se connecter</button></form>`,
    pied: h`<p class="meta">Mot de passe oublié ? La personne qui vous a invité peut vous envoyer un nouveau lien.</p>${sansCompte(continuer)}`,
  });
export const pagePremierCompte = (
  ctx,
  {
    erreur,
    nom = "",
    courriel = "",
    espace = "Mon espace",
    modele = MODELES[0].cle,
    societes,
    suite = "",
    suivre = "",
    nomSuivi = "",
    propres = false,
    continuer = "",
  } = {},
) =>
  seuil(ctx, {
    titre: continuer ? "Créer un compte" : "Ouvrir Veilleur",
    statut: erreur ? 400 : 200,
    sous: continuer
      ? `${nomSuivi ? `Pour suivre ${nomSuivi}, il faut un compte.` : "Il sert à garder : les sociétés que vous suivez, vos motifs, vos notes, vos critères."} Il reste sur cet ordinateur.`
      : societes
        ? `${pluriel(societes, "société")} et leur passé sont déjà chargés. Il reste à créer votre compte, sur cet ordinateur.`
        : "Créez votre compte, sur cet ordinateur.",
    corps: h`${erreurDe(erreur)}<form class="pile" method="post" action="/premier-compte">${reprendre(suite, suivre)}<div class="champ"><label for="nom">Votre nom</label><input id="nom" name="nom" value="${nom}" required maxlength="80" autocomplete="name"></div><div class="champ"><label for="courriel">Adresse mail</label><input id="courriel" type="email" name="courriel" value="${courriel}" required autocomplete="username" maxlength="190"><p>Elle sert à vous connecter. Rien n'y est envoyé.</p></div>${champMdp("mdp", "Mot de passe", "new-password")}<div class="champ"><label for="espace">Nom de votre espace</label><input id="espace" name="espace" value="${espace}" required maxlength="80"></div>${choixMetier(modele, propres)}<button class="bouton plein">Créer mon compte</button></form>`,
    pied: sansCompte(continuer),
  });
export const pageInvitation = (ctx, { invitation: i, jeton, erreur, nom = "", modele = null }) =>
  seuil(ctx, {
    titre: i.utilisateur ? "Nouveau mot de passe" : `Rejoindre ${i.espace_nom}`,
    statut: erreur ? 400 : 200,
    sous: i.utilisateur ? h`Pour le compte ${i.courriel}.` : h`Votre compte sera ouvert avec l'adresse ${i.courriel}.`,
    corps: h`${erreurDe(erreur)}<form class="pile" method="post" action="/invitation/${jeton}"><input type="hidden" name="courriel" value="${i.courriel}" autocomplete="username">${i.utilisateur ? "" : h`<div class="champ"><label for="nom">Votre nom</label><input id="nom" name="nom" value="${nom}" required maxlength="80" autocomplete="name"></div>`}${champMdp("mdp", "Mot de passe", "new-password")}${modele ? choixMetier(modele) : ""}<button class="bouton plein">${i.utilisateur ? "Enregistrer" : "Créer mon compte"}</button></form>`,
  });
const DIRE = {
  400: ["Demande incomplète", "Il manque une information. Revenez en arrière et réessayez."],
  403: ["Accès refusé", "Cette page ne vous est pas ouverte, ou elle est restée ouverte trop longtemps. Rechargez-la et réessayez."],
  404: ["Page introuvable", "Cette adresse ne mène nulle part."],
  405: ["Demande inattendue", "Revenez en arrière et réessayez."],
  503: ["Un instant", "Trop de demandes arrivent en même temps. Réessayez dans quelques secondes."],
  410: ["Lien expiré", "Cette invitation a déjà servi, ou date de plus de sept jours. Demandez-en une nouvelle."],
  413: ["Texte trop long", "Raccourcissez-le et réessayez."],
  415: ["Demande inattendue", "Revenez en arrière et réessayez."],
  429: ["Trop de demandes", "Attendez quelques minutes avant de recommencer."],
  500: ["Quelque chose a cassé", "L'erreur est notée dans le journal du serveur. Vos données sont intactes."],
};
export function pageErreur(ctx, statut, message) {
  const [titre, sous] = DIRE[statut] || DIRE[500],
    retour = h`<a class="bouton" href="${ctx.u ? "/matin" : "/"}">Revenir à l'accueil</a>`;
  return ctx.u
    ? gabarit(ctx, { titre, statut, corps: h`<div class="creux seul"><h1>${titre}</h1><p>${message || sous}</p>${retour}</div>` })
    : seuil(ctx, { titre, statut, sous: message || sous, corps: retour });
}

/* ---------- Page publique ---------- */
// Une fenêtre pour mille annonces lues ce mois-ci. Allumées : la place que prennent celles qui parlent d'une société surveillée. Les positions n'ont pas de sens.
function facade(lues, retenues) {
  const colonnes = 24,
    L = 24,
    H = 34,
    n = Math.min(480, Math.max(48, Math.round(lues / 1000))),
    vives = Math.max(1, Math.ceil(retenues / 1000)),
    rangs = Math.ceil(n / colonnes),
    places = new Set();
  for (let i = 0; places.size < vives; i++) places.add(Math.floor((((i + 1) * 0.6180339887 + 0.06) % 1) * n));
  return h`<figure class="facade"><svg viewBox="0 0 ${colonnes * L - 12} ${rangs * H - 14}" aria-hidden="true">${Array.from({ length: n }, (_, i) => h`<rect x="${(i % colonnes) * L}" y="${Math.floor(i / colonnes) * H}" width="12" height="20" rx="2"${places.has(i) ? h` class="allumee"` : ""}/>`)}</svg>
    <figcaption>Une fenêtre pour mille annonces lues en un mois, ${entier(lues)} en tout. Les ${entier(retenues)} qui parlent d'une société surveillée tiennent dans ${vives > 1 ? `les ${vives} qui sont allumées` : "celle qui est allumée"}.</figcaption></figure>`;
}
// Une vraie ligne du logiciel, sans le nom : le métier et la région suffisent à comprendre.
const masquee = (s, quand, fait, chiffres) =>
  h`<article class="ligne"><div class="ligne-nom"><span class="masque"><span class="sr">Nom masqué</span></span><p class="meta">${[metierNom(s), REGIONS[s.region]].filter(Boolean).join(", ")}</p></div><ul class="faits"><li class="fait fait-fort"><span class="meta">${quand}</span><p>${fait}</p></li></ul>${chiffres}</article>`;
function extrait({ mouvement: m, grandie: g }, aujourdhui) {
  const d = m && direEvenement(m.e);
  return h`<div class="lignes">${m ? masquee(m.s, h`<time datetime="${m.e.date}">${dateCourte(m.e.date, aujourdhui)}</time>`, h`<strong>${d.titre}.</strong> ${d.suite}`, chiffresDe(m.s, aujourdhui)) : ""}
    ${g ? masquee(g.s, "Elle revient", h`<strong>Elle fait maintenant ${millions(g.s.ebe)} d'EBE, contre ${millions(g.avant.ebe)} un an plus tôt.</strong> Écartée l'an dernier comme trop petite, elle serait revenue toute seule.`, chiffresDe(g.s, aujourdhui)) : ""}</div>`;
}
export function pagePublique(ctx, { chiffres: c, mois, exemples = {}, visite = false }) {
  const acces = CONTACT ? h`<a class="bouton plein" href="mailto:${CONTACT}">Demander un accès</a>` : "",
    entrer = (classe) => h`<a class="${classe}" href="/connexion">Se connecter</a>`;
  const promesse = (titre, texte) => h`<div><dt>${titre}</dt><dd>${texte}</dd></div>`;
  return gabarit(ctx, {
    titre: "Veilleur lit les annonces légales pendant que vous dormez",
    public: true,
    classe: "p-publique",
    corps: h`
    <section class="ouverture"><div class="ouverture-dedans"><header><a class="marque" href="/" aria-label="Veilleur">${marque}</a>${acces ? entrer("bouton petit") : ""}</header>
      <div class="ouverture-mots"><h1>Il lit les annonces légales pendant que vous dormez.</h1><p>Chaque nuit, Veilleur lit toutes les annonces légales parues en France. Le matin, vous voyez les sociétés qui correspondent à ce que vous cherchez, et ce qui vient de changer chez elles.</p>
        <div class="cote-a-cote">${visite ? h`<a class="bouton plein" href="/matin">Visiter sans compte</a>${acces ? acces : ""}${entrer("bouton")}` : h`${acces || entrer("bouton plein")}<a class="bouton" href="/sources">D'où viennent les données</a>`}</div></div>
      ${mois?.lues ? facade(mois.lues, mois.retenues) : ""}</div></section>
    <div class="publique">
      ${exemples.mouvement || exemples.grandie ? h`<section class="extrait"><h2>Une ligne, une raison d'appeler</h2><p>Veilleur suit ${entier(c.societes)} sociétés rentables du logiciel, d'internet et des services numériques. ${exemples.mouvement && exemples.grandie ? "En voici deux, telles qu'elles s'affichent. Seul leur nom est masqué." : "En voici une, telle qu'elle s'affiche. Seul son nom est masqué."}</p>${extrait(exemples, ctx.aujourdhui)}</section>` : ""}
      <section class="exemple"><div><h2>Le registre parle avant la presse</h2><p>En octobre 2026, la société qui édite lemlist a déposé un acte au greffe. L'opération est sortie dans la presse le 10 décembre. Nous l'avons vérifié après coup : l'annonce légale que lit Veilleur était parue 27 jours plus tôt. Elle ne disait pas tout, seulement que le capital avait bougé. Assez pour aller lire l'acte.</p></div>
        <ol class="frise-dates"><li><time datetime="2026-10-28">28 octobre</time><span>L'acte est déposé au greffe</span></li><li class="allumee"><time datetime="2026-11-13">13 novembre</time><span>L'annonce légale paraît</span></li><li><time datetime="2026-12-10">10 décembre</time><span>La presse en parle</span></li></ol></section>
      <section class="promesses"><h2>Du matin au lundi</h2><dl>
        ${promesse("Ce matin", "Les sociétés qui remplissent vos critères et qui viennent de bouger. Chaque ligne ouvre l'annonce officielle. Pas de note sur 100 : un critère est rempli, non rempli ou inconnu.")}
        ${promesse("L'ordre du jour du lundi", "Ce qu'il faut relancer, trier, avancer ou écarter, déjà rempli. Il s'imprime, ou part dans Excel.")}
        ${promesse("Les écartées qui reviennent", "Vous écartez une société en disant pourquoi. Trop petite ? Elle revient quand ses comptes grossissent. Pas vendeur ? Quand son capital bouge.")}
        ${promesse("Une page avant d'appeler", "Cinq ans de comptes, ce qui a bougé et quand, ce qui cloche, ce qu'on ne sait pas, et les questions à poser.")}
        ${promesse("Le prix qu'un fonds a payé", "Calculé avec les bilans quand tout concorde, ou lu dans l'acte déposé au greffe. L'IA recopie, les calculs vérifient, une personne valide.")}
        ${promesse("Une croissance qui veut dire quelque chose", "Un rachat dans l'année, un exercice de six mois, des abonnements encaissés d'avance : la fiche le dit à côté du chiffre.")}
        ${promesse("Votre liste, telle quelle", "Collez vos lignes d'Excel, avec des SIREN ou de simples noms. Veilleur reconnaît les sociétés et les surveille.")}
        ${promesse("Des dossiers lus à la main", "Quand une société mérite mieux qu'une alerte, ses actes sont lus en entier. Le dossier reste dans votre espace.")}</dl></section>
      ${PRIX ? h`<section class="prix"><h2>${PRIX}</h2><p>Un espace pour toute votre équipe. Vos critères, vos suivis et vos notes ne sont visibles que par vous.</p>${acces}</section>` : ""}
    </div><footer class="pied"><p>Huit sources publiques, dont le BODACC, le registre national des entreprises et les comptes déposés à l'INPI. <a href="/sources">Ce que Veilleur ne voit pas</a></p></footer>`,
  });
}

function lignesSources(c) {
  const de = (cle) => c.sources.get(cle) || {},
    lu = (cle) => de(cle).publie || de(cle).lu || "";
  return [
    {
      nom: "BODACC",
      par: "Journal officiel",
      lien: "https://www.bodacc.fr",
      quoi: "Capital, dirigeants, dépôts de comptes, procédures, ventes, fusions, radiations",
      societes: c.societes,
      jour: c.jour,
      rythme: "chaque nuit",
    },
    {
      nom: "Registre national des entreprises",
      par: "Insee, INPI et État",
      lien: "https://annuaire-entreprises.data.gouv.fr",
      quoi: "Identité, métier, effectif, convention collective, sociétés qui président ou siègent",
      societes: c.societes,
      jour: c.univers,
      rythme: "chaque semaine, et la nuit pour celles qui bougent",
    },
    {
      nom: "Comptes déposés, chiffres clés",
      par: "INPI et BCE",
      lien: "https://data.economie.gouv.fr/explore/dataset/ratios_inpi_bce/",
      quoi: "CA, EBE, EBIT, résultat, fonds propres, délais de paiement",
      societes: c.avecComptes,
      jour: c.comptes,
      rythme: "quand le fichier change",
    },
    {
      nom: "Comptes déposés, ligne par ligne",
      par: "INPI, réunis par Signaux Faibles",
      lien: PAGE_BILANS,
      quoi: "Trésorerie, dettes, abonnements encaissés d'avance, export, salaires, bilan complet",
      societes: de("bilans").societes,
      jour: lu("bilans"),
      rythme: "quand le fichier change",
    },
    {
      nom: "Marchés publics",
      par: "ministère de l'Économie",
      lien: PAGE_MARCHES,
      quoi: "Marchés gagnés, acheteurs, durée, montant ou plafond",
      societes: de("marches").societes,
      jour: lu("marches"),
      rythme: "quand le fichier change",
    },
    {
      nom: "Registre mondial des entreprises",
      par: "GLEIF",
      lien: "https://search.gleif.org",
      quoi: "Maison mère déclarée par la société, ou la raison de ne pas la nommer",
      societes: de("groupes").societes,
      jour: lu("groupes"),
      rythme: "chaque semaine",
    },
    {
      nom: "Sociétés de gestion agréées",
      par: "Autorité des marchés financiers",
      lien: PAGE_GERANTS,
      quoi: "Lesquelles, parmi les sociétés qui siègent ou président, gèrent vraiment des fonds",
      societes: de("gerants").societes,
      jour: lu("gerants"),
      rythme: "chaque semaine",
    },
    {
      nom: "Index de l'égalité professionnelle",
      par: "ministère du Travail",
      lien: "https://egapro.travail.gouv.fr",
      quoi: "Tranche d'effectif déclarée, à partir de 50 salariés",
      societes: de("effectifs").societes,
      jour: lu("effectifs"),
      rythme: "chaque mois",
    },
  ];
}
export function pageSources(ctx, { chiffres: c }) {
  const bilans = c.sources.get("bilans");
  const corps = h`<header class="page-tete"><h1>Sources et limites</h1><p>Veilleur ne prédit rien et ne juge personne. Il lit ce qui est public, le date, et dit ce qui manque.</p></header>
    <div class="lecture"><section><h2>Ce qu'il lit</h2><p>Huit sources publiques, gratuites et ouvertes. Rien n'est acheté, ni copié d'un annuaire privé.</p><div class="defile"><table class="tableau sources"><thead><tr><th scope="col">Source</th><th scope="col">Ce qu'on y trouve</th><th scope="col" class="num large-seul">Sociétés</th><th scope="col">À jour au</th></tr></thead><tbody>
      ${lignesSources(c).map((l) => h`<tr><th scope="row"><a href="${l.lien}" target="_blank" rel="noopener noreferrer">${l.nom}</a><span class="meta">${l.par}</span></th><td>${l.quoi}</td><td class="num large-seul">${l.societes ? entier(l.societes) : vide("–")}</td><td>${l.jour ? dateCourte(l.jour) : vide("pas encore lue")}<span class="meta">${l.rythme}</span></td></tr>`)}</tbody></table></div></section>
    <section><h2>Comment c'est vérifié</h2><ul class="puces"><li>Une société est reconnue par son numéro SIREN, jamais par son nom.</li>
      ${bilans?.detail.justes ? h`<li>Chaque bilan est recompté : l'actif doit égaler le passif, et chaque total ses lignes. Sur ${entier(bilans.detail.bilans)} bilans, ${part(bilans.detail.justes / bilans.detail.bilans)} tombent juste partout. Pour les autres, le chiffre douteux n'est pas montré.</li>` : ""}
      ${bilans?.detail.capitaux ? h`<li>Le capital du bilan est comparé à celui des annonces légales, deux sources qui ne se copient pas. Ils sont d'accord dans ${part(bilans.detail.confirmes / bilans.detail.capitaux)} des cas, sur ${entier(bilans.detail.capitaux)} bilans.</li>` : ""}
      <li>« Dettes financières » additionne les banques, les obligations et la case « divers » du formulaire. Dans une société endettée sur deux, c'est cette case qui pèse le plus. Elle mélange prêts du groupe, comptes d'associés, emprunts participatifs, et parfois des emprunts mal rangés : la fiche la montre à part, avec les indices qu'on a, et ne nomme jamais un prêteur qu'elle ne connaît pas.</li>
      <li>Un montant impossible, déposé en milliers au lieu d'euros par exemple, est corrigé ou retiré, et c'est écrit sous le tableau.</li>
      <li>L'effectif a deux sources indépendantes, l'Insee et la déclaration de l'entreprise au ministère du Travail : la fiche dit si elles concordent. Les comptes n'en ont qu'une, le dépôt au greffe : Veilleur ne les dit jamais « confirmés ».</li>
      <li>Une source en panne n'efface rien : l'ancienne donnée reste, avec sa date, et la source est relue dans l'heure, puis la nuit suivante.</li>
      <li>Certains groupes n'ont publié qu'une seule année de comptes consolidés. Si elle est récente, la fiche la montre à côté des comptes de la société seule. Vos critères, eux, ne regardent que la société seule.</li></ul></section>
    <section><h2>Quelles sociétés</h2><p>${c.societes ? `${entier(c.societes)} sociétés` : "Des sociétés"} commerciales actives, dont le dernier résultat net publié dépasse 500 000 € dans le logiciel, l'informatique et les données, ou un million dans les métiers voisins. Les grands groupes sont laissés de côté. Une société qui manque s'ajoute en un clic.</p></section>
    <section><h2>Ce qui est supposé</h2><p>En France, aucun registre public ne donne les actionnaires d'une SAS. Quand le capital monte de 3 à 80 % d'un coup, Veilleur suppose qu'un investisseur est entré, et l'écrit comme une supposition. Si le bilan ne montre aucune prime, c'est-à-dire si personne n'a payé ces actions plus que leur valeur inscrite, il le dit aussi : c'est un signe plus faible. Une baisse du capital peut venir du rachat d'un actionnaire, d'un départ de salarié ou de pertes effacées : seul l'acte déposé au greffe le dit.</p>
      <p>Un actionnaire peut aussi être racheté un étage plus haut, dans la société qui préside. Veilleur lit donc son capital à elle, et le dit à part. Il n'en déduit pas qu'un investisseur est là.</p></section>
    <section><h2>La croissance</h2><p>Elle n'est calculée qu'entre deux exercices de douze mois, sur le même périmètre. La durée n'est écrite dans aucun fichier public : Veilleur la déduit des dates de clôture. Un exercice de six mois est signalé, et la croissance laisse la place à « n.s. ». Un CA multiplié par quatre en un an n'est pas appelé une croissance non plus.</p>
      <p>Quand une fusion ou un rachat de fonds de commerce est annoncé pendant l'exercice, la fiche le met en face de la hausse du CA. Elle ne dit pas combien vient de là : aucune source publique ne le donne.</p></section>
    <section><h2>Le prix payé</h2><p>Quand quelqu'un achète des actions nouvelles, l'argent entre dans la société et se lit dans le bilan suivant. Divisé par la part des actions créées, il donne le prix de toute la société ce jour-là. Veilleur ne le calcule que si tout concorde : le capital du bilan est celui des annonces légales, les fonds propres se recomptent, et rien d'autre n'est arrivé la même année. C'est donc rare, et le reste du temps il dit ce qui manque.</p>
      <p>Nous l'avons comparé à six opérations dont le vrai prix est public : le calcul tombe toujours en dessous, de 3 à 17 %. Il ne voit pas les actions rachetées à un actionnaire, puisque cet argent-là ne passe pas par la société. Quand la presse annonce bien plus que ce qui est entré, la différence est souvent allée à ceux qui vendaient.</p></section>
    <section><h2>Les actes</h2><p>Certains chiffres ne sont que dans les actes déposés au greffe, des PDF souvent scannés : combien d'actions, à quel prix, et qui les a prises. Vous en déposez un, l'IA recopie ce qui est écrit avec la page de chaque chiffre, puis Veilleur refait les calculs. Les actions multipliées par leur valeur doivent donner le capital. Le capital doit être celui de l'annonce légale. L'argent payé doit se retrouver dans le bilan suivant.</p>
      <p>L'IA ne donne ni note, ni avis, ni conseil. Rien n'arrive sur une fiche sans qu'une personne l'ait relu et validé. Le tableau se remplit aussi à la main, sans IA. Un acte ne dit pas tout : une vente d'actions entre deux actionnaires n'y est pas, et certaines sociétés n'en déposent qu'un extrait, sans le prix.</p>
      <p>Les comptes annuels complets se lisent de la même façon. Le fichier public range beaucoup de dettes dans une case « divers » : la page « État des échéances » du PDF dit combien est dû au groupe et aux associés. Veilleur vérifie que ses lignes redonnent bien les cases du bilan public. Si elles ne les redonnent pas, ou s'il n'y a rien à comparer, il l'écrit à côté du chiffre.</p>
      <p>Les mêmes comptes contiennent souvent la « Composition du capital social » : les sociétés qui la détiennent, et pour combien, à la date de clôture. C'est la seule page publique qui le dise. Des personnes, Veilleur ne garde que le nombre et le total.</p></section>
    <section><h2>Ce que valent ces signes</h2><p>Nous les avons testés sur environ 1 570 sociétés rentables, de 2017 à 2024. On a regardé si une nouvelle société devenait présidente dans les deux ans, ce qui arrive souvent quand une entreprise change de mains.</p>
      <div class="defile"><table class="tableau"><thead><tr><th scope="col">Signe</th><th scope="col" class="num">Avec ce signe</th><th scope="col" class="num">Sans</th></tr></thead><tbody><tr><th scope="row">Le capital baisse</th><td class="num">5,7 %</td><td class="num">4,5 %</td></tr><tr><th scope="row">Un investisseur est là depuis cinq ans</th><td class="num">5,4 %</td><td class="num">5,3 %</td></tr><tr><th scope="row">Les deux ensemble</th><td class="num">21 %</td><td class="num">5 %</td></tr></tbody></table></div>
      <p>Seul, aucun signe ne dit grand-chose. Les deux ensemble sont un indice, pas une preuve : ça ne fait que 5 sociétés sur 24, et trois des 24 étaient connues d'avance.</p>
      <p>Un autre signe, le facturé : le CA de l'année, plus la hausse des abonnements déjà payés pour la suite. Nous avons comparé 195 paires d'exercices partis de la même croissance. L'année d'après, le CA monte de 11 % quand le facturé traînait, de 15 % sinon. C'est un indice léger : quatre fois sur dix, c'est l'inverse.</p></section>
    <section><h2>Ce qu'il ne voit pas</h2><ul class="invisibles">${INVISIBLE.map((t) => h`<li>${icone("inconnu")}<span>${t}</span></li>`)}<li>${icone("inconnu")}<span>Les comptes confidentiels, près d'un dépôt sur deux</span></li><li>${icone("inconnu")}<span>Un acte entre son dépôt au greffe et la parution de l'annonce, parfois deux mois</span></li></ul></section>
    <section><h2>Les personnes</h2><p>Veilleur suit des sociétés. Les noms de personnes sont retirés à la lecture, avant d'enregistrer quoi que ce soit. Pour les reconnaître, il s'appuie sur la <a href="https://public.opendatasoft.com/explore/dataset/demographyref-france-prenoms-departement-millesime/" target="_blank" rel="noopener noreferrer">liste des prénoms donnés en France</a>, publiée par l'Insee. Dans le doute il se tait, même quand c'est une société qui porte ce nom. Seules les sociétés suivies gardent le leur. Si une personne passe entre les mailles, signalez-le : elle sera effacée.</p></section></div>`;
  return gabarit(ctx, {
    titre: "Sources et limites",
    public: true,
    corps: ctx.u ? corps : h`<p class="retour"><a href="/">${icone("retour")}Accueil</a></p>${corps}`,
    classe: "p-etroit",
  });
}
export { champJeton };
