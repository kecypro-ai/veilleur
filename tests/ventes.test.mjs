// « Ventes et cessions » : une même rubrique pour des ventes et pour des projets de fusion. Onze annonces réelles, une mise en page par cas.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { deriver } from "../src/calculs.mjs";
import { lireAnnonces } from "../src/lecture.mjs";
import { nomDePartie, nomDeSociete } from "../src/noms.mjs";
import { lireMontant } from "../src/operations.mjs";
import { direEvenement } from "../src/phrases.mjs";
import { variation } from "../src/outils.mjs";

test("un capital qui tombe de 99,7 % ne se dit pas « 100 % »", () => {
  const dire = (v) =>
    direEvenement({ nature: "capital_baisse", detail: { variation: v, avant: 1e6, apres: 1e6 * (1 + v) } }).titre.replace(/\s/g, " ");
  assert.equal(dire(-0.99729), "Le capital baisse de 99,7 %");
  assert.equal(dire(-0.202), "Le capital baisse de 20,2 %");
  assert.equal(dire(-0.999998), "Le capital baisse de 99,9 %");
  assert.equal(dire(-0.0001), "Le capital baisse de 0 %", "une baisse minuscule garde un chiffre");
  assert.equal(variation(-0.99729).replace(/\s/g, " "), "−99,7 %");
  assert.equal(variation(-0.99999, 1).replace(/\s/g, " "), "−99,9 %");
  assert.equal(variation(-1).replace(/\s/g, " "), "−100 %", "tombé à zéro");
  assert.equal(variation(1).replace(/\s/g, " "), "+100 %");
  assert.equal(variation(-0.5).replace(/\s/g, " "), "−50 %");
});

const { annonces } = JSON.parse(fs.readFileSync(new URL("fixtures/ventes.json", import.meta.url), "utf8")),
  annonce = (id) => annonces.find((a) => a.id === id);
const vue = (id, siren) => {
  const r = lireAnnonces(annonce(id)).find((x) => x.siren === siren);
  assert.ok(r, `${id} : rien pour ${siren}`);
  return r.faits.acte;
};

test("projets de fusion : qui absorbe, qui disparaît, quelle que soit la mise en page", () => {
  for (const [id, absorbante, nomA, absorbee, nomB] of [
    ["A202400931711", "813140357", "Datadog France", "841691801", "ACTIONDESK"],
    ["A202302291330", "328161245", "MGDIS", "503119646", "TELMEDIA"],
    ["A20250209365", "397555327", "VERTBAUDET", "449327667", "ENVIE DE FRAISE"],
  ]) {
    const a = vue(id, absorbante),
      b = vue(id, absorbee);
    assert.equal(a.role, "absorbe", id);
    assert.deepEqual(a.autres, [{ nom: nomB, siren: absorbee }], id);
    assert.equal(b.role, "est_absorbee", id);
    assert.deepEqual(b.autres, [{ nom: nomA, siren: absorbante }], id);
  }
  const e = vue("A201602251477", "429840853");
  assert.equal(e.role, "absorbe");
  assert.deepEqual(e.autres, [{ nom: "TelecityGroup France", siren: "424508281" }]);
});
test("apports d'activité : celle qui donne et celle qui reçoit, même quand le texte est abîmé", () => {
  assert.equal(vue("A20140045517", "377619150").role, "apporte");
  assert.equal(vue("A20140045517", "800617458").role, "recoit");
  const a = vue("A20170120413", "824561450");
  assert.equal(a.projet, "apport");
  assert.equal(a.role, "recoit");
  assert.equal(a.autres[0].nom, "AGENA 3000");
});
test("ventes : le prix, le vendeur et l'acheteur, chacun de son côté", () => {
  const achete = vue("A2015006755", "533080222"),
    vend = vue("A2015006755", "439922741");
  assert.equal(achete.role, "achete");
  assert.equal(achete.prix, 3283383.58);
  assert.equal(achete.autre.siren, "439922741");
  assert.equal(vend.role, "vend");
  assert.equal(vend.autre.nom, "DOLBY FRANCE");
  assert.equal(vend.prix, 3283383.58);
  const seule = vue("A20150043720", "397824285");
  assert.equal(seule.role, "vend");
  assert.equal(seule.autre.nom, "ENFANT.COM");
  assert.equal(seule.prix, 1_350_000); // l'acheteuse n'est pas encore immatriculée
  const texte = vue("A20130056468", "424690626");
  assert.equal(texte.prix, 156_500); // le prix n'est que dans le texte
  const apport = vue("A20110062475", "329224562");
  assert.equal(apport.apport, true);
  assert.equal(apport.prix, 151_000);
  const elle = vue("A20100120502", "450550991");
  assert.equal(elle.role, "achete");
  assert.equal(elle.autre, null); // la même société des deux côtés
});
test("le vendeur ne reçoit ni le nom ni le capital de l'acheteur", () => {
  const v = lireAnnonces(annonce("A20130056468")).find((x) => x.siren === "388185068");
  assert.equal(v.faits.capital, undefined);
  assert.notEqual(v.faits.nom, "MERCURIA");
  const { mouvements } = deriver(lireAnnonces(annonce("A20130056468")).filter((x) => x.siren === "388185068"));
  assert.equal(mouvements.length, 0);
});
test("les montants, dans toutes leurs écritures", () => {
  for (const [t, v] of [
    ["au prix de 3283383, 58 Euros", 3283383.58],
    ["Prix stipulé : 1.057.401 €", 1057401],
    ["évalué à 151.000,00 EUR", 151000],
    ["moyennant le prix de 25 000 euros", 25000],
    ["prix : 1,350,000 EUR", 1350000],
    ["sans prix", null],
  ])
    assert.equal(lireMontant(t), v, t);
});
test("un vendeur qui est une personne : l'activité et le prix, jamais le nom", () => {
  const a = {
    id: "X1",
    dateparution: "2026-03-02",
    familleavis_lib: "Ventes et cessions",
    typeavis: "annonce",
    registre: ["552100554"],
    listepersonnes: {
      personne: { typePersonne: "pm", denomination: "ALPHA LOGICIELS", numeroImmatriculation: { numeroIdentification: "552 100 554" } },
    },
    listeprecedentproprietaire: { personne: { typePersonne: "pp", nom: "DUBOIS", prenom: "Camille", nomUsage: "DUBOIS" } },
    listeetablissements: {
      etablissement: { origineFonds: "Fonds acquis par achat au prix stipulé de 40 000 euros", activite: "Vente de logiciels" },
    },
    acte: { vente: { categorieVente: "Achat d'un fonds par une personne morale" } },
  };
  const L = lireAnnonces(a);
  assert.equal(L.length, 1);
  assert.equal(L[0].faits.acte.role, "achete");
  assert.equal(L[0].faits.acte.prix, 40_000);
  assert.ok(!/DUBOIS|Camille/i.test(JSON.stringify(L)), JSON.stringify(L));
  // « pp » : personne physique. L'annonce le dit, aucune liste de prénoms n'est nécessaire.
  const [b] = lireAnnonces({ ...a, listeprecedentproprietaire: { personne: { typePersonne: "pp", denomination: "BOZKIRAN TUNCAYHAN" } } });
  assert.deepEqual(b.faits.acte.autre, { nom: null, siren: null, personne: true });
});
test("un nom de personne n'est jamais pris pour un nom de société", () => {
  for (const n of ["DUPONT Jean", "Jean Dupont", "SARL Jean Dupont", "MARTIN Sophie Anne", "M. Paul Durand"]) {
    assert.equal(nomDeSociete(n), null, n);
    assert.equal(nomDePartie(n), null, n);
  }
  for (const n of ["MERCURIA", "HIGHLANDS TECHNOLOGIES SAS", "Datadog France", "Act For Sport"]) assert.ok(nomDePartie(n), n);
});
test("le même projet, publié une fois par chaque société, n'est dit qu'une fois", () => {
  const [a] = lireAnnonces(annonce("A202302291330")),
    b = { ...structuredClone(a), id: "A202302301111", date: "2023-11-30" };
  const { evenements } = deriver([a, b]);
  assert.equal(evenements.filter((e) => e.nature === "fusion").length, 1);
});
test("les phrases disent qui fait quoi", () => {
  const dire = (id, siren) => {
    const { evenements } = deriver(lireAnnonces(annonce(id)).filter((x) => x.siren === siren));
    const e = evenements.find((x) => x.nature === "fusion" || x.nature === "cession");
    return direEvenement(e);
  };
  assert.equal(dire("A202302291330", "503119646").titre, "Va être absorbée par MGDIS");
  assert.equal(dire("A202302291330", "328161245").titre, "Va absorber Telmedia");
  assert.match(dire("A2015006755", "439922741").titre, /^Vend une activité à Dolby France$/);
  assert.match(dire("A2015006755", "439922741").suite, /3\u202f283\u202f383,58\u00a0€/);
});
