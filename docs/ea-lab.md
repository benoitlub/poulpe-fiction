# Expériences des Esprits Auxiliaires

Le pilote Qwen existant compare des règles hors production toutes les six heures sur main.
Sur PR, seuls les artefacts du test sont conservés. Aucun accès aux comptes, aucune
commande de marché, publication, intervention de PNJ, requête de cycle ou lecture de conversation.
Les fichiers publics main sont lus comme données. Seul le module local des abeilles
est invoqué avec des missions fictives. Les résultats incluent une empreinte par source.
Une indisponibilité reste visible par domaine et fait échouer le contrôle sur PR.

| Profil | Source et mesure | Limite |
| --- | --- | --- |
| wall_street | forward.json en paper_only, direction du prochain prix observé par paire, référence sans hausse | observations irrégulières, 20 % finaux chronologiques réservés, aucune estimation de rentabilité |
| geges | twelve_geges.json, détection des blocages des dix rôles par rapport à Cerbère, veto et abstention requis | cohérence du rapport, aucune notation financière |
| bees | huit combinaisons envoyées à runSwarm, majorité comparée à la décision effective | refus de publication vérifié, aucune mission réelle |
| aloisia | contrat resolveSky, horloges distinctes, 14 cas limites | simulation de validité du ciel |
| sherlock | contrat du tick, délai, stabilité et fournisseur, 20 cas | aucune exécution du Worker |
| clochette | mots et priorité issus du Kotlin, neuf phrases synthétiques | reproduction partielle, à confirmer sur Android |
| publisher | catalogue réel et deux contrôles négatifs, preuve, statut et coût | éligibilité à un essai, aucune mesure d'engagement |

Qwen ordonne deux choix prédéfinis par profil. Si le premier laisse des erreurs,
le second est essayé. Une proposition doit corriger au moins une erreur sans en
introduire. Les références simples de laboratoire ne représentent pas forcément les
politiques en service. Les critères fixes servent à tester les contrats. Les rejouer
ne prouve pas une progression générale. Le lot temporel Wall Street sera réutilisé au
fil des exécutions, il ne constitue pas un jeu indépendant pour valider une stratégie.

state/ea-lab.json contient les dix derniers lots distincts avec leurs scores.
Les noms de méthodes compatibles (corroborate pour les preuves croisées,
boundaries pour les limites) sont proposés au prochain passage. Chaque domaine
refait ses propres tests. Aucun résultat de marché ne devient une recommandation.
human_review signifie proposition à examiner. La validation et toute modification
du comportement actif restent humaines. Les poids de Qwen ne changent pas.

Tests locaux sans téléchargement avec python scripts/test_ea_lab.py et Node.
Pour la comparaison, utiliser le workflow local-brain avec le modèle déjà vérifié.
