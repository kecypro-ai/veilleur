// La règle la plus importante : le nom d'une personne ne sort jamais. Tous les noms de personnes de ce fichier sont inventés.
import test from "node:test";
import assert from "node:assert/strict";
import { lireAdministration } from "../src/lecture.mjs";
import { nomDePartie, nomDeSociete } from "../src/noms.mjs";

const net = t => t.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
const SOCIETES = ["ALPHA TECHNOLOGIES", "Beta Capital Partners", "GAMMA HOLDING LIMITED", "DELTA SAS", "EPSILON", "Zeta Inc.", "ETA (association)", "THETA INVEST", "Iota", "KAPPA FRANCE", "LAMBDA 2", "SOCIETE NATIONALE MU TELEVISION", "Société des lecteurs de Nu", "XI PARTICIPATIONS (SAS)", "OMICRON B.V.", "PI \"P.I.\"", "RHO & ASSOCIES", "SIGMA"];
const NOMS = ["DURAND", "LE GOFFIC", "DE LA TOURNELLE", "D'ARTOISE", "MAC GREGORY", "O'BRIANT", "NGUYENAT", "SMITHSON-JONAS", "VANDEN BERGUE", "ZHUANG", "FRANCESCHINO", "SABATINI", "INCARDO"];
const PRENOMS = ["Jean", "Marie-Claire", "Sibyle", "Ying", "Grant", "Jean-Philippe", "José", "Élodie", "Oumar", "Camille", "Weiwei", "Ben"];
// les mises en page vues dans les annonces ; S : société, N : nom, P : prénom, Q : autre prénom
const PAGES = [
  (S, N, P) => `${S}${N} ${P}`, (S, N, P, Q) => `${S}${N} ${P}, ${Q}`, (S, N, P) => `${S} représenté par ${N} ${P}`, (S, N, P) => `${S} représenté(e) par ${N} ${P} nom d'usage : ${N}`, (S, N, P) => `${S}, représentée par M. ${P} ${N}`,
  (S, N, P) => `${S} représenté par , ${N} ${P} Adresse : 1 rue des Lilas`, (S, N, P) => `${S} représenté par --- Représentant permanent : M. ${N} ${P} Né(e) le 01/01/1970 à PARIS`, (S, N, P) => `${S} représenté par ${N} ${P} en fonction le 05 Mars 2013`,
];
const SEULES = [
  (N, P) => `${N} ${P}`, (N, P, Q) => `${N} ${P}, ${Q}`, (N, P) => `${P} ${N}`, (N, P) => `${N}, ${P}`, (N, P) => `${N} (${P})`, (N, P, Q) => `${N} (${P}, ${Q})`, (N, P) => `M. ${P} ${N}`, (N, P) => `Mme ${N} ${P}`, (N, P) => `${N} ${P} né(e) MARTINET`,
  (N, P) => `${N} ${P} modification le 05 Mars 2013 Président`, (N, P) => `${N} ${P} en fonction le 05 Mars 2013 Président du conseil d'administration`, (N, P) => `${N} ${P} nom d'usage : ${N}`,
];
const parle = (sortie, N, P) => { const s = ` ${net(sortie).replace(/[^A-Z]+/g, " ")} `; return [...N.split(/[\s'’-]+/), ...P.split("-")].map(net).filter(x => x.length > 2 && !["DES"].includes(x)).find(x => s.includes(x)); };

test("un représentant collé à sa société ne sort jamais, quelle que soit la mise en page", () => {
  const fuites = []; let n = 0, gardees = 0;
  for (const S of SOCIETES) for (const N of NOMS) for (const [i, P] of PRENOMS.entries()) for (const [k, page] of PAGES.entries()) for (const lire of [nomDeSociete, nomDePartie]) {
    n++; const t = page(S, N, P, PRENOMS[(i + 5) % PRENOMS.length]), r = lire(t); if (r) gardees++;
    const mot = r && parle(r, N, P); if (mot) fuites.push(`${lire.name} ${k} | ${t} → ${r}`);
  }
  assert.deepEqual(fuites.slice(0, 25), [], `${fuites.length} fuites sur ${n}`); assert.ok(gardees > n / 3, `${gardees} sociétés retrouvées sur ${n}`);
});
test("une personne seule ne sort jamais, quelle que soit la mise en page", () => {
  const fuites = []; let n = 0;
  for (const N of NOMS) for (const [i, P] of PRENOMS.entries()) for (const [k, page] of SEULES.entries()) for (const lire of [nomDeSociete, nomDePartie]) { n++; const t = page(N, P, PRENOMS[(i + 5) % PRENOMS.length]), r = lire(t); if (r) fuites.push(`${lire.name} ${k} | ${t} → ${r}`); }
  assert.deepEqual(fuites.slice(0, 25), [], `${fuites.length} fuites sur ${n}`);
});
test("une société se retrouve derrière tout ce que l'annonce lui colle", () => {
  for (const [t, attendu] of [
    ["ALPHA PARTICIPATIONSDURAND Camille, Paul", "ALPHA PARTICIPATIONS"], ["BETA VENTURESLE GOFFIC Jean-Philippe", "BETA VENTURES"], ["Gamma Partners Inc.ZHUANG Weiwei", "Gamma Partners Inc"], ["DELTA GROUPDurand Camille", "DELTA GROUP"],
    ["EPSILON CONSEIL - SOCIETE ANONYME", "EPSILON CONSEIL"], ["ZETA LTD - registre public : Cardiff 0000000", "ZETA LTD"], ["Société de droit étranger ETA EUROPE N°0000.000.000 RCS Belgique", "ETA EUROPE"], ["THETA AUDIT modification le 05 Mars 2013", "THETA AUDIT"],
    ["IOTA S.A. Immatriculée au RCS du Luxembourg sous le numéro B000000", "IOTA S.A"], ["KAPPA HOLDING SAS, REPRESENTEE PAR MADAME CAMILLE DURAND (SAS)", "KAPPA HOLDING SAS"], ["LAMBDA représenté par --- Représentant permanent : M. DURAND Paul", "LAMBDA"], ["MU (association)DURAND Camille", "MU"],
    ["SOCIETE GENERALE", "SOCIETE GENERALE"], ["Société KPMG", "KPMG"], ["SOCIETE DE DISTRIBUTION DU LITTORAL", "SOCIETE DE DISTRIBUTION DU LITTORAL"], ["SOCIETE DES LECTEURS DU SOIR", "SOCIETE DES LECTEURS DU SOIR"], ["Société par actions simplifiée SIGMA", "SIGMA"], ["Association loi de 1901 LES AMIS DU LIVRE", "LES AMIS DU LIVRE"],
    ["ERNST & YOUNG ET AUTRES", "ERNST & YOUNG ET AUTRES"], ["GRANT THORNTON", "GRANT THORNTON"], ["FRONT LINE SARL", "FRONT LINE SARL"], ["Ville de Grenoble", "Ville de Grenoble"], ["BNP PARIBAS", "BNP PARIBAS"], ["LA POSTE", "LA POSTE"], ["SoftNext 2", "SoftNext 2"]]) assert.equal(nomDeSociete(t), attendu, t);
});
test("une société qui ne porte que le nom d'une personne se tait aussi", () => {
  for (const t of ["CAMILLE DURAND", "DURAND CAMILLE SYBILLE", "Société CAMILLE DURAND", "SARL Camille Durand", "SARL C. DURAND", "C. DE LA TOURNELLE", "J.P. DURAND", "DURAND, MARTINET, LEBLOND (SA)", "Omar", "CHARLES", "Camilledurand", "DE TOURNELLE", "D'ARTOISE", "LE DURAND DE TOURNELLE", "INCARDO Jean", "DE INCARDO Jean", "ELISE DURAND (société de droit belge RCS 0000 000 000)"])
    assert.equal(nomDeSociete(t), null, t);
});
test("une annonce entière : les sociétés avec leur rôle, les personnes sans leur nom", () => {
  const lire = t => lireAdministration(t).map(x => [x.sens, x.role, x.nom]);
  assert.deepEqual(lire("Président : ALPHA HOLDING représenté par DURAND Camille ; Directeur général : DURAND Paul ; Commissaire aux comptes titulaire : BETA AUDIT"), [["est", "president", "ALPHA HOLDING"], ["est", "direction", null], ["est", "commissaire", "BETA AUDIT"]]);
  assert.deepEqual(lire("nomination du Membre du conseil de surveillance : GAMMA INVESTISSEMENTDURAND Alice, Marie, modification du Président DURAND Camille"), [["arrive", "conseil", "GAMMA INVESTISSEMENT"], ["est", "president", null]]);
  assert.deepEqual(lire("DELTA PARTNERS devient président représenté(e) par DURAND Camille nom d'usage : DURAND. LEBLOND Paul n'est plus président."), [["arrive", "president", "DELTA PARTNERS"], ["part", "president", null]]);
  assert.deepEqual(lire("Commissaire aux comptes titulaire : &quot;EPSILON AUDIT&quot;"), [["est", "commissaire", "EPSILON AUDIT"]]);
});
test("dans une fusion, les noms de sociétés qui ressemblent à des prénoms restent ; un vrai prénom se tait toujours", () => {
  for (const n of ["SAFETY LINE", "Airbus DS", "HiPay ME", "ENVIE DE FRAISE", "ACTIA ALPHA", "Act For Sport"]) assert.equal(nomDePartie(n, true), n, n);
  for (const n of ["DURAND Camille", "Camille Durand", "CAMILLE DURAND", "M. Paul Durand", "TOURNELLE Sibyle"]) assert.equal(nomDePartie(n, true), null, n);
  // une société qui porte le nom d'une personne se tait aussi ; un métier ou une activité, non
  for (const n of ["CABINET CAMILLE DURAND ET ASSOCIES", "Camille Durand & Associés", "SCP CAMILLE DURAND", "CAMILLE DURAND SAS", "CABINET JEAN-PAUL DURAND SA"]) { assert.equal(nomDePartie(n, true), null, n); assert.equal(nomDeSociete(n), null, n); }
  for (const n of ["CABINET EPSILON ET ASSOCIES", "MARTIN AUDIT SAS", "GAMMA & ASSOCIES"]) assert.equal(nomDePartie(n, true), n, n);
});
