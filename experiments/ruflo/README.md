# Ruflo — laboratoire des Gégés

Issue #355. Catalogue de 30 profils, pas 30 agents actifs. Les Gégés choisissent des compétences temporaires; aucun changement au Garden, à Octopus ou aux mémoires existantes.

Source: https://github.com/ruvnet/ruflo/releases (version candidate 3.88.10). Documentation CLI: https://github.com/ruvnet/ruflo/wiki/Quick-Start.

Avant installation: auditer licence, tarball, intégrité, dépendances et scripts; valider le runtime et les types d'agents réellement supportés. Ne pas utiliser latest ni installer de hooks dans le dépôt principal. Exécuter dans un répertoire jetable sans secrets, sans jeton GitHub, sans accès production. Ne pas lancer le daemon. Après validation, tester la CLI épinglée et son diagnostic, puis swarm init et agent list. Un agent enregistré ne constitue pas une preuve d'inférence.

Comparer 1, 6 et 30 profils sur les mêmes tâches, avec au plus 6 appels simultanés. Mesurer qualité, latence, tokens, coût, échecs et réutilisation sur une tâche indépendante. Aucun appel payant avant budget approuvé. Les apprentissages restent des propositions sourcées, jamais des écritures directes dans la mémoire personnelle. Le raccordement Octopus nécessite une revue séparée.

Validation locale du catalogue: `node experiments/ruflo/validate.mjs`. Ce test ne lance pas Ruflo.
