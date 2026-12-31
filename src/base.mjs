// La base : un seul fichier SQLite. Deux mondes séparés :
//  - les données publiques (sociétés, annonces, comptes), communes à tous ;
//  - les espaces des clients (critères, suivis, notes, dossiers), toujours filtrés par espace.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync, backup } from "node:sqlite";
import { DONNEES } from "./config.mjs";
import { instant, jourLocal } from "./outils.mjs";

export const VERSIONS = [
  `
CREATE TABLE societe (
  siren TEXT PRIMARY KEY, nom TEXT NOT NULL, enseigne TEXT, recherche TEXT NOT NULL, naf TEXT, naf25 TEXT, metier TEXT NOT NULL,
  region TEXT, departement TEXT, ville TEXT, nature TEXT, creation TEXT, effectif TEXT, categorie TEXT, etat TEXT, finances TEXT,
  origine TEXT NOT NULL, ajout TEXT NOT NULL, maj TEXT, histoire TEXT, extension TEXT
) STRICT;
CREATE INDEX societe_metier ON societe(metier);
CREATE TABLE organe (
  siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, cle TEXT NOT NULL, nom TEXT NOT NULL, siren_organe TEXT, qualite TEXT NOT NULL, role TEXT NOT NULL,
  investisseur INTEGER NOT NULL DEFAULT 0, vu TEXT NOT NULL, parti TEXT, PRIMARY KEY (siren, cle, role)
) STRICT;
CREATE TABLE annonce (
  id TEXT PRIMARY KEY, siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, date TEXT NOT NULL, famille TEXT NOT NULL, type TEXT NOT NULL,
  precedente TEXT, faits TEXT NOT NULL, lu TEXT NOT NULL
) STRICT;
CREATE INDEX annonce_siren ON annonce(siren, date);
CREATE TABLE exercice (
  siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, cloture TEXT NOT NULL, bilan TEXT NOT NULL, ca REAL, ebe REAL, ebit REAL, rn REAL,
  autonomie REAL, endettement REAL, clients_jours REAL, confidentialite TEXT, PRIMARY KEY (siren, cloture, bilan)
) STRICT;
CREATE TABLE evenement (
  id TEXT PRIMARY KEY, siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, date TEXT NOT NULL, nature TEXT NOT NULL, poids INTEGER NOT NULL,
  detail TEXT NOT NULL, annonce TEXT, lu TEXT NOT NULL
) STRICT;
CREATE INDEX evenement_siren ON evenement(siren, date);
CREATE INDEX evenement_date ON evenement(date, nature);
CREATE TABLE synthese (
  siren TEXT PRIMARY KEY REFERENCES societe ON DELETE CASCADE, cloture TEXT, consolide INTEGER, ca REAL, ebe REAL, ebit REAL, rn REAL,
  croissance REAL, croissance3 REAL, marge REAL, clients_jours REAL, autonomie REAL, masque INTEGER, confidentiel INTEGER,
  inv_depuis TEXT, inv_hausse REAL, inv_nombre INTEGER NOT NULL DEFAULT 0, baisse_date TEXT, baisse REAL, hausse_date TEXT, hausse REAL, double_signe INTEGER NOT NULL DEFAULT 0,
  investisseur TEXT, president TEXT, cloche TEXT NOT NULL, verifie TEXT NOT NULL, nb_cloche INTEGER NOT NULL, grave INTEGER NOT NULL,
  procedure INTEGER NOT NULL DEFAULT 0, fermee INTEGER NOT NULL DEFAULT 0, dernier TEXT, calcule TEXT NOT NULL
) STRICT;
CREATE TABLE compteur (siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, mesure TEXT NOT NULL, jour TEXT NOT NULL, valeur REAL NOT NULL, PRIMARY KEY (siren, mesure, jour)) STRICT;
CREATE TABLE jour (date TEXT PRIMARY KEY, lues INTEGER NOT NULL, retenues INTEGER NOT NULL, societes INTEGER NOT NULL, lu TEXT NOT NULL, nuit INTEGER) STRICT;
CREATE TABLE nuit (id INTEGER PRIMARY KEY, debut TEXT NOT NULL, fin TEXT, etat TEXT NOT NULL, declencheur TEXT NOT NULL, bilan TEXT NOT NULL DEFAULT '{}', erreurs TEXT NOT NULL DEFAULT '[]') STRICT;
CREATE TABLE etat (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL) STRICT;

CREATE TABLE espace (id INTEGER PRIMARY KEY, nom TEXT NOT NULL, cree TEXT NOT NULL, formule TEXT, suspendu INTEGER NOT NULL DEFAULT 0, criteres TEXT NOT NULL, criteres_maj TEXT) STRICT;
CREATE TABLE utilisateur (
  id INTEGER PRIMARY KEY, espace INTEGER NOT NULL REFERENCES espace ON DELETE CASCADE, nom TEXT NOT NULL, courriel TEXT NOT NULL COLLATE NOCASE UNIQUE, mdp TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('responsable','membre')), editeur INTEGER NOT NULL DEFAULT 0, cree TEXT NOT NULL, activite TEXT, visite_precedente TEXT,
  matin INTEGER NOT NULL DEFAULT 1, theme TEXT NOT NULL DEFAULT 'auto'
) STRICT;
CREATE TABLE session (empreinte TEXT PRIMARY KEY, utilisateur INTEGER NOT NULL REFERENCES utilisateur ON DELETE CASCADE, cree TEXT NOT NULL, expire TEXT NOT NULL) STRICT;
CREATE TABLE invitation (
  empreinte TEXT PRIMARY KEY, espace INTEGER NOT NULL REFERENCES espace ON DELETE CASCADE, courriel TEXT NOT NULL, role TEXT NOT NULL, cree TEXT NOT NULL, expire TEXT NOT NULL,
  utilisee TEXT, utilisateur INTEGER REFERENCES utilisateur ON DELETE CASCADE
) STRICT;
CREATE TABLE suivi (
  espace INTEGER NOT NULL REFERENCES espace ON DELETE CASCADE, siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, statut TEXT NOT NULL, depuis TEXT NOT NULL, maj TEXT NOT NULL,
  par TEXT, motif TEXT, PRIMARY KEY (espace, siren)
) STRICT;
CREATE TABLE note (id INTEGER PRIMARY KEY, espace INTEGER NOT NULL REFERENCES espace ON DELETE CASCADE, siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, auteur TEXT NOT NULL, texte TEXT NOT NULL, cree TEXT NOT NULL) STRICT;
CREATE INDEX note_societe ON note(espace, siren);
CREATE TABLE controle (
  espace INTEGER NOT NULL REFERENCES espace ON DELETE CASCADE, siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, cle TEXT NOT NULL, etat TEXT NOT NULL, note TEXT, le TEXT NOT NULL, par TEXT NOT NULL,
  PRIMARY KEY (espace, siren, cle)
) STRICT;
CREATE TABLE lien (
  espace INTEGER NOT NULL REFERENCES espace ON DELETE CASCADE, siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, lie TEXT NOT NULL REFERENCES societe ON DELETE CASCADE,
  cree TEXT NOT NULL, PRIMARY KEY (espace, siren, lie)
) STRICT;
CREATE TABLE dossier (id INTEGER PRIMARY KEY, espace INTEGER NOT NULL REFERENCES espace ON DELETE CASCADE, siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, contenu TEXT NOT NULL, ecrit TEXT NOT NULL, maj TEXT NOT NULL, UNIQUE (espace, siren)) STRICT;
CREATE TABLE courrier (id INTEGER PRIMARY KEY, espace INTEGER NOT NULL REFERENCES espace ON DELETE CASCADE, jour TEXT NOT NULL, objet TEXT NOT NULL, contenu TEXT NOT NULL, etat TEXT NOT NULL, cree TEXT NOT NULL, UNIQUE (espace, jour)) STRICT;
CREATE TABLE essai (cle TEXT NOT NULL, quand INTEGER NOT NULL) STRICT;
CREATE INDEX essai_cle ON essai(cle, quand);
`,
  `
ALTER TABLE synthese ADD COLUMN filiale TEXT;
`,
  `
ALTER TABLE societe ADD COLUMN comptes TEXT;
UPDATE societe SET comptes = histoire;
`,
  `
ALTER TABLE suivi ADD COLUMN qui INTEGER REFERENCES utilisateur ON DELETE SET NULL;
ALTER TABLE suivi ADD COLUMN suite TEXT;
ALTER TABLE suivi ADD COLUMN echeance TEXT;
ALTER TABLE suivi ADD COLUMN source TEXT;
ALTER TABLE suivi ADD COLUMN precision TEXT;
ALTER TABLE suivi ADD COLUMN ecartee TEXT;
ALTER TABLE suivi ADD COLUMN retour TEXT;
ALTER TABLE suivi ADD COLUMN repere TEXT;
UPDATE suivi SET precision = motif, motif = NULL;
UPDATE suivi SET statut = CASE statut WHEN 'discussion' THEN 'discussion' WHEN 'ecartee' THEN 'ecartee' WHEN 'contactee' THEN 'a_contacter' ELSE 'a_regarder' END;
UPDATE suivi SET motif = 'autre', ecartee = substr(maj, 1, 10) WHERE statut = 'ecartee';
CREATE TABLE etape (
  id INTEGER PRIMARY KEY, espace INTEGER NOT NULL REFERENCES espace ON DELETE CASCADE, siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE,
  de TEXT, vers TEXT NOT NULL, motif TEXT, par TEXT, quand TEXT NOT NULL, avant TEXT
) STRICT;
CREATE INDEX etape_espace ON etape(espace, quand);
CREATE TABLE pile (
  id INTEGER PRIMARY KEY, espace INTEGER NOT NULL REFERENCES espace ON DELETE CASCADE, siren TEXT NOT NULL, nom TEXT, consigne TEXT NOT NULL,
  etat TEXT NOT NULL DEFAULT 'attente', cree TEXT NOT NULL, fait TEXT, UNIQUE (espace, siren)
) STRICT;
`,
  `
ALTER TABLE societe ADD COLUMN effectif_annee TEXT;
ALTER TABLE societe ADD COLUMN conventions TEXT;
ALTER TABLE societe ADD COLUMN declare_index INTEGER NOT NULL DEFAULT 0;
ALTER TABLE societe ADD COLUMN bilans TEXT;
ALTER TABLE societe ADD COLUMN complete TEXT;
CREATE TABLE liasse (
  siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, cloture TEXT NOT NULL, bilan TEXT NOT NULL, confidentialite TEXT, lignes BLOB NOT NULL, PRIMARY KEY (siren, cloture, bilan)
) STRICT;
CREATE TABLE groupe (
  siren TEXT PRIMARY KEY REFERENCES societe ON DELETE CASCADE, lei TEXT NOT NULL, a_jour INTEGER NOT NULL, maj TEXT, directe TEXT, ultime TEXT
) STRICT;
CREATE TABLE marche (
  cle TEXT PRIMARY KEY, siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, date TEXT NOT NULL, publie TEXT, acheteur TEXT NOT NULL, objet TEXT NOT NULL,
  montant REAL, mois INTEGER, a_plusieurs INTEGER NOT NULL DEFAULT 0, cadre INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX marche_siren ON marche(siren, date);
CREATE TABLE acheteur (siren TEXT PRIMARY KEY, nom TEXT NOT NULL) STRICT;
CREATE TABLE effectif_declare (siren TEXT PRIMARY KEY REFERENCES societe ON DELETE CASCADE, annee TEXT NOT NULL, min INTEGER NOT NULL, max INTEGER) STRICT;
CREATE TABLE source (cle TEXT PRIMARY KEY, publie TEXT, lu TEXT, essai TEXT, erreur TEXT, societes INTEGER, detail TEXT NOT NULL DEFAULT '{}') STRICT;
UPDATE societe SET maj = NULL;
DELETE FROM etat WHERE cle = 'univers';
ALTER TABLE synthese ADD COLUMN bilan_le TEXT;
ALTER TABLE synthese ADD COLUMN tresorerie REAL;
ALTER TABLE synthese ADD COLUMN dettes REAL;
ALTER TABLE synthese ADD COLUMN nette REAL;
ALTER TABLE synthese ADD COLUMN avance REAL;
ALTER TABLE synthese ADD COLUMN export REAL;
`,
  `
CREATE TABLE gestion (siren TEXT PRIMARY KEY, numero TEXT NOT NULL, nom TEXT NOT NULL, depuis TEXT) STRICT;
ALTER TABLE synthese ADD COLUMN entrees TEXT NOT NULL DEFAULT '[]';
ALTER TABLE synthese ADD COLUMN inv_preuve TEXT;
ALTER TABLE synthese ADD COLUMN inv_agree INTEGER NOT NULL DEFAULT 0;
ALTER TABLE synthese ADD COLUMN prix REAL;
ALTER TABLE synthese ADD COLUMN prix_le TEXT;
ALTER TABLE synthese ADD COLUMN facture REAL;
ALTER TABLE synthese ADD COLUMN facture_hausse REAL;
ALTER TABLE organe DROP COLUMN investisseur;
`,
  `
CREATE TABLE acte (
  id INTEGER PRIMARY KEY, espace INTEGER NOT NULL REFERENCES espace ON DELETE CASCADE, siren TEXT NOT NULL REFERENCES societe ON DELETE CASCADE, empreinte TEXT NOT NULL,
  taille INTEGER NOT NULL, pages INTEGER, protege INTEGER NOT NULL DEFAULT 0, depot TEXT, etat TEXT NOT NULL CHECK (etat IN ('a_lire','lecture','a_relire','valide')), lance TEXT, erreur TEXT,
  lu TEXT, contenu TEXT NOT NULL, accepte INTEGER NOT NULL DEFAULT 0, cout REAL NOT NULL DEFAULT 0, par TEXT NOT NULL, cree TEXT NOT NULL, valide_par TEXT, valide TEXT, UNIQUE (espace, siren, empreinte)
) STRICT;
CREATE TABLE acte_pdf (acte INTEGER PRIMARY KEY REFERENCES acte ON DELETE CASCADE, corps BLOB NOT NULL, depuis TEXT NOT NULL) STRICT;
ALTER TABLE espace ADD COLUMN lectures INTEGER NOT NULL DEFAULT 0;
ALTER TABLE espace ADD COLUMN lectures_mois TEXT;
`,
  `
-- La durée du dernier exercice, et de celui d'avant, quand ce n'est pas douze mois
ALTER TABLE synthese ADD COLUMN mois INTEGER;
ALTER TABLE synthese ADD COLUMN mois_avant INTEGER;
`,
  `
-- Le groupe entier, quand une seule année de ses comptes est publique : à côté des comptes de la société seule, jamais à leur place
ALTER TABLE synthese ADD COLUMN groupe_le TEXT;
ALTER TABLE synthese ADD COLUMN groupe_ca REAL;
ALTER TABLE synthese ADD COLUMN groupe_ebit REAL;
ALTER TABLE synthese ADD COLUMN groupe_rn REAL;
`,
  `
-- Les sociétés qui président celles qu'on suit, sans être suivies elles-mêmes. On n'en garde que le capital.
CREATE TABLE tete (siren TEXT PRIMARY KEY, nom TEXT NOT NULL, histoire TEXT) STRICT;
CREATE TABLE annonce_tete (id TEXT PRIMARY KEY, siren TEXT NOT NULL REFERENCES tete ON DELETE CASCADE, date TEXT NOT NULL, famille TEXT NOT NULL, type TEXT NOT NULL, precedente TEXT, faits TEXT NOT NULL, lu TEXT NOT NULL) STRICT;
CREATE INDEX annonce_tete_siren ON annonce_tete(siren);
CREATE TABLE evenement_tete (id TEXT PRIMARY KEY, siren TEXT NOT NULL REFERENCES tete ON DELETE CASCADE, date TEXT NOT NULL, nature TEXT NOT NULL, poids INTEGER NOT NULL, detail TEXT NOT NULL, annonce TEXT, lu TEXT NOT NULL) STRICT;
CREATE INDEX evenement_tete_siren ON evenement_tete(siren, date);
CREATE INDEX organe_tete ON organe(siren_organe);
`,
];

export class PlacePrise extends Error {}
export class Base {
  constructor(chemin) {
    if (chemin !== ":memory:") fs.mkdirSync(path.dirname(chemin), { recursive: true });
    this.chemin = chemin;
    this.db = new DatabaseSync(chemin, { timeout: 8000, enableForeignKeyConstraints: true });
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -16000;");
    this.requetes = new Map();
    this.version = 0; // change quand ce programme modifie les données publiques
    let v = this.db.prepare("PRAGMA user_version").get().user_version;
    try {
      for (; v < VERSIONS.length; v++)
        this.transaction(() => {
          this.db.exec(VERSIONS[v]);
          this.db.exec(`PRAGMA user_version = ${v + 1}`);
        });
    } catch (e) {
      this.db.close();
      throw e;
    } // la base reste telle qu'elle était, et le fichier est rendu
  }
  q(sql) {
    let r = this.requetes.get(sql);
    if (!r) {
      r = this.db.prepare(sql);
      this.requetes.set(sql, r);
    }
    return r;
  }
  un(sql, ...p) {
    return this.q(sql).get(...p);
  }
  tous(sql, ...p) {
    return this.q(sql).all(...p);
  }
  faire(sql, ...p) {
    return this.q(sql).run(...p);
  }
  valeur(sql, ...p) {
    const l = this.q(sql).get(...p);
    return l ? Object.values(l)[0] : undefined;
  }
  transaction(f) {
    if (this.dedans) return f();
    this.db.exec("BEGIN IMMEDIATE");
    this.dedans = true;
    try {
      const r = f();
      this.db.exec("COMMIT");
      return r;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    } finally {
      this.dedans = false;
    }
  }
  etat(cle) {
    return this.valeur("SELECT valeur FROM etat WHERE cle = ?", cle);
  }
  noter(cle, valeur) {
    this.faire("INSERT INTO etat VALUES (?, ?) ON CONFLICT DO UPDATE SET valeur = excluded.valeur", cle, String(valeur));
  }
  source(cle) {
    const x = this.un("SELECT * FROM source WHERE cle = ?", cle);
    return x ? { ...x, detail: JSON.parse(x.detail) } : null;
  }
  // Le carnet des sources : ce que chacune a publié, quand on l'a lue en entier pour la dernière fois, et ce qui a raté depuis.
  noterSource(cle, { publie, societes, detail, erreur = null }) {
    const t = instant();
    this.faire("INSERT INTO source (cle, essai) VALUES (?, ?) ON CONFLICT DO UPDATE SET essai = excluded.essai", cle, t);
    this.faire("UPDATE source SET erreur = ?, lu = CASE WHEN ? IS NULL THEN ? ELSE lu END WHERE cle = ?", erreur, erreur, t, cle);
    for (const [colonne, v] of [
      ["publie", publie],
      ["societes", societes],
      ["detail", detail && JSON.stringify(detail)],
    ])
      if (v != null) this.faire(`UPDATE source SET ${colonne} = ? WHERE cle = ?`, v, cle);
  }
  // Un seul lecteur de nuit à la fois. Le verrou dit quel programme lit : s'il n'existe plus, ou se tait depuis 40 minutes, la place est libre.
  enLecture() {
    const [quand, programme] = (this.etat("verrou") || "").split(" ");
    if (!quand || !(Date.now() - Date.parse(quand) < 40 * 60e3)) return false;
    if (programme)
      try {
        process.kill(+programme, 0);
      } catch (e) {
        return e.code === "EPERM";
      }
    return true;
  }
  // Un lecteur endormi plus de 40 minutes a pu perdre sa place : à son réveil il s'arrête, et ne touche pas au verrou de l'autre.
  tenir() {
    if (
      !this.faire("UPDATE etat SET valeur = ? WHERE cle = 'verrou' AND valeur LIKE ?", `${instant()} ${this.marque}`, `% ${this.marque}`)
        .changes
    )
      throw new PlacePrise("une autre lecture a pris la place");
  }
  verrouiller() {
    return this.transaction(() => {
      if (this.enLecture()) return false;
      this.marque = `${process.pid} ${randomUUID()}`;
      this.noter("verrou", `${instant()} ${this.marque}`);
      this.faire("UPDATE nuit SET etat = 'interrompue' WHERE etat = 'en cours'"); // celle qui n'a pas pu finir
      return true;
    });
  }
  liberer() {
    this.faire("DELETE FROM etat WHERE cle = 'verrou' AND valeur LIKE ?", `% ${this.marque}`);
  }
  // La copie s'écrit à côté et ne prend le nom du jour qu'une fois entière : arrêtée au milieu, elle ne remplace rien.
  async sauvegarder(garder = 7) {
    const dossier = path.join(path.dirname(this.chemin), "sauvegardes"),
      fichier = path.join(dossier, `veilleur-${jourLocal()}.sqlite`),
      enCours = path.join(dossier, "en-cours.sqlite");
    // les fichiers d'à côté aussi : SQLite appliquerait à la nouvelle copie ce qu'une ancienne a laissé
    const effacer = (f, ...suites) => {
        for (const x of suites) fs.rmSync(f + x, { force: true });
      },
      RESTES = ["-journal", "-wal", "-shm"];
    fs.mkdirSync(dossier, { recursive: true });
    effacer(enCours, "", ...RESTES);
    await backup(this.db, enCours);
    // un acte déposé n'est là que le temps d'être relu : la copie part sans son PDF
    const copie = new DatabaseSync(enCours);
    try {
      if (copie.prepare("SELECT 1 FROM acte_pdf LIMIT 1").get()) copie.exec("DELETE FROM acte_pdf; VACUUM");
    } finally {
      copie.close();
    }
    effacer(fichier, ...RESTES);
    fs.renameSync(enCours, fichier);
    const vieux = fs
      .readdirSync(dossier)
      .filter((f) => /^veilleur-\d{4}-\d\d-\d\d\.sqlite$/.test(f))
      .sort()
      .slice(0, -garder);
    for (const f of vieux) fs.unlinkSync(path.join(dossier, f));
    return fichier;
  }
  fermer() {
    this.requetes.clear();
    this.db.close();
  }
}
export const ouvrir = (chemin = path.join(DONNEES, "veilleur.sqlite")) => new Base(chemin);
