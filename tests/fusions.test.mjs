// Les projets de fusion : les mises en page rencontrées dans les annonces, rejouées avec des sociétés inventées, lues de chaque côté.
import test from "node:test";
import assert from "node:assert/strict";
import { deriver, synthetiser } from "../src/calculs.mjs";
import { lireModification, lireProjet, nomPropre } from "../src/fusions.mjs";
import { direEvenement } from "../src/phrases.mjs";

// un numéro inventé, mais bien formé
const numero = (n) => {
  const d = String(n).padStart(8, "0");
  for (let c = 0; c < 10; c++)
    if ([...(d + c)].reduce((s, x, i) => s + (i % 2 ? (x * 2 > 9 ? x * 2 - 9 : x * 2) : +x), 0) % 10 === 0) return d + c;
};
const nA = numero(98700011),
  nB = numero(98700022),
  nC = numero(98700033),
  joli = (n) => `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
const carte = (nom, n, ville = "Lyon") =>
  `${nom}, société par actions simplifiée au capital de 10 000 euros, dont le siège social est 1 rue Inventée 69001 Lyon, immatriculée au RCS de ${ville} sous le numéro ${joli(n)}`;
const fiche = (nom, n, ville = "Lyon") =>
  `${nom} Forme : Société par actions simplifiée Adresse du siège : 1 rue Inventée 69001 Lyon Capital : 10000.00 EUR Numéro unique d'identification : ${n} Lieu d'immatriculation : ${ville}. `;
const bloc = (nom, n, ville = "LYON") =>
  `${nom} SAS au capital de 10.000 € Siège social : 1 rue Inventée 69001 LYON ${joli(n)} RCS ${ville} `;

// A absorbe B
const FUSIONS = {
  "étiquettes à deux-points": (A, B) =>
    `Avis au Bodacc relatif au projet commun de fusion nationale. Société absorbante : ${fiche(A, nA)}Société absorbee : ${fiche(B, nB, "Paris")}Evaluation de l'actif et du passif dont la transmission à la société absorbante est prévue : actif de 5 000 EUR.`,
  "« est société absorbée »": (A, B) =>
    `AVIS DE PROJET DE FUSION ${B} Forme juridique Société par actions simplifiée Au capital de 10000 EUR Siège social 1 RUE INVENTEE 69001 LYON N° RCS ${nB} RCS LYON, est société absorbée. ${A} Forme juridique Société par actions simplifiée Au capital de 20000 EUR Siège social 2 RUE INVENTEE 75001 PARIS N° RCS ${nA} RCS PARIS, est société absorbante. Actif : 5 000 euros`,
  "mention entre parenthèses": (A, B) =>
    `${carte(A, nA)} (« Société Absorbante »), et ${carte(B, nB, "Paris")} (« Société Absorbée »), ont établi un projet de fusion.`,
  "étiquette avant, sans ponctuation": (A, B) =>
    `AVIS DE PROJET DE FUSION Société Absorbante ${bloc(A, nA)}Société Absorbée ${bloc(B, nB, "PARIS")}Aux termes d'un acte du 3 mars 2026`,
  "étiquette après, sans ponctuation": (A, B) =>
    `${bloc(A, nA)}Société Absorbante ${bloc(B, nB, "PARIS")}Société Absorbée Aux termes d'un acte du 3 mars 2026, un projet de fusion a été établi`,
  "capitales nues": (A, B) =>
    `AVIS DE PROJET DE FUSION ABSORBANTE ${bloc(A, nA)}ABSORBEE ${bloc(B, nB, "PARIS")}ACTIF : 7.674 € PASSIF : 6.472 €`,
  "absorption de l'une par l'autre": (A, B) =>
    `${bloc(A, nA)}${bloc(B, nB, "PARIS")}AVIS DE PROJET DE FUSION Par acte du 3 mars 2026, les sociétés ont établi un projet de fusion par voie d'absorption de la société ${B} par la société ${A}, sur la base de comptes arrêtés au 31 décembre 2025.`,
  "absorption par l'une de l'autre": (A, B) =>
    `${bloc(A, nA)}${bloc(B, nB, "PARIS")}AVIS DE PROJET DE FUSION Un projet de fusion a été établi au moyen de l'absorption par la société ${A} de la société ${B}, sur la base de comptes arrêtés au 31 décembre 2025.`,
  "apport à titre de fusion": (A, B) =>
    `Aux termes d'un projet de fusion entre la société ${carte(A, nA)}, et la société ${carte(B, nB, "Paris")}, la société ${B} ferait apport à la société ${A} de la totalité de son actif, à charge de la totalité de son passif, par voie d'absorption.`,
  "« pour la société absorbante »": (A, B) =>
    `AVIS AU BODACC RELATIF AU PROJET COMMUN DE FUSION Pour la société absorbante Dénomination : ${A} Forme juridique : Société par actions simplifiée Adresse du siège où peut être consulté le projet de fusion : 1 rue Inventée 69001 LYON Montant du capital : 10.000 € Immatriculation : ${joli(nA)} RCS LYON Pour la société absorbée Dénomination : ${B} Forme : Société par actions simplifiée Adresse du siège où peut être consulté le projet de fusion : 2 rue Inventée 75001 PARIS Montant du capital : 5000 € Immatriculation : ${joli(nB)} RCS PARIS Evaluation de l’actif et du passif`,
  "formule complète du code": (A, B) =>
    `Pour la société absorbante : la dénomination sociale suivie, le cas échéant, de son sigle : ${A} la forme : SAS l'adresse de son siège où peut être consulté le projet de fusion : 1 rue Inventée 69001 Lyon le montant du capital : 10 000 euros le numéro unique d'identification et la mention RCS suivie du nom de la ville où se trouve le greffe où elle est immatriculée : ${joli(nA)} RCS Lyon Pour la société absorbée : la dénomination sociale suivie, le cas échéant, de son sigle : ${B} la forme : SAS l'adresse de son siège où peut être consulté le projet de fusion : 2 rue Inventée 75001 Paris le montant du capital : 5 000 euros le numéro unique d'identification et la mention RCS suivie du nom de la ville où se trouve le greffe où elle est immatriculée : ${joli(nB)} RCS Paris`,
  "numéro avant le nom": (A, B) =>
    `Société absorbante : RCS : ${joli(nA)} RCS ARRAS Dénomination : ${A} Forme : Société par actions simplifiée Capital : 21.000 euros société absorbée : RCS : ${joli(nB)} RCS ARRAS Dénomination : ${B} Forme : Société par actions simplifiée Capital : 6.000 euros. Projet de fusion au moyen de l'absorption, par la société ${A}, de la société ${B}.`,
};
const APPORTS = {
  "apport partiel étiqueté": (A, B) => [
    "apport",
    "apporte",
    `Avis au Bodacc relatif au projet commun d'apport partiel d'actif soumis au régime juridique des scissions Société bénéficiaire de l'apport partiel d'actif : Dénomination sociale : ${fiche(A, nA)}Société apporteuse : Dénomination sociale : ${fiche(B, nB, "Paris")}`,
  ],
  "apport raconté": (A, B) => [
    "apport",
    "apporte",
    `${bloc(B, nB)}${bloc(A, nA, "PARIS")}AVIS DE PROJET D'APPORT PARTIEL D'ACTIF Aux termes duquel la société ${B}, société apporteuse, ferait apport à la société ${A}, société bénéficiaire, de sa branche complète d'activité.`,
  ],
  "scission étiquetée": (A, B) => [
    "scission",
    "scinde",
    `Avis au Bodacc relatif au projet commun de scission nationale. Société scindée : ${fiche(B, nB)}Société bénéficiaire : ${fiche(A, nA, "Paris")}`,
  ],
};
// des noms qui tendent des pièges : « sis », « ex », « eur » au milieu d'un mot, un nom qui commence comme l'autre, des initiales, « Société » dans le nom
const PAIRES = [
  ["GAMMASIS", "OMEGA DELTA LOGICIELS"],
  ["NORDEX SOFT", "NORDEX SOFT FRANCE"],
  ["ORLEANS SUPERIEUR CONSEIL", "LA COMPAGNIE DU LOGICIEL"],
  ["O.V.P. ORGANISATION ALPHA", "SOCIETE DES EDITIONS ZETA"],
  ["Zetalab 4.0", "K&M Data"],
];

test("douze mises en page de fusion, cinq paires de noms, chaque côté : le sens, le numéro et le nom d'en face", () => {
  const faux = [];
  for (const [quoi, ecrire] of Object.entries(FUSIONS))
    for (const [A, B] of PAIRES) {
      const t = ecrire(A, B);
      for (const [cote, siren, nous, role, face, nom] of [
        ["absorbante", nA, A, "absorbe", nB, B],
        ["absorbée", nB, B, "est_absorbee", nA, A],
      ]) {
        const r = lireProjet(t, siren, nous),
          vu = JSON.stringify(r),
          attendu = JSON.stringify({ projet: "fusion", role, autres: [{ nom: nomPropre(nom), siren: face }] });
        if (vu !== attendu) faux.push(`${quoi} · ${cote} ${nous}\n    lu      ${vu}\n    attendu ${attendu}`);
      }
    }
  assert.deepEqual(faux, [], `\n${faux.join("\n")}`);
});
test("apports et scissions : celle qui donne et celle qui reçoit", () => {
  const faux = [];
  for (const [quoi, ecrire] of Object.entries(APPORTS))
    for (const [A, B] of PAIRES) {
      const [projet, donne, t] = ecrire(A, B);
      for (const [siren, nous, role, face, nom] of [
        [nA, A, "recoit", nB, B],
        [nB, B, donne, nA, A],
      ]) {
        const r = lireProjet(t, siren, nous),
          vu = JSON.stringify(r),
          attendu = JSON.stringify({ projet, role, autres: [{ nom: nomPropre(nom), siren: face }] });
        if (vu !== attendu) faux.push(`${quoi} · ${nous}\n    lu      ${vu}\n    attendu ${attendu}`);
      }
    }
  assert.deepEqual(faux, [], `\n${faux.join("\n")}`);
});
test("dans le doute, Veilleur ne dit jamais qu'une société va disparaître", () => {
  const role = (t, siren, nous) => lireProjet(t, siren, nous)?.role ?? null;
  // le texte se contredit : la phrase dit l'inverse des étiquettes
  assert.equal(
    role(
      `Société absorbante : ${fiche("GAMMASIS", nA)}Société absorbée : ${fiche("OMEGA DELTA", nB)}Projet de fusion par voie d'absorption de la société GAMMASIS par la société OMEGA DELTA.`,
      nA,
      "GAMMASIS",
    ),
    null,
  );
  // nous ne sommes nommés nulle part : l'annonce ne parle que d'une autre société qui absorbe
  assert.equal(role(`Avis de projet de fusion. Société absorbante : ${fiche("GAMMASIS", nA)}`, nB, "OMEGA DELTA"), null);
  // un fonds est absorbé, pas la société qui le gère
  assert.notEqual(
    role(
      `Avis de projet de fusion. Société absorbante : SICAV GAMMA Forme : SICAV Numéro unique d'identification : ${nA} Société absorbée : FCP DELTA, fonds commun de placement, société de gestion : OMEGA GESTION ${nB} RCS PARIS`,
      nB,
      "OMEGA GESTION",
    ),
    "est_absorbee",
  );
  // la société mère est citée, elle ne participe pas
  assert.equal(
    role(
      `${carte("GAMMASIS", nA)} (société absorbante), et ${carte("OMEGA DELTA", nB)} (société absorbée), détenues par la société ${carte("ZETA HOLDING", nC)}, projet de fusion.`,
      nC,
      "ZETA HOLDING",
    ),
    null,
  );
  // « la société absorbante » dans une phrase n'est pas une étiquette
  assert.equal(role(`Projet de fusion. Le capital de la société absorbante : 10 000 euros. ${joli(nB)} RCS LYON`, nB, "OMEGA DELTA"), null);
});
test("une société étrangère n'a pas de numéro français : elle n'emprunte pas celui de sa voisine", () => {
  const t = `AVIS DE PROJET DE FUSION TRANSFRONTALIERE GAMMA BENELUX Forme juridique Société de droit étranger Au capital de 61500 EUR Siège social 4 RUE INVENTEE 1000 BRUXELLES immatriculée au registre de Bruxelles, est société absorbée. OMEGA DELTA Forme juridique Société par actions simplifiée Au capital de 20000 EUR Siège social 1 RUE INVENTEE 75001 PARIS N° RCS ${nA} RCS PARIS, est société absorbante.`;
  assert.equal(lireProjet(t, nA, "OMEGA DELTA").role, "absorbe");
});
test("une annonce qui donne les rôles à l'envers, corrigée peu après : la dernière fait foi", () => {
  const a = (id, date, role) => ({
    id,
    siren: nA,
    date,
    famille: "Ventes et cessions",
    type: "annonce",
    faits: { acte: { projet: "fusion", role, autres: [{ nom: "OMEGA DELTA", siren: nB }] } },
  });
  const lire = (L) => {
    const { evenements, mouvements } = deriver(L);
    return { evenements, s: synthetiser({ exercices: [], evenements, mouvements, organes: [], aujourdhui: "2026-12-26" }) };
  };
  const faute = lire([a("F1", "2026-10-21", "est_absorbee")]);
  assert.ok(JSON.parse(faute.s.cloche).some((c) => c.code === "absorption"));
  const juste = lire([a("F1", "2026-10-21", "est_absorbee"), a("F2", "2026-10-27", "absorbe")]);
  assert.ok(!JSON.parse(juste.s.cloche).some((c) => c.code === "absorption"), "l'alerte doit tomber avec la correction");
  const [recente, ancienne] = juste.evenements;
  assert.equal(direEvenement(recente).titre, "Va absorber Omega Delta");
  assert.match(direEvenement(ancienne).titre, /^Projet de fusion/);
  assert.match(direEvenement(ancienne).suite, /corrigée le 27 octobre 2026/);
});
test("ce qui est décidé ou fait : dans quelle société elle disparaît, avec qui elle a fusionné", () => {
  const tup = (suite) =>
    lireModification(
      `modification survenue sur Observation: Décision de l'associé unique en date du 12 novembre 2026 décidant de la dissolution et de la transmission universelle du patrimoine de la société à l'associé unique ${suite}, sans qu'il y ait lieu à liquidation. Les créanciers peuvent faire opposition.`,
      nA,
    );
  for (const [t, nom] of [
    [`OMEGA DELTA (RCS MEAUX, ${joli(nB)})`, "OMEGA DELTA"],
    [`la société OMEGA DELTA - SAS - 6 rue Inventée 44000 Nantes - ${joli(nB)} RCS NANTES`, "OMEGA DELTA"],
    [`OMEGA &amp; DELTA, 47 avenue Inventée 59000 Lille, ${joli(nB)} R.C.S. Lille`, "OMEGA & DELTA"],
  ])
    assert.deepEqual(tup(t), { sens: "dans", societes: [{ nom, siren: nB }] }, t);
  assert.deepEqual(tup("la société OMEGA DELTA (SASU, Société par actions simplifiée unipersonnelle)- 20 RUE INVENTEE"), {
    sens: "dans",
    societes: [{ nom: "OMEGA DELTA", siren: null }],
  });
  assert.deepEqual(
    lireModification(
      `transmission universelle du patrimoine au profit de OMEGA DELTA - ${joli(nB)} RCS Rennes, le délai d'opposition court.`,
      nA,
    )?.societes,
    [{ nom: "OMEGA DELTA", siren: nB }],
  );
  assert.equal(lireModification("transmission universelle du patrimoine.", nA), null); // ne dit pas laquelle disparaît
  assert.deepEqual(
    lireModification(
      `Modification du capital. Sociétés ayant participé à l'opération de fusion : OMEGA DELTA Sté par actions simplifiée RCS B ${nB}, 1 Rue Inventée 69000 LYON. ZETA 4.0 SAS RCS ${nC}, 2 Rue Inventée 75000 PARIS. GAMMASIS SAS RCS ${nA}, 3 Rue Inventée 75000 PARIS.`,
      nA,
    ),
    {
      sens: "avec",
      operation: "fusion",
      societes: [
        { nom: "OMEGA DELTA", siren: nB },
        { nom: "ZETA 4.0", siren: nC },
      ],
    },
  );
  assert.equal(
    lireModification(
      `Sociétés ayant participé à l'opération de fusion : CABINET CAMILLE DURAND SARL RCS B ${nB}, 1 Rue Inventée 69000 LYON.`,
      nA,
    ).societes[0].nom,
    null,
  );
});
test("une dissolution dans la maison mère se dit une seule fois, avec le nom de la mère", () => {
  const { evenements } = deriver([
    {
      id: "D1",
      siren: nA,
      date: "2026-11-18",
      famille: "Modifications diverses",
      type: "annonce",
      faits: {
        objet: ["dissolution", "transmission universelle"],
        texte: "dissolution et transmission universelle du patrimoine",
        faite: { sens: "dans", societes: [{ nom: "OMEGA DELTA", siren: nB }] },
      },
    },
  ]);
  assert.equal(evenements.length, 1);
  assert.equal(direEvenement(evenements[0]).titre, "Va disparaître dans Omega Delta");
});
test("un commissaire aux comptes dont le nom ne s'affiche pas compte quand même", () => {
  const a = (id, date, admin) => ({
      id,
      siren: nA,
      date,
      famille: "Modifications diverses",
      type: "annonce",
      faits: { objet: ["administration"], admin },
    }),
    c = (sens, nom) => ({ sens, role: "commissaire", nom });
  const dit = (L) =>
    deriver(L)
      .evenements.filter((e) => e.nature === "commissaire")
      .map((e) => [e.date, e.detail.nom]);
  assert.deepEqual(
    dit([a("C1", "2024-01-05", [c("est", "BETA AUDIT")]), a("C2", "2026-08-02", [c("part", "BETA AUDIT"), c("est", null)])]),
    [["2026-08-02", null]],
  );
  assert.deepEqual(
    dit([a("C1", "2024-01-05", [c("est", "BETA AUDIT"), c("est", null)]), a("C2", "2026-08-02", [c("est", "BETA AUDIT"), c("est", null)])]),
    [],
  ); // il était déjà là
});
