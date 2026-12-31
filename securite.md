# Sécurité de Veilleur

**Audit du 26 décembre 2026.** Relecture du code, puis attaques réelles sur un serveur jetable : deux équipes, un client HTTP extérieur, un inconnu.

**Ce qui serait grave si ça fuitait.** Le travail des équipes : sociétés suivies, motifs d'écart, notes, dossiers. Pour un fonds, c'est sa stratégie d'achat. Viennent ensuite les adresses mail. Le reste est public. Les noms de personnes sont retirés à la lecture.

**Qui peut entrer.** Lire ne demande pas de compte : ce sont des données publiques. Ce qu'une équipe garde demande un compte, sur invitation. Aujourd'hui, Veilleur n'écoute que sur cet ordinateur.

## Verdict
- **Sur cet ordinateur : oui.** Aucun point bloquant.
- **En ligne : pas encore.** Cinq choses à faire avant, listées plus bas. Aucune ne demande de réécrire le logiciel.

## Trois trous trouvés et bouchés pendant l'audit
| Trou | Preuve avant | Après |
|---|---|---|
| Des mots de passe essayés tous en même temps échappaient au frein | 43 essais calculés sur 60, au lieu de 8 | 8, les 52 autres refusés |
| Un inconnu pouvait enfermer un client dehors en se trompant huit fois sur son adresse | la vraie personne était bloquée, même avec le bon mot de passe | elle entre depuis sa machine |
| Un lien d'invitation pouvait finir écrit dans le journal si une page cassait | présent | jamais |

Plus tôt le même jour : un lien piégé pouvait envoyer ailleurs juste après la connexion (`/.//autre.example`). Bouché aussi.

## Ajouté l'après-midi du 26 décembre : déposer un PDF, appeler une IA
| Risque | Ce qui protège | Essayé |
|---|---|---|
| Un fichier trop gros, ou qui n'est pas un PDF | 15 Mo au plus, début et fin du fichier vérifiés, nom du fichier jamais lu | refusé à chaque fois |
| Un PDF fabriqué pour bloquer le serveur | le compte des pages est borné : quatre pièges à la suite l'occupaient 18 secondes, chacun des huit essayés depuis prend moins d'une seconde | oui |
| Un PDF ouvert par une autre équipe | l'espace vient de la session, et la page répond « introuvable » | oui, avec les numéros de l'autre équipe |
| Un PDF qui contient du code | servi comme PDF et rien d'autre, sans aucun droit dans la page | oui |
| Un acte qui donne des ordres à l'IA | la réponse est un tableau fermé, nettoyé comme une saisie, relu par une personne | tableau vérifié ; ordre caché non essayé sur une vraie IA |
| La clé de l'IA | dans `.env`, jamais affichée ni écrite au journal | oui |
| L'abonnement Claude du propriétaire (29 décembre) | utilisé seulement sur son ordinateur et par son compte ; Veilleur ne lit ni ne garde ses identifiants, il lance le programme officiel | oui, compte invité et mode en ligne refusés |
| Un PDF qui donne des ordres à ce Claude | il démarre sans outil, sans réglage, sans mémoire, dans un dossier vide, et ne peut que rendre le tableau | démarrage vérifié ; ordre caché non essayé |
| Une facture qui s'envole | 40 lectures par équipe et par mois, 6 par quart d'heure | oui |
| Le PDF qui traîne | effacé à la validation, au bout de 30 jours, et avec l'espace ; absent des sauvegardes de la nuit | oui |

**Ce qui sort de l'ordinateur** : le PDF et le nom de la société. Rien sur l'équipe. Et seulement si quelqu'un appuie sur « Lire ce document ».

## Lire sans compte
| Question | Réponse |
|---|---|
| Un visiteur voit-il ce qu'une équipe suit ? | Non. Il est rattaché à un espace qui n'existe pas. Essayé : ses pages ne changent pas d'une lettre quand deux équipes travaillent. |
| Peut-il écrire dans la base ? | Non. Ses critères et son affichage restent dans son navigateur, et sont relus comme une saisie. |
| Et une fois en ligne ? | Les exports et l'ajout d'une société demandent alors un compte. Pour tout fermer : `VEILLEUR_VISITE=non`. |

## Point par point
| Sujet | État |
|---|---|
| Clés et secrets | Aucun dans le code ni dans les pages. Les deux clés possibles, mails et IA, se lisent dans `.env`, écarté du dépôt. |
| Cloisonnement | Chaque lecture et chaque écriture portent le numéro de l'espace, pris dans la session et jamais dans la demande. Testé avec trois équipes sur les mêmes sociétés : 50 filtres cassés un par un, les 50 fautes vues par les essais. Une nouvelle table rattachée à une équipe entre toute seule dans l'essai. |
| Droits | Revérifiés par le serveur à chaque geste. Une page réservée répond « introuvable » aux autres. |
| Mots de passe | scrypt aux réglages recommandés, 12 caractères au moins. Même réponse et même durée pour une adresse inconnue. |
| Sessions | 30 jours au plus. Changer de mot de passe déconnecte les autres appareils. Seule une empreinte est gardée. |
| Frein | Par quart d'heure : 8 essais par adresse et par machine, 30 par machine, 100 par adresse en tout. Exports, recherches et invitations freinés aussi. |
| Formulaires | Origine vérifiée, jeton lié à la session, 200 Ko au plus. Un seul envoi de fichier, le PDF d'un acte ou de comptes. |
| Pages | Tout texte inséré est neutralisé. Aucun script glissé dans une page n'est exécuté (politique de contenu stricte). Exports protégés contre les formules piégées. |
| Noms de personnes | Retirés avant l'enregistrement, avec la liste des prénoms de l'Insee. Le 31 décembre 2026, une relecture en a trouvé 14 qui avaient échappé aux règles, dans des textes d'annonces, des objets de marchés et le registre. Les règles sont resserrées, et `relire` les applique aussi à ce qui était déjà rangé. Essayé sur 151 020 noms fabriqués avec des prénoms rares : 36 passent encore, contre 30 225 avant. Un prénom absent de la liste peut donc passer. Ce qui reste douteux est tu. |
| Base | Requêtes à paramètres partout. |
| Erreurs | Le visiteur voit une phrase, le détail va dans le journal. |
| Dépendances | Aucune, à part Node lui-même. |
| Sauvegardes | Une par nuit, sept gardées. **Restaurée pour de vrai le 26/12** : base intacte, logiciel démarré dessus. |

## Avant de mettre en ligne
1. **Un serveur frontal en HTTPS** qui transmet l'adresse du visiteur (`X-Forwarded-For`), et `VEILLEUR_ADRESSE=https://…`. Le cookie devient alors réservé au chiffrement, et personne ne peut créer le premier compte à distance.
2. **Créer son compte avant**, sur l'ordinateur, puis copier la base.
3. **Copier les sauvegardes ailleurs** chaque nuit. Aujourd'hui, elles sont sur le même disque.
4. **Être prévenu** si une nuit échoue ou si les mauvais mots de passe s'envolent.
5. **Les textes légaux** : mentions, confidentialité, contrat de traitement des données.

## À dire franchement à un client
- L'éditeur peut créer un nouveau lien d'accès pour une personne, donc entrer dans un espace. C'est nécessaire pour dépanner, et ça doit être écrit au contrat.
- La base n'est pas chiffrée sur le disque. À l'hébergement, choisir un disque chiffré.
- Il n'y a pas de double authentification. Un fonds la demandera.

## Règles à garder dans le code
- Le numéro d'espace vient de la session, jamais de la demande.
- Un essai se compte avant le calcul, pas après.
- Un geste qui change quelque chose passe par un formulaire, jamais par un simple lien.
- Une clé n'entre jamais dans le journal.
- Un essai n'ouvre jamais la vraie base et n'appelle jamais internet : une adresse extérieure y est une faute.
- Chaque règle a un test qui échoue quand on la casse.
