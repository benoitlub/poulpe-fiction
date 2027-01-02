# Revue Python privée

Le producteur autorisé soumet une mission à la file existante avec le corps suivant.

    {"capability":"code.review","input":"def add(a,b): return a-b"}

Envoyer un extrait autonome sans secret (2 000 unités UTF-16 maximum).
La file partagée ne conserve qu'une mission à la fois. Ne pas remplacer un travail en attente.
Le pilote de Poulpe relève une mission toutes les six heures sur main si le jeton est configuré.
Le résultat privé est une chaîne JSON avec status needs-human-review, diagnosis,
replacement et test. La compilation contrôle la syntaxe. Relire et tester séparément
avant toute utilisation. Aucun code proposé ne tourne dans le pilote.

Par défaut le pilote utilise directement Qwen3 4B via llama.cpp sur le runner GitHub.
Pour tester Free Claude Code sur une machine disposant déjà du proxy local
(127.0.0.1 port 8082) et d'Ollama avec qwen3:4b, exécuter depuis la racine

    CODE_REVIEW_BACKEND=fcc python scripts/test_octopus_review.py unused

Ce test synthétique ne réclame aucune mission. Avant tout usage privé vérifier
la configuration du proxy, désactiver les routages externes et la journalisation
des contenus. Le client ne suit aucune redirection et ne fait aucun repli.
Le workflow hébergé conserve le mode direct. Un proxy installé sur un autre ordinateur
est inaccessible via son localhost. Aucun service supplémentaire requis en mode direct.
