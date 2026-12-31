#!/usr/bin/env node
// Entrée unique : node veilleur.mjs ouvrir | serveur | nuit | liste | completer | ajouter SIREN… | relire | etat
process.env.TZ ||= "Europe/Paris"; // les annonces et les nuits sont à l'heure de Paris, même hébergé ailleurs
process.removeAllListeners("warning"); // node:sqlite s'annonce encore comme expérimental
process.on("warning", (a) => {
  if (a.name !== "ExperimentalWarning") console.warn(a.message);
});
import fs from "node:fs";
import path from "node:path";
try {
  process.loadEnvFile(new URL(".env", import.meta.url));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
} // les réglages de config.mjs, si le fichier existe
const { DONNEES } = await import("./src/config.mjs");
const { ouvrir } = await import("./src/base.mjs");
const [commande = "serveur", ...options] = process.argv.slice(2);

// Au-delà de 200 sociétés, c'est un premier remplissage : la nuit s'en charge.
async function completerNouvelles(b) {
  const { aCompleter, completer } = await import("./src/moteur.mjs"),
    l = aCompleter(b);
  if (l.length && l.length <= 200) for (const e of await completer(b, l)) console.log(e);
}

if (commande === "nuit") {
  const { lireNuit, veiller } = await import("./src/nuit.mjs");
  const { duree, entier, instant } = await import("./src/outils.mjs");
  const journal = path.join(DONNEES, "journal.txt");
  fs.mkdirSync(DONNEES, { recursive: true });
  if (fs.existsSync(journal) && fs.statSync(journal).size > 2e6) fs.renameSync(journal, journal + ".ancien");
  const dire = (t) => {
    const l = `${instant()}  ${t}`;
    fs.appendFileSync(journal, l + "\n");
    console.log(l);
  };
  let b, r; // personne ne regarde la nuit : ce qui l'empêche de commencer s'écrit aussi
  try {
    b = ouvrir();
    dire("Lecture lancée");
    r = await (options.includes("--planifiee") ? veiller(b, { declencheur: "nuit", dire }) : lireNuit(b, { dire }));
  } catch (e) {
    dire(`Lecture impossible : ${e.message}`);
    process.exit(1);
  }
  dire(
    r.occupe
      ? "Une autre lecture est déjà en cours"
      : `Lecture ${r.etat} en ${duree(r.ms)} : ${entier(r.bilan.lues)} annonces, ${entier(r.bilan.societes)} sociétés touchées, ${entier(r.bilan.nouvelles)} nouvelles, ${r.erreurs.length} erreur(s)`,
  );
  for (const e of r.erreurs || []) dire(`  ${e}`);
  b.fermer();
  process.exit(r.etat === "echec" ? 1 : 0);
} else if (commande === "liste") {
  const { viderPile } = await import("./src/liste.mjs"); // les sociétés d'une liste collée, lues une par une
  const b = ouvrir();
  await viderPile(b, { dire: (t) => console.log(t) });
  await completerNouvelles(b);
  b.fermer();
} else if (commande === "completer") {
  // les autres sources, pour les sociétés qui viennent d'arriver
  const b = ouvrir();
  await completerNouvelles(b);
  b.fermer();
} else if (commande === "ajouter") {
  const { ajouterSociete } = await import("./src/moteur.mjs");
  const b = ouvrir();
  for (const s of options) {
    const r = await ajouterSociete(b, s.replace(/\D/g, ""));
    console.log(
      s,
      r ? (r.refus ? "entreprise individuelle, refusée" : r.nouvelle ? "ajoutée" : "déjà là") : "introuvable",
      ...(r?.erreurs || []),
    );
  }
  await completerNouvelles(b);
  b.fermer();
} else if (commande === "relire") {
  const { relireTout } = await import("./src/moteur.mjs");
  const b = ouvrir();
  if (!b.verrouiller()) {
    console.error("Une lecture est déjà en cours.");
    process.exit(1);
  }
  try {
    const r = await relireTout(
      b,
      (t) => console.log(t),
      () => b.tenir(),
    );
    console.log(`${r.societes} sociétés recalculées, ${r.erreurs.length} erreur(s)`, ...r.erreurs);
  } finally {
    b.liberer();
    b.fermer();
  }
} else if (commande === "etat") {
  const b = ouvrir();
  for (const t of [
    "societe",
    "annonce",
    "exercice",
    "liasse",
    "groupe",
    "marche",
    "effectif_declare",
    "evenement",
    "tete",
    "synthese",
    "jour",
    "nuit",
    "espace",
    "utilisateur",
    "acte",
  ])
    console.log(t.padEnd(12), b.valeur(`SELECT count(*) FROM ${t}`));
  console.log(b.tous("SELECT * FROM etat"), b.tous("SELECT * FROM source"));
  b.fermer();
} else if (commande === "serveur") {
  const { PORT } = await import("./src/config.mjs"),
    { demarrer } = await import("./src/serveur.mjs");
  try {
    await demarrer();
    if (process.stdout.isTTY) console.log("Gardez cette fenêtre, vous pouvez la réduire. La fermer arrête Veilleur.");
  } catch (e) {
    if (e.code !== "EADDRINUSE") throw e;
    console.error(`Le port ${PORT} est déjà pris : Veilleur est peut-être déjà ouvert.`);
    process.exit(1);
  }
} else if (commande === "ouvrir") {
  // le double-clic : démarre Veilleur s'il dort, puis montre la page
  const { ADRESSE, PORT, RACINE } = await import("./src/config.mjs"),
    { spawn } = await import("node:child_process"),
    pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const eveille = async () => {
    try {
      const x = await (await fetch(`http://127.0.0.1:${PORT}/sante`, { signal: AbortSignal.timeout(2500) })).json();
      return x.ok === true && "dernier" in x;
    } catch {
      return false;
    }
  };
  const lancer = (programme, options, plus = {}) =>
    new Promise((ok, non) =>
      spawn(programme, options, { cwd: RACINE, detached: true, stdio: "ignore", ...plus })
        .once("error", non)
        .once("spawn", function () {
          this.unref();
          ok();
        }),
    );
  if (!(await eveille())) {
    console.log("Veilleur s'ouvre...");
    // sous Windows, le serveur a sa propre fenêtre, réduite dans la barre des tâches : la fermer l'arrête
    if (process.platform === "win32")
      await lancer("cmd.exe", ["/d", "/c", `start "Veilleur" /min "${process.execPath}" veilleur.mjs serveur`], {
        windowsVerbatimArguments: true,
        windowsHide: true,
      });
    else await lancer(process.execPath, ["veilleur.mjs", "serveur"]);
    let pret = false;
    for (let i = 0; i < 60 && !pret; i++) {
      await pause(250);
      pret = await eveille();
    }
    if (!pret) {
      console.error(
        `Veilleur ne répond pas. Un autre programme occupe peut-être le port ${PORT}.\nPour voir ce qui bloque, ouvrez un terminal dans ${RACINE} et tapez : node veilleur.mjs serveur`,
      );
      process.exit(1);
    }
  }
  const [voir, ...suite] =
    process.platform === "win32"
      ? ["rundll32.exe", "url.dll,FileProtocolHandler", ADRESSE]
      : process.platform === "darwin"
        ? ["open", ADRESSE]
        : ["xdg-open", ADRESSE];
  if (options.includes("--sans-page")) console.log(`Veilleur est ouvert : ${ADRESSE}`);
  else await lancer(voir, suite);
  process.exit(0);
} else {
  console.error(`Commande inconnue : ${commande}. Essayer : ouvrir, serveur, nuit, liste, completer, ajouter, relire, etat`);
  process.exit(2);
}
