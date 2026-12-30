// Les conventions collectives les plus fréquentes chez les sociétés suivies. Noms courts tirés de la liste officielle de la DILA (fonds KALI).
const NOMS = {
  "1486": "Syntec, bureaux d'études", "3248": "Métallurgie", "1516": "Organismes de formation", "2098": "Prestataires de services", "1480": "Journalistes", "2148": "Télécommunications", "3245": "Voyages et guides",
  "2198": "Commerce à distance", "2412": "Films d'animation", "3097": "Production de films", "3230": "Presse spécialisée", "0176": "Industrie pharmaceutique", "0086": "Publicité", "1880": "Négoce de l'ameublement",
  "2216": "Commerce alimentaire", "2247": "Courtage d'assurances", "2642": "Production audiovisuelle", "1922": "Radiodiffusion", "1982": "Matériel médical", "2121": "Édition", "2372": "Distribution directe", "3241": "Télédiffusion",
};
export const convention = c => NOMS[c] || `n° ${Number(c)}`;
