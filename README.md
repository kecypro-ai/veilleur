# Veilleur

Chaque nuit, Veilleur lit les annonces légales et sept autres sources publiques. Le matin, il dit quelles sociétés rentables du logiciel et du numérique ont bougé en France, et pourquoi les regarder.

Je m'intéresse au métier d'investisseur. Veilleur part d'une question : que peut-on savoir d'une société non cotée avec des données publiques seulement, sans rien acheter ?

*Veilleur reads French legal notices and seven other open data sources every night, then shows which profitable tech companies moved and why an investor should look. It estimates the price paid in funding rounds from public balance sheets, and re-checks every figure before showing it. Node.js and SQLite, no dependency. Interface in French.*

![La page du matin : dix sociétés ont bougé, avec le fait, sa date et l'annonce officielle](docs/images/matin.webp)

**[Veilleur en images : le PDF de 6 pages](docs/veilleur-en-images.pdf)**

| | |
|---|---|
| Sociétés suivies | près de 3 500 |
| Sources | 8, publiques et gratuites |
| Annonces lues dans la nuit du 29 au 30 décembre 2026 | 13 095 |
| Bilans recomptés | 22 923 |
| Essais automatiques | 287 |

## Retrouver le prix payé par un investisseur

Quand un fonds entre dans une société non cotée, le prix est rarement publié. Il laisse pourtant deux traces publiques :

1. l'annonce légale donne le capital avant et après, donc la part des actions créées ;
2. le bilan suivant montre l'argent entré, en capital et en prime d'émission.

> valeur de toute la société (*post-money*) = argent entré ÷ part des actions nouvelles

Exemple avec 74Software, en octobre 2024 : 126,6 M€ entrés pour 27,3 % d'actions nouvelles, soit **464 M€**. La société est cotée, le vrai prix est donc connu : 29 746 194 actions à 16,10 €, soit **479 M€**.

![La fiche de 74Software : 126,6 M€ entrés pour 27,3 % d'actions nouvelles, au moins 464 M€ pour toute la société](docs/images/capital.webp)

Ce calcul a été comparé à six opérations dont le prix est public. Il tombe toujours en dessous, de 3 à 17 %. Voici les cinq sociétés du lot qui étaient en bourse :

| Société | Opération | Calculé avec les bilans | Prix public | Écart |
|---|---|---:|---:|---:|
| 74Software | augmentation de capital, 2024 | 464,1 M€ | 478,9 M€ | −3 % |
| Cast | placement privé, 2018 | 64,2 M€ | 67,6 M€ | −5 % |
| Valneva | placement privé, 2018 | 323,3 M€ | 345,4 M€ | −6 % |
| Voluntis | introduction en bourse, 2018 | 95,3 M€ | 105,9 M€ | −10 % |
| Inventiva | placement privé, 2018 | 124,5 M€ | 141,5 M€ | −12 % |

L'écart va toujours dans le même sens pour deux raisons : les frais de l'opération sont déduits de la prime, et des salariés achètent parfois des actions moins cher la même année. D'où le « au moins ». Quand les chiffres ne concordent pas, Veilleur ne donne pas de prix et dit ce qui manque.

## Ne pas croire un chiffre trop vite

![Le haut de la fiche de 74Software : chiffres clés, raisons de la regarder, mouvements du capital](docs/images/fiche.webp)

- **Chaque bilan est recompté.** L'actif doit égaler le passif, et chaque total ses lignes. Sur 22 923 bilans, 95 % tombent juste partout. Pour les autres, le chiffre douteux n'est pas montré.
- **Deux sources qui ne se copient pas.** Le capital du bilan est comparé à celui des annonces légales. Ils sont d'accord dans 96 % des cas, sur 17 996 bilans.
- **Une supposition reste une supposition.** « Un investisseur est probablement là » n'est jamais écrit comme un fait.
- **Pas de nom de personne.** Ils sont retirés dès la lecture. Dans le doute, Veilleur se tait, même si c'est une société qui porte ce nom. Seules les sociétés suivies gardent le leur.

## L'IA recopie, les calculs vérifient, une personne signe

Le nombre d'actions et leur prix exact sont dans les actes déposés au greffe, des PDF souvent scannés. Claude les lit et remplit un tableau, avec la page de chaque chiffre. Veilleur refait ensuite les calculs : les actions multipliées par leur valeur doivent donner le capital, le capital doit être celui de l'annonce légale, l'argent payé doit se retrouver au bilan. Rien n'arrive sur la fiche avant qu'une personne ait relu et validé.

![Un acte à gauche, le tableau rempli par l'IA à droite, 12 calculs justes](docs/images/acte.webp)

*La société et l'acte de cette image sont inventés.*

Sur trois vrais documents, deux actes et des comptes annuels de 90 pages, la lecture n'a pas fait d'erreur de chiffre. C'est peu, d'où la relecture.

## Ce qu'il ne sait pas faire

- **Dire qui détient une société.** Aucun registre public ne donne les actionnaires d'une SAS. La liste est souvent dans les comptes complets, un PDF à déposer soi-même.
- **Voir une vente entre deux actionnaires.** Cet argent ne passe pas par la société, il n'apparaît pas au bilan.
- **Lire des comptes confidentiels.** Beaucoup de petites sociétés gardent les leurs.
- **Prédire une vente.** Il montre des faits datés, à une personne d'en juger.
- **Reconnaître tous les noms de personnes.** Il s'appuie sur la liste des prénoms de l'Insee : un prénom absent de cette liste peut passer. Une relecture du code, fin décembre 2026, en a trouvé 14 dans la base. Les règles ont été resserrées et ces noms effacés.
- **Tourner en ligne.** Il fonctionne sur un ordinateur. Ce qui manque pour l'héberger est listé dans [`securite.md`](securite.md).

## L'essayer

Il faut Node.js 24 ou plus récent, et rien d'autre.

```sh
git clone https://github.com/kecypro-ai/veilleur.git
cd veilleur
node veilleur.mjs nuit
node veilleur.mjs ouvrir
```

`nuit` lit les sources et remplit la base. La première fois, cela prend une vingtaine de minutes, pour environ 150 Mo. `ouvrir` montre la page dans le navigateur. Tout se lit sans compte.

## Dans le code

Node.js seul, aucune bibliothèque. Les pages sont écrites par le serveur, la base est en SQLite.

| Dossier | Contenu |
|---|---|
| `src/sources` | la lecture de chaque source |
| `src/lecture.mjs`, `liasse.mjs`, `exercices.mjs`, `calculs.mjs` | des annonces et des bilans vers des faits vérifiés |
| `src/prix.mjs` | le prix payé, retrouvé avec deux bilans |
| `src/actes.mjs`, `lecteur.mjs`, `claude-local.mjs` | les actes : lecture par l'IA, calculs, validation |
| `src/suivi.mjs`, `retour.mjs`, `selection.mjs` | ce qu'une équipe suit, écarte, et ce qui revient |
| `src/vues`, `public` | les pages et leur apparence |
| `tests` | 287 essais, sans internet |

À lire aussi : le [mode d'emploi](docs/mode-d-emploi.md), [pour qui et pourquoi](PRODUCT.md), les [règles d'apparence](DESIGN.md) et la [sécurité](securite.md).

Le développement est assisté par IA, avec Claude Code.

## Licence

© 2026 Kecy Khan. Le code est public pour être lu et essayé, pas pour être repris : voir [`LICENSE`](LICENSE). Les données viennent de sources publiques sous Licence Ouverte. La police Hanken Grotesk a sa propre licence libre, dans [`public/OFL.txt`](public/OFL.txt).
