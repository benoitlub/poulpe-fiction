# Université de Gérard — atelier éditorial

Ce pilote s'inspire de skill-distill, sans installer son harnais ni entraîner les poids. Le professeur (Codex) fournit six briefs fictifs, des références et une méthode initiale. Qwen local apprend une méthode dans la boucle privée d'apprentissage déjà en place, une version par cycle. Trois exercices de formation, trois exercices distincts de validation seulement si la formation réussit. La correction est effectuée à partir des écarts de formation par Qwen, jamais à partir des cas de validation. Une validation échouée exige une intervention du professeur et un nouveau jeu de validation. Après huit versions ou trois versions sans progrès, l'atelier s'arrête pour examen.

Les comparaisons automatiques vérifient des éléments factuels observables : titre, fait fourni, CTA, lien, longueur et certains signaux de promesses. Elles ne prouvent ni la qualité littéraire ni la performance commerciale. Le rapport contient les références et les réponses synthétiques côte à côte, ainsi que l'historique des méthodes. Il est téléchargeable dans le workflow Gérard · Apprentissage et mémoire, artefact `gerard-university-editorial`. L'état est conservé dans le jardin privé PostgreSQL. Aucun exercice n'utilise de données de production, de réseau de publication ou d'outil d'exécution.

## Diplôme

Un candidat avec six tests réussis reste `awaiting-human-review`. Après lecture du rapport, le responsable peut ajouter le candidat exact dans `school/approved-skills.json` sous `skills`, avec `status: "approved"` et `seedIds` explicites (ou `editorialCatalogue: true` pour les graines issues du catalogue éditorial vérifié). Le digest SHA-256 est vérifié lors de l'injection ; ni le modèle ni l'atelier ne peuvent s'auto-approuver. La méthode est un conseil facultatif dans le prompt de récolte existant transmis via Octopus vers Publisher, pas une contrainte ni une autorisation de publier.

Le pilote ne modifie pas Octopus, ni le modèle, ni les autres agents. Le fonctionnement réel du candidat doit être vérifié en production après approbation. Source d'inspiration : https://github.com/sybil-solutions/skill-distill (MIT).
