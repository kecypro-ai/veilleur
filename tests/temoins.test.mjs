// Des sociétés connues, vérifiées à la main : si un chiffre bouge, c'est que le calcul a changé.
import test from "node:test";
import assert from "node:assert/strict";
import { M, P, resume, temoin } from "./aide.mjs";

test("quatre sociétés en forte croissance", () => {
  for (const [siren, ca, ebit, croissance] of [
    ["839009842", 78, 21, 62.9],
    ["807712690", 28.3, 3.4, null],
    ["443752795", 39.8, 7.6, 30.9],
    ["802734178", 36.9, 19.1, 156.8],
  ]) {
    const x = resume(siren);
    assert.equal(M(x.ca), ca, siren);
    assert.equal(M(x.ebit), ebit, siren);
    if (croissance != null) assert.equal(P(x.croissance), croissance, siren);
  }
});
test("les mouvements de capital de l'automne 2026", () => {
  const le = (siren, date) => {
    const m = resume(siren).mouvements.find((m) => m.date === date);
    return m ? P(m.variation) : null;
  };
  assert.equal(le("399551282", "2026-11-20"), -6.1);
  assert.equal(resume("399551282").double_signe, 0);
  assert.equal(le("823475082", "2026-11-13"), 1);
  assert.equal(le("823475082", "2026-12-22"), 3.9);
  assert.equal(le("478041064", "2026-11-17"), 2.1);
  assert.equal(le("352800296", "2026-11-25"), 1);
});
test("les témoins ne contiennent que des sociétés", () => {
  for (const siren of ["839009842", "807712690", "443752795", "802734178", "399551282", "823475082", "478041064", "352800296"]) {
    const t = temoin(siren);
    assert.ok(t.annonces.length > 3, siren);
    assert.ok(!/"typePersonne"|\bnée?\b (?:le|à)|Monsieur|Madame|demeurant/.test(JSON.stringify(t)), siren);
  }
});
