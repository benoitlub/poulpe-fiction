# Relance utile — 2 décembre 2026

Demande de Benoît : renforcer la progression de Gérard après le bilan du 1er décembre.

Les corrections Publisher #247 et Poulpe Fiction #270 sont fusionnées. Le déploiement Worker de #247 est confirmé. La mission livres et la mémoire utile Notion sont mises à jour ; la fiche FLÛTE ET RE-FLÛTE ! est cochée « À mettre en avant ».

La référence du livre existait dans le catalogue éditorial et le pilote préparatoire, mais aucune Seed de production active ne lui correspondait. Cette réparation ajoute la Seed au runtime existant : premier livrable limité à 120 mots, informations Notion, accroche validée, aucun prix ou lien d'achat non vérifié, aucun spoiler de l'univers étendu. `knowledgeSlug` reprend l'orthographe normalisée du titre Notion.

Une priorité datée offre une seule tentative avant les routines de candidature et le backlog. Elle expire après au plus 72 heures ; un marqueur persistant empêche une boucle de priorité. Le choix reste local et déterministe. Une demande explicite de mode candidatures reste prioritaire et une attente fournisseur active n'est pas contournée. Les autres parcelles retrouvent ensuite la rotation habituelle.

Le workflow de production existant se déclenche aussi lors d'une modification de `garden/restart-seeds.json` sur main. Il reste en préparation uniquement : pas de nouvelle autorisation de publication, pas de nouveau fournisseur et pas de nouvelle dépense activée. La relance est déclenchée par la fusion de cette PR et son résultat doit être vérifié dans les logs ; aucune récolte n'est présumée à partir d'un run vert.

Creature-Sync : reprendre la préparation du 1er décembre plutôt que créer un doublon ; consigne ajoutée à Notion. Cette PR ne prétend pas avoir confirmé sa programmation.

Amazon : les liens courts et la fiche candidate n'ont pas pu être vérifiés lors de cette intervention. L'état commercial non vérifié est conservé. Un texte préparé ou une priorité ne lève pas ce blocage.

Validation locale : 283 tests réussis, dont priorité datée/unique, expiration, reprise des rotations, candidatures explicites et respect du délai fournisseur avec priorité active. Aucune preuve de vente ou de portée n'est avancée.


## Premier cycle réel et correction du contexte

Le run 46770638110 a sélectionné Flûte, préparé 12 références d’outils et vérifié 3 éléments Notion. La récolte a échoué avant génération : `text-context-too-large` / `context-budget-exceeded`. Aucun texte nouveau ni publication ne sont attestés par ce run, malgré le workflow vert.

Le contexte documentaire transmis à la rédaction est désormais limité à 8 000 octets UTF-8, avec une mention explicite des omissions et la consigne de ne pas inventer. Les consignes de livrable restent hors de cette réduction. Un test du cycle complet injecte un long contexte et vérifie que la requête finale reste sous 14 000 octets. Une seule nouvelle tentative prioritaire est demandée après cette correction ; l’expiration initiale reste inchangée.
