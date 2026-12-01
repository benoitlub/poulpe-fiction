# Gérard — comparaison de la Bible et réparation du raccord Publisher

## Références lues

- Octopus Engine : `BIBLE.md`, `CONSTITUTION.md`, `constitutions/gerard-ethology.md`, `constitutions/publisher.md`, `docs/GITHUB_RUNTIME_SOURCE_OF_TRUTH.md`.
- Poulpe Fiction : `ADR/ADR-0001-convention-poulpe-fiction.md`, `ADR/ADR-0002-sobriete-economie-cognitive-autonomie-utile.md`, `docs/CONSTITUTION_SEEDS.md`, `docs/gerard-jardin-continuite.md`.

La Bible complète est dans https://github.com/benoitlub/octopus-engine/blob/main/BIBLE.md ; les documents de Poulpe Fiction en précisent l'application à Gérard. Les dispositions récentes de la Constitution Core priment sur les anciennes métaphores contradictoires. Aucune loi du Core n'est modifiée par cette réparation.

## Comparaison ciblée

| Intention canonique | Écart constaté | Réparation / limite |
|---|---|---|
| Publisher observe et équipe | `tool.search` existe et le runtime enregistre l'adaptateur, mais `gerard-cycle.mjs` ne l'appelle pas avant de produire | Préparation par mission `tool.search` via Octopus avant culture de contenu ou studio ; état conservé dans la mémoire privée existante |
| Réutiliser avant de générer | La recherche d'outils du Worker lance systématiquement découverte Composio et lecture du catalogue de pépites | Mode `memory-only` dans Publisher ; aucune découverte externe supplémentaire dans ce mode ; configuration déployée requise |
| Greffons temporaires adaptés au besoin | Le classement pouvait retourner des outils sans pertinence et la normalisation accentuée utilisait une classe de caractères incorrecte | Correction du Worker : les scores de confiance ne créent plus de pertinence ; test voix accentuée et outil hors sujet |
| Reprendre le travail existant | `refreshFromPublisher` recrée et sauvegarde le plan avant de réconcilier ses étapes ; une vérification pouvait réinitialiser une étape prête ou publiée | Préservation des étapes prêtes/publiées et de leurs preuves ; aucun appel au broker pour ces étapes ; état conservé même en cas d'erreur du broker |
| Utiliser la ressource suffisante la plus simple | Un outil externe de rôle `web` pouvait remplacer le producteur HTML interne dans le choix initial | Le producteur HTML local reste préféré quand le template sait déjà l'utiliser |
| Cloisonner les parcelles | Une réponse de Production Pack inconnue pouvait retomber sur le plan actif d'une autre Seed | Un résultat d'une autre Seed ne peut plus modifier le plan actif |
| Rendre le retour inspectable sans exposer de contenu privé | La préparation des outils n'avait pas de trace dans le cycle headless | Résumé opérationnel de préparation ; recettes, URL, instructions et réponses brutes non stockées dans la préparation |
| Ne pas confondre découverte et exécution | Les applications montrées sur le téléphone ne prouvent aucun accès au runtime | Candidats forcés non exécutables ; aucun nouveau connecteur, aucune génération payante ni publication activée |

## Contrat de préparation

La nouvelle préparation réutilise l'adaptateur et les workflows existants. Elle n'ajoute aucun orchestrateur, scheduler ou dépendance au Core.

- Identité : Seed, parcelle, objectif, premier livrable, templates et medium.
- Conservation : réutilisation d'une préparation valide pendant six heures ; après indisponibilité, délai de reprise d'une heure ; horodatage futur rejeté comme cache.
- Mémoire : au plus quarante préparations récentes dans l'état privé existant de chaque cycle.
- Réponse acceptée : opération corrélée, bonne Seed, `tool.search`, mode `memory-only`, Observatoire disponible et aucune exécution.
- Si Publisher n'est pas encore déployé avec ce contrat ou si sa mémoire est indisponible : diagnostic `unavailable`, poursuite du travail existant ; aucune capacité fictive.
- La préparation donne un inventaire de candidats. Elle n'accorde aucune permission et ne constitue pas un résultat produit.
- Les missions textuelles reçoivent les identifiants/capacités comme contexte indicatif ; cela ne change ni leur producteur ni leurs autorisations.
- Les cycles studio conservent la préparation avec le résultat du cycle ; celle-ci ne modifie pas l'identité de production ni les checkpoints médias. Une mise à jour de catalogue ne relance donc pas une génération payante.

## Dépendance de livraison

Deux PR cohérentes : Publisher ajoute le mode mémoire et corrige le classement ; Poulpe Fiction le consomme et corrige la continuité des plans. Déployer Publisher avant d'activer la branche Gérard en production. L'absence du nouveau contrat est traitée explicitement, sans succès inventé.

## Vérification

Tests déterministes avec transport simulé, sans compte utilisateur ni fournisseur payant : préparation et permissions vides, corrélation, réponse d'une autre Seed, changement d'objectif, reprise après redémarrage, expiration, panne et reprise différée, conservation des étapes et preuves, échec de connexion, isolation des résultats et priorité au HTML local. Le test d'intégration exécute plusieurs vrais processus du cycle avec le réseau remplacé par des fixtures.

Suite Gérard : 281 tests réussis. Publisher Worker : 191 réussis, un ignoré ; vérification TypeScript réussie. Le test ignoré reste ignoré ; aucune preuve de fonctionnement réel n'en est tirée.

## Limites et prochaine étape prioritaire

Cette réparation ne connecte pas Claude, Leonardo, Figma, Manus, Lovable, Mailchimp ou les autres applications du téléphone. Elle ne prouve ni disponibilité de crédits ni autorisation d'API. Les producteurs studio existants restent les seuls exécutables ; la promotion d'un candidat nécessite toujours contrat, tests et permissions adaptés.

La conformité totale du système n'est pas revendiquée : certains chemins historiques du navigateur effectuent encore des appels directs, l'Observatoire peut retourner un inventaire vide, et une lecture de catalogue n'installe pas un greffon. Aucun déploiement, publication, message externe ou appel de génération payant n'a été exécuté pendant cette réparation.

Prochaine étape prioritaire : après fusion/déploiement, observer un cycle existant et confirmer sa trace de préparation, sa réutilisation et son résultat réel avant d'ajouter un connecteur.
