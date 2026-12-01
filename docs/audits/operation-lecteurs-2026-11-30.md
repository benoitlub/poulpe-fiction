# Opération Lecteurs — bilan technique du 30 novembre 2026

État historique. Voir le [contrôle différentiel du 1er décembre](operation-lecteurs-2026-12-01.md) pour la couverture Ema retrouvée, les preuves réelles de connexion et les nouvelles bases main.

Les corrections sont proposées dans trois branches `fix/operation-lecteurs-20261130`, sans fusion ni déploiement. Aucun contenu n'a été publié ou programmé pendant cette mission ; aucune programmation existante, campagne de jeux, connexion de compte, clé, limite budgétaire ou donnée d'apprentissage n'a été modifiée. Aucune API payante et aucun nouvel agent n'ont été utilisés.

## Sources et portée des conclusions

Le rapport **Opération Lecteurs — rapport technique et plan de conquête** de Claude a maintenant été lu dans ses versions Markdown et PDF (huit pages), ainsi que les deux patchs fournis par l'auteur après la première livraison. Ils étaient absents lors de l'ouverture des PR ; les corrections initiales avaient donc été reconstruites depuis le code. Leur confrontation est détaillée ci-dessous. Les patchs complets ne s'appliquent plus tels quels, car les mêmes fichiers ont déjà été corrigés ; aucun `git am` intégral n'est revendiqué.

Commits de départ inspectés :

| Dépôt | Commit de départ |
| --- | --- |
| Poulpe Fiction | `eedcdc8933d6a6f28b4dd55d4462064a8a4953e9` |
| Publisher | `553a3ae5461fbb0d78da7202dac139014d7cff73` |
| Octopus | `5278ae4ed07d6a65ce4ddf0ed565757fef70d424` |

La branche distante Publisher `chore/remove-render-dependencies` supprime seulement les 72 lignes de `render.yaml`. Elle ne corrige pas les défauts Render ni les callbacks. Le manifeste n'a pas été supprimé dans cette mission. Les défauts d'exécution corrigés sont ceux retrouvés dans le code actuel, avec conservation des Workers Cloudflare déjà utilisés.

Les deux fiches Notion Kif & Molla et Les Vacances Interdites ont ensuite été mises au statut **Disponible**, mise en avant autorisée, sur instruction explicite de l'auteur. Le statut et l'angle de lancement périmés dans le corps de la fiche Kif & Molla ont été alignés. Ce sont les seules écritures Notion de cette mission ; aucune programmation n'a été modifiée. Les copies de catalogue des deux dépôts reprennent l'état enregistré, avec les dates de modification Notion du 30 novembre.

### Confrontation du rapport et des patchs reçus

| Élément fourni | Vérification et intégration |
| --- | --- |
| Rapport, A1 : centralisation et défauts Render | La PR Publisher centralise déjà ces mêmes consommateurs dans `config/endpoints.ts`, avec les URLs Cloudflare identiques au patch. La priorité existante de `PUBLISHER_URL` sur `PUBLISHER_WORKER_URL` est conservée et testée. |
| Patch Publisher, second commit `9dfebaf` | Son refus explicite HTTP 503 en l'absence de callback n'était pas entièrement couvert par le premier correctif : l'erreur était générique HTTP 502. Le retour 503 est maintenant intégré pour un callback absent ou invalide, avant le démarrage de connexion, avec un test HTTP. Aucune URL de callback n'est inventée. |
| Patch Poulpe, contrat de déploiement | Le changement de ses trois URLs dans `docs/garden-deployment-contract.md` a été appliqué directement depuis le patch avec `git apply --include=docs/garden-deployment-contract.md`. |
| Patch Poulpe, UI et secours | Corrections équivalentes déjà présentes. Le secours conserve le vrai frontend Pages, plutôt que d'ouvrir le dépôt GitHub. `/gardener` a disparu ; le lien restant ouvre explicitement `/health`, endpoint API existant, sans prétendre fournir une interface Octopus. |
| Rapport, A2 et A3 : deux livres codés en dur, sources et médias | Confirmé sur le commit de départ ; réparé par le catalogue, les médias approuvés et les tests décrits dans ce rapport. |
| Rapport : Buffer, Metricool et Workers non vérifiés depuis l'environnement Claude | Limite de cet audit, pas preuve d'une panne. Les nouvelles lectures réelles et les runs GitHub documentés ci-dessous apportent des preuves supplémentaires. La liaison Notion propre à Publisher reste à prouver. |
| Rapport, B1 : Kif en révision et Vacances sans mise en avant | C'était bien l'état des fiches lors de leur première lecture. L'instruction ultérieure de l'auteur remplace ces décisions : disponibles et autorisés à la promotion, avec contrôles indépendants de liens/médias conservés. |
| Rapport : résultats sociaux, Ads et ventes | Les chiffres rapportés par Claude ne sont pas convertis en nouveaux relevés vérifiés ni en ventes attribuées. Aucun nouvel engagement financier. |

Empreintes SHA-256 des pièces lues, conservées sans republier leur contenu intégral :

- Rapport Markdown : `af2ce0dc91852ef6a107e2be1ed40b18f39d84a4d23deaf0c584483609df0fdd`.
- Rapport PDF : `c46a8eae7d8a4ef77a75aeda3176f0caaa8b42634983c57f546ad126c9c97859`.
- Patch Publisher : `92a5db7bbaf8237b138eb08156f4d293d51b8bc93b7f59fc30e11a145f39b683`.
- Patch Poulpe : `f024c32527a9011906abe5d7b446df95b4e80dcc900816694d58862f4f544035`.

## Causes vérifiées et corrections

| Problème constaté | Correction et fichiers | Preuve |
| --- | --- | --- |
| Le fallback littéraire et le filtre qualité reconnaissaient deux ouvrages dans le code. L'inventaire Publisher ne portait pas toute l'autorité éditoriale. | Catalogue daté de huit livres et une référence exclue ; `garden/book-catalog.json`, `scripts/gerard-book-catalog.mjs`, `scripts/gerard-book-quality.jq`, `scripts/gerard-reviewed-book-fallback.mjs` ; catalogue et `book-catalog.ts` côté Worker. | Ajout d'un livre complet par modification des données seulement, validé par les vrais filtres JS et jq. Refus des mauvais liens et des médias d'un autre livre. |
| Des livres sans couverture pouvaient atteindre la génération Mistral puis d'autres fournisseurs dans `GET /api/social/bridge/next`. | Exclusion motivée avant production ; couverture officielle, puis photo approuvée ; contrôle des octets et reprise sur un autre candidat. `publisher-worker/src/worker.ts`, `official-media.ts`, fallback Gérard. | Tests HTTP avec toutes les API d'images interdites ; une couverture 404 laisse essayer le livre suivant ; HTTP 200 contenant du HTML refusé. |
| Lire Notion avec le connecteur utilisateur ne prouve pas l'accès de Publisher. Un résultat positif vide ne valide aucune fiche. | Lecture avec `NOTION_API_KEY` propre au Worker, parcours borné des blocs et pagination ; identité, résumé, accroche et modifications contrôlés ; secours daté. `book-catalog.ts`, routes catalogue ; cache Gérard sauvegardé même si la préparation échoue. | Tests d'accroche exacte, page vide, page modifiée, veto, 429 sans nouvelle tentative et deux lectures successives conservant un veto pendant une panne. |
| `publishingEnabled:false` dans l'expérience 30 jours n'était pas un verrou global : le workflow de diffusion Buffer dispose de sa propre activation. Une autorisation de ressource pouvait également masquer une validation humaine. | Les candidats littéraires portent une politique de validation humaine conservée par Gérard, Octopus et Publisher. Le workflow retient le livre avant tout appel d'écriture. Contrôles indépendants aux frontières HTTP, adaptateurs Node et Buffer. | Exécution du véritable fragment shell du workflow ; appels interdits avec compteurs à zéro ; refus du veto même avec `authorizedResources`. |
| Les statuts d'exécution et données de mesure ne donnaient pas un journal commercial fiable par ouvrage. | `scripts/gerard-book-campaign.mjs`, raccordement au cycle d'apprentissage et à `gerard-notion-memory.mjs`. Persistance privée PostgreSQL existante, puis page mémoire Notion déjà configurée. | Statuts distincts, preuves de reçu obligatoires, simulations exclues de la mémoire réelle, mesures inconnues à `null`, ventes KDP séparées et sans attribution automatique. |
| Plusieurs défauts API et liens UI utilisaient Render ou un chemin `/gardener` non assuré. | `config/endpoints.ts` et ses consommateurs API ; `runtime-config.js`, `garden-shell.js`, `garden-persistence.js`. Le callback Composio exige une configuration HTTPS explicite. | Tests des endpoints et callbacks ; suite API et typechecks Publisher. Frontend Pages réellement accessible en HTTP 200. |

Les contrôles de sélection et les campagnes de jeux restent en place. `garden/publication-experiment-30d.json` n'est pas modifié ; aucune activation de `publishingEnabled` n'a été effectuée.

## Livres : préparation éditoriale et commercialisation

Les fiches Notion ont été réellement lues le 30 novembre avec le connecteur utilisateur. Leur date de modification d'origine est conservée dans chaque fiche. Les correspondances ASIN ci-dessous proviennent des données de l'auteur ; elles ne certifient pas que chaque édition est commandable aujourd'hui.

| Ouvrage | Source / état déclaré | Éligible à la préparation avec média aujourd'hui | Blocages restants |
| --- | --- | --- | --- |
| TERRA | Notion « Disponible », mise en avant autorisée ; `B0H4CN5MSH` | Oui | Validation humaine avant diffusion ; disponibilité boutique non revérifiée indépendamment |
| Gérard & Gérard | Notion « Disponible », autorisé ; `B0H68811RL` | Oui | Mêmes limites |
| FLÛTE ET RE-FLÛTE ! | [Dossier V51](https://app.notion.com/p/419391197253818db8aec2cac86f991e), textes validés, publication non confirmée | Non | Couverture/photo approuvée absente ; destination et disponibilité commerciale non confirmées |
| Neverland Ltd. — Volume 1 | Notion « Disponible », autorisé ; `B0GWHDTG6N` | Non | Couverture/photo approuvée hébergée absente |
| Neverland Ltd. — Volume 2 | Notion « Disponible », autorisé ; `B0H4RP6T4V` | Non | Même blocage |
| Les enquêtes approximatives de Kif & Molla | Disponible et mise en avant autorisée, confirmé par l’auteur et enregistré dans Notion le 30 novembre ; Kindle `B0H69ZMTK9` | Non | Média absent ; ancien broché `B0HCDXP266` conservé comme correspondance historique à réconcilier |
| La Feulette tachetée | Notion « Disponible », autorisé ; `B0GYSSLZX4` | Non | Média absent ; identité séparée de La crotte de nez magique |
| Les Vacances Interdites | Disponible et mise en avant autorisée, confirmé par l’auteur et enregistré dans Notion le 30 novembre | Non | Média absent et ancien ASIN `B0HJNC4GQK` non confirmé par la fiche actuelle |

**Bilan : 2/8 prêts à la préparation éditoriale illustrée ; 0 nouvelle autorisation de diffusion ; 0 disponibilité Amazon indépendamment confirmée pendant cette mission.** Les six autres livres sont modélisés, leurs textes de secours et causes de blocage sont exploitables. Ils ne sont pas déclarés artificiellement éligibles.

La crotte de nez magique est identifiée séparément dans Notion (`38739119725381989d33e43a2c8f118d`) : ancien statut « Disponible », correspondances broché `B0G4F4639R` et Kindle `B0G4F2VX9X`, mise en avant désactivée. `inScope:false` la maintient hors campagne ; son statut commercial actuel n'a pas été confirmé.

Les deux couvertures existantes ont été réellement récupérées en HTTPS : TERRA, JPEG de 371 644 octets ; Gérard & Gérard, JPEG de 266 952 octets. Les URLs et SHA-256 sont conservés dans [media-read-proof.json](operation-lecteurs-2026-11-30/media-read-proof.json). Aucun fichier positif de génération IA n'est revendiqué.

## Services et preuves réelles

| Frontière | Résultat observé | Limite |
| --- | --- | --- |
| Notion utilisateur → dossier FLÛTE | Lecture réelle : accroche exacte et interface éditoriale validée retrouvées ; dernière modification 17 novembre 2026 | Ne certifie pas l'accès de l'intégration Publisher |
| Notion → propre intégration Publisher | Code et simulations testés ; aucun secret disponible localement, nouvelle route non déployée | Partage avec l'intégration et lecture réelle à vérifier après déploiement autorisé |
| Publisher → Buffer | [Run existant de lecture seule 46516824853](https://github.com/benoitlub/poulpe-fiction/actions/runs/46516824853), 30 novembre 21:26 UTC : nouvelles lectures fournisseur de trois anciens posts TERRA, états `sent`, sans écriture | Posts datés des 25–26 octobre, pas une nouvelle campagne ; `publicUrl:null`, donc pas de lien public certifié par ce run |
| Canaux Buffer | Ce contrôle relit Facebook, Instagram auteur et YouTube ; l'Instagram auteur attendu est celui du code existant | Aucun nouvel accès en écriture essayé ; quotas et droits futurs non certifiés |
| Metricool | Lectures réelles des comptes Pro.hibited et Blacklace ; Facebook/Instagram/TikTok/YouTube présents selon le compte | Pas de vérification indépendante des quotas restants ; une limite configurée de 20 n'est pas un relevé de quota |
| Programmations Metricool | Lecture du 30 novembre au 30 décembre : trois contenus BlacklaceDice avec `draft:true` et un jeu Pro.Hibited Online déjà `PUBLISHED` | Les trois brouillons ne sont pas comptés comme programmations ; aucune donnée modifiée |
| Workers depuis cet environnement | GET Publisher et Octopus refusés HTTP 403 ; Pages Publisher HTTP 200 | Ne démontre pas une panne des Workers : les appels authentifiés du run GitHub existant réussissent |
| Buffer via les profils Composio disponibles | Aucun compte Buffer actif trouvé sur ces profils | Ne contredit pas la liaison directe Publisher/Buffer attestée par le run existant |

Aucun workflow de production n'a été déclenché. Les runs consultés existaient déjà. Les reçus d'une autre campagne ou un workflow vert ne servent pas à déclarer cette campagne publiée.

## Tests et scénario complet reproductible

| Suite | Avant | Après |
| --- | --- | --- |
| Poulpe `npm test` avec jq installé | 256 réussis | **270/270**, aucun ignoré |
| Publisher API `pnpm --filter @workspace/api-server test` | 103 réussis dans le code inspecté | **106/106**, 25 fichiers |
| Publisher Worker `npm test` | 177 réussis + 1 ignoré | **185 réussis + 1 ignoré**, 186 au total |
| Octopus `npm test` | 40 réussis | **42/42** |
| Scénarios entre dépôts | Deux simulations Metricool et une Buffer existantes | **4/4**, dont la nouvelle campagne littéraire en dryRun |

Le total API sur notre commit de départ était de 103, alors que le rapport Claude annonce 104 dans son environnement patché. Les deux tests de configuration et le test HTTP de callback ajoutés portent cette branche à 106. Les résultats ci-dessus sont ceux des commandes exécutées.

`pnpm typecheck` de Publisher, `npm run typecheck` du Worker, ainsi que typecheck et build Octopus réussissent. `npm run typecheck` de Poulpe échoue : **211 diagnostics identiques** sur le commit de départ et la branche corrigée, principalement dépendances/alias Lovable et types mobiles préexistants. Aucun diagnostic nouveau n'a été observé ; ces erreurs ne sont pas masquées ou déclarées corrigées. Les contrôles de syntaxe shell et `git diff --check` passent.

Le nouveau scénario importe les trois implémentations réelles : catalogue Notion simulé → lecture Publisher → préparation Gérard avec contrôle des octets → Octopus → adaptateur Node Publisher → Worker → lecture du canal Buffer simulée. Résultat `ready-to-schedule`, `scheduled:false`, `published:false`. Le test tente ensuite le passage réel avec validation en attente et exige son refus avant appel de fournisseur.

[e2e-proof.json](operation-lecteurs-2026-11-30/e2e-proof.json) contient la trace : **zéro appel externe réel, zéro mutation de publication, zéro génération payante**. Tout accès réseau non prévu échoue. Les trois autres tests simulent séparément les écritures Buffer/Metricool et les contrôles de doublons ; ils ne sont jamais présentés comme des publications réelles.

Reproduction : construire Octopus, installer les dépendances Publisher et exécuter les commandes de [la documentation Publisher](https://github.com/benoitlub/blacklace-publisher-ai/blob/fix/operation-lecteurs-20261130/docs/operation-lecteurs.md). La CI existante de simulation est étendue pour importer les commits revus des deux autres dépôts ; aucun workflow supplémentaire de diffusion n'est créé.

Préparation des seuls brouillons pilotes, sans réseau :

```bash
node scripts/gerard-book-campaign.mjs --dry-run /tmp/lecteurs-pilot.json
```

## Trois publications pilotes soumises à validation

Les trois brouillons figurent dans [pilot-dryrun.json](operation-lecteurs-2026-11-30/pilot-dryrun.json), avec identifiants stables, validation `pending` et blocages explicites. Le titre commun est **FLÛTE ET RE-FLÛTE !**.

1. **Accroche** — « Le monde était parfait. Puis Ema a éternué. »
2. **Droit de se tromper** — « Une comédie de science-fiction sur l'imprévu, le libre arbitre et les imperfections humaines. »
3. **Auteur et bibliothèque** — « J'ai passé des années à inventer des mondes. Maintenant, j'aimerais y inviter quelques lecteurs. »

Aucun visuel ou lien d'achat non confirmé n'est inséré dans ces textes publics. URL communiquée par l'auteur : `https://amzn.eu/d/0bt1OSA2`. Destination mentionnée dans l'audit : `https://www.amazon.fr/dp/B0HRVW1KS1`, conservée comme candidate non vérifiée. Les outils de consultation n'ont pas permis de certifier la fiche et sa disponibilité ; une redirection seule ne suffirait pas.

Pour Instagram, ces brouillons restent reportés tant qu'aucune couverture ou photo réelle approuvée n'est hébergée. La branche ne prétend pas disposer d'un canal auteur texte seul déjà vérifié. La rotation choisit le livre éligible le moins utilisé, impose au moins 48 heures entre deux promotions du même livre et n'utilise que les reçus confirmés pour compter les diffusions. Une ancienne tentative inconnue ne devient pas un succès.

## Journal et mesure

Le journal `garden/gerard-book-campaign-journal.json` est alimenté par les reçus des mécanismes existants, conservé dans la persistance privée existante et présenté dans la page mémoire Notion déjà configurée via `GERARD_NOTION_MEMORY_PAGE_ID`. Le catalogue de référence est une configuration source, distincte de ces données privées.

Une ligne conserve ouvrage, contenu, canal, date, statut, média, source et date de vérification ; identifiants et URL réels restent nuls sans preuve. Les mesures sont jointes seulement à partir d'un instantané vérifié et de l'identifiant exact du post, jamais par ressemblance du texte. Les simulations n'alimentent pas les observations de production. Les relevés KDP restent séparés, sans attribution automatique à une publication.

Une nouvelle base Notion n'est pas nécessaire pour ce raccordement. Le schéma proposé dans [notion-journal-schema.json](operation-lecteurs-2026-11-30/notion-journal-schema.json) est préparé pour une éventuelle vue structurée ultérieure ; **aucune base n'est créée et sa création demanderait un accord explicite**.

## Vérifications et décisions restantes

- Fournir les couvertures ou photographies réelles approuvées et leurs liens HTTPS durables pour les six livres concernés. Une approbation éditoriale et l'accessibilité du fichier sont deux contrôles distincts.
- Confirmer que FLÛTE est effectivement commandable, son édition et sa destination exacte avant de valider la fiche. Réconcilier les éditions Kif & Molla et la destination des Vacances Interdites. Les anciens blocages de révision et de mise en avant de ces deux livres sont levés sur instruction de l’auteur ; les contrôles de médias et de destinations restent actifs.
- Faire revoir/fusionner les trois PR manuellement ; vérifier les liaisons existantes Notion/Publisher, le partage de la fiche et le résultat de la nouvelle route après déploiement autorisé. Aucun nouveau secret n'est créé ou demandé ici.
- Valider explicitement les textes, médias, canaux et dates du pilote avant toute programmation. Cette mission ne comprend aucune permission implicite de diffusion.

Le code est corrigé et testé dans les limites décrites. La chaîne réelle de cette nouvelle campagne reste à confirmer par les lectures d'intégration et les données manquantes ; aucun résultat commercial nouveau n'est revendiqué.
