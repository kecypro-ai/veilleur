// Le serveur web : qui a le droit de voir quoi, et ce que fait chaque bouton.
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import * as acces from "./acces.mjs";
import * as config from "./config.mjs";
import { ouvrir } from "./base.mjs";
import { composer, envoiBranche } from "./courrier.mjs";
import { criteresDe, lireCriteres, MODELES, resumer, sansCritere } from "./criteres.mjs";
import * as actes from "./actes.mjs";
import * as lecteur from "./lecteur.mjs";
import { ajouterSociete, SOURCES } from "./moteur.mjs";
import { semerEspace } from "./semer.mjs";
import { ajouterJours, instant, jourLocal, sirenValide } from "./outils.mjs";
import { extensionValide } from "./sources/extensions.mjs";
import { lienRegistre, personneSeule, versSociete } from "./sources/registre.mjs";
import * as choix from "./selection.mjs";
import * as liste from "./liste.mjs";
import { nomMetier } from "./metiers.mjs";
import { direCondition, direEcart } from "./phrases.mjs";
import { annuler, changerEtape, MOTIF, NOM_ETAPE, prevoir, retirer } from "./suivi.mjs";
import { morceau } from "./vues/commun.mjs";
import { actions, pageEcarter, pagePrevoir } from "./vues/suivi.mjs";
import { ENTETE_LUNDI, lignesLundi, pageLundi } from "./vues/lundi.mjs";
import { pageActe, pageActes } from "./vues/acte.mjs";
import { pageAppel } from "./vues/appel.mjs";
import { pageConfirmer, pageListe } from "./vues/liste.mjs";
import * as V from "./vues/entree.mjs";
import * as E from "./vues/equipe.mjs";
import { pageCriteres, phraseCompte } from "./vues/criteres.mjs";
import { serieDe } from "./appel.mjs";
import { lignesBilan } from "./vues/bilan.mjs";
import { CONTROLES, ETAT_CONTROLE, pageFiche } from "./vues/fiche.mjs";
import { pageMatin } from "./vues/matin.mjs";
import { pageMot } from "./vues/mot.mjs";
import { pageNuits } from "./vues/nuits.mjs";
import { ENTETE_CSV, ligneCsv, pageAjouter, pageSocietes } from "./vues/societes.mjs";
import { COOKIE_VISITE, DUREE_VISITE, ecrireVisite, lireVisite, visiteur } from "./visite.mjs";
import {
  chargerFichiers,
  csv,
  json,
  lireCookies,
  lireEnvoi,
  lireFormulaire,
  page,
  Refus,
  Reponse,
  SECURITE,
  servir,
  telecharger,
  vers,
} from "./web.mjs";

const COOKIE = config.EN_LIGNE ? "__Host-veilleur" : "veilleur";
const LOCALES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const texte = (f, cle, max = 200) =>
  String(f.get(cle) ?? "")
    .trim()
    .slice(0, max);

export async function demarrer({
  b = ouvrir(),
  port = config.PORT,
  hote = config.HOTE,
  dire = console.log,
  planifier = true,
  programme = null,
  visite = config.VISITE,
} = {}) {
  chargerFichiers();
  const liens = new Map(); // liens d'invitation à montrer une seule fois, gardés deux minutes
  const ecouter = (adresseLocale, p) =>
    new Promise((ok, non) => {
      const s = http.createServer({ requestTimeout: 130_000, headersTimeout: 10_000, maxHeaderSize: 16_384 }, (req, res) =>
        repondre(req, res).catch((e) => {
          dire(`${instant()}  erreur hors page : ${e.stack}`);
          res.destroy();
        }),
      );
      s.once("error", non);
      s.listen(p, adresseLocale, () => ok(s));
    });
  const serveurs = [await ecouter(hote, port)],
    reel = serveurs[0].address().port;
  // « localhost » a deux adresses : sans la seconde, chaque clic attend 0,2 seconde sous Windows
  if (hote === "127.0.0.1")
    await ecouter("::1", reel).then(
      (s) => serveurs.push(s),
      () => {},
    );
  const adresse = port === config.PORT ? config.ADRESSE : `http://localhost:${reel}`;
  const hotes = new Set([new URL(adresse).host, ...(config.EN_LIGNE ? [] : [`localhost:${reel}`, `127.0.0.1:${reel}`, `[::1]:${reel}`])]);
  const origines = new Set([...hotes].map((x) => `${config.EN_LIGNE ? "https" : "http"}://${x}`));

  /* ---------- Une demande ---------- */
  async function repondre(req, res) {
    let r;
    const ctx = {
      u: null,
      jeton: "",
      theme: "auto",
      url: new URL("http://x/"),
      aujourdhui: jourLocal(),
      machine:
        (config.DERRIERE_PROXY &&
          String(req.headers["x-forwarded-for"] || "")
            .split(",")
            .at(-1)
            .trim()) ||
        req.socket.remoteAddress,
    };
    try {
      if (!hotes.has(req.headers.host)) throw new Refus(400, "Adresse inattendue.");
      ctx.url = new URL(req.url, `http://${req.headers.host}`);
      const chemin = decodeURIComponent(ctx.url.pathname);
      if (chemin.startsWith("/f/")) r = servir(chemin.slice(3)) || new Reponse(404, "");
      else {
        const cookies = lireCookies(req);
        ctx.cookie = cookies[COOKIE];
        ctx.u = acces.lireSession(b, ctx.cookie);
        if (ctx.u) {
          ctx.jeton = acces.jetonFormulaire(ctx.cookie);
          ctx.theme = ctx.u.theme;
          ctx.message = dernierGeste(ctx);
        } else {
          ctx.visite = lireVisite(cookies[COOKIE_VISITE]);
          ctx.theme = ctx.visite.theme;
        }
        r = await aiguiller(req, ctx, chemin);
      }
    } catch (e) {
      const statut = e instanceof Refus ? e.statut : e instanceof URIError ? 400 : e instanceof acces.Occupe ? 503 : 500;
      if (statut === 500)
        dire(`${instant()}  ${req.method} ${ctx.url.pathname.replace(/^\/invitation\/.*/, "/invitation/…")} : ${e.stack}`); // un lien d'invitation est une clé : jamais dans le journal
      try {
        r = V.pageErreur(ctx, statut, statut === 500 || (statut === 400 && !(e instanceof Refus)) ? "" : e.message);
      } catch {
        r = new Reponse(statut, "Erreur");
      }
      r.entetes.Connection = "close"; // le corps d'une demande refusée n'est pas lu jusqu'au bout
    }
    const corps = Buffer.isBuffer(r.corps) ? r.corps : Buffer.from(r.corps);
    if (r.statut === 200 && r.entetes.ETag && req.headers["if-none-match"] === r.entetes.ETag) {
      res.writeHead(304, { ETag: r.entetes.ETag });
      return res.end();
    }
    res.writeHead(r.statut, { "Cache-Control": "no-store", ...SECURITE, ...r.entetes, "Content-Length": corps.length });
    res.end(req.method === "HEAD" ? undefined : corps);
  }

  /* ---------- Qui passe ---------- */
  async function aiguiller(req, ctx, chemin) {
    const lire = req.method === "GET" || req.method === "HEAD";
    if (!lire && req.method !== "POST") throw new Refus(405, "Méthode inconnue.");
    if (!lire && !origines.has(req.headers.origin)) throw new Refus(403, "");
    const m = lire ? "GET" : "POST";
    for (const [methode, motif, garde, f, poids] of ROUTES) {
      const x = methode === m && motif.exec(chemin);
      if (!x) continue;
      if (garde !== "public") {
        if (garde === "visite") visiter(ctx, req);
        if (!ctx.u) {
          if (lire)
            return vers(`${ouEntrer(req)}${chemin === "/matin" ? "" : `?suite=${encodeURIComponent(ctx.url.pathname + ctx.url.search)}`}`);
          throw new Refus(403, visite ? "Il faut un compte pour faire ça." : "Votre session est terminée. Reconnectez-vous.");
        }
        if (garde === "editeur" && !ctx.u.editeur) throw new Refus(404, "");
        if (garde === "chef" && ctx.u.role !== "responsable") throw new Refus(403, "Seule une personne responsable peut faire ça.");
      }
      const { form, fichiers } = lire ? { form: null } : poids ? await recevoir(req, poids) : { form: await lireFormulaire(req) };
      if (form && ctx.u && !ctx.u.visiteur && !acces.memeTexte(form.get("jeton") || "", ctx.jeton)) throw new Refus(403, "");
      return f(ctx, form, ...x.slice(1), req, fichiers);
    }
    throw new Refus(404, "");
  }
  // Le premier compte se crée ici même ; ensuite, on entre sur invitation.
  const ouEntrer = (req) => (personne() && estLocal(req) ? "/premier-compte" : "/connexion");
  const visiter = (ctx, req) => {
    if (!ctx.u && visite) {
      ctx.u = visiteur(ctx.visite);
      ctx.compte = ouEntrer(req);
    }
    return ctx;
  };
  // « Continuer sans compte » : la page d'où l'on vient si elle se visite, sinon la fiche, sinon le matin.
  const continuer = (suite) => {
    if (!visite) return "";
    const la = suite ? new URL(suite, "http://x").pathname : "";
    return ROUTES.some(([m, motif, garde]) => m === "GET" && garde === "visite" && motif.test(la))
      ? suite
      : /^\/societe\/\d{9}/.exec(la)?.[0] || "/matin";
  };
  // Un fichier tient en mémoire le temps d'être rangé : jamais plus de quatre à la fois.
  let enRoute = 0;
  async function recevoir(req, poids) {
    if (enRoute >= 4) throw new Refus(503, "Plusieurs fichiers arrivent déjà. Réessayez dans un instant.");
    enRoute++;
    try {
      return await lireEnvoi(req, poids);
    } finally {
      enRoute--;
    }
  }
  // On ne renvoie jamais que vers une page de Veilleur.
  const interne = (t, defaut) => {
    if (!/^\/(?![/\\])[^\s\\]*$/.test(t || "")) return defaut;
    const u = new URL(t, "http://x"),
      l = u.pathname + u.search + u.hash;
    return u.host === "x" && l[1] !== "/" ? l : defaut;
  }; // « /.//ailleurs » devient « //ailleurs » une fois rangé
  const avec = (lieu, cle, valeur, sur) => {
      const u = new URL(lieu, "http://x");
      for (const k of ["ok", "erreur", "sur"]) u.searchParams.delete(k);
      u.searchParams.set(cle, valeur);
      if (sur) u.searchParams.set("sur", sur);
      return u.pathname + u.search + u.hash;
    },
    apres = (...x) => vers(avec(...x));
  const ok = (lieu, m, sur) => apres(lieu, "ok", m, sur),
    non = (lieu, m) => apres(lieu, "erreur", m);
  // Après un geste sur une société, sans JavaScript : ce qui vient de se passer, et de quoi revenir en arrière.
  function dernierGeste(ctx) {
    const p = ctx.url.searchParams,
      siren = p.get("sur") || "";
    if (!/^\d{9}$/.test(siren) || !["suivie", "statut", "ecartee", "retiree"].includes(p.get("ok"))) return null;
    const nom = b.valeur("SELECT nom FROM societe WHERE siren = ?", siren),
      v = suiviDe(ctx, siren);
    if (!nom) return null;
    return {
      annuler: siren,
      texte:
        v?.statut === "ecartee"
          ? `${nom}. ${direEcart(v)}. ${direCondition(v)}`
          : v
            ? `${nom} est à l'étape « ${NOM_ETAPE[v.statut]} ».`
            : `${nom} n'est plus suivie.`,
    };
  }
  const suiviDe = (ctx, siren) => b.un("SELECT * FROM suivi WHERE espace = ? AND siren = ?", ctx.u.espace, siren);
  const freiner = (ctx, quoi, max) => {
    const cle = `${quoi}:${ctx.u.visiteur ? ctx.machine : ctx.u.espace}`;
    if (acces.tropDEssais(b, [[cle, max]])) throw new Refus(429, "");
    b.faire("INSERT INTO essai VALUES (?, ?)", cle, Date.now());
  };
  const connue = (siren) => {
    const s = b.un("SELECT siren, nom FROM societe WHERE siren = ?", siren);
    if (!s) throw new Refus(404, "Veilleur ne surveille pas encore cette société.");
    return s;
  };
  const montrerLien = (ctx, jeton, pour) => liens.set(ctx.u.id, { lien: `${adresse}/invitation/${jeton}`, pour, fin: Date.now() + 120e3 });
  const prendreLien = (ctx) => {
    const l = liens.get(ctx.u.id);
    liens.delete(ctx.u.id);
    return l && l.fin > Date.now() ? l : null;
  };
  // Les boutons d'une société, refaits après un clic : la page remplace ceux d'avant, sans se recharger.
  const boutons = (ctx, siren, retour, court) =>
    morceau(
      actions({ ...ctx, url: new URL(retour, "http://x") }, choix.toutes(b).parSiren.get(siren) || connue(siren), suiviDe(ctx, siren), {
        retour: choix.revenues(b, ctx.u.espace, ctx.aujourdhui).find((g) => g.s.siren === siren)?.retour || null,
        court,
      }),
    );
  const connecter = (utilisateur, lieu) => {
    const s = acces.ouvrirSession(b, utilisateur);
    return vers(lieu).cookie(COOKIE, s.jeton, s.secondes).cookie(COOKIE_VISITE, "", 0);
  };
  const noterVisite = (ctx, lieu, quoi) => vers(lieu).cookie(COOKIE_VISITE, ecrireVisite(ctx.visite, quoi), DUREE_VISITE);
  // Le geste qui a demandé un compte se fait tout seul une fois le compte ouvert.
  const aSuivre = (x) => {
    const s = String(x || "");
    return sirenValide(s) && b.un("SELECT 1 FROM societe WHERE siren = ?", s) ? s : "";
  };
  function reprendreLe(f, id, defaut) {
    const u = b.un("SELECT id, espace, nom FROM utilisateur WHERE id = ?", id),
      siren = aSuivre(f.get("suivre")),
      suite = interne(f.get("suite"), "");
    if (!siren) return suite || defaut;
    if (!b.un("SELECT 1 FROM suivi WHERE espace = ? AND siren = ?", u.espace, siren))
      changerEtape(b, { espace: u.espace, siren, vers: "a_regarder", par: u.nom, qui: u.id, aujourdhui: jourLocal() });
    return avec(suite || `/societe/${siren}`, "ok", "suivie", siren);
  }
  // En ligne, personne n'est « local » : le serveur frontal l'est toujours. Le premier compte se crée avant, sur l'ordinateur.
  const estLocal = (req) =>
    !config.EN_LIGNE && LOCALES.has(req.socket.remoteAddress) && !req.headers["x-forwarded-for"] && !req.headers.forwarded;
  const personne = () => !b.un("SELECT 1 FROM utilisateur");
  const exemples = (c, n = 3) => {
    const m = choix.toutes(b),
      x = choix.examens(b, 0, JSON.stringify(c)),
      l = m.lignes.filter((s) => x.get(s.siren).manque === 0).sort((a, z) => (z.ebe ?? z.ebit ?? 0) - (a.ebe ?? a.ebit ?? 0));
    return { n: sansCritere(c) ? 0 : l.length, noms: l.slice(0, n).map((s) => s.nom) };
  };

  /* ---------- Les pages et les boutons ---------- */
  const SI = "(\\d{9})",
    R = (m, t, g, f, poids) => [m, new RegExp(`^${t}$`), g, f, poids];
  // Exporter et ajouter une société : libre sur cet ordinateur, réservé aux comptes une fois en ligne.
  const ICI = config.EN_LIGNE ? "membre" : "visite";
  const ROUTES = [
    R("GET", "/", "public", (ctx, _, req) =>
      ctx.u
        ? vers("/matin")
        : personne() && estLocal(req)
          ? vers(visite ? "/matin" : "/premier-compte")
          : V.pagePublique(ctx, {
              visite,
              chiffres: chiffres(),
              mois: b.un("SELECT sum(lues) AS lues, sum(retenues) AS retenues FROM jour WHERE date > ?", ajouterJours(ctx.aujourdhui, -31)),
              exemples: choix.exemplesPublics(b, ctx.aujourdhui),
            }),
    ),
    R("GET", "/sante", "public", () => json({ ok: true, dernier: b.etat("bodacc") || null })),
    R(
      "GET",
      "/robots.txt",
      "public",
      () => new Reponse(200, "User-agent: *\nAllow: /$\nAllow: /sources\nDisallow: /\n", { "Content-Type": "text/plain; charset=utf-8" }),
    ),
    R("GET", "/sources", "public", (ctx, _, req) => V.pageSources(visiter(ctx, req), { chiffres: chiffres() })),

    R("GET", "/connexion", "public", (ctx) =>
      ctx.u ? vers("/matin") : personne() ? vers("/") : V.pageConnexion(ctx, pourCompte(ctx, ctx.url.searchParams)),
    ),
    R("POST", "/connexion", "public", async (ctx, f) => {
      const courriel = texte(f, "courriel", 190),
        r = await acces.connecter(b, courriel, String(f.get("mdp") ?? ""), ctx.machine);
      return r.erreur
        ? V.pageConnexion({ ...ctx, u: null }, { ...r, courriel, ...pourCompte(ctx, f) })
        : connecter(r.utilisateur, reprendreLe(f, r.utilisateur, "/matin"));
    }),
    R("POST", "/deconnexion", "membre", (ctx) => {
      acces.fermerSession(b, ctx.cookie);
      const r = vers("/connexion").cookie(COOKIE, "", 0);
      r.entetes["Clear-Site-Data"] = '"cache"';
      return r;
    }), // la touche Retour ne remontre rien
    // La première personne crée son compte depuis l'ordinateur qui fait tourner Veilleur, et seulement tant qu'il n'y en a aucune.
    R("GET", "/premier-compte", "public", (ctx, _, req) => {
      if (!personne()) return vers("/");
      if (!estLocal(req)) throw new Refus(403, "Le premier compte se crée sur l'ordinateur qui fait tourner Veilleur.");
      return V.pagePremierCompte(ctx, {
        ...pourCompte(ctx, ctx.url.searchParams),
        modele: ctx.visite.modele || "visite",
        societes: b.valeur("SELECT count(*) FROM societe"),
      });
    }),
    R("POST", "/premier-compte", "public", async (ctx, f, req) => {
      if (!personne() || !estLocal(req)) throw new Refus(403, "");
      const v = {
          nom: texte(f, "nom", 80),
          courriel: texte(f, "courriel", 190),
          espace: texte(f, "espace", 80) || "Mon espace",
          modele: modeleDe(f),
        },
        mdp = String(f.get("mdp") ?? "");
      const erreur = !v.nom
        ? "Indiquez votre nom."
        : !acces.courrielValide(v.courriel)
          ? "Cette adresse mail n'est pas valable."
          : acces.refusMdp(mdp, v.courriel);
      // les critères réglés pendant la visite suivent la personne, comme son affichage
      const siens = f.get("modele") === "visite" && ctx.visite.propres;
      if (erreur)
        return V.pagePremierCompte(ctx, {
          ...v,
          erreur,
          ...pourCompte(ctx, f),
          modele: siens ? "visite" : v.modele,
          societes: b.valeur("SELECT count(*) FROM societe"),
        });
      const id = await premier({ ...v, criteres: siens ? JSON.stringify(ctx.visite.criteres) : null, theme: ctx.visite.theme }, mdp);
      return connecter(id, reprendreLe(f, id, "/matin?ok=bienvenue"));
    }),
    R("GET", "/invitation/([\\w-]{20,100})", "public", (ctx, _, jeton) => {
      const i = acces.lireInvitation(b, jeton);
      if (!i) throw new Refus(410, "");
      return V.pageInvitation({ ...ctx, u: null }, { invitation: i, jeton, modele: modeleAChoisir(i) });
    }),
    R("POST", "/invitation/([\\w-]{20,100})", "public", async (ctx, f, jeton) => {
      const i = acces.lireInvitation(b, jeton);
      if (!i) throw new Refus(410, "");
      const nom = texte(f, "nom", 80),
        mdp = String(f.get("mdp") ?? ""),
        erreur =
          !i.utilisateur && !nom
            ? "Indiquez votre nom."
            : !i.utilisateur && b.un("SELECT 1 FROM utilisateur WHERE courriel = ?", i.courriel)
              ? "Cette adresse a déjà un compte."
              : acces.refusMdp(mdp, i.courriel);
      const choisir = modeleAChoisir(i);
      if (erreur) return V.pageInvitation({ ...ctx, u: null }, { invitation: i, jeton, erreur, nom, modele: choisir && modeleDe(f) });
      const id = await acces.accepterInvitation(b, jeton, { nom, mdp });
      if (!id) throw new Refus(410, "");
      if (choisir && modeleDe(f) !== choisir)
        b.faire(
          "UPDATE espace SET criteres = ? WHERE id = ?",
          JSON.stringify(MODELES.find((m) => m.cle === modeleDe(f)).criteres),
          i.espace,
        );
      return connecter(id, "/matin?ok=bienvenue");
    }),
    R("POST", "/theme", "visite", (ctx, f) => {
      const t = f.get("theme");
      if (ctx.u.visiteur)
        return noterVisite(ctx, interne(f.get("retour"), "/matin"), { theme: ["auto", "clair", "sombre"].includes(t) ? t : "auto" });
      if (["auto", "clair", "sombre"].includes(t)) b.faire("UPDATE utilisateur SET theme = ? WHERE id = ?", t, ctx.u.id);
      return vers(interne(f.get("retour"), "/matin"));
    }),

    R("GET", "/matin", "visite", (ctx) => pageMatin(ctx, choix.matin(b, ctx.u, ctx.aujourdhui), choix.membresDe(b, ctx.u.espace))),
    R("GET", "/lundi", "visite", (ctx) => pageLundi(ctx, choix.lundi(b, ctx.u, ctx.aujourdhui, semainesDe(ctx)))),
    R("GET", "/lundi\\.csv", ICI, (ctx) => {
      freiner(ctx, "export", 30);
      const l = choix.lundi(b, ctx.u, ctx.aujourdhui, semainesDe(ctx));
      return telecharger(`lundi-${l.jour}.csv`, "text/csv; charset=utf-8", csv([ENTETE_LUNDI, ...lignesLundi(l)]));
    }),
    R("GET", "/suivis", "membre", () => vers("/lundi")),
    R("GET", "/societes", "visite", (ctx) =>
      pageSocietes(ctx, choix.lister(b, ctx.u, ctx.url.searchParams, ctx.aujourdhui), (s) => choix.dernierMouvement(b, s)),
    ),
    R("GET", "/societes\\.csv", ICI, (ctx) => {
      freiner(ctx, "export", 30);
      const r = choix.lister(b, ctx.u, ctx.url.searchParams, ctx.aujourdhui);
      return telecharger(
        `veilleur-${ctx.aujourdhui}.csv`,
        "text/csv; charset=utf-8",
        csv([ENTETE_CSV, ...r.lignes.map((s) => ligneCsv(s, r.examens.get(s.siren), r.suivis.get(s.siren), lienRegistre(s.siren)))]),
      );
    }),
    R("GET", `/societe/${SI}`, "visite", async (ctx, _, siren) => {
      const f = choix.fiche(b, ctx.u.espace, siren, ctx.aujourdhui);
      if (!f) return vers(`/ajouter?q=${siren}`);
      return pageFiche(ctx, f, choix.examens(b, ctx.u.espace, ctx.u.criteres, ctx.aujourdhui).get(siren));
    }),
    R("GET", `/societe/${SI}/appel`, "visite", (ctx, _, siren) => {
      const f = choix.fiche(b, ctx.u.espace, siren, ctx.aujourdhui);
      return f ? pageAppel(ctx, f) : vers(`/ajouter?q=${siren}`);
    }),
    R("GET", `/societe/${SI}/bilan\\.csv`, ICI, (ctx, _, siren) => {
      freiner(ctx, "export", 30);
      connue(siren);
      const f = choix.fiche(b, ctx.u.espace, siren, ctx.aujourdhui);
      return telecharger(`bilan-${siren}.csv`, "text/csv; charset=utf-8", csv(lignesBilan(f, serieDe(f))));
    }),
    // Les actes déposés au greffe : on en dépose un, on relit le tableau, on valide.
    R("GET", `/societe/${SI}/actes`, "membre", (ctx, _, siren) => {
      const f = choix.fiche(b, ctx.u.espace, siren, ctx.aujourdhui);
      return f ? pageActes(ctx, f) : vers(`/ajouter?q=${siren}`);
    }),
    R(
      "POST",
      `/societe/${SI}/actes`,
      "membre",
      (ctx, f, siren, req, fichiers) => {
        connue(siren);
        freiner(ctx, "acte", 12);
        const r = actes.deposer(b, {
          espace: ctx.u.espace,
          siren,
          par: ctx.u.nom,
          corps: fichiers.get("pdf"),
          depot: f.get("depot"),
          genre: f.get("genre"),
        });
        return r.erreur
          ? non(`/societe/${siren}/actes`, `acte_${r.erreur}`)
          : ok(`/societe/${siren}/acte/${r.id}`, r.deja ? "acte_deja" : "acte");
      },
      actes.TAILLE_MAX,
    ),
    R("POST", `/societe/${SI}/actes/main`, "membre", (ctx, f, siren) => {
      connue(siren);
      freiner(ctx, "acte", 12);
      return vers(`/societe/${siren}/acte/${actes.commencer(b, { espace: ctx.u.espace, siren, par: ctx.u.nom, genre: f.get("genre") })}`);
    }),
    R("GET", `/societe/${SI}/acte/(\\d{1,9})`, "membre", (ctx, _, siren, id) => montrerActe(ctx, acteDe(ctx, siren, id))),
    R("GET", `/societe/${SI}/acte/(\\d{1,9})\\.pdf`, "membre", (ctx, _, siren, id) => {
      const a = acteDe(ctx, siren, id),
        corps = a.pdf && actes.lirePdf(b, a);
      if (!corps) throw new Refus(404, "");
      return new Reponse(200, corps, {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="acte-${siren}-${a.id}.pdf"`,
        "Content-Security-Policy": "default-src 'none'; frame-ancestors 'self'",
      });
    }),
    R("POST", `/societe/${SI}/acte/(\\d{1,9})`, "membre", (ctx, f, siren, id) => {
      const a = acteDe(ctx, siren, id),
        la = `/societe/${siren}/acte/${a.id}`,
        geste = f.get("geste") || "enregistrer";
      if (geste === "rouvrir") {
        if (a.etat === "valide") actes.rouvrir(b, a);
        return ok(la, "acte_rouvert");
      }
      if (a.etat === "lecture" || a.etat === "valide") return non(la, `acte_${a.etat}`);
      const brut = { ...actes.lireTableau(f), genre: a.contenu.genre },
        retire = /^retirer-(\d{1,2})$/.exec(geste);
      if (retire) brut.operations.splice(Number(retire[1]), 1);
      if (geste === "operation") brut.operations.push({ sens: "souscription", lignes: [] });
      if (geste === "genre") {
        // déposé sous le mauvais nom : on ne change de tableau que s'il est vide
        if (!actes.estVide(a.contenu) || !actes.estVide(actes.nettoyer(brut).contenu)) return non(la, "acte_rempli");
        brut.genre = a.contenu.genre === "comptes" ? "acte" : "comptes";
      }
      const { contenu, tus } = actes.nettoyer(brut),
        mal = actes.illisibles(brut);
      actes.enregistrer(b, a, geste === "valider" ? actes.sansVides(contenu) : contenu, f.get("depot"));
      const neuf = acteDe(ctx, siren, id);
      if (geste === "genre") return vers(la);
      if (mal.length) return montrerActe(ctx, neuf, mal);
      if (geste === "operation") return ok(`${la}#o${neuf.contenu.operations.length - 1}`, tus ? "acte_noms" : "acte_ok");
      const vide = actes.estVide(neuf.contenu),
        x = actes.controler(neuf, choix.fiche(b, ctx.u.espace, siren, ctx.aujourdhui)),
        faux = (l) => l.some((c) => c.etat === "non"),
        ou = x.operations.findIndex(faux);
      const ici = vide ? la : `${la}${ou >= 0 ? `#calculs-${ou}` : faux(x.dettes) ? "#dettes" : faux(x.ensemble) ? "#ensemble" : ""}`; // on revient sur ce qui ne colle pas, pas en haut de la page
      if (geste !== "valider") return ok(ici, tus ? "acte_noms" : "acte_ok");
      if (vide) return non(la, "acte_vide");
      if (x.faux && !(f.get("accepte") === "1" && f.get("marque") === x.marque)) return non(ici, "acte_ecart");
      actes.valider(b, neuf, ctx.u.nom, x.faux > 0);
      return ok(
        `/societe/${siren}#${neuf.contenu.genre === "comptes" && !neuf.contenu.actionnaires ? "bilan" : "actionnaires"}`,
        "acte_valide",
      );
    }),
    R("POST", `/societe/${SI}/acte/(\\d{1,9})/lire`, "membre", (ctx, _, siren, id) => {
      const a = acteDe(ctx, siren, id),
        la = `/societe/${siren}/acte/${a.id}`;
      freiner(ctx, "lecture", 6);
      const refus = a.etat === "valide" ? "valide" : lecteur.lancerLecture(b, a, connue(siren).nom, dire, ctx.u);
      return refus ? non(la, `acte_${refus}`) : vers(la);
    }),
    R("POST", `/societe/${SI}/acte/(\\d{1,9})/effacer`, "membre", (ctx, _, siren, id) => {
      actes.effacer(b, acteDe(ctx, siren, id));
      return ok(`/societe/${siren}/actes`, "acte_efface");
    }),
    R("GET", `/societe/${SI}/ecarter`, "membre", (ctx, _, siren) =>
      pageEcarter(ctx, connue(siren), suiviDe(ctx, siren), interne(ctx.url.searchParams.get("retour"), `/societe/${siren}`)),
    ),
    R("GET", `/societe/${SI}/prevoir`, "membre", (ctx, _, siren) => {
      const s = connue(siren),
        v = suiviDe(ctx, siren),
        retour = interne(ctx.url.searchParams.get("retour"), `/societe/${siren}`);
      return v && v.statut !== "ecartee" ? pagePrevoir(ctx, s, v, retour, choix.membresDe(b, ctx.u.espace)) : vers(retour);
    }),
    R("POST", `/societe/${SI}/prevoir`, "membre", (ctx, f, siren, req) => {
      connue(siren);
      const retour = interne(f.get("retour"), `/societe/${siren}`);
      if (
        !prevoir(b, {
          espace: ctx.u.espace,
          siren,
          par: ctx.u.nom,
          qui: f.get("qui"),
          suite: texte(f, "suite", 140),
          echeance: f.get("echeance"),
          provenance: f.get("provenance"),
        })
      )
        throw new Refus(400, "Suivez d'abord cette société.");
      return req.headers["x-direct"] ? boutons(ctx, siren, retour, f.get("court") === "1") : ok(retour, "prevu");
    }),
    // Suivre, avancer d'une étape, écarter avec un motif, ou annuler le dernier geste.
    R("POST", `/societe/${SI}/suivre`, "membre", (ctx, f, siren, req) => {
      connue(siren);
      const direct = !!req.headers["x-direct"],
        retour = interne(f.get("retour"), `/societe/${siren}`),
        motif = f.get("motif"),
        etape = motif ? "ecartee" : f.get("etape"),
        avant = suiviDe(ctx, siren);
      let dit = "statut";
      if (f.get("annuler") === "1") {
        if (!annuler(b, { espace: ctx.u.espace, siren })) throw new Refus(400, "Il n'y a rien à annuler.");
        dit = "annulee";
      } else if (etape === "retirer") {
        retirer(b, { espace: ctx.u.espace, siren, par: ctx.u.nom });
        dit = "retiree";
      } else if (etape === "ecartee") {
        if (!MOTIF.has(motif)) {
          if (direct) throw new Refus(400, "Choisissez un motif pour écarter cette société.");
          return non(`/societe/${siren}/ecarter?retour=${encodeURIComponent(retour)}`, "motif");
        }
        changerEtape(b, {
          espace: ctx.u.espace,
          siren,
          vers: "ecartee",
          motif,
          par: ctx.u.nom,
          qui: ctx.u.id,
          criteres: ctx.u.criteres,
          precision: texte(f, "precision", 160),
          ecartee: f.get("ecartee"),
          retour: f.get("quand"),
          aujourdhui: ctx.aujourdhui,
        });
        dit = "ecartee";
      } else if (NOM_ETAPE[etape]) {
        changerEtape(b, { espace: ctx.u.espace, siren, vers: etape, par: ctx.u.nom, qui: ctx.u.id, aujourdhui: ctx.aujourdhui });
        if (!avant) dit = "suivie";
      } else throw new Refus(400, "Cette étape n'existe pas.");
      return direct ? boutons(ctx, siren, retour, f.get("court") === "1") : ok(retour, dit, dit === "annulee" ? "" : siren);
    }),
    R("POST", `/societe/${SI}/note`, "membre", (ctx, f, siren) => {
      connue(siren);
      const t = texte(f, "texte", 4000);
      if (!t) return non(`/societe/${siren}#notes`, "vide");
      b.faire("INSERT INTO note (espace, siren, auteur, texte, cree) VALUES (?,?,?,?,?)", ctx.u.espace, siren, ctx.u.nom, t, instant());
      return ok(`/societe/${siren}#notes`, "note");
    }),
    R("POST", `/societe/${SI}/note-supprimer`, "membre", (ctx, f, siren) => {
      b.faire("DELETE FROM note WHERE id = ? AND espace = ? AND siren = ?", Number(f.get("note")) || 0, ctx.u.espace, siren);
      return ok(`/societe/${siren}#notes`, "noteoff");
    }),
    R("POST", `/societe/${SI}/controles`, "membre", (ctx, f, siren) => {
      connue(siren);
      b.transaction(() => {
        for (const [cle] of CONTROLES) {
          const etat = f.get(`etat_${cle}`) || "",
            note = texte(f, `note_${cle}`, 300),
            avant = b.un("SELECT etat, note FROM controle WHERE espace = ? AND siren = ? AND cle = ?", ctx.u.espace, siren, cle);
          if (!ETAT_CONTROLE.some(([v]) => v === etat)) throw new Refus(400, "");
          if (!etat && !note) b.faire("DELETE FROM controle WHERE espace = ? AND siren = ? AND cle = ?", ctx.u.espace, siren, cle);
          else if (!avant || avant.etat !== etat || avant.note !== note)
            b.faire(
              "INSERT INTO controle VALUES (?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET etat = excluded.etat, note = excluded.note, le = excluded.le, par = excluded.par",
              ctx.u.espace,
              siren,
              cle,
              etat,
              note,
              instant(),
              ctx.u.nom,
            );
        }
      });
      return ok(`/societe/${siren}#verifier`, "controle");
    }),
    R("POST", `/societe/${SI}/delier`, "membre", (ctx, f, siren) => {
      b.faire("DELETE FROM lien WHERE espace = ? AND siren = ? AND lie = ?", ctx.u.espace, siren, texte(f, "lie", 9));
      return ok(`/societe/${siren}#liees`, "deliee");
    }),
    R("POST", `/societe/${SI}/extension`, "editeur", async (ctx, f, siren) => {
      connue(siren);
      const x = texte(f, "extension", 80).toLowerCase();
      if (x && (!extensionValide(x) || !(await SOURCES.extensions(x).catch(() => null)))) return non(`/societe/${siren}`, "extension");
      b.faire("UPDATE societe SET extension = ? WHERE siren = ?", x || null, siren);
      return ok(`/societe/${siren}`, "extension");
    }),

    R("GET", "/ajouter", ICI, async (ctx) => {
      const q = (ctx.url.searchParams.get("q") || "").trim().slice(0, 80),
        pour =
          !ctx.u.visiteur && sirenValide(ctx.url.searchParams.get("pour") || "")
            ? b.un("SELECT siren, nom FROM societe WHERE siren = ?", ctx.url.searchParams.get("pour"))
            : null;
      const decrire = (x) => {
        const { societe: s } = versSociete(x),
          a = b.un("SELECT 1 FROM societe WHERE siren = ?", s.siren);
        return { siren: s.siren, nom: s.nom, metier: nomMetier(s), ville: s.ville, etat: s.etat, connue: !!a };
      };
      let resultats = null,
        erreur = "",
        personnes = 0;
      if (q) {
        freiner(ctx, "registre", 60);
        try {
          const trouves = await SOURCES.registre.chercher(q, 15),
            societes = trouves.filter((x) => !personneSeule(x));
          personnes = trouves.length - societes.length;
          resultats = societes
            .slice(0, 10)
            .map(decrire)
            .filter((x) => x.siren !== pour?.siren);
        } catch {
          erreur = "Le registre ne répond pas pour le moment. Réessayez dans une minute.";
        }
      }
      const propositions = pour
        ? b.tous(
            "SELECT DISTINCT nom, siren_organe AS siren FROM organe WHERE siren = ? AND parti IS NULL AND siren_organe IS NOT NULL AND role <> 'commissaire' AND siren_organe NOT IN (SELECT lie FROM lien WHERE espace = ? AND siren = ?)",
            pour.siren,
            ctx.u.espace,
            pour.siren,
          )
        : [];
      return pageAjouter(ctx, { q, resultats, pour, propositions, erreur, personnes });
    }),
    R("POST", "/ajouter", ICI, async (ctx, f) => {
      const siren = texte(f, "siren", 20).replace(/\D/g, ""),
        pour = ctx.u.visiteur ? "" : texte(f, "pour", 9),
        lieu = pour ? `/ajouter?pour=${pour}` : "/ajouter";
      if (!sirenValide(siren)) return non(lieu, "inconnue");
      freiner(ctx, "ajout", 30);
      let r;
      try {
        r = await ajouter(siren);
      } catch {
        return non(lieu, "source");
      }
      if (!r) return non(lieu, "inconnue");
      if (r.refus) return non(lieu, r.refus);
      if (pour && pour !== siren) {
        connue(pour);
        b.faire("INSERT INTO lien VALUES (?,?,?,?) ON CONFLICT DO NOTHING", ctx.u.espace, pour, siren, instant());
        return ok(`/societe/${pour}#liees`, "liee");
      }
      return r.erreurs?.length
        ? ok(`/societe/${siren}`, "incomplete")
        : r.nouvelle
          ? ok(`/societe/${siren}`, "ajoutee")
          : vers(`/societe/${siren}`);
    }),

    // La liste que l'équipe tient déjà dans Excel.
    R("GET", "/liste", "membre", (ctx) => {
      const p = ctx.url.searchParams,
        n = (k) => Math.min(Number(p.get(k)) || 0, 9999),
        pile = liste.etatPile(b, ctx.u.espace);
      if (pile.attente) lancerListe(); // un ordinateur éteint pendant la lecture : elle reprend ici
      return pageListe(ctx, { pile, bilan: p.has("rangees") ? { rangees: n("rangees"), deja: n("deja"), attente: n("attente") } : null });
    }),
    R("GET", "/liste/etat", "membre", (ctx) => {
      const { ratees, ...p } = liste.etatPile(b, ctx.u.espace);
      return json({ ...p, ratees: ratees.length });
    }),
    R("POST", "/liste", "membre", async (ctx, f) => {
      const consigne = liste.lireConsigne(f, ctx.u, ctx.aujourdhui),
        brut = String(f.get("texte") ?? "").slice(0, 100_000),
        refuser = (erreur) => pageListe(ctx, { pile: liste.etatPile(b, ctx.u.espace), texte: brut, erreur });
      if (!consigne) return refuser("Choisissez pourquoi ces sociétés ont été écartées.");
      const { sirens, noms } = liste.decouper(brut);
      if (!sirens.length && !noms.length) return refuser("Aucun numéro ni aucun nom reconnu. Collez une société par ligne.");
      freiner(ctx, "liste", 12);
      if (!noms.length) return ranger(ctx, sirens, consigne);
      const vus = noms.slice(0, 80),
        trouves = await liste.chercherNoms(b, vus);
      return pageConfirmer(ctx, {
        sirens,
        noms: trouves,
        reste: noms.length - vus.length,
        champs: ["vers", "motif", "ecartee"].map((k) => [k, texte(f, k, 20)]),
      });
    }),
    R("POST", "/liste/confirmer", "membre", (ctx, f) => {
      const consigne = liste.lireConsigne(f, ctx.u, ctx.aujourdhui);
      if (!consigne) throw new Refus(400, "");
      const choisis = [
        ...String(f.get("sirens") || "").split(" "),
        ...[...f.entries()].filter(([k]) => /^nom_\d+$/.test(k)).map(([, v]) => v),
      ];
      return ranger(ctx, [...new Set(choisis.filter(sirenValide))].slice(0, liste.LIGNES_MAX), consigne);
    }),

    R("GET", "/criteres", "visite", (ctx) => {
      const c = criteresDe(ctx.u.criteres),
        e = exemples(c);
      return pageCriteres(ctx, c, e.n, e.noms);
    }),
    R("GET", "/criteres/compte", "visite", (ctx) => {
      const c = lireCriteres(ctx.url.searchParams),
        e = exemples(c);
      return page(phraseCompte(e.n, e.noms, sansCritere(c)));
    }),
    R("POST", "/criteres", "visite", (ctx, f) => {
      if (ctx.u.visiteur) return noterVisite(ctx, avec("/criteres", "ok", "criteres"), { champs: f });
      b.faire("UPDATE espace SET criteres = ?, criteres_maj = ? WHERE id = ?", JSON.stringify(lireCriteres(f)), instant(), ctx.u.espace);
      return ok("/criteres", "criteres");
    }),
    R("POST", "/criteres/modele", "visite", (ctx, f) => {
      const m = MODELES.find((x) => x.cle === f.get("modele"));
      if (!m) throw new Refus(400, "");
      if (ctx.u.visiteur) return noterVisite(ctx, avec("/criteres", "ok", "criteres"), { modele: m.cle });
      b.faire("UPDATE espace SET criteres = ?, criteres_maj = ? WHERE id = ?", JSON.stringify(m.criteres), instant(), ctx.u.espace);
      return ok("/criteres", "criteres");
    }),

    R("GET", "/nuits", "visite", (ctx) => {
      const pour = new Map(choix.matin(b, ctx.u, ctx.aujourdhui).jours.map((j) => [j.date, j.pour]));
      return pageNuits(ctx, {
        jours: b.tous("SELECT * FROM jour ORDER BY date DESC LIMIT 40").map((j) => ({ ...j, pour: pour.get(j.date) || 0 })),
        nuits: b.tous("SELECT * FROM nuit ORDER BY id DESC LIMIT 20"),
        comptes: b.etat("comptes"),
        enCours: enCours(),
      });
    }),
    R("POST", "/nuits/lancer", "editeur", () => {
      if (enCours()) return ok("/nuits", "occupe");
      lancerNuit();
      return ok("/nuits", "lecture");
    }),
    R("GET", "/mot", "membre", (ctx) => {
      const e = b.un("SELECT * FROM espace WHERE id = ?", ctx.u.espace),
        garde = b.un("SELECT contenu FROM courrier WHERE espace = ? AND jour = ?", e.id, ctx.aujourdhui);
      return pageMot(ctx, {
        mot: garde ? JSON.parse(garde.contenu) : composer(b, e, ctx.aujourdhui),
        anciens: b.tous("SELECT * FROM courrier WHERE espace = ? AND jour < ? ORDER BY jour DESC LIMIT 15", e.id, ctx.aujourdhui),
        branche: envoiBranche(),
      });
    }),

    R("GET", "/equipe", "membre", (ctx) =>
      E.pageEquipe(ctx, {
        lien: prendreLien(ctx),
        membres: b.tous("SELECT id, nom, courriel, role, activite FROM utilisateur WHERE espace = ? ORDER BY id", ctx.u.espace),
        invitations: b.tous(
          "SELECT courriel, role, cree FROM invitation WHERE espace = ? AND utilisee IS NULL AND utilisateur IS NULL AND expire > ?",
          ctx.u.espace,
          instant(),
        ),
      }),
    ),
    R("POST", "/equipe/inviter", "chef", (ctx, f) =>
      inviter(ctx, ctx.u.espace, f, f.get("role") === "responsable" ? "responsable" : "membre", "/equipe"),
    ),
    R("POST", "/equipe/invitation-annuler", "chef", (ctx, f) => {
      b.faire(
        "DELETE FROM invitation WHERE espace = ? AND courriel = ? AND utilisee IS NULL AND utilisateur IS NULL",
        ctx.u.espace,
        texte(f, "courriel", 190),
      );
      return ok("/equipe", "membre");
    }),
    R("POST", "/equipe/retirer", "chef", (ctx, f) => {
      const id = Number(f.get("membre")) || 0;
      if (id === ctx.u.id) return non("/equipe", "dernier");
      b.faire("DELETE FROM utilisateur WHERE id = ? AND espace = ?", id, ctx.u.espace);
      return ok("/equipe", "membre");
    }),
    R("POST", "/equipe/nom", "membre", (ctx, f) => {
      const nom = texte(f, "nom", 80);
      if (!nom) return non("/equipe", "vide");
      b.faire("UPDATE utilisateur SET nom = ?, matin = ? WHERE id = ?", nom, f.get("matin") === "1" ? 1 : 0, ctx.u.id);
      return ok("/equipe", "nom");
    }),
    R("POST", "/equipe/mdp", "membre", async (ctx, f) => {
      freiner(ctx, `mdp${ctx.u.id}`, 8);
      const nouveau = String(f.get("nouveau") ?? "");
      if (acces.refusMdp(nouveau, ctx.u.courriel)) return non("/equipe", "faible");
      return (await acces.changerMdp(b, ctx.u.id, String(f.get("ancien") ?? ""), nouveau, ctx.cookie))
        ? ok("/equipe", "mdp")
        : non("/equipe", "mdp");
    }),
    R("GET", "/equipe/export", "membre", (ctx) =>
      telecharger(
        `veilleur-espace-${ctx.aujourdhui}.json`,
        "application/json; charset=utf-8",
        JSON.stringify(exporter(ctx.u.espace), null, 2),
      ),
    ),
    R("POST", "/equipe/supprimer", "chef", (ctx, f) => {
      if (ctx.u.editeur) throw new Refus(403, "L'espace de l'éditeur ne se supprime pas d'ici.");
      if (texte(f, "confirme", 80) !== ctx.u.espace_nom) return non("/equipe", "vide");
      actes.oublierEspace(b, ctx.u.espace);
      b.faire("DELETE FROM espace WHERE id = ?", ctx.u.espace);
      return vers("/").cookie(COOKIE, "", 0);
    }),

    R("GET", "/admin", "editeur", (ctx) =>
      E.pageClients(ctx, {
        lien: prendreLien(ctx),
        espaces: b.tous(
          `SELECT e.*, (SELECT count(*) FROM utilisateur WHERE espace = e.id) AS personnes, (SELECT max(activite) FROM utilisateur WHERE espace = e.id) AS activite, (SELECT count(*) FROM suivi WHERE espace = e.id AND statut <> 'ecartee') AS suivies, (SELECT count(*) FROM dossier WHERE espace = e.id) AS dossiers FROM espace e ORDER BY e.id`,
        ),
      }),
    ),
    R("POST", "/admin/espace", "editeur", (ctx, f) => {
      const nom = texte(f, "nom", 80),
        courriel = texte(f, "courriel", 190);
      if (!nom) return non("/admin", "vide");
      if (!acces.courrielValide(courriel) || b.un("SELECT 1 FROM utilisateur WHERE courriel = ?", courriel))
        return non("/admin", "courriel");
      montrerLien(ctx, acces.inviter(b, acces.creerEspace(b, nom, f.get("modele")), courriel, "responsable"), courriel);
      return ok("/admin", "espace");
    }),
    R("GET", "/admin/(\\d+)", "editeur", (ctx, _, id) => {
      const e = espaceDe(id);
      return E.pageClient(ctx, {
        espace: e,
        lien: prendreLien(ctx),
        resume: resumer(criteresDe(e.criteres)),
        membres: b.tous("SELECT id, nom, courriel, role FROM utilisateur WHERE espace = ? ORDER BY id", e.id),
        dossiers: b
          .tous(
            "SELECT d.siren, s.nom, d.contenu FROM dossier d JOIN societe s ON s.siren = d.siren WHERE d.espace = ? ORDER BY d.maj DESC",
            e.id,
          )
          .map((d) => ({ ...d, verdict: JSON.parse(d.contenu).verdict })),
      });
    }),
    R("POST", "/admin/(\\d+)/inviter", "editeur", (ctx, f, id) => inviter(ctx, espaceDe(id).id, f, "responsable", `/admin/${id}`)),
    R("POST", "/admin/(\\d+)/acces", "editeur", (ctx, f, id) => {
      const m = b.un("SELECT id, courriel FROM utilisateur WHERE id = ? AND espace = ?", Number(f.get("membre")) || 0, espaceDe(id).id);
      if (!m) throw new Refus(404, "");
      montrerLien(ctx, acces.inviter(b, Number(id), m.courriel, "membre", m.id), m.courriel);
      return vers(`/admin/${id}`);
    }),
    R("POST", "/admin/(\\d+)/suspendre", "editeur", (ctx, f, id) => {
      const e = espaceDe(id);
      if (e.id === ctx.u.espace) throw new Refus(403, "Votre propre espace ne peut pas être suspendu.");
      b.faire("UPDATE espace SET suspendu = ? WHERE id = ?", f.get("etat") === "1" ? 1 : 0, e.id);
      return ok(`/admin/${id}`, f.get("etat") === "1" ? "suspendu" : "rouvert");
    }),
    R("POST", "/admin/(\\d+)/dossier", "editeur", async (ctx, f, id) => {
      const s = texte(f, "siren", 20).replace(/\D/g, "");
      const r = sirenValide(s) ? await ajouter(s).catch(() => null) : null;
      if (!r || r.refus) return non(`/admin/${espaceDe(id).id}`, r?.refus || "inconnue");
      return vers(`/admin/${id}/dossier/${s}`);
    }),
    R("GET", `/admin/(\\d+)/dossier/${SI}`, "editeur", (ctx, _, id, siren) => {
      const e = espaceDe(id),
        d = b.un("SELECT * FROM dossier WHERE espace = ? AND siren = ?", e.id, siren);
      return E.pageDossier(ctx, {
        espace: e,
        societe: connue(siren),
        dossier: d && { ...d, contenu: JSON.parse(d.contenu) },
        autres: b
          .tous("SELECT e.nom FROM dossier d JOIN espace e ON e.id = d.espace WHERE d.siren = ? AND d.espace <> ?", siren, e.id)
          .map((x) => x.nom)
          .join(", "),
      });
    }),
    R("POST", `/admin/(\\d+)/dossier/${SI}`, "editeur", (ctx, f, id, siren) => {
      const e = espaceDe(id);
      connue(siren);
      if (f.get("effacer") === "1") {
        b.faire("DELETE FROM dossier WHERE espace = ? AND siren = ?", e.id, siren);
        return ok(`/admin/${id}`, "dossier");
      }
      const lignes = (cle) =>
          texte(f, cle, 6000)
            .split(/\r?\n/)
            .map((x) => x.trim())
            .filter(Boolean)
            .slice(0, 30),
        colonnes = (t) => t.split("|").map((x) => x.trim());
      const contenu = {
        verdict: texte(f, "verdict", 200),
        resume: texte(f, "resume", 1200),
        detient: lignes("detient")
          .map(colonnes)
          .map(([qui, depuis = "", part = ""]) => ({ qui, depuis, part })),
        detient_note: texte(f, "detient_note", 400),
        sources: lignes("sources")
          .map(colonnes)
          .map(([titre, url = ""]) => ({ titre, url: /^https:\/\/\S+$/.test(url) ? url : "" })),
      };
      for (const [cle] of E.LISTES) contenu[cle] = lignes(cle);
      if (!contenu.verdict) return non(`/admin/${id}/dossier/${siren}`, "vide");
      b.faire(
        "INSERT INTO dossier (espace, siren, contenu, ecrit, maj) VALUES (?,?,?,?,?) ON CONFLICT (espace, siren) DO UPDATE SET contenu = excluded.contenu, ecrit = excluded.ecrit, maj = excluded.maj",
        e.id,
        siren,
        JSON.stringify(contenu),
        ctx.aujourdhui,
        instant(),
      );
      return ok(`/admin/${id}/dossier/${siren}`, "dossier");
    }),
  ];

  const acteDe = (ctx, siren, id) => {
    const a = actes.lireActe(b, ctx.u.espace, siren, Number(id));
    if (!a) throw new Refus(404, "");
    return a;
  };
  const montrerActe = (ctx, a, mal = []) => {
    const f = choix.fiche(b, ctx.u.espace, a.siren, ctx.aujourdhui);
    return pageActe(ctx, f, a, {
      calculs: actes.controler(a, f),
      mal,
      ia: {
        branchee: lecteur.lectureBranchee(ctx.u),
        empeche: lecteur.empechement(a),
        reste: lecteur.resteLectures(b, ctx.u.espace),
        cout: lecteur.coutEstime(a.pages || 0),
      },
    });
  };
  const pourCompte = (ctx, p) => {
    const suite = interne(p.get("suite"), ""),
      suivre = aSuivre(p.get("suivre"));
    return {
      propres: !!ctx.visite?.propres,
      suite,
      suivre,
      nomSuivi: b.valeur("SELECT nom FROM societe WHERE siren = ?", suivre) || "",
      continuer: continuer(suite),
    };
  };
  const semainesDe = (ctx) =>
    [2, 4].includes(Number(ctx.url.searchParams.get("semaines"))) ? Number(ctx.url.searchParams.get("semaines")) : 1;
  const modeleDe = (f) => (MODELES.some((m) => m.cle === f.get("modele")) ? f.get("modele") : MODELES[0].cle);
  // La première personne d'un nouvel espace dit quel est son métier ; les suivantes rejoignent des critères déjà réglés.
  const modeleAChoisir = (i) => {
    if (i.utilisateur || i.role !== "responsable" || b.un("SELECT 1 FROM utilisateur WHERE espace = ?", i.espace)) return null;
    const c = b.valeur("SELECT criteres FROM espace WHERE id = ?", i.espace);
    return MODELES.find((m) => JSON.stringify(m.criteres) === c)?.cle || MODELES[0].cle;
  };
  const ranger = (ctx, sirens, consigne) => {
    const r = liste.ranger(b, ctx.u.espace, sirens, consigne);
    if (r.attente) lancerListe();
    return vers(`/liste?rangees=${r.rangees}&deja=${r.deja}&attente=${r.attente}`);
  };
  const espaceDe = (id) => {
    const e = b.un("SELECT * FROM espace WHERE id = ?", Number(id));
    if (!e) throw new Refus(404, "");
    return e;
  };
  const chiffres = () => {
    const j = b.un("SELECT date, lues FROM jour ORDER BY date DESC LIMIT 1");
    return {
      societes: b.valeur("SELECT count(*) FROM societe"),
      jour: j?.date,
      lues: j?.lues,
      comptes: b.etat("comptes"),
      univers: b.etat("univers"),
      avecComptes: b.valeur("SELECT count(DISTINCT siren) FROM exercice"),
      sources: choix.sourcesDe(b),
    };
  };
  function inviter(ctx, espace, f, role, lieu) {
    const courriel = texte(f, "courriel", 190);
    if (!acces.courrielValide(courriel) || b.un("SELECT 1 FROM utilisateur WHERE courriel = ?", courriel)) return non(lieu, "courriel");
    freiner(ctx, "invitation", 30);
    montrerLien(ctx, acces.inviter(b, espace, courriel, role), courriel);
    return vers(lieu);
  }
  async function premier(v, mdp) {
    const espace = acces.creerEspace(b, v.espace, v.modele);
    const id = await acces.creerUtilisateur(b, { espace, nom: v.nom, courriel: v.courriel, mdp, role: "responsable", editeur: 1 });
    if (v.criteres) b.faire("UPDATE espace SET criteres = ? WHERE id = ?", v.criteres, espace);
    if (v.theme) b.faire("UPDATE utilisateur SET theme = ? WHERE id = ?", v.theme, id);
    semerEspace(b, espace);
    return id;
  }
  function exporter(espace) {
    const de = (t) => b.tous(`SELECT * FROM ${t} WHERE espace = ?`, espace).map(({ espace: _, ...x }) => x);
    const e = b.un("SELECT nom, cree, criteres FROM espace WHERE id = ?", espace);
    return {
      espace: { ...e, criteres: criteresDe(e.criteres) },
      equipe: b.tous("SELECT nom, courriel, role, cree FROM utilisateur WHERE espace = ?", espace),
      suivis: de("suivi").map(({ repere, ...x }) => x),
      etapes: de("etape").map(({ avant, ...x }) => x),
      notes: de("note"),
      verifications: de("controle"),
      liens: de("lien"),
      dossiers: de("dossier").map((d) => ({ ...d, contenu: JSON.parse(d.contenu) })),
      actes: de("acte").map(({ empreinte, lance, cout, lu, contenu, ...x }) => ({ ...x, contenu: JSON.parse(contenu) })),
    };
  }
  // La lecture tourne dans son propre programme : le site reste rapide pendant ce temps.
  function lancer(...arguments_) {
    if (programme) return programme(...arguments_); // les essais n'ouvrent aucun programme
    const p = spawn(process.execPath, [path.join(config.RACINE, "veilleur.mjs"), ...arguments_], {
      stdio: "ignore",
      windowsHide: true,
      detached: true,
      env: { ...process.env, VEILLEUR_DONNEES: path.dirname(b.chemin) },
    });
    p.on("error", (e) => dire(`Lecture impossible à lancer : ${e.message}`));
    p.unref(); // une lecture commencée se termine, même si on ferme le serveur
    return p;
  }
  const lancerNuit = (options = []) => {
    b.noter("lancee", instant());
    b.faire("UPDATE nuit SET etat = 'interrompue' WHERE etat = 'en cours'");
    lancer("nuit", ...options);
  };
  // le programme de nuit met une seconde ou deux à démarrer : d'ici là, la page dit déjà que la lecture est en cours
  const enCours = () => {
    const l = b.etat("lancee");
    return b.enLecture() || (!!l && Date.now() - Date.parse(l) < 25e3 && !b.valeur("SELECT 1 FROM nuit WHERE debut >= ?", l));
  };
  // un seul programme de chaque sorte à la fois ; demandé pendant qu'il tourne, il repart après
  const programmes = new Map();
  function lancerUn(nom) {
    if (programmes.has(nom)) return void programmes.set(nom, true);
    programmes.set(nom, false);
    const fini = () => {
      const encore = programmes.get(nom);
      programmes.delete(nom);
      if (encore) lancerUn(nom);
    };
    lancer(nom).once("exit", fini).once("error", fini);
  }
  const lancerListe = () => lancerUn("liste");
  // Une société ajoutée s'ouvre tout de suite avec ses annonces et ses comptes ; bilans, marchés et maison mère arrivent dans la minute.
  async function ajouter(siren) {
    const r = await ajouterSociete(b, siren);
    if (r?.nouvelle) lancerUn("completer");
    return r;
  }
  // Hébergement : la lecture part du serveur lui-même à l'heure dite.
  let horloge;
  if (planifier && /^\d\d:\d\d$/.test(config.HEURE_NUIT))
    horloge = setInterval(() => {
      const d = new Date(),
        h = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      // une lecture lancée à la main tourne encore : celle de la nuit attend qu'elle finisse
      if (h >= config.HEURE_NUIT && b.etat("nuit_lancee") !== jourLocal(d) && !enCours()) {
        b.noter("nuit_lancee", jourLocal(d));
        lancerNuit(["--planifiee"]);
      }
    }, 30_000);
  // Une lecture que le dernier arrêt a coupée repart à zéro, et les PDF oubliés s'effacent.
  lecteur.reprendreActes(b);
  actes.oublierVieux(b, jourLocal());
  dire(`Veilleur est ouvert : ${adresse}`);
  return {
    adresse,
    port: reel,
    b,
    fermer: () => {
      clearInterval(horloge);
      return Promise.all(
        serveurs.map((s) => {
          s.closeAllConnections();
          return new Promise((r) => s.close(r));
        }),
      );
    },
  };
}
