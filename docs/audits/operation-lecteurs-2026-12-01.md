# Opération Lecteurs — contrôle différentiel du 1er décembre 2026

Ce contrôle reprend les PR existantes, sans refaire l'audit du 30 novembre. Aucune fusion vers main, aucun déploiement, aucune programmation, publication sociale ou génération payante. Les campagnes de jeux ne sont pas modifiées.

## Changements depuis le dernier contrôle

- Poulpe main a avancé à `79df81aab98736726b93b4645f0b6ae858cdee8b` : apprentissage, journal d'interface, étude de cas TERRA et priorité Ema. Le conflit de la PR #263 dans le fallback littéraire a été résolu par rebase. Les changements de main sont conservés ; la priorité Ema, sa couverture et son nouveau lien fourni sont portés dans les données du catalogue, sans réintroduire une liste de livres codée en dur.
- Publisher main a avancé à `de92a22af9641335640cf682f91cf2fbfa4d43c8` : observation horaire et étude de cas TERRA. Rebase de #243 sans conflit, avec conservation du cron existant et de ces changements.
- Octopus main reste `5278ae4ed07d6a65ce4ddf0ed565757fef70d424`, PR #50 inchangée à `4a12665bca39815f27d733381a4d8a2e1ae82c8c`.

Ordre d'intégration préparé, **soumis à autorisation explicite** : [Octopus #50](https://github.com/benoitlub/octopus-engine/pull/50), puis [Publisher #243](https://github.com/benoitlub/blacklace-publisher-ai/pull/243) et son déploiement Worker, puis [Poulpe #263](https://github.com/benoitlub/poulpe-fiction/pull/263) et son build Pages. La CI entre dépôts utilise des références immuables. Après ces opérations autorisées, relire les deux routes catalogue avant toute proposition d'activation. Ne pas réactiver `publishingEnabled` par défaut.

## Preuves de production, distinctes des simulations

| Élément | Résultat du 1er décembre | Preuve / action précise |
| --- | --- | --- |
| Publisher et Octopus Workers | `/api/health` et `/health` HTTP 200 ; adaptateur Publisher enregistré | Lectures réelles. Cela ne prouve aucune publication. |
| GitHub Pages | Pages Poulpe et Publisher HTTP 200 | Aucun déploiement effectué par cette mission. |
| Catalogue production | Liste HTTP 200, sept références de l'ancien format, deux médias prêts ; fiche `flute-et-reflute` HTTP 404 | La PR catalogue n'est pas encore intégrée/déployée. Autoriser les intégrations dans l'ordre ci-dessus, puis refaire ces lectures. |
| Notion de Publisher | HTTP 200 sur `/api/connectors/knowledge-source/preview`, `connected:false`, `source:mock` ; « Le jeton Notion fonctionne, mais aucune page n'est partagée avec cette intégration. » | [Preuve HTTP réelle](operation-lecteurs-2026-12-01/production-connections.json). Partager la fiche `419391197253818db8aec2cac86f991e` et le catalogue source avec l'intégration dont `NOTION_API_KEY` est utilisé par le Worker. Ne pas communiquer la clé dans un document ou le chat. |
| Notion utilisateur | Nouveau brief Ema du 1er décembre lu ; accroche et résumé toujours présents | Cette lecture ne remplace pas l'intégration Publisher. Les nouveaux brouillons restent soumis à validation. |
| Buffer | Trois canaux répondent, non déconnectés/non verrouillés/non suspendus : Instagram `benoitlubert`, Facebook Pro.hibited, YouTube Pro.hibited Network | [Réponse de la propre liaison Worker/Buffer](operation-lecteurs-2026-12-01/production-connections.json). Ne pas réaffecter les canaux jeux. Aucun plafond chiffré de quota n'est confirmé par cette route. |
| Metricool | Lectures réelles des comptes Pro.hibited et Blacklace ; Facebook/Instagram/TikTok/YouTube selon le compte | Du 1er au 31 décembre : Pro.hibited, deux brouillons Instagram (`446282580`, `446282650`) et un élément Facebook non brouillon (`448902688`, daté du 1er décembre). Blacklace : aucun élément renvoyé. Aucune modification. Ce relevé ne prouve pas une publication de livre. |
| Quotas | Non exposés par les outils de lecture utilisés | La limite de 20 est un garde-fou configuré, pas un relevé de quota fournisseur. Avant activation, relever les quotas restants dans les comptes Metricool/Buffer ; aucun contournement ni augmentation de budget. |

## Couverture Ema retrouvée et vérifiée

[Fichier officiel déjà hébergé sur main](https://raw.githubusercontent.com/benoitlub/poulpe-fiction/main/assets-import/books/flute-et-re-flute.jpg), ajouté par #269 à partir du fichier KDP fourni par Benoît : titre, sous-titre et nom de l'auteur visibles et inspectés. HTTPS 200, `image/jpeg`, **145 660 octets**, SHA-256 `9a2be951e7630291bccf7754c8e3c72e5f637f50a5fdffcfefe8f3d38414c802`. [Preuve de téléchargement](operation-lecteurs-2026-12-01/flute-media-check.json).

La couverture est maintenant approuvée dans les deux copies du catalogue. Aucune image n'a été générée ou inventée. Les photos réelles de la bibliothèque et des exemplaires imprimés ne sont ni jointes à la fiche Notion ni retrouvées dans les fichiers/Drive accessibles (recherches Flûte, Ema, couverture et images récentes). **À fournir : une photo de bibliothèque pour B et une photo d'un exemplaire/en main pour C**, ou leurs liens directs HTTPS et l'approbation d'usage. Les quatre exemplaires physiques sont un fait déclaré par l'auteur, pas une vérification de disponibilité Amazon.

Les deux anciens liens `amzn.eu/d/0bt1OSA2` et `amazon.fr/dp/B0HRVW1KS1`, ainsi que le nouveau lien de main `amzn.eu/d/04mModzU`, n'ont pas pu être lus (HTTP 503 et outil web inaccessible). Aucun titre/format/achat possible n'a été certifié indépendamment. Les trois références sont conservées sans remplacer arbitrairement l'une par l'autre ; `verifiedMapping:false`, disponibilité `unconfirmed`.

**Action auteur :** ouvrir le lien commercial actif et fournir sa destination complète, avec titre, Benoît Lubert, format broché et état commandable visibles. Cette confirmation doit être enregistrée comme source auteur, sans lui attribuer une vérification indépendante inexistante.

## Catalogue et rotation

**2/8 éligibles à la préparation avec média : TERRA et Gérard & Gérard. Trois couvertures officielles sont désormais disponibles**, mais celle d'Ema ne suffit pas à valider sa destination.

| Livre | Motif restant d'exclusion |
| --- | --- |
| FLÛTE ET RE-FLÛTE ! | Destination et disponibilité commerciale non confirmées ; la couverture est maintenant disponible |
| Neverland 1, Neverland 2, La Feulette tachetée | Couverture/photo approuvée absente |
| Kif & Molla | Couverture/photo approuvée absente ; statut Disponible et mise en avant autorisée conservés |
| Les Vacances Interdites | Média absent et destination non confirmée ; statut Disponible et mise en avant autorisée conservés |

La Crotte de nez magique reste hors campagne. Un ajout de données fiables suffit pour rendre un ouvrage éligible. Ema est prioritaire à nombre égal de diffusions confirmées, après validation de ses données ; la priorité ne contourne ni la porte qualité ni l'espacement de 48 heures. Les alias de main sont conservés. Une simulation vérifie qu'Ema deviendrait le premier choix et qu'un reçu récent fait ensuite choisir un autre ouvrage.

## Test réel et test simulé

Le [dryRun réel](operation-lecteurs-2026-12-01/live-dryrun-blocked.json) utilise le code Gérard et les services déployés : récupération HTTPS du vrai média TERRA, précontrôle Publisher HTTP 200, mission Octopus HTTP 200. Résultat **bloqué à l'autorisation : `BUFFER_UNAUTHORIZED`**, sans identifiant de post, sans programmation ni publication. La source est le catalogue local validé, explicitement annoncé ; aucun accès Notion réussi n'est revendiqué.

Ce refus conserve une frontière de sécurité. Le test doit être repris, après déploiement autorisé, depuis le parcours/runner possédant l'authentification Buffer existante. L'environnement présent ne dispose d'aucun secret ; aucune clé n'est extraite, ajoutée ou contournée. Ne pas injecter une clé dans les métadonnées publiques des missions Octopus.

Le [test complet simulé](operation-lecteurs-2026-12-01/simulated-e2e-proof.json) traverse les trois implémentations jusqu'à la prévisualisation Buffer et vérifie : zéro mutation de publication, zéro appel externe réel, zéro appel payant, veto opérationnel. Les trois autres régressions vérifient Metricool, Buffer et les répétitions. La simulation n'est jamais présentée comme une diffusion réelle.

Tests locaux : **Poulpe 272/272**, API Publisher **106/106**, Worker **185 réussis et 1 ignoré préexistant** (186 au total, base de test PostgreSQL absente), scénarios entre dépôts **4/4**. Le contrôle ciblé Notion couvre aussi les refus 403/404, avec une seule tentative et secours daté. Typechecks Publisher workspace et Worker réussis. Octopus inchangé : ses CI vertes vérifient **42/42**, typecheck et build. Aucun contrôle de sécurité n'est désactivé pour obtenir ces résultats.

## Trois brouillons réellement préparés, sans Mistral

[ema-pilot.json](operation-lecteurs-2026-12-01/ema-pilot.json) est produit par `node scripts/gerard-book-campaign.mjs --dry-run ...`. Ses textes viennent des données éditoriales et du brief, sans aucun générateur. Chaque proposition porte validation en attente, blocages explicites et diffusion désactivée. Les jours sont des écarts proposés, **pas des dates programmées**.

- **A, J0 — L'éternuement :** l'accroche exacte, le futur trop parfait, Ema et ses maladresses ; couverture officielle vérifiée.
- **B, J7 — La bibliothèque :** la citation de l'auteur et une invitation à choisir un univers ; attend la vraie photo de bibliothèque.
- **C, J14 — Le droit de se tromper :** une question sur les erreurs devenues heureuses surprises ; attend une photo du livre ou un canal texte auteur réellement vérifié. Le Facebook de jeux n'est pas utilisé comme repli.

Pas de spoiler, d'avis ou de chiffres inventés ; pas de lien d'achat inséré comme vérifié. Les mesures et ventes demeurent nulles ; les ventes KDP restent séparées. La preuve réelle bloquée et la preuve simulée sont conservées séparément du journal de production privé.
