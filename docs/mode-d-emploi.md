# Mode d'emploi de Veilleur

La présentation est dans le [README](../README.md).

## L'ouvrir
Sous Windows, double-cliquer sur `Veilleur.cmd`. Ailleurs, lancer `node veilleur.mjs ouvrir`. La page s'ouvre dans le navigateur, à l'adresse http://localhost:5240.

La toute première fois, lancer d'abord `node veilleur.mjs nuit` : cette lecture remplit la base et prend une vingtaine de minutes, pour environ 150 Mo. Les suivantes prennent une minute environ.

- Il s'ouvre sur « Ce matin », sans compte. Tout se lit : sociétés, fiches, critères, nuits. Les critères d'une visite restent dans le navigateur.
- Un compte n'est demandé que pour garder quelque chose : suivre une société, l'écarter, la noter, déposer un acte ou des comptes. « Suivre » mène à la création du compte, et la société est suivie dès qu'il existe.
- Une petite fenêtre « Veilleur » reste réduite dans la barre des tâches. La fermer arrête le logiciel.
- Il faut Node.js, version 24 ou plus. Rien d'autre à installer.

## La lecture de nuit
Elle part chaque nuit à 3 h 30, même si le logiciel est fermé. Si l'ordinateur dort, elle part à son réveil.

Elle attend d'abord internet, une heure au plus. S'il manque une source, elle recommence dans l'heure qui suit, trois fois au plus. Si l'ordinateur s'est rendormi au milieu, une nouvelle lecture commence. Ce qui a été lu ne se relit pas.

Dans PowerShell, depuis le dossier de Veilleur :

| Pour | Commande |
|---|---|
| L'installer, ou la réinstaller | `.\installer-nuit.ps1` |
| Changer l'heure | `.\installer-nuit.ps1 -Heure 05:00` |
| L'arrêter | `.\installer-nuit.ps1 -Enlever` |
| Lire tout de suite | `node veilleur.mjs nuit` |

Ce qu'elle a lu se voit dans le logiciel, page « Nuits », et dans `data\journal.txt` (heures universelles : une ou deux heures de moins qu'à Paris).

## Les sources
| Source | Ce qu'elle apporte | Relue |
|---|---|---|
| BODACC, annonces légales | capital, présidence, conseil, ventes, fusions, procédures, dépôts de comptes | chaque nuit |
| Registre national des entreprises | nom, métier, ville, sociétés dirigeantes, effectif, conventions collectives | chaque semaine, une fiche tous les 30 jours |
| Chiffres clés des comptes déposés, INPI et BCE | CA, EBE, EBIT, résultat net | quand le fichier change |
| Bilans ligne par ligne, Signaux Faibles | trésorerie, dettes, fonds propres, export, encaissé d'avance | quand le fichier change |
| Registre mondial des entreprises, GLEIF | maison mère déclarée | chaque semaine |
| Marchés publics, ministère de l'Économie | contrats gagnés et acheteurs | quand le fichier change |
| Index Egapro, ministère du Travail | tranche d'effectif déclarée | chaque mois |
| Sociétés de gestion agréées, AMF | lesquelles, au conseil ou à la présidence, gèrent vraiment des fonds | chaque semaine |
| WordPress.org | installations d'une extension | chaque nuit, si l'extension est renseignée |

Tout est public, gratuit, sans clé, et relié par le numéro SIREN exact. Chaque bilan passe huit contrôles de calcul. Son capital est comparé à celui des annonces légales : c'est la seule vérification par une source indépendante. Un chiffre dont la somme est fausse n'est pas montré.

Les noms de personnes sont retirés à la lecture. Pour les reconnaître, Veilleur s'appuie sur la liste des prénoms de l'Insee, rangée dans `src/prenoms.mjs`. Dans le doute, il se tait.

## Ce qu'il calcule
| Calcul | Règle |
|---|---|
| Croissance | Entre deux exercices de douze mois, sur le même périmètre. La durée se déduit des dates de clôture. Sinon, « n.s. » et la raison. |
| Croissance par rachat | Une fusion ou un achat de fonds annoncé dans l'exercice est mis en face de la hausse du CA. |
| Prix payé | L'argent entré au bilan, divisé par la part des actions créées. Seulement si tout concorde. Comparé à six prix publics : de 3 à 17 % en dessous. |
| Groupe entier | Quand une seule année de comptes de groupe est publique, récente et nettement plus grosse, elle s'affiche à côté. Les critères, eux, jugent les comptes de la société seule. |
| Société présidente | Quand une société en préside une autre, son capital est lu aussi. Une baisse est dite à part, jamais comme un fait de la société suivie, et sans supposer d'investisseur. Seuls les montants du capital sont gardés. |
| Facturé | Le CA, plus la hausse des abonnements encaissés d'avance. |
| Dette sans nom de prêteur | Quand plus de la moitié de la dette est dans la case « divers » du bilan, Veilleur le dit, avec les indices qu'il a : emprunt participatif déclaré, intérêts payés, société au-dessus d'elle. Il ne nomme jamais un prêteur qu'il ne connaît pas. |
| Sens d'une fusion | Quatre lectures du texte. Si elles se contredisent, Veilleur ne dit pas qui disparaît. |

Un prix se rapporte au CA du groupe quand il a des comptes consolidés, sinon à celui de la société. Le détail, et ce que valent ces signes, est dans le logiciel, page « Sources et limites ».

## Lire un acte, ou des comptes complets
Sur la fiche d'une société, « Lire un acte ou des comptes ». Déposer le PDF, pris sur Pappers (gratuit, sans compte) ou sur data.inpi.fr (gratuit, avec un compte). Les plus récents ne sont parfois que chez Infogreffe, qui les vend quelques euros. Le tableau se remplit à la main ou par l'IA, Veilleur refait les calculs, une personne valide. Rien n'arrive sur la fiche avant.

| Le PDF | Ce qu'il dit, et qu'aucun fichier de données ne donne | Ce que Veilleur vérifie |
|---|---|---|
| Un acte | combien d'actions, à quel prix, souvent qui les a prises | les calculs entre eux, l'annonce légale, l'argent entré au bilan |
| Des comptes annuels complets | page « Composition du capital social » (2059-F) : quelles sociétés la détiennent, et pour combien ; des personnes, seulement le nombre et le total | que les totaux s'additionnent, et que le nombre d'actions redonne le capital du bilan public |
| Les mêmes comptes | page « État des échéances » : ce qu'elle doit au groupe et aux associés, ce qu'ils lui doivent | que ces lignes redonnent les cases du bilan public ; sinon, il l'écrit à côté du chiffre |

- **Chez soi, sans clé** : l'IA lit avec le Claude Code connecté sur l'ordinateur, sur l'abonnement de la personne. Il faut l'avoir installé et s'être connecté une fois avec `claude auth login`. Seul le propriétaire de Veilleur peut s'en servir, jamais un compte invité, et jamais en ligne : un abonnement ne se prête pas.
- **Pour une équipe ou des clients** : écrire soi-même `VEILLEUR_LECTEUR_CLE=` et une clé Anthropic dans `.env`, puis relancer. La clé passe avant l'abonnement. Anthropic garde alors le PDF 30 jours et ne s'en sert pas pour entraîner ses modèles.
- Dans les deux cas, le PDF part chez Anthropic. Avec l'abonnement, ce sont les réglages de confidentialité de son propre compte qui comptent.
- Sans l'un ni l'autre, tout marche à la main.
- Chez vous, le PDF est effacé à la validation, ou au bout de 30 jours. Les chiffres et les numéros de page restent.
- **La lecture par l'IA a été essayée le 29 décembre 2026 sur trois vrais documents d'une même société** : deux actes et des comptes de 90 pages, en 12 à 31 secondes, sans erreur de chiffre. C'est peu : une personne relit toujours. Les essais automatiques, eux, utilisent des PDF fabriqués et une fausse IA.

## Ce qu'il ne fait pas
- Il ne va pas chercher les actes ni les comptes en PDF à l'INPI. C'est à vous de les déposer, un par un.
- Il ne dit pas qui détient quoi : aucun registre public ne donne les actionnaires d'une SAS.
- Il ne voit que ce qui est publié. Des comptes confidentiels restent confidentiels.
- Il ne prédit pas les ventes, il montre des faits datés.
- Il n'envoie aucun mail tant qu'aucune clé n'est donnée. Le mot du matin se lit dans le logiciel.
- Il n'a ni paiement, ni mentions légales, ni hébergement.

## Réglages
Facultatifs, dans un fichier `.env` à la racine. La liste complète est dans `src/config.mjs`.

| Réglage | Effet |
|---|---|
| `PORT` | le port, 5240 par défaut |
| `VEILLEUR_VISITE` | `non` : il faut un compte pour entrer. Sinon, tout se lit sans compte |
| `VEILLEUR_ADRESSE` | l'adresse publique, une fois hébergé |
| `VEILLEUR_HEURE` | l'heure de lecture quand le logiciel est hébergé, par exemple `03:30` |
| `VEILLEUR_PRIX`, `VEILLEUR_CONTACT` | affichés sur la page publique s'ils sont remplis |
| `VEILLEUR_COURRIER_CLE`, `VEILLEUR_COURRIER_EXPEDITEUR` | branchent l'envoi du mot du matin |
| `VEILLEUR_LECTEUR_CLE` | allume la lecture des PDF par l'IA |
| `VEILLEUR_LECTEUR_LOCAL` | `non` : ne pas se servir du Claude connecté sur cet ordinateur |
| `VEILLEUR_LECTEUR_MAX` | nombre de lectures par équipe et par mois, 40 par défaut |

## Les données
Tout est dans `data\veilleur.sqlite`. Une copie est faite chaque nuit dans `data\sauvegardes`, sept sont gardées. Pour revenir en arrière : fermer Veilleur, puis remplacer `veilleur.sqlite` par une copie, sous ce nom.

## Les essais
`npm test` lance 287 essais, en une minute environ. Aucun n'ouvre la vraie base ni n'appelle internet. Ils s'appuient sur de petits extraits de données publiques, rangés dans `tests/fixtures`, et sur des sociétés inventées.

Ces extraits viennent du [BODACC](https://www.data.gouv.fr/datasets/bodacc) (DILA), des [ratios financiers INPI et BCE](https://data.economie.gouv.fr/explore/dataset/ratios_inpi_bce/) (DGE), des [données financières détaillées](https://www.data.gouv.fr/datasets/donnees-financieres-detaillees-des-entreprises-format-parquet) (Signaux Faibles) et de la [base Sirene](https://www.data.gouv.fr/datasets/base-sirene-des-entreprises-et-de-leurs-etablissements-siren-siret) (Insee), tous sous Licence Ouverte. Ils datent des 25, 26 et 30 décembre 2026. Aucun nom de personne n'y figure.
