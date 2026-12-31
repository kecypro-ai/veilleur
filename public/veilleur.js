// Le confort en plus : les gestes sur place, les mouvements, les raccourcis. Tout marche aussi sans ce fichier.
"use strict";
const $ = (q, r = document) => r.querySelector(q),
  $$ = (q, r = document) => [...r.querySelectorAll(q)];
const VIF = "cubic-bezier(.23, 1, .32, 1)",
  pause = (ms) => new Promise((r) => setTimeout(r, ms));
// Une page lue ainsi rend vivant ce que <noscript> gardait : un « recharge-toi dans 8 secondes » effacerait ce qu'on est en train de taper.
const lire = (t) => {
  const d = new DOMParser().parseFromString(t, "text/html");
  for (const x of d.querySelectorAll("noscript")) x.remove();
  return d;
};
const calme = matchMedia("(prefers-reduced-motion: reduce)"),
  telephone = matchMedia("(max-width: 47.99rem)");
let clavier = false; // un geste fait au clavier se répète : il doit être instantané
const auClavier = (oui) => {
  if (clavier !== oui) {
    clavier = oui;
    document.documentElement.classList.toggle("au-clavier", oui);
  }
};
addEventListener(
  "keydown",
  (e) => {
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key !== "Shift") auClavier(true);
  },
  true,
);
addEventListener("pointerdown", () => auClavier(false), true);
const anime = () => !calme.matches && !clavier && !document.hidden;

const dire = document.createElement("p"); // annonce les changements aux lecteurs d'écran
dire.className = "sr";
dire.setAttribute("role", "status");
const bulle = document.createElement("div");
bulle.className = "bulle";
bulle.setAttribute("aria-hidden", "true");
document.body.append(dire, bulle);

/* ---------- D'une page à l'autre ---------- */
const sirenDe = (u) => /^\/societe\/(\d{9})(\/appel)?$/.exec(new URL(u, location.href).pathname)?.[1];
const visible = (e) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.bottom > 60 && r.top < innerHeight;
};
// Le nom de la société et sa fenêtre sont les mêmes objets dans une liste et sur sa fiche : ils se déplacent, ils ne réapparaissent pas.
function nommer(siren) {
  const x = $$(`[data-societe="${siren}"]`).find(visible);
  if (!x) return [];
  return [
    [$("h1, h3, h4, th a", x), "nom-societe"],
    [$(".fenetre", x), "lampe-societe"],
  ]
    .filter(([e]) => e && visible(e))
    .map(([e, nom]) => {
      e.style.viewTransitionName = nom;
      return e;
    });
}
addEventListener("pageswap", (e) => {
  if (!e.viewTransition) return;
  for (const p of ["ready", "finished", "updateCallbackDone"]) e.viewTransition[p]?.catch(() => {}); // une transition sautée n'est pas une erreur
  const la = e.activation?.entry?.url;
  // un filtre, une page suivante, un tri : la même page change, il n'y a rien à raconter
  if (!la || clavier || new URL(la).pathname === location.pathname) return e.viewTransition.skipTransition();
  const siren = sirenDe(la) || sirenDe(location.href);
  if (siren) nommer(siren);
});
let passage; // la transition en cours, s'il y en a une
addEventListener("pagereveal", (e) => {
  const t = e.viewTransition;
  if (!t) return;
  passage = t.finished.catch(() => {});
  document.documentElement.classList.add("arrive");
  const de = globalThis.navigation?.activation?.from?.url,
    siren = sirenDe(location.href) || (de && sirenDe(de)),
    poses = siren ? nommer(siren) : [];
  const couper = () => t.skipTransition(),
    gestes = ["pointerdown", "keydown", "wheel", "touchstart"];
  for (const g of gestes) addEventListener(g, couper, { once: true, passive: true, capture: true });
  passage.then(() => {
    for (const g of gestes) removeEventListener(g, couper, { capture: true });
    for (const x of poses) x.style.viewTransitionName = "";
    document.documentElement.classList.remove("arrive");
  });
});
// Une page lente à venir : la fenêtre du nom respire, pour dire que le clic a été entendu.
let attente;
const attendre = () => {
  clearTimeout(attente);
  attente = setTimeout(() => document.documentElement.classList.add("attend"), 220);
};
const arrivee = () => {
  clearTimeout(attente);
  document.documentElement.classList.remove("attend");
};
addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href]");
  if (
    a &&
    !a.target &&
    a.origin === location.origin &&
    !a.hash &&
    !/\.csv|\/export/.test(a.href) &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.shiftKey
  )
    setTimeout(() => {
      if (!e.defaultPrevented) attendre();
    });
}); // un lien qui ouvre un panneau n'amène aucune page
// Retour en arrière : le navigateur rend la page telle qu'on l'a quittée. On vérifie, et seul ce qui a changé depuis bouge.
addEventListener("pageshow", async (e) => {
  arrivee();
  if (!e.persisted) return;
  for (const x of $$("[aria-busy]")) x.removeAttribute("aria-busy");
  for (const x of $$(".attente")) x.remove();
  await pause(80);
  await passage;
  if ($("[data-societe], main[data-vivante]")) rafraichir({ zones: [$("#contenu")], revenue: true });
});

// Une fois par jour, à la première ouverture : les fenêtres de la nuit s'allument l'une après l'autre.
const frise = $(".frise[data-nuit]");
if (frise && !calme.matches)
  try {
    if (localStorage.getItem("nuit-vue") !== frise.dataset.nuit && !performance.getEntriesByType("paint").length) {
      const allumees = $$(".veilleuse.allumee", frise);
      allumees.forEach((x, i) => x.style.setProperty("--quand", `${Math.round(160 + i * Math.min(60, 480 / allumees.length))}ms`));
      frise.classList.add("premiere");
    }
    localStorage.setItem("nuit-vue", frise.dataset.nuit);
  } catch {
    /* navigation privée : elles sont simplement déjà allumées */
  }

/* ---------- Ce qui suit un changement glisse à sa place, au lieu de sauter ---------- */
function glisser(el, changer) {
  if (!anime()) return changer();
  const avant = el.offsetHeight,
    suivants = [];
  for (let n = el; n && n.id !== "contenu"; n = n.parentElement)
    for (let s = n.nextElementSibling; s; s = s.nextElementSibling) suivants.push(s);
  changer();
  const ecart = avant - el.offsetHeight;
  if (ecart)
    for (const s of suivants)
      if (s.getBoundingClientRect().top < innerHeight + Math.abs(ecart))
        s.animate([{ transform: `translateY(${ecart}px)` }, { transform: "none" }], { duration: 280, easing: VIF });
}
// L'ancien contenu s'efface par-dessus le nouveau.
function fondre(el) {
  if (!anime()) return;
  const f = el.cloneNode(true);
  f.classList.add("fantome");
  f.inert = true;
  f.setAttribute("aria-hidden", "true");
  f.removeAttribute("data-societe");
  for (const x of $$("[id]", f)) x.removeAttribute("id");
  f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards", easing: "ease-out" });
  setTimeout(() => f.remove(), 150);
  return f;
}

/* ---------- Un avis en bas de page : ce qui vient de se passer, et de quoi revenir en arrière ---------- */
let avis, minuteurAvis;
function fermerAvis() {
  clearTimeout(minuteurAvis);
  const a = avis;
  avis = null;
  if (a) {
    a.classList.add("part");
    setTimeout(() => a.remove(), 180);
  }
}
function avertir(texte, { bouton, faire, grave = false } = {}) {
  fermerAvis();
  const a = document.createElement("div"),
    p = document.createElement("p");
  a.className = `avis${grave ? " avis-non" : ""}`;
  a.setAttribute("role", grave ? "alert" : "status");
  p.textContent = texte;
  a.append(p);
  if (bouton) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "bouton petit";
    b.textContent = bouton;
    b.addEventListener("click", () => {
      fermerAvis();
      faire();
    });
    a.append(b);
  }
  document.body.append(a);
  avis = a;
  const partir = () => {
    clearTimeout(minuteurAvis);
    if (!grave)
      minuteurAvis = setTimeout(() => {
        if (avis === a && !a.matches(":hover, :focus-within")) fermerAvis();
        else if (avis === a) partir();
      }, 9000);
  };
  partir();
}

/* ---------- Formulaires ---------- */
function occuper(form, bouton, oui) {
  const x = form.closest(".actions") || form;
  if (oui) x.setAttribute("aria-busy", "true");
  else x.removeAttribute("aria-busy");
  if (!bouton) return;
  if (oui) bouton.setAttribute("aria-busy", "true");
  else bouton.removeAttribute("aria-busy");
}
const occupe = (x) => x?.getAttribute("aria-busy") === "true";
// Envoie, et rend la réponse. En cas de refus, dit pourquoi avec les mots du serveur.
async function envoyer(form, bouton) {
  const donnees = new URLSearchParams(new FormData(form));
  if (bouton?.name) donnees.set(bouton.name, bouton.value);
  const r = await fetch(form.getAttribute("action"), {
    method: "POST",
    body: donnees,
    headers: { "X-Direct": "1" },
    redirect: "error",
  }).catch(() => null);
  if (!r) throw new Error("Veilleur ne répond pas. Rechargez la page pour voir ce qui est enregistré.");
  const doc = lire(await r.text());
  if (!r.ok) throw new Error($(".creux p, .entree > p", doc)?.textContent || "Ce geste n'a pas été enregistré.");
  return doc;
}
const rater = (e) => avertir(e.message, { bouton: "Recharger", faire: () => location.reload(), grave: true });

// Suivre, avancer, écarter, prévoir, annuler : la page se met à jour là où l'on a cliqué.
async function geste(form, bouton, bloc = form.closest(".actions")) {
  if (occupe(bloc) || occupe(form)) return;
  const fenetre = bouton && $(".fenetre", bouton),
    hote = bloc?.closest("[data-societe]"),
    siren = hote?.dataset.societe,
    nom = $(".actions", hote || document)?.dataset.nom || "";
  occuper(form, bouton, true);
  if (bloc) bloc.setAttribute("aria-busy", "true");
  if (fenetre) fenetre.classList.add("allumee", "prise"); // la réponse est immédiate, le serveur suit
  try {
    const [doc] = await Promise.all([envoyer(form, bouton), pause(fenetre && anime() ? 200 : 0)]),
      neuf = $(".actions", doc);
    if (!neuf) throw new Error("Ce geste n'a pas été enregistré.");
    await fermerPanneau();
    if ($("main[data-vivante]")) await rafraichir({ siren, nom, etat: neuf.dataset.etat, dit: $(".actions-dit", neuf)?.textContent });
    else {
      poser(hote, $(".actions", hote), document.adoptNode(neuf), bouton);
      if ($("[data-vivante]")) rafraichir({});
    }
    dire.textContent = $(".actions-dit", neuf)?.textContent || `${nom} : ${$("select option:checked", neuf)?.textContent || "enregistré"}.`;
  } catch (e) {
    fenetre?.classList.remove("allumee", "prise");
    occuper(form, bouton, false);
    bloc?.removeAttribute("aria-busy");
    for (const s of $$("select[data-envoi]", form)) s.value = $("option[selected]", s)?.value ?? s.value; // rien n'a été enregistré : l'étape affichée redevient la vraie
    rater(e);
  }
}
// Remplace les boutons d'une société. « Suivre » s'allonge et devient le choix de l'étape ; une ligne écartée se replie.
function poser(hote, ancien, neuf, bouton) {
  const ligne = ancien.closest(".ligne"),
    ecartee = neuf.dataset.etat === "ecartee",
    de = bouton?.closest(".actions") && bouton.getBoundingClientRect(),
    places = new Map($$(".bouton", ancien).map((x) => [x.dataset.panneau, x.getBoundingClientRect()]));
  const focus = ancien.contains(document.activeElement) || !document.activeElement || document.activeElement === document.body;
  const change = () => {
    ancien.replaceWith(neuf);
    ligne?.classList.toggle("repliee", ecartee);
  };
  if (ligne && ecartee !== ligne.classList.contains("repliee")) {
    const f = fondre(ligne);
    glisser(ligne, () => {
      change();
      if (f) ligne.append(f);
    });
  } else glisser(neuf.closest(".ligne") || hote, change);
  const choix = $(".choix-etape", neuf);
  if (choix && anime()) {
    const la = choix.getBoundingClientRect();
    if (de && de.width < la.width)
      choix.animate([{ clipPath: `inset(0 ${la.width - de.width}px 0 0 round 8px)` }, { clipPath: "inset(0 0 0 0 round 8px)" }], {
        duration: 240,
        easing: VIF,
      });
    else $(".fenetre", choix).classList.add("prise"); // l'étape a changé : la fenêtre le confirme
    for (const x of $$(".bouton[data-panneau]", neuf)) {
      const p = places.get(x.dataset.panneau),
        r = x.getBoundingClientRect();
      if (p && !ligne?.classList.contains("repliee"))
        x.animate([{ transform: `translate(${p.left - r.left}px, ${p.top - r.top}px)` }, { transform: "none" }], {
          duration: 240,
          easing: VIF,
        });
    }
  }
  // au clavier on arrive sur le premier choix ; à la souris, la place est gardée sans dessiner d'anneau
  if (focus) {
    if (!clavier) neuf.tabIndex = -1;
    (clavier ? $("select, button:not([hidden]), a", neuf) : neuf)?.focus({ preventScroll: true });
  }
}

/* ---------- La page qui se tient à jour : l'ordre du jour, et « Chez vous » sur une fiche ---------- */
let tour = 0;
const signature = (x) =>
  $$("[data-societe], [data-encours]", x)
    .map(
      (e) =>
        `${e.dataset.societe} ${e.textContent.replace(/\s+/g, " ")} ${$("select option[selected]", e)?.value} ${$("[data-etat]", e)?.dataset.etat}`,
    )
    .join();
// silence : personne n'a cliqué, la page se tient seulement à jour. Une coupure d'une seconde ne la recharge pas ; une session finie, si.
async function rafraichir({ siren, nom, etat, dit, zones = $$("[data-vivante]"), revenue = false, silence = revenue } = {}) {
  const moi = ++tour,
    r = await fetch(location.href, { redirect: "manual" }).catch(() => null);
  if (moi !== tour) return;
  if (!r?.ok) return silence && r?.type !== "opaqueredirect" ? undefined : location.reload();
  const doc = lire(await r.text());
  for (const vieux of zones) {
    const neuf = doc.getElementById(vieux.id),
      ecrits = $$("textarea", vieux).map((t) => t.value);
    if (!neuf || (revenue && signature(vieux) === signature(neuf)) || (silence && vieux.innerHTML === neuf.innerHTML)) continue;
    const cle = (x) => (x.dataset.societe ? `s${x.dataset.societe}` : x.id || x.textContent.replace(/\d+/g, "").trim()),
      suivies = "[data-societe], .bloc-tete > h2, .etape-groupe > h3, .decisions li";
    const places = anime() ? new Map($$(suivies, vieux).map((x) => [cle(x), x.getBoundingClientRect()])) : null,
      haut = scrollY,
      sort = places && siren && $(`[data-societe="${siren}"]`, vieux),
      depart = sort?.getBoundingClientRect(),
      fantome = sort && fondre(sort);
    vieux.replaceChildren(...[...neuf.childNodes].filter((n) => !n.matches?.(".annonce-ok")));
    $$("textarea", vieux).forEach((t, i) => {
      if (ecrits[i]) t.value = ecrits[i];
    });
    preparer(vieux);
    scrollTo({ top: haut, behavior: "instant" });
    if (places)
      for (const x of $$(suivies, vieux)) {
        const a = places.get(cle(x)),
          b = x.getBoundingClientRect();
        if (b.top > innerHeight + 200 || b.bottom < -200) continue;
        if (!a) x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 60, fill: "backwards", easing: "ease-out" });
        else if (Math.abs(a.top - b.top) > 1)
          x.animate(
            Math.abs(a.top - b.top) < innerHeight
              ? [{ transform: `translateY(${a.top - b.top}px)` }, { transform: "none" }]
              : [{ opacity: 0 }, { opacity: 1 }],
            { duration: 320, easing: VIF },
          );
      }
    if (fantome) {
      fantome.style.cssText = `position: fixed; inset: auto; top: ${depart.top}px; left: ${depart.left}px; width: ${depart.width}px`;
      document.body.append(fantome);
    }
    if (siren && clavier)
      ($(`[data-societe="${siren}"] :is(select, .bouton)`, vieux) || $(".rang :is(select, .bouton)", vieux))?.focus({
        preventScroll: true,
      });
  }
  if (siren && etat === "ecartee") avertir(`${nom}. ${dit}`, { bouton: "Annuler", faire: () => annuler(siren) });
  else if (siren && etat === "libre") avertir(`${nom} n'est plus suivie.`, { bouton: "Annuler", faire: () => annuler(siren) });
}
async function annuler(siren) {
  const jeton = $('input[name="jeton"]')?.value,
    form = document.createElement("form");
  form.setAttribute("action", `/societe/${siren}/suivre`);
  for (const [k, v] of [
    ["jeton", jeton],
    ["annuler", "1"],
    ["retour", location.pathname],
  ]) {
    const i = document.createElement("input");
    i.name = k;
    i.value = v;
    form.append(i);
  }
  try {
    await envoyer(form);
    await rafraichir({ siren });
    dire.textContent = "C'est annulé.";
  } catch (e) {
    rater(e);
  }
}

/* ---------- Le panneau qui sort d'un bouton ---------- */
let panneau = null;
const sait = "popover" in HTMLElement.prototype; // sinon, le lien ouvre simplement la page « Écarter » ou « Prévoir »
async function fermerPanneau() {
  const p = panneau;
  if (!p) return;
  panneau = null;
  if (p.matches(":popover-open")) p.hidePopover();
  await pause(anime() ? 60 : 0);
}
function ouvrirPanneau(lien) {
  const quoi = lien.dataset.panneau,
    modele = $(`#m-${quoi}`),
    hote = lien.closest("[data-societe]"),
    siren = hote?.dataset.societe;
  if (!sait || !modele || !siren) return false;
  const nom = $(".actions", hote)?.dataset.nom || $("h1, h3, h4", hote).textContent,
    p = document.createElement("div"),
    titre = document.createElement("h2"),
    croix = document.createElement("button");
  p.className = `panneau${quoi === "prevoir" ? " court" : ""}`;
  p.popover = "auto";
  p.tabIndex = -1;
  p.setAttribute("role", "dialog");
  p.setAttribute("aria-labelledby", "titre-panneau");
  titre.id = "titre-panneau";
  titre.textContent = quoi === "ecarter" ? `Écarter ${nom}` : nom;
  croix.type = "button";
  croix.className = "panneau-fermer";
  croix.setAttribute("aria-label", "Fermer");
  croix.innerHTML = '<svg class="icone" viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8m0-8-8 8"/></svg>';
  croix.addEventListener("click", () => p.hidePopover());
  p.append(titre, croix, modele.content.cloneNode(true));
  const form = $("form", p);
  form.setAttribute("action", `/societe/${siren}/${quoi === "ecarter" ? "suivre" : "prevoir"}`);
  for (const [k, v] of Object.entries(JSON.parse(lien.dataset.valeurs || "{}"))) if (form.elements[k]) form.elements[k].value = v;
  document.body.append(p);
  panneau = p;
  p.actions = $(".actions", hote);
  lien.setAttribute("aria-expanded", "true");
  // tant qu'il est ouvert, il garde le clavier : après le dernier choix, on revient au premier
  p.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const l = $$("button, input:not([type=hidden]), select, textarea, summary", p).filter((x) => !x.disabled && x.checkVisibility()),
      ici = l.indexOf(document.activeElement);
    if (e.shiftKey ? ici <= 0 : ici === l.length - 1) {
      e.preventDefault();
      l.at(e.shiftKey ? -1 : 0).focus();
    }
  });
  p.addEventListener("toggle", (e) => {
    if (e.newState === "closed") {
      lien.setAttribute("aria-expanded", "false");
      if (panneau === p) panneau = null;
      setTimeout(() => p.remove(), 260);
    }
  });
  preparer(p);
  p.showPopover({ source: lien });
  if (!telephone.matches) {
    // sous le bouton, ou au-dessus s'il manque de place, et il grandit depuis lui
    const b = lien.getBoundingClientRect(),
      l = p.offsetWidth,
      haut = p.offsetHeight,
      marge = 12,
      droite = Math.min(document.documentElement.clientWidth - marge, hote.getBoundingClientRect().right),
      gauche = Math.max(marge, Math.min(b.left, droite - l)),
      dessous = innerHeight - b.bottom - marge >= haut + 8 || innerHeight - b.bottom >= b.top;
    const y = dessous ? Math.min(b.bottom + 8, Math.max(marge, innerHeight - haut - marge)) : Math.max(marge, b.top - haut - 8);
    p.style.left = `${gauche + scrollX}px`;
    p.style.top = `${y + scrollY}px`;
    p.style.transformOrigin = `${b.left + b.width / 2 - gauche}px ${dessous ? b.bottom - y : haut + 8}px`;
  }
  // au doigt, on ne prend pas la main sur le clavier du téléphone
  (matchMedia("(pointer: coarse)").matches
    ? p
    : $(quoi === "ecarter" ? (clavier ? ".motifs button" : "h2") : "input:not([type=hidden])", p) || p
  ).focus({ preventScroll: true });
  if (document.activeElement === document.body || !p.contains(document.activeElement)) p.focus({ preventScroll: true });
  return true;
}
addEventListener("click", (e) => {
  const lien = e.target.closest?.("[data-panneau]");
  if (lien && !e.ctrlKey && !e.metaKey && !e.shiftKey && ouvrirPanneau(lien)) e.preventDefault();
  const jour = e.target.closest?.("[data-date]");
  if (jour) {
    const champ = $('input[type="date"]', jour.closest(".champ"));
    champ.value = jour.dataset.date;
    champ.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (e.target.closest?.("[data-imprimer]")) print();
});

/* ---------- Envois ---------- */
addEventListener("change", (e) => {
  if (!e.target.matches("[data-envoi]")) return;
  const f = e.target.form;
  if (f.matches("[data-filtres]")) {
    $(".liste")?.setAttribute("aria-busy", "true");
    attendre();
  }
  f.requestSubmit();
});
// Des adresses courtes : un filtre vide n'est pas envoyé.
addEventListener("formdata", (e) => {
  if (e.target.matches("[data-filtres]")) for (const [cle, v] of [...e.formData]) if (v === "") e.formData.delete(cle);
});
addEventListener("submit", (e) => {
  const form = e.target,
    bouton = e.submitter;
  if (form.dataset.confirmer && !form.dataset.sur) {
    // deux pressions pour ce qui ne se rattrape pas
    e.preventDefault();
    const b = bouton || $("button", form),
      avant = b.textContent;
    form.dataset.sur = "1";
    b.textContent = "Confirmer";
    b.classList.add("sur");
    dire.textContent = `${form.dataset.confirmer} Appuyez encore pour confirmer.`;
    setTimeout(() => {
      delete form.dataset.sur;
      b.textContent = avant;
      b.classList.remove("sur");
    }, 5000);
    return;
  }
  if (form.matches("[data-direct]")) {
    const p = form.closest(".panneau");
    if (p ? p.actions : form.closest(".actions")) {
      e.preventDefault();
      geste(form, bouton, p ? p.actions : undefined);
      return;
    }
  }
  if (occupe(form)) return e.preventDefault(); // un double clic n'envoie pas deux fois
  attendre();
  if (form.method !== "post") return;
  setTimeout(() => {
    occuper(form, bouton, true);
    if (!form.dataset.attente) return;
    const p = document.createElement("p");
    p.className = "attente";
    p.setAttribute("role", "status");
    p.textContent = `${form.dataset.attente}…`;
    form.append(p);
  });
});

/* ---------- Critères : le compte bouge en direct ---------- */
const criteres = $("[data-criteres]");
if (criteres) {
  let minuteur,
    n = 0;
  const compter = async () => {
    const moi = ++n,
      p = new URLSearchParams(new FormData(criteres));
    p.delete("jeton");
    try {
      const r = await fetch(`/criteres/compte?${p}`, { redirect: "error" });
      if (r.ok && moi === n) $("#compte").innerHTML = await r.text();
    } catch {
      /* le bouton Enregistrer reste là */
    }
  };
  criteres.addEventListener("input", () => {
    clearTimeout(minuteur);
    minuteur = setTimeout(compter, 160);
  });
}

/* ---------- Une liste en cours de lecture, une nuit en cours : la page avance toute seule ---------- */
const avance = $("[data-avance]");
if (avance)
  (async () => {
    const barre = $("progress", avance),
      dit = $(".avance-dire strong", avance),
      derniere = $(".avance-dire span", avance);
    for (let ratees = 0; ratees < 5;) {
      await pause(document.hidden ? 5000 : 1200);
      const x = await fetch(avance.dataset.avance, { redirect: "error" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (!x) {
        ratees++;
        continue;
      }
      const faites = x.total - x.attente;
      barre.max = x.total;
      barre.value = faites;
      dit.textContent = `${faites} société${faites > 1 ? "s lues" : " lue"} sur ${x.total}`;
      derniere.textContent = x.derniere || "";
      if (!x.attente) {
        await pause(500);
        return location.replace("/liste");
      }
    }
  })();
const encours = $("[data-encours]");
if (encours)
  (async () => {
    for (let i = 0; i < 400 && $("[data-encours]"); i++) {
      await pause(document.hidden ? 15_000 : 4000);
      await rafraichir({ silence: true });
    }
  })();

/* ---------- Sur un téléphone, la première colonne des comptes reste en place ---------- */
// Une colonne à moitié cachée dessous se lirait sans son signe « moins ». Elle disparaît tant qu'on ne la voit pas entière.
function taire(boite) {
  const t = $("table.comptes", boite),
    tete = t && $("thead th", t);
  if (!tete) return;
  const fixe = getComputedStyle(tete).position === "sticky",
    bord = tete.getBoundingClientRect().right,
    zone = document.createRange(),
    sous = [];
  if (fixe)
    for (const l of t.rows)
      [...l.cells].slice(1).forEach((c, i) => {
        if (sous[i]) return;
        zone.selectNodeContents(c);
        const b = zone.getBoundingClientRect();
        sous[i] = b.width > 0 && b.left < bord - 1;
      });
  for (const l of t.rows) [...l.cells].slice(1).forEach((c, i) => c.classList.toggle("dessous", !!sous[i]));
}
const taireTout = (racine = document) => {
  for (const x of $$(".defile", racine)) taire(x);
};
let aTaire = 0;
addEventListener(
  "scroll",
  (e) => {
    const x = e.target;
    if (x.matches?.(".defile") && !aTaire)
      aTaire = requestAnimationFrame(() => {
        aTaire = 0;
        taire(x);
      });
  },
  { passive: true, capture: true },
);
addEventListener("resize", () => taireTout());
document.fonts?.ready.then(() => taireTout());

/* ---------- Bulles ---------- */
function preparer(racine) {
  taireTout(racine);
  for (const t of $$(".point > title", racine)) t.remove(); // sinon le navigateur ajoute la sienne
  for (const a of $$("a[data-panneau]", racine))
    if (sait) {
      a.setAttribute("role", "button");
      a.setAttribute("aria-haspopup", "dialog");
      a.setAttribute("aria-expanded", "false");
    }
}
preparer(document);
function montrer(cible) {
  const [titre, texte] = cible.dataset.bulle.split("|"),
    fort = document.createElement("strong"),
    suite = document.createElement("span");
  fort.textContent = titre;
  suite.textContent = texte;
  bulle.replaceChildren(fort, suite);
  bulle.classList.toggle("claire", !!cible.closest(".nuit"));
  const c = cible.getBoundingClientRect(),
    b = bulle.getBoundingClientRect(),
    marge = 8;
  const x = Math.min(Math.max(marge, c.left + c.width / 2 - b.width / 2), document.documentElement.clientWidth - b.width - marge),
    dessus = c.top - b.height - marge;
  bulle.style.left = `${x}px`;
  bulle.style.top = `${dessus > marge ? dessus : c.bottom + marge}px`;
  bulle.classList.add("vue");
}
const cacher = () => bulle.classList.remove("vue");
addEventListener("pointerover", (e) => {
  const c = e.target.closest?.("[data-bulle]");
  if (c) montrer(c);
  else cacher();
});
addEventListener("focusin", (e) => {
  const c = e.target.closest("[data-bulle]");
  if (c && c.matches(":focus-visible")) montrer(c);
  else cacher();
});
addEventListener("scroll", cacher, { passive: true, capture: true });

/* ---------- Menu, recherche, copie ---------- */
const menu = $(".menu");
addEventListener("pointerdown", (e) => {
  if (menu?.open && !menu.contains(e.target)) menu.open = false;
});
addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    cacher();
    if (menu?.open) {
      menu.open = false;
      $("summary", menu).focus();
    } else if (avis) fermerAvis();
  }
  if (e.key === " " && e.target.matches?.('a[role="button"]')) {
    e.preventDefault();
    e.target.click();
  }
  if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest("input, textarea, select, [contenteditable]")) {
    const r = $(".recherche input");
    if (r) {
      e.preventDefault();
      r.focus();
      r.select();
    }
  }
});
addEventListener("click", async (e) => {
  const b = e.target.closest?.("[data-copier]");
  if (!b) return;
  const champ = $("[data-copie]", b.parentElement);
  champ.select();
  try {
    await navigator.clipboard.writeText(champ.value);
    b.textContent = "Copié";
    dire.textContent = "Lien copié.";
  } catch {
    dire.textContent = "Sélectionné : copiez avec Ctrl C.";
  }
});

// Le message « Enregistré » ne revient pas si on recharge la page.
const ici = new URL(location.href);
if (["ok", "erreur", "sur"].some((k) => ici.searchParams.has(k))) {
  for (const k of ["ok", "erreur", "sur"]) ici.searchParams.delete(k);
  history.replaceState(history.state, "", ici);
}
