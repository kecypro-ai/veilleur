# Habillage de Veilleur

**L'idée.** Le haut de page est la nuit, la page est le jour. Une seule couleur vive, l'ambre d'une fenêtre allumée : elle ne sert que pour ce qui est nouveau, ou pour l'endroit où l'on se trouve.

**Couleurs.** Toutes dans `public/style.css`, en tête de fichier, une fois pour le clair et une fois pour le sombre. Le thème sombre est écrit deux fois (choisi à la main, ou celui de l'appareil). Rouge brique pour un problème, toujours avec une icône et des mots.

**Lettres.** Hanken Grotesk, livrée avec le logiciel (licence libre dans `public/OFL.txt`). Tailles en rem : 0,8125 / 0,875 / 0,9375 (texte) / 1,0625 / 1,25 / 1,5 / 1,875.

**Formes.** Des filets fins entre les lignes, pas de cartes. Coins de 8 px pour les boutons et les champs, 12 px pour un dossier. Une ombre seulement pour le menu et les panneaux.

**Dessins.** Bleu pour une hausse, orange pour une baisse, étiquettes à l'encre. Barres fines, une seule échelle, un tableau à côté pour les chiffres exacts.

## Le mouvement
**L'idée.** Une chose devient une autre : la fenêtre qui s'allume, le nom qui passe de la liste à la fiche. Rien n'apparaît de nulle part.

1. **Liste vers fiche.** Le nom et sa fenêtre voyagent jusqu'au titre. La touche Retour les ramène à la même ligne.
2. **Écarter.** La ligne se replie, « Annuler » reste, les autres glissent à leur place.
3. **Suivre.** La fenêtre se remplit d'ambre, le bouton devient le choix de l'étape.
4. **Panneaux.** Ils grandissent depuis leur bouton, ou montent du bas sur téléphone.
5. **Attendre.** Une lecture ou un ajout montre où il en est.
6. **La nuit.** Une fois par jour, les fenêtres s'allument l'une après l'autre.

**Les règles.**
- 120 à 250 ms pour ce qui est fréquent, 500 ms au plus pour ce qui est rare. On sort plus vite qu'on n'entre.
- Seuls la position, la taille et la transparence bougent. Jamais ce qu'on est en train de lire.
- Rien ne bouge au clavier, ni quand on filtre.
- Un geste interrompt toujours un mouvement.
- Tout marche sans mouvement (réglage « réduire les animations »), sans JavaScript, et dans un navigateur ancien.

`tests/style.test.mjs` vérifie les contrastes, les deux thèmes sombres, les durées, ce qui a le droit de bouger, la licence des lettres et les mots interdits.
