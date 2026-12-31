// La base : une ancienne version se met à jour sans rien perdre, et les sauvegardes ne s'empilent pas.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { ouvrir, VERSIONS } from "../src/base.mjs";
import { retour } from "../src/retour.mjs";

const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "veilleur-essai-")),
  chemin = (n) => path.join(dossier, `${n}.sqlite`);
after(() => fs.rmSync(dossier, { recursive: true, force: true }));
// Une base telle que la version n l'a laissée.
function ancienne(nom, n, remplir) {
  const d = new DatabaseSync(chemin(nom));
  for (const v of VERSIONS.slice(0, n)) d.exec(v);
  d.exec(`PRAGMA user_version = ${n}`);
  d.exec(
    "INSERT INTO societe (siren, nom, recherche, metier, origine, ajout, maj) VALUES ('000000018', 'Essai', 'ESSAI', 'logiciel', 'registre', '2026-01-01', '2026-12-01'); INSERT INTO etat VALUES ('univers', '2026-12-20'), ('bodacc', '2026-12-24'); INSERT INTO espace (id, nom, cree, criteres) VALUES (1, 'Fonds', '2026-01-01', '{}')",
  );
  remplir?.(d);
  d.close();
  return ouvrir(chemin(nom));
}

test("de la version 4 à la dernière : les fiches seront relues, le reste ne bouge pas", () => {
  const b = ancienne("quatre", 4, (d) =>
    d.exec(
      "INSERT INTO suivi (espace, siren, statut, depuis, maj, motif, ecartee) VALUES (1, '000000018', 'ecartee', '2026-12-01', '2026-12-01', 'fonds', '2026-12-01')",
    ),
  );
  assert.equal(b.valeur("PRAGMA user_version"), VERSIONS.length);
  assert.equal(b.valeur("SELECT maj FROM societe"), null);
  assert.equal(b.etat("univers"), undefined, "toute la liste du registre sera relue la première nuit");
  assert.equal(b.etat("bodacc"), "2026-12-24");
  assert.equal(b.valeur("SELECT motif FROM suivi"), "fonds");
  for (const t of ["liasse", "groupe", "marche", "acheteur", "effectif_declare", "source"])
    assert.equal(b.valeur(`SELECT count(*) FROM ${t}`), 0);
  b.fermer();
  const z = ouvrir(chemin("quatre"));
  assert.equal(z.valeur("SELECT count(*) FROM suivi"), 1, "rouverte, rien n'est refait");
  z.fermer();
});
test("de la version 3 : les anciennes étapes deviennent les nouvelles, l'ancien motif libre est gardé en note", () => {
  const b = ancienne("trois", 3, (d) => {
    for (const [i, s] of ["suivie", "contactee", "discussion", "ecartee"].entries())
      d.exec(
        `INSERT INTO societe (siren, nom, recherche, metier, origine, ajout) VALUES ('10000000${i}', 'S${i}', 'S', 'logiciel', 'registre', '2026-01-01'); INSERT INTO suivi (espace, siren, statut, depuis, maj, motif) VALUES (1, '10000000${i}', '${s}', '2026-05-01T08:00:00Z', '2026-06-01T08:00:00Z', ${s === "ecartee" ? "'trop chère pour nous'" : "NULL"})`,
      );
  });
  assert.deepEqual(
    b.tous("SELECT statut FROM suivi ORDER BY siren").map((x) => x.statut),
    ["a_regarder", "a_contacter", "discussion", "ecartee"],
  );
  const v = b.un("SELECT * FROM suivi WHERE statut = 'ecartee'");
  assert.deepEqual([v.motif, v.precision, v.ecartee], ["autre", "trop chère pour nous", "2026-06-01"]);
  assert.equal(retour({ ...v, retour: "2026-07-01" }, {}, [], "2026-12-26").cause, "date");
  b.fermer();
});
test("de la version 5 : les sociétés du conseil restent, leur étiquette se recalcule désormais", () => {
  const b = ancienne("cinq", 5, (d) =>
    d.exec(
      "INSERT INTO organe (siren, cle, nom, qualite, role, investisseur, vu) VALUES ('000000018', 'X', 'X Gestion', 'Membre', 'conseil', 1, '2026-12-01'); INSERT INTO synthese (siren, cloche, verifie, nb_cloche, grave, calcule) VALUES ('000000018', '[]', '[]', 0, 0, '2026-12-01')",
    ),
  );
  assert.deepEqual(
    b.tous("SELECT nom, role FROM organe").map((o) => ({ ...o })),
    [{ nom: "X Gestion", role: "conseil" }],
  );
  assert.ok(!b.tous("PRAGMA table_info(organe)").some((c) => c.name === "investisseur"));
  assert.deepEqual({ ...b.un("SELECT entrees, prix, inv_agree FROM synthese") }, { entrees: "[]", prix: null, inv_agree: 0 });
  assert.equal(b.valeur("SELECT count(*) FROM gestion"), 0);
  b.fermer();
});
test("une mise à jour qui échoue laisse la base comme avant", () => {
  VERSIONS.push("CREATE TABLE a_moitie (x TEXT) STRICT; INSERT INTO nulle_part VALUES (1);");
  try {
    const d = new DatabaseSync(chemin("cassee"));
    for (const v of VERSIONS.slice(0, -1)) d.exec(v);
    d.exec(`PRAGMA user_version = ${VERSIONS.length - 1}`);
    d.close();
    assert.throws(() => ouvrir(chemin("cassee")), /nulle_part/);
  } finally {
    VERSIONS.pop();
  }
  const b = ouvrir(chemin("cassee"));
  assert.equal(b.valeur("PRAGMA user_version"), VERSIONS.length);
  assert.equal(b.valeur("SELECT count(*) FROM sqlite_master WHERE name = 'a_moitie'"), 0);
  b.fermer();
});
test("une sauvegarde par jour, sept au plus, et les copies faites à la main restent", async () => {
  const b = ouvrir(path.join(dossier, "s", "veilleur.sqlite")),
    ou = path.join(dossier, "s", "sauvegardes");
  fs.mkdirSync(ou);
  for (let i = 1; i <= 9; i++) fs.writeFileSync(path.join(ou, `veilleur-2026-01-0${i}.sqlite`), "vieux");
  fs.writeFileSync(path.join(ou, "avant-sources-2026-12-25.sqlite"), "à la main");
  const f = await b.sauvegarder(),
    l = fs.readdirSync(ou).sort();
  assert.equal(l.filter((x) => x.startsWith("veilleur-")).length, 7);
  assert.ok(l.includes("avant-sources-2026-12-25.sqlite"));
  assert.ok(l.includes(path.basename(f)));
  const c = new DatabaseSync(f, { readOnly: true });
  assert.equal(c.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  assert.equal(c.prepare("PRAGMA user_version").get().user_version, VERSIONS.length);
  c.close();
  b.fermer();
});
test("une sauvegarde coupée au milieu ne laisse jamais une copie abîmée sous le nom du jour", async () => {
  const ici = path.join(dossier, "coupee"),
    chez = path.join(ici, "veilleur.sqlite"),
    ou = path.join(ici, "sauvegardes"),
    b = ouvrir(chez);
  b.db.exec(
    "CREATE TABLE gros (x BLOB); WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 400) INSERT INTO gros SELECT randomblob(100000) FROM n",
  );
  b.fermer(); // 40 Mo : de quoi l'arrêter en route
  const copies = () => (fs.existsSync(ou) ? fs.readdirSync(ou).filter((f) => f.endsWith(".sqlite")) : []),
    entiere = (f) => {
      const c = new DatabaseSync(f);
      try {
        return (
          c.prepare("PRAGMA integrity_check").get().integrity_check === "ok" && c.prepare("SELECT count(*) AS n FROM gros").get().n === 400
        );
      } catch {
        return false;
      } finally {
        c.close();
      }
    };
  const p = spawn(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const { ouvrir } = await import(${JSON.stringify(new URL("../src/base.mjs", import.meta.url).href)}); await ouvrir(${JSON.stringify(chez)}).sauvegarder();`,
      ],
      { stdio: "ignore" },
    ),
    fini = new Promise((r) => p.once("exit", r));
  while (p.exitCode === null && !copies().some((f) => fs.statSync(path.join(ou, f)).size > 4e6)) await new Promise((r) => setTimeout(r, 1));
  p.kill("SIGKILL");
  await fini;
  assert.ok(copies().length, "elle avait commencé");
  for (const f of copies().filter((f) => f.startsWith("veilleur-")))
    assert.ok(entiere(path.join(ou, f)), `${f} porte le nom d'une vraie sauvegarde et ne se lit pas`);
  const z = ouvrir(chez),
    jour = `veilleur-${new Date().toISOString().slice(0, 10)}.sqlite`;
  fs.writeFileSync(path.join(ou, `${jour}-wal`), "reste d'une copie d'avant");
  const f = await z.sauvegarder();
  z.fermer();
  assert.equal(path.basename(f), jour);
  assert.ok(entiere(f));
  assert.deepEqual(fs.readdirSync(ou), [jour], "la suivante est bonne, et ne laisse rien traîner");
});
