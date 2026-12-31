// L'apparence : les règles que le navigateur ne vérifie pas tout seul. Contrastes calculés, thèmes identiques, mouvements sobres, rien qui vienne d'ailleurs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { RACINE } from "../src/config.mjs";

const lire = (f) => fs.readFileSync(path.join(RACINE, f), "utf8"),
  brut = lire("public/style.css"),
  css = brut.replace(/\/\*[\s\S]*?\*\//g, "");
const vues = fs.readdirSync(path.join(RACINE, "src/vues")).map((f) => [f, lire(`src/vues/${f}`)]);
// Le contenu d'un bloc { … }, accolades comprises à l'intérieur.
function bloc(depuis) {
  const i = css.indexOf(depuis);
  assert.ok(i >= 0, `introuvable : ${depuis}`);
  let n = 0,
    k = css.indexOf("{", i + depuis.length - 1);
  const d = k + 1;
  for (; k < css.length; k++) {
    if (css[k] === "{") n++;
    else if (css[k] === "}" && !--n) return css.slice(d, k);
  }
}
const jetons = (t) => Object.fromEntries([...t.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const CLAIR = jetons(bloc(":root {")),
  SOMBRE = { ...CLAIR, ...jetons(bloc(':root[data-theme="sombre"] {')) },
  AUTO = jetons(bloc(':root[data-theme="auto"] {'));

test("le thème sombre choisi et celui de l'appareil sont les mêmes", () => {
  const choisi = jetons(bloc(':root[data-theme="sombre"] {'));
  assert.ok(Object.keys(choisi).length > 10);
  assert.deepEqual(AUTO, choisi);
});

const canal = (v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  },
  clarte = (h) => {
    const x =
      h.length === 4
        ? h
            .slice(1)
            .split("")
            .map((c) => c + c)
        : h.slice(1).match(/../g);
    const [r, g, b] = x.map((y) => canal(parseInt(y, 16)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
const contraste = (a, b) => {
  const [x, y] = [clarte(a), clarte(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
test("tout texte se lit : contraste d'au moins 4,5 dans les deux thèmes", () => {
  for (const [nom, T] of [
    ["clair", CLAIR],
    ["sombre", SOMBRE],
  ]) {
    for (const encre of ["--encre", "--encre-2", "--pale", "--alerte"])
      for (const fond of ["--fond", "--creux"]) {
        const c = contraste(T[encre], T[fond]);
        assert.ok(c >= 4.5, `${nom} : ${encre} sur ${fond} = ${c.toFixed(2)}`);
      }
    for (const encre of ["--nuit-encre", "--nuit-pale"]) {
      const c = contraste(T[encre], T["--nuit"]);
      assert.ok(c >= 4.5, `${nom} : ${encre} sur la nuit = ${c.toFixed(2)}`);
    }
    assert.ok(contraste(T["--bord"], T["--fond"]) >= 3, `${nom} : le bord d'un champ se voit`);
    for (const c of ["--hausse", "--baisse"]) assert.ok(contraste(T[c], T["--fond"]) >= 2.8, `${nom} : ${c} se voit sur la page`);
  }
});
test("une page qui se tient à jour ne ramène jamais un ordre de rechargement", () =>
  assert.match(
    lire("public/veilleur.js"),
    /parseFromString\(t, "text\/html"\);\s*for \(const x of d\.querySelectorAll\("noscript"\)\) x\.remove\(\)/,
  ));
test("un mouvement ne touche que ce qui ne déplace pas la page, reste court et se coupe", () => {
  assert.ok(!/transition:\s*all|transition-property:\s*all/.test(css));
  assert.ok(!/ease-in(?!-out)/.test(css), "un départ lent donne une impression de lenteur");
  assert.ok(!/scale:\s*0[;\s}]|scale\(0\)/.test(css), "rien ne sort de nulle part");
  for (const [, l] of css.replace(/progress::[^{]*\{[^}]*\}/g, "").matchAll(/transition:\s*([^;}]+)/g))
    // une barre de progression n'a que sa largeur
    for (const p of l.split(/,(?![^(]*\))/)) {
      const nom = p.trim().split(/\s+/)[0];
      if (nom !== "none")
        assert.ok(
          [
            "opacity",
            "scale",
            "translate",
            "rotate",
            "transform",
            "color",
            "background-color",
            "border-color",
            "text-decoration-color",
            "overlay",
            "display",
            "content-visibility",
            "height",
            "clip-path",
            "box-shadow",
            "fill",
            "stroke",
            "outline-color",
          ].includes(nom),
          `on anime ${nom}`,
        );
    }
  for (const [, n, u] of css.matchAll(/(?<![\w.-])(\d*\.?\d+)(ms|s)\b/g))
    assert.ok(n * (u === "s" ? 1000 : 1) <= 700, `${n}${u} : trop long`);
  assert.match(css, /prefers-reduced-motion: reduce\)\s*\{\s*:root\s*\{\s*--bouge: 0/);
  assert.match(css, /\.au-clavier[^{]*\{\s*transition: none/);
});
test("le clavier voit toujours où il est, et le survol n'existe qu'à la souris", () => {
  assert.match(css, /:focus-visible/);
  const dehors = css.replace(bloc("@media (hover: hover) and (pointer: fine) {"), "");
  assert.deepEqual(
    [...dehors.matchAll(/[^{}]*:hover[^{}]*\{/g)].map((m) => m[0].trim()).filter((s) => !/:has/.test(s)),
    [],
  );
});
test("rien ne vient d'un autre site, et rien n'est glissé dans les pages", () => {
  assert.ok(!/@import|url\(\s*["']?https?:/.test(css));
  const js = lire("public/veilleur.js");
  assert.ok(!/https?:\/\//.test(js.replace(/http:\/\/www\.w3\.org\/\S+/g, "")));
  assert.ok(!/\beval\(|new Function|document\.write/.test(js));
  for (const [f, t] of vues) {
    assert.ok(!/ style="|<style|on(click|load|error|submit)=/.test(t), f);
    assert.ok(!/<(script|img|link)[^>]+https?:/.test(t), f);
  }
});
test("les polices sont servies avec leur licence", () => {
  for (const f of [...css.matchAll(/url\(\s*["']?([^"')]+)/g)].map((m) => m[1]))
    if (!f.startsWith("data:")) assert.ok(fs.existsSync(path.join(RACINE, "public", path.basename(f))), f);
  const l = lire("public/OFL.txt");
  assert.match(l, /Copyright 2021 The Hanken Grotesk Project Authors/);
  assert.match(l, /SIL OPEN FONT LICENSE Version 1\.1/);
});
test("les mots interdits ne sont écrits nulle part à l'écran", () => {
  for (const [f, t] of [
    ...vues,
    ["phrases.mjs", lire("src/phrases.mjs")],
    ["courrier.mjs", lire("src/courrier.mjs")],
    ["raisons.mjs", lire("src/raisons.mjs")],
  ]) {
    assert.ok(
      !/\bsaines?\b|(?<!ne )prédi(t|re|ction)|confirmée? par une (seconde|deuxième) source|dossiers? exclusi/i.test(
        t.replace(/\/\/.*$/gm, ""),
      ),
      f,
    );
    assert.ok(!/—/.test(t.replace(/\/\/.*$/gm, "")), `${f} : tiret long`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(t.replace(/[©®™↗→←↑↓]/g, "")), `${f} : émoji`);
  }
});
