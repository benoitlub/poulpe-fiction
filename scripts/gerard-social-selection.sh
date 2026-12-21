set -euo pipefail
mkdir -p garden
# Retain confirmed Buffer deliveries before replacing the candidate. The same
# harvest must not win every future cycle; other angles for its book stay eligible.
if [ -f garden/next-social-publication.json ]; then
  if jq -e '.transport.provider == "buffer" and
      (.delivery.status == "confirmed-scheduled" or .delivery.status == "confirmed-published") and
      (.delivery.postId | type == "string" and length > 0) and
      (.harvestId | type == "string" and length > 0)' garden/next-social-publication.json >/dev/null; then
    test -f garden/gerard-buffer-confirmed-history.json || echo '[]' > garden/gerard-buffer-confirmed-history.json
    jq --slurpfile candidate garden/next-social-publication.json '
      (if type == "array" then . else [] end) as $old
      | $candidate[0] as $c
      | if any($old[]; .harvestId == $c.harvestId) then $old else
        ($old + [{harvestId:$c.harvestId,postId:$c.delivery.postId,status:$c.delivery.status,
          seedId:$c.seedId,at:($c.delivery.publicationDate // $c.preparedAt),copyText:$c.copy.text,mediaUrl:$c.media.url}]) end
    ' garden/gerard-buffer-confirmed-history.json > /tmp/gerard-buffer-confirmed-history.json
    mv /tmp/gerard-buffer-confirmed-history.json garden/gerard-buffer-confirmed-history.json
  fi
fi
# Record only local reviewed-book holds we know never reached a provider.
# Neither exhausted content nor uncertain Buffer reservations qualify here.
REVIEW_HOLD_IDS=""
REVIEW_HOLD_FILE=garden/gerard-buffer-review-holds.json
if [ "${GERARD_TENTACLE:-}" = "delivery" ]; then
  if [ -f garden/next-social-publication.json ] && HOLD="$(jq -ce '
    select(.transport.provider == "buffer" and .copy.strategy == "reviewed-book-recovery"
      and .action == "hold-for-human-approval"
      and .authorizationPolicy.externalAction == "requires-human-approval"
      and .delivery.status == "awaiting-approval"
      and .delivery.reason == "HUMAN_PUBLICATION_VETO"
      and .delivery.publishingEnabled == false and .delivery.postId == null
      and (.harvestId | type == "string" and test("^gerard-reviewed-[a-z0-9-]+-[a-f0-9]{20}$")))
    | {harvestId, seedId, reason: .delivery.reason, providerWriteAttempted: false,
        recordedAt: (now | todateiso8601)}
  ' garden/next-social-publication.json)"; then
    test -f "$REVIEW_HOLD_FILE" || echo '[]' > "$REVIEW_HOLD_FILE"
    HOLD_TMP="$(mktemp garden/.gerard-review-holds.XXXXXXXX)"
    jq --argjson hold "$HOLD" '
      if type != "array" then error("invalid-book-review-holds")
      elif any(.[]; .harvestId == $hold.harvestId) then . else . + [$hold] end
    ' "$REVIEW_HOLD_FILE" > "$HOLD_TMP"
    mv "$HOLD_TMP" "$REVIEW_HOLD_FILE"
  fi
  if [ -f "$REVIEW_HOLD_FILE" ]; then
    REVIEW_HOLD_IDS="$(jq -r '
      if type != "array" then error("invalid-book-review-holds") else
        [.[] | select(.reason == "HUMAN_PUBLICATION_VETO" and .providerWriteAttempted == false)
            | .harvestId | select(type == "string" and test("^gerard-reviewed-[a-z0-9-]+-[a-f0-9]{20}$"))]
        | unique | join(",")
      end
    ' "$REVIEW_HOLD_FILE")"
  fi
fi
# Studio finished the owner's Ema rush. Treat its verified render as an
# explicit priority before Publisher ranking or the reviewed-book fallback.
# A private GitHub Actions archive is not a direct MP4 or a provider receipt.
if [ "${GERARD_TENTACLE:-}" = "delivery" ]; then
  EMA_PRIORITY_EXIT=0
  node scripts/gerard-ema-delivery-priority.mjs || EMA_PRIORITY_EXIT=$?
  case "$EMA_PRIORITY_EXIT" in
    0) exit 0 ;;
    3) ;; # No currently verified, pending Ema render; continue normally.
    *) exit "$EMA_PRIORITY_EXIT" ;; # Invalid state must not cause another send.
  esac
fi
# Rank again, excluding harvests whose delivery is confirmed.
# Feed prior observations into the autonomous selection cycle.
if [ -f garden/gerard-learning.json ]; then
  jq -c '.guidance // {}' garden/gerard-learning.json > /tmp/gerard-prior-guidance.json
  echo "Gerard prior learning:"
  cat /tmp/gerard-prior-guidance.json
fi
# Prior learning influences the next experiment, without blocking repeats.
if [ -f garden/gerard-learning.json ]; then
  jq -r '.guidance.nextExperiment // "Explore a new angle."' garden/gerard-learning.json > /tmp/gerard-next-experiment.txt
fi
# Editorial repetitions are learning opportunities. Provider-side
# reservation fingerprints still prevent accidental transport retries.
EXCLUDED_IDS=""
EXCLUDED_SEED_IDS=""
# Selection frequency alone is not evidence of failure. Keep subjects eligible;
# the explicit next-cycle experiment below can still explore alternatives.
# Close the loop: last cycle's chosen experiment affects this cycle's
# Publisher request. Exclude the seed even when local harvests are stale;
# keep known harvest IDs for compatibility, never invent new IDs.
if [ -f garden/gerard-learning.json ]; then
  EXPERIMENT="$(jq -r '.guidance.chosenExperiment // ""' garden/gerard-learning.json)"
  PREVIOUS_SEED="$(jq -r '.guidance.seedId // ""' garden/gerard-learning.json)"
  if [ "$EXPERIMENT" = "explore" ] && [ -n "$PREVIOUS_SEED" ]; then
    EXCLUDED_SEED_IDS="$EXCLUDED_SEED_IDS,$PREVIOUS_SEED"
    EXPERIMENT_IDS=""
    if [ -f garden/harvests.json ]; then
      EXPERIMENT_IDS="$(jq -r --arg seed "$PREVIOUS_SEED" '[.. | objects | select(.seedId? == $seed) | (.harvestId? // .id? // empty) | select(type == "string")] | unique | join(",")' garden/harvests.json)"
    fi
    if [ -n "$EXPERIMENT_IDS" ]; then
      EXCLUDED_IDS="$(printf '%s,%s' "$EXCLUDED_IDS" "$EXPERIMENT_IDS" | sed 's/^,//;s/,$//')"
    fi
    echo "Applying previous experiment: explore beyond $PREVIOUS_SEED"
  fi
fi
# Variety is a preference. Keep transport and owner exclusions independently.
VARIETY_IDS="$EXCLUDED_IDS"
VARIETY_SEEDS="$EXCLUDED_SEED_IDS"
EXCLUDED_IDS=""
EXCLUDED_SEED_IDS=""
# This is delivery evidence, not selection history or an uncertain mail receipt.
if [ -f garden/gerard-buffer-confirmed-history.json ]; then
  CONFIRMED_IDS="$(jq -r '[.[]? | select((.status == "confirmed-scheduled" or .status == "confirmed-published") and (.postId | type == "string" and length > 0)) | .harvestId | select(type == "string" and length > 0)] | unique | join(",")' garden/gerard-buffer-confirmed-history.json)"
  EXCLUDED_IDS="$EXCLUDED_IDS,$CONFIRMED_IDS"
fi
EXCLUDED_IDS="$EXCLUDED_IDS,${REVIEW_HOLD_IDS:-}"
# 420 Dice remains in review. Filter its known seeds before ranking.
if [ "${GERARD_TENTACLE:-}" = "delivery" ]; then
  EXCLUDED_SEED_IDS="$EXCLUDED_SEED_IDS,420-dice,420-dice-game,420-dice-video-studio"
fi
# Apply the publication limit to both the initial bridge request and alternatives.
if [ -f scripts/gerard-publication-rotation.mjs ]; then
  ROTATION_SEEDS="$(node scripts/gerard-publication-rotation.mjs exclusions)"
  EXCLUDED_SEED_IDS="$EXCLUDED_SEED_IDS,$ROTATION_SEEDS"
fi
HARD_EXCLUDED_IDS="$EXCLUDED_IDS"
HARD_EXCLUDED_SEEDS="$EXCLUDED_SEED_IDS"
EXCLUDED_IDS="$EXCLUDED_IDS,$VARIETY_IDS"
EXCLUDED_SEED_IDS="$EXCLUDED_SEED_IDS,$VARIETY_SEEDS"
# Keep the same exclusions on the initial and alternative requests,
# without empty entries or duplicates from combined observations.
EXCLUDED_SEED_IDS="$(printf '%s' "$EXCLUDED_SEED_IDS" | jq -sRr 'split(",") | map(select(length > 0)) | unique | join(",")')"
EXCLUDED_IDS="$(printf '%s' "$EXCLUDED_IDS" | jq -sRr 'split(",") | map(select(length > 0)) | unique | join(",")')"
select_social_package() {
local prefer_metricool="$1"
# If the top candidate is a book held for Buffer, inspect alternatives
# instead of letting that single item monopolize every scheduled cycle.
# Never force books through Metricool or bypass account routing.
BRIDGE_URL="$PUBLISHER_URL/api/social/bridge/next?existingMediaOnly=true&excludeSeedIds=$(printf '%s' "$EXCLUDED_SEED_IDS" | jq -sRr @uri)&excludeHarvestIds=$(printf '%s' "$EXCLUDED_IDS" | jq -sRr @uri)"
HTTP_STATUS="$(curl --silent --show-error --output /tmp/gerard-social-next.json --write-out '%{http_code}' --max-time 25 "$BRIDGE_URL")" || HTTP_STATUS="000"
# On a genuine empty response, retry ranking once with the same safety gates.
if [ "$prefer_metricool" = "true" ] && [ "$HTTP_STATUS" = "404" ] &&
   [ -n "${VARIETY_SEEDS//,/}${VARIETY_IDS//,/}" ] &&
   jq -e '.status == "empty"' /tmp/gerard-social-next.json >/dev/null; then
  echo "Je garde les sujets moins récents en priorité. Publisher, peux-tu chercher un nouvel angle parmi les autres récoltes admissibles ?"
  EXCLUDED_IDS="$(printf '%s' "$HARD_EXCLUDED_IDS" | jq -sRr 'split(",") | map(select(length > 0)) | unique | join(",")')"
  EXCLUDED_SEED_IDS="$(printf '%s' "$HARD_EXCLUDED_SEEDS" | jq -sRr 'split(",") | map(select(length > 0)) | unique | join(",")')"
  BRIDGE_URL="$PUBLISHER_URL/api/social/bridge/next?existingMediaOnly=true&excludeSeedIds=$(printf '%s' "$EXCLUDED_SEED_IDS" | jq -sRr @uri)&excludeHarvestIds=$(printf '%s' "$EXCLUDED_IDS" | jq -sRr @uri)"
  HTTP_STATUS="$(curl --silent --show-error --output /tmp/gerard-social-next.json --write-out '%{http_code}' --max-time 25 "$BRIDGE_URL")" || HTTP_STATUS="000"
fi
# Walk a bounded list of existing candidates. One Buffer-only book
# must not monopolize the Metricool delivery lane.
if [ "$prefer_metricool" = "true" ] && [ "$HTTP_STATUS" = "200" ] && [ "$(jq -r '.status // ""' /tmp/gerard-social-next.json)" = "ready" ]; then
  SEARCH_EXCLUDED_IDS="$EXCLUDED_IDS"
  for ATTEMPT in 1 2 3 4 5 6 7 8; do
    CANDIDATE_ID="$(jq -r '.harvestId // ""' /tmp/gerard-social-next.json)"
    [ -n "$CANDIDATE_ID" ] || break
    ROUTE_BODY="$(jq -c '{seedId,title,text:(.copy.text // "")}' /tmp/gerard-social-next.json)"
    ROUTE_STATUS="$(curl --silent --show-error --output /tmp/gerard-candidate-route.json --write-out '%{http_code}' --max-time 20 -X POST "$PUBLISHER_URL/api/social/editorial/route" -H 'Content-Type: application/json' --data "$ROUTE_BODY")" || ROUTE_STATUS="000"
    [ "$ROUTE_STATUS" = "200" ] || break
    PROVIDER="$(jq -r '.destination.preferredProvider // ""' /tmp/gerard-candidate-route.json)"
    if [ "$PROVIDER" = "metricool" ]; then
      echo "Found Metricool-compatible existing candidate at attempt $ATTEMPT."
      break
    fi
    echo "Candidate $ATTEMPT routes to $PROVIDER; exploring another existing harvest."
    SEARCH_EXCLUDED_IDS="$(printf '%s,%s' "$SEARCH_EXCLUDED_IDS" "$CANDIDATE_ID" | sed 's/^,//;s/,$//')"
    ALT_URL="$PUBLISHER_URL/api/social/bridge/next?existingMediaOnly=true&excludeSeedIds=$(printf '%s' "$EXCLUDED_SEED_IDS" | jq -sRr @uri)&excludeHarvestIds=$(printf '%s' "$SEARCH_EXCLUDED_IDS" | jq -sRr @uri)"
    ALT_STATUS="$(curl --silent --show-error --output /tmp/gerard-social-alternative.json --write-out '%{http_code}' --max-time 25 "$ALT_URL")" || ALT_STATUS="000"
    if [ "$ALT_STATUS" != "200" ] || [ "$(jq -r '.status // ""' /tmp/gerard-social-alternative.json)" != "ready" ]; then
      echo "No further eligible existing candidate; retain original Buffer-safe behavior."
      break
    fi
    cp /tmp/gerard-social-alternative.json /tmp/gerard-social-next.json
  done
fi
if [ "$HTTP_STATUS" = "200" ]; then
  RECOVERY_DECISION='{"action":"evaluate"}'
  if [ "${GERARD_TENTACLE:-}" = "delivery" ]; then
    RECOVERY_DECISION="$(node scripts/gerard-publication-recovery.mjs check /tmp/gerard-social-next.json)"
    # Suspended harvests are hard exclusions for this bounded selection pass.
    for RECOVERY_ATTEMPT in 1 2 3 4; do
      jq -e '.action == "alternative"' <<< "$RECOVERY_DECISION" >/dev/null || break
      RECOVERY_ID="$(jq -r '.harvestId // empty' /tmp/gerard-social-next.json)"
      [ -n "$RECOVERY_ID" ] || break
      EXCLUDED_IDS="$(printf '%s,%s' "$EXCLUDED_IDS" "$RECOVERY_ID" | jq -sRr 'split(",") | map(select(length > 0)) | unique | join(",")')"
      RECOVERY_URL="$PUBLISHER_URL/api/social/bridge/next?existingMediaOnly=true&excludeSeedIds=$(printf '%s' "$EXCLUDED_SEED_IDS" | jq -sRr @uri)&excludeHarvestIds=$(printf '%s' "$EXCLUDED_IDS" | jq -sRr @uri)"
      RECOVERY_HTTP="$(curl --silent --show-error --output /tmp/gerard-recovery-next.json --write-out '%{http_code}' --max-time 25 "$RECOVERY_URL")" || RECOVERY_HTTP="000"
      [ "$RECOVERY_HTTP" = "200" ] && jq -e '.status == "ready"' /tmp/gerard-recovery-next.json >/dev/null || break
      NEXT_ID="$(jq -r '.harvestId // empty' /tmp/gerard-recovery-next.json)"
      [ -n "$NEXT_ID" ] || break
      case ",$EXCLUDED_IDS," in *",$NEXT_ID,"*) break ;; esac
      cp /tmp/gerard-recovery-next.json /tmp/gerard-social-next.json
      RECOVERY_DECISION="$(node scripts/gerard-publication-recovery.mjs check /tmp/gerard-social-next.json)"
    done
    if jq -e '.action == "alternative"' <<< "$RECOVERY_DECISION" >/dev/null; then
      jq '.status="blocked" | .reason="editorial-recovery-suspended" | .action="do-not-schedule"'         /tmp/gerard-social-next.json > garden/next-social-publication.json
      return
    fi
  fi
  STATUS="$(jq -r '.status // "unknown"' /tmp/gerard-social-next.json)"
  if [ "$STATUS" != "ready" ]; then
    echo "Bridge returned HTTP 200 but is not ready: $STATUS"
    cat /tmp/gerard-social-next.json
    jq --arg status "$STATUS" '{preparedAt:(now | todateiso8601),harvestId,seedId,title,status:"blocked",reason:(.reason // $status),action:"do-not-schedule"}' /tmp/gerard-social-next.json > garden/next-social-publication.json
  else
  jq '{
    preparedAt: (now | todateiso8601),
    status,
    contract,
    harvestId,
    seedId,
    title,
    score,
    copy,
    media,
    production,
    compatibleNetworks,
    networkRules,
    metricool,
    guardrails,
    humanVeto,
    approval,
    authorizationPolicy,
    provenance
  }' /tmp/gerard-social-next.json > garden/next-social-publication.json
  # Attach advisory creative mix to new packages only; never modify previously queued posts.
  if [ -f garden/gerard-learning.json ]; then
    jq --slurpfile learning garden/gerard-learning.json '
      . + {editorialExperiment: ($learning[0].guidance.editorialExperiment // {
        status:"advisory", suggestedCategory:null, note:"No measured creative history yet"
      })}
    ' garden/next-social-publication.json > /tmp/gerard-editorial-advisory.json
    mv /tmp/gerard-editorial-advisory.json garden/next-social-publication.json
  fi
  # Observe repeats rather than block them: learn from analytics later.
  if [ -f garden/metricool-published-snapshot.json ]; then
    jq --slurpfile published garden/metricool-published-snapshot.json '
      . + {editorialLearning:{repeatedExactCopy:(.copy.text as $t | any($published[0].published[]?; .text == $t)),lesson:"Compare repeated posts against reach and engagement; try another angle next time."}}
    ' garden/next-social-publication.json > /tmp/gerard-repeat-learning.json
    mv /tmp/gerard-repeat-learning.json garden/next-social-publication.json
  fi
  # Reconcile human-verified external posts (e.g. Instagram outside Metricool).
  # This is read-only evidence: it does not attribute the post to Gerard,
  # change deployed apps, or authorize any publication.
  if [ -f garden/verified-external-publications.json ]; then
    jq --slurpfile verified garden/verified-external-publications.json '
      . as $candidate
      | ([$verified[0].entries[]? | select(.publicationConfirmed == true and .seedId == $candidate.seedId)]) as $matches
      | . + {externalPublicationEvidence: {
          previouslyPublished: ($matches | length > 0),
          confirmedNetworks: ([$matches[].network] | unique),
          accountNames: ([$matches[].account] | unique),
          publisherAttribution: "unknown",
          source: "human-verified-external-publications",
          editorialAdvice: (if ($matches | length) > 0 then "Previously promoted: use a fresh creative angle; verify against the existing post before scheduling." else "No verified external post for this seed." end)
        }}
      | if any($matches[]; (.captionExcerpt // "") != "" and ((.captionExcerpt | ascii_downcase) == (($candidate.copy.text // "") | ascii_downcase))) then
          .status = "blocked"
          | .reason = "exact-verified-external-copy"
          | .action = "do-not-schedule"
        else . end
    ' garden/next-social-publication.json > /tmp/gerard-external-evidence.json
    mv /tmp/gerard-external-evidence.json garden/next-social-publication.json
  fi
  # Route Gerard's autonomous selection by editorial topic; never publish here.
  if [ "$(jq -r '.status' garden/next-social-publication.json)" = "blocked" ]; then
    echo "Duplicate package blocked: skipping editorial route."
  else
  ROUTE_PAYLOAD="$(jq -c --argjson decision "$RECOVERY_DECISION" '
    {seedId, title, text: ($decision.correctedText // .copy.text // "")}
  ' garden/next-social-publication.json)"
  ROUTE_HTTP="$(curl --silent --show-error --max-time 20 --output /tmp/gerard-editorial-route.json --write-out '%{http_code}' -X POST "$PUBLISHER_URL/api/social/editorial/route" -H 'Content-Type: application/json' --data "$ROUTE_PAYLOAD")" || ROUTE_HTTP="000"
  if [ "$ROUTE_HTTP" = "200" ] && jq -e '.contract == "publisher-editorial-routing-v1" and .destination.preferredProvider != null' /tmp/gerard-editorial-route.json >/dev/null 2>&1; then
    ORIGINAL_ROUTE=/tmp/gerard-editorial-route.json
    REVISION_DEFERRED=false
    if jq -e '.action == "revalidate-correction"' <<< "$RECOVERY_DECISION" >/dev/null; then
      if jq -e '.publishingEnabled == false and .editorialReview.status == "accepted"' "$ORIGINAL_ROUTE" >/dev/null; then
        jq --argjson decision "$RECOVERY_DECISION" '
          .copy.text = $decision.correctedText
          | .editorialRecovery = {status:"accepted",code:$decision.code}
          | if .approval.status == "approved" then .approval = {status:"pending"}
            | .authorizationPolicy.externalAction = "requires-human-approval"
            else . end
        ' garden/next-social-publication.json > /tmp/gerard-revised-package.json
        mv /tmp/gerard-revised-package.json garden/next-social-publication.json
      elif ! jq -e '.editorialReview.status == "rejected"' "$ORIGINAL_ROUTE" >/dev/null; then
        jq '.editorialReview = {status:"rejected",code:"RECHECK_UNAVAILABLE"}' "$ORIGINAL_ROUTE" > /tmp/gerard-revised-route.json
        mv /tmp/gerard-revised-route.json "$ORIGINAL_ROUTE"
        REVISION_DEFERRED=true
      fi
    elif jq -e '.editorialReview.status == "rejected" and (.editorialReview.proposedText | type == "string" and length > 0)' "$ORIGINAL_ROUTE" >/dev/null; then
      REVISED_PAYLOAD="$(jq -c --slurpfile route "$ORIGINAL_ROUTE" '.text = $route[0].editorialReview.proposedText' <<< "$ROUTE_PAYLOAD")"
      REVISED_HTTP="$(curl --silent --show-error --max-time 20 --output /tmp/gerard-revised-route.json --write-out '%{http_code}' -X POST "$PUBLISHER_URL/api/social/editorial/route" -H 'Content-Type: application/json' --data "$REVISED_PAYLOAD")" || REVISED_HTTP="000"
      if [ "$REVISED_HTTP" = "200" ] && jq -e --slurpfile original "$ORIGINAL_ROUTE" '
         .contract == $original[0].contract and .topic == $original[0].topic
         and .destination == $original[0].destination and .publishingEnabled == false
         and .editorialReview.status == "accepted"
      ' /tmp/gerard-revised-route.json >/dev/null; then
        jq --slurpfile route "$ORIGINAL_ROUTE" '
          .copy.text = $route[0].editorialReview.proposedText
          | .editorialRecovery = {status:"accepted",code:$route[0].editorialReview.code}
          | if .approval.status == "approved" then .approval = {status:"pending"}
            | .authorizationPolicy.externalAction = "requires-human-approval"
            else . end
        ' garden/next-social-publication.json > /tmp/gerard-revised-package.json
        mv /tmp/gerard-revised-package.json garden/next-social-publication.json
        cp /tmp/gerard-revised-route.json "$ORIGINAL_ROUTE"
      elif [ "$REVISED_HTTP" != "200" ]; then
        REVISION_DEFERRED=true
      fi
    fi
    jq --slurpfile route /tmp/gerard-editorial-route.json --argjson deferred "$REVISION_DEFERRED" '
      . + {editorialRoute: $route[0], delivery: {status:"not-attempted", publishingEnabled:false}}
      | if $route[0].editorialReview.status == "rejected" then
          . + {status:"blocked",reason:(if $deferred then "publisher-editorial-recheck-unavailable" else "publisher-editorial-rejection" end),action:"do-not-schedule",
            editorialRecovery:{status:"rejected",code:$route[0].editorialReview.code}}
        elif $route[0].destination.preferredProvider == "buffer" then
          del(.metricool)
          | . + {action:"hold-for-buffer-draft", transport:{provider:"buffer",account:$route[0].destination.preferredAccount,draftOnly:true}}
        elif $route[0].destination.preferredProvider == "metricool" then
          . + {transport:{provider:"metricool",account:$route[0].destination.preferredAccount,draftOnly:true}}
        else
          del(.metricool)
          | . + {action:"do-not-schedule",transport:{provider:null,draftOnly:true}}
        end
    ' garden/next-social-publication.json > /tmp/gerard-routed.json
    mv /tmp/gerard-routed.json garden/next-social-publication.json
  else
    echo "Editorial route unavailable; hold package for review."
    jq 'del(.metricool) | . + {editorialRoute:{status:"unavailable"}, delivery:{status:"not-attempted",publishingEnabled:false}, action:"do-not-schedule"}' garden/next-social-publication.json > /tmp/gerard-routed.json
    mv /tmp/gerard-routed.json garden/next-social-publication.json
  fi
  fi # End safe editorial routing for non-duplicate package.
  # Gerard hands the selected book package to Buffer. Publisher already
  # resolves verified book destinations and official artwork; do not
  # append another Amazon link or reject unrelated books by seed name.
  if jq -e '.status == "ready" and .editorialRoute.topic == "book"' garden/next-social-publication.json >/dev/null; then
    # Always return exactly one JSON document. A failed jq capture()
    # previously emitted zero bytes while exiting 0; this erased
    # Gerard's package and prevented both delivery and learning.
    if jq --argjson catalogue "$(cat garden/book-catalog.json)" -f scripts/gerard-book-quality.jq garden/next-social-publication.json > /tmp/gerard-book-quality.json \
       && jq -e 'type == "object" and (.harvestId | type == "string") and (.editorialQuality | type == "object")' /tmp/gerard-book-quality.json >/dev/null; then
      mv /tmp/gerard-book-quality.json garden/next-social-publication.json
    else
      echo "Book quality returned no valid package; preserving candidate and blocking its delivery."
      jq '.status="blocked" | .reason="book-quality-evaluation-invalid" | .action="do-not-schedule" | .delivery={status:"not-attempted",publishingEnabled:false}' garden/next-social-publication.json > /tmp/gerard-book-quality-fallback.json
      jq -e 'type == "object" and (.harvestId | type == "string")' /tmp/gerard-book-quality-fallback.json >/dev/null
      mv /tmp/gerard-book-quality-fallback.json garden/next-social-publication.json
    fi
  fi
  # Buffer readiness check uses Gerard's own copy; no external draft or publication.
  if [ "$(jq -r '.status // ""' garden/next-social-publication.json)" = "ready" ] && [ "$(jq -r '.transport.provider // ""' garden/next-social-publication.json)" = "buffer" ]; then
    PREFLIGHT_BODY="$(jq -c '{seedId,title,text:(.copy.text // "")}' garden/next-social-publication.json)"
    : > /tmp/gerard-buffer-preflight.json
    PREFLIGHT_HTTP="$(curl --silent --show-error --max-time 20 --output /tmp/gerard-buffer-preflight.json --write-out '%{http_code}' -X POST "$PUBLISHER_URL/api/social/transports/buffer/book-preflight" -H 'Content-Type: application/json' --data "$PREFLIGHT_BODY")" || PREFLIGHT_HTTP="000"
    if [ "$PREFLIGHT_HTTP" = "200" ] && jq -e '.status == "ready-for-controlled-test"' /tmp/gerard-buffer-preflight.json >/dev/null 2>&1; then
      jq --slurpfile check /tmp/gerard-buffer-preflight.json '. + {bufferPreflight:$check[0],action:"hold-for-buffer-draft"}' garden/next-social-publication.json > /tmp/gerard-preflight.json
    else
      jq --arg http "$PREFLIGHT_HTTP" --rawfile response /tmp/gerard-buffer-preflight.json '
        ($response | try fromjson catch {}) as $check
        | . + {bufferPreflight:{status:"blocked",httpStatus:$http,reason:$check.reason,
          catalogueIssues:$check.catalogueIssues},action:"do-not-schedule"}
      ' garden/next-social-publication.json > /tmp/gerard-preflight.json
    fi
    mv /tmp/gerard-preflight.json garden/next-social-publication.json
  fi
  # Prevent internal creative instructions from leaking into public copy.
  # This is a fail-closed check for future candidates, not a rewrite of existing posts.
  if [ "$(jq -r '.status // ""' garden/next-social-publication.json)" = "ready" ]; then
    if jq -e '(.copy.text // "" | ascii_downcase) as $caption | (["**", "*[", "[plan ", "[lien en bio]", "voix off", "version \"mystère\"", "photo floue d"] | any(. as $fragment | $caption | contains($fragment)))' garden/next-social-publication.json >/dev/null; then
      echo "Editorial preflight: internal brief or raw markup detected; holding candidate."
      jq '.status="blocked" | .reason="editorial-prompt-leak" | .action="do-not-schedule" | .delivery={status:"not-attempted",publishingEnabled:false}' garden/next-social-publication.json > /tmp/gerard-editorial-block.json
      mv /tmp/gerard-editorial-block.json garden/next-social-publication.json
    fi
  fi
  if [ -f garden/gerard-buffer-confirmed-history.json ]; then
    jq --slurpfile confirmed garden/gerard-buffer-confirmed-history.json '
      . as $c
      | if $c.status == "ready" and any($confirmed[0][]?;
          (.status == "confirmed-published" or .status == "confirmed-scheduled")
          and (.postId | type == "string" and length > 0) and .copyText == $c.copy.text
          and .mediaUrl != null and .mediaUrl == $c.media.url)
        then .status="blocked" | .reason="exact-confirmed-delivery" | .action="do-not-schedule"
        else . end
    ' garden/next-social-publication.json > /tmp/gerard-confirmed-copy.json
    mv /tmp/gerard-confirmed-copy.json garden/next-social-publication.json
  fi
  echo "Social package evaluated:"
  jq '{status,harvestId,title,score,copy,media,compatibleNetworks}' garden/next-social-publication.json
  fi
elif [ "$HTTP_STATUS" = "404" ]; then
  echo "No eligible social harvest yet; publication remains safely skipped."
  jq --arg checkedAt "$(date -u +%FT%TZ)" '{
    preparedAt:$checkedAt,status:"empty",action:"do-not-schedule",
    publisherFeedback: {
      reason:(.reason // "no-eligible-harvest"),
      blockedBooks: ([.blockedBooks[]? | {seedId,issues}] | .[:20]),
      nextStep: (if ([.blockedBooks[]?] | length) > 0
        then "Merci de regarder les éléments du catalogue à compléter pour ces livres."
        else "Je peux revoir une nouvelle récolte avec une légende et un média existant." end)
    }
  }' /tmp/gerard-social-next.json > garden/next-social-publication.json
  jq -c '{event:"gerard.publisher-selection-feedback",feedback:.publisherFeedback}' garden/next-social-publication.json
else
  echo "Publisher social bridge failed with HTTP $HTTP_STATUS; publication remains safely skipped."
  cat /tmp/gerard-social-next.json || true
  jq -n --arg checkedAt "$(date -u +%FT%TZ)" --arg httpStatus "$HTTP_STATUS" --arg pinnedHarvestId "${SELECTED_HARVEST_ID:-}" --slurpfile bridge /tmp/gerard-social-next.json '{preparedAt:$checkedAt,status:"blocked",reason:"publisher-media-or-bridge-unavailable",httpStatus:$httpStatus,harvestId:(if $pinnedHarvestId != "" then $pinnedHarvestId else ($bridge[0].harvestId // null) end),title:($bridge[0].title // null),action:"do-not-schedule"}' > garden/next-social-publication.json
fi
}

# Reviewed book copy can keep the author route working during a text-provider
# outage. It uses official existing artwork and the same Buffer preflight.
REVIEWED_BOOK_READY=false
if [ "${GERARD_TENTACLE:-}" = "delivery" ] && [ -f scripts/gerard-reviewed-book-fallback.mjs ]; then
  if node scripts/gerard-reviewed-book-fallback.mjs; then REVIEWED_BOOK_READY=true; fi
fi
if [ "$REVIEWED_BOOK_READY" != "true" ]; then
  select_social_package true
  if [ "${GERARD_TENTACLE:-}" = "delivery" ]; then
    for ATTEMPT in 1 2 3; do
      if jq -e '.harvestId != null' garden/next-social-publication.json >/dev/null; then
        node scripts/gerard-publication-recovery.mjs record /tmp/gerard-social-next.json garden/next-social-publication.json
      fi
      if jq -e '.status == "ready" and (.transport.provider == "metricool" or
        (.transport.provider == "buffer" and .action == "hold-for-buffer-draft"
          and .bufferPreflight.status == "ready-for-controlled-test"))' garden/next-social-publication.json >/dev/null; then
        break
      fi
      [ "$ATTEMPT" -lt 3 ] || break
      REJECTED_ID="$(jq -r '.harvestId // empty' garden/next-social-publication.json)"
      [ -n "$REJECTED_ID" ] || break
      case ",$EXCLUDED_IDS," in *,"$REJECTED_ID",*) break ;; esac
      EXCLUDED_IDS="${EXCLUDED_IDS:+$EXCLUDED_IDS,}$REJECTED_ID"
      cp garden/next-social-publication.json /tmp/gerard-rejected-package.json
      echo "Candidate held after validation; checking another existing harvest."
      select_social_package false
      if jq -e '.status == "empty"' garden/next-social-publication.json >/dev/null; then
        cp /tmp/gerard-rejected-package.json garden/next-social-publication.json
        break
      fi
    done
  fi
fi

# A bridge that ignores exclusions must not send a held package back to Buffer.
if [ -n "$REVIEW_HOLD_IDS" ] && jq -e --arg held "$REVIEW_HOLD_IDS" '
  .harvestId as $harvest | ($held | split(",")) | index($harvest) != null
' garden/next-social-publication.json >/dev/null; then
  HELD_TMP="$(mktemp garden/.gerard-held-package.XXXXXXXX)"
  jq '.status="blocked" | .reason="HUMAN_PUBLICATION_VETO" | .action="do-not-schedule"
      | .delivery={status:"awaiting-approval",reason:"HUMAN_PUBLICATION_VETO",publishingEnabled:false}' \
    garden/next-social-publication.json > "$HELD_TMP"
  mv "$HELD_TMP" garden/next-social-publication.json
fi

# Final guard also covers reviewed/prepared fallbacks or a bridge ignoring exclusions.
if [ -f scripts/gerard-publication-rotation.mjs ]; then
  node scripts/gerard-publication-rotation.mjs enforce garden/next-social-publication.json
fi

set -euo pipefail
mkdir -p garden
jq '{
  explainedAt: (now | todateiso8601),
  harvestId: (.harvestId // null),
  seedId: (.seedId // null),
  subject: (.title // null),
  copyText: (.copy.text // null),
  editorialScore: (.score // null),
  chosenNetwork: (.compatibleNetworks // []),
  destination: (.editorialRoute.destination // null),
  evidence: {
    source: (.provenance.source // null),
    copyStrategy: (.copy.strategy // null),
    mediaCapability: (.production.capability // null),
    mediaFailures: (.production.mediaFailures // [])
  },
  decision: (.action // .delivery.status // .status),
  reasoning: (if .status != "ready" then
    "Aucun contenu prêt : décision suspendue."
  elif .editorialRoute.destination.preferredProvider == "metricool" then
    "Récolte éligible sélectionnée par le classement du Publisher ; routage jeux vers Metricool. Ce score ne prouve pas une préférence du public."
  elif .editorialRoute.destination.preferredProvider == "buffer" then
    "Récolte classée par Publisher ; routage livre vers Buffer. Publication non autorisée ici."
  else
    "Décision éditoriale non vérifiée ; publication suspendue."
  end),
  limits: ["Les autres candidats et leurs scores ne sont pas fournis par ce sélecteur.", "Aucune comparaison des statistiques Metricool n’est établie ici.", "Une répétition de texte déjà publié n’est pas automatiquement exclue."]
}' garden/next-social-publication.json > garden/gerard-decision-explanation.json
# Compare this selection with earlier recorded choices. This is
# operational history, not an invented Metricool performance score.
if [ -f garden/gerard-decision-history.json ]; then
  cp garden/gerard-decision-history.json /tmp/gerard-decision-history-before.json
else
  echo '[]' > /tmp/gerard-decision-history-before.json
fi
# Compare prior decisions and the verified Metricool publication snapshot.
# A published exact-copy match is evidence of duplication, not a reason
# to invent audience feedback or block unrelated content.
if [ -f garden/metricool-published-snapshot.json ]; then
  cp garden/metricool-published-snapshot.json /tmp/gerard-metricool-snapshot.json
else
  echo '{"published":[]}' > /tmp/gerard-metricool-snapshot.json
fi
jq --slurpfile history /tmp/gerard-decision-history-before.json --slurpfile published /tmp/gerard-metricool-snapshot.json '
  . as $current
  | .previousSelectionsOfSameSeed = ([$history[0][] | select(.seedId == $current.seedId)] | length)
  | .previousSelectionsOfSameCopy = ([$history[0][] | select(.copyText == $current.copyText and .copyText != null)] | length)
  | .repeatedSelection = (.previousSelectionsOfSameSeed > 0)
  | .publishedExactCopy = ([$published[0].published[] | select(.text == $current.copyText and .text != null)] | length > 0)
  | .publishedEvidence = ([$published[0].published[] | select(.text == $current.copyText and .text != null) | {id,publicationDate,networks}])
  | .historyEvidence = "Decision history and manually verified Metricool snapshot; no audience-performance inference."
  | .warning = (if .publishedExactCopy then "Exact text already published in verified Metricool history; choose a fresh angle before publishing." else null end)
' garden/gerard-decision-explanation.json > /tmp/gerard-explanation-final.json
mv /tmp/gerard-explanation-final.json garden/gerard-decision-explanation.json
# Public analytics are not necessarily available immediately. Preserve
# explicit missing-data status rather than interpreting [] as zero.
if [ -f garden/metricool-analytics-snapshot.json ]; then
  jq --slurpfile analytics garden/metricool-analytics-snapshot.json '
    . + {
      audienceFeedback: {
        status: ($analytics[0].status // "unavailable"),
        checkedAt: ($analytics[0].checkedAt // null),
        matchedMetrics: (.copyText as $copy | [$analytics[0].posts[]? | select(.text == $copy)] | length),
        note: ($analytics[0].note // "No verified per-post engagement evidence")
      }
    }
  ' garden/gerard-decision-explanation.json > /tmp/gerard-with-feedback.json
else
  jq '. + {audienceFeedback:{status:"not-collected",matchedMetrics:0,note:"No Metricool analytics snapshot available; do not infer performance."}}' garden/gerard-decision-explanation.json > /tmp/gerard-with-feedback.json
fi
mv /tmp/gerard-with-feedback.json garden/gerard-decision-explanation.json
# A missing Metricool response is not a zero score. Expose a
# concrete next action and keep performance-based ranking disabled.
jq '
  . + {
    nextAction: (
      if .publishedExactCopy then
        "Regenerate a different angle before any scheduling."
      elif .audienceFeedback.status != "available" then
        "Keep editorial ranking; retry analytics collection later."
      else
        "Compare verified engagement with other posts before adjusting ranking."
      end
    ),
    performanceRankingEnabled: false
  }
' garden/gerard-decision-explanation.json > /tmp/gerard-action.json
mv /tmp/gerard-action.json garden/gerard-decision-explanation.json
# Explicit epistemic reasoning: separate evidence, hypotheses, unknowns,
# and the next falsifiable experiment. Publisher advice is a capability
# diagnostic, never proof of audience engagement.
if [ -f garden/gerard-publisher-advice.json ]; then
  cp garden/gerard-publisher-advice.json /tmp/gerard-publisher-reasoning.json
else
  echo '{"status":"not-yet-consulted"}' > /tmp/gerard-publisher-reasoning.json
fi
jq --slurpfile publisher /tmp/gerard-publisher-reasoning.json '
  . as $d
  | .reasoningModel = {
      version:"evidence-hypothesis-experiment-v1",
      known: ([
        (if $d.seedId != null then "Publisher selected seed: " + $d.seedId else empty end),
        (if $d.publishedExactCopy then "The same copy appears in verified publication history." else empty end),
        (if $d.repeatedSelection then "This seed was previously selected." else empty end)
      ]),
      hypothesis: (if $d.repeatedSelection then "A different subject or angle may broaden editorial coverage." else "This subject is worth an initial experiment." end),
      unknown: (if ($d.audienceFeedback.matchedMetrics // 0) == 0 then ["Audience response is not yet measured for this copy."] else [] end),
      publisherSignal: {status:($publisher[0].status // $publisher[0].response.status // "received"),capability:($publisher[0].capability // "analytics.read")},
      experiment: (if $d.repeatedSelection then "Test a different angle or subject on the next cycle; compare only verified metrics." else "Publish when transport permits, then collect real outcome evidence." end),
      confidence: (if ($d.audienceFeedback.matchedMetrics // 0) > 0 then "measured" else "tentative" end)
    }
  | .nextAction = .reasoningModel.experiment
' garden/gerard-decision-explanation.json > /tmp/gerard-reasoning.json
mv /tmp/gerard-reasoning.json garden/gerard-decision-explanation.json
# Deliberation: generate alternatives, select a testable experiment,
# and retain the rationale. Publisher remains an adviser, not a judge.
jq --slurpfile history /tmp/gerard-decision-history-before.json '
  . as $d
  | ([ $history[0][]? | .seedId // empty ] | unique) as $explored
  | .deliberation = {
      version:"editorial-experiments-v1",
      alternatives:[
        {id:"explore",hypothesis:"Another subject may improve editorial diversity.",test:"Ask Publisher for a different eligible seed next cycle.",priority:(if $d.previousSelectionsOfSameSeed >= 2 then 3 else 1 end)},
        {id:"new-angle",hypothesis:"A new creative angle may perform differently.",test:"Try new copy or media while retaining the subject.",priority:(if $d.previousSelectionsOfSameCopy > 0 then 3 else 2 end)},
        {id:"observe",hypothesis:"Measured results may distinguish creative approaches.",test:"Collect verified per-post analytics before claiming an improvement.",priority:(if ($d.audienceFeedback.matchedMetrics // 0) > 0 then 3 else 1 end)}
      ],
      previouslyExploredSeedCount:($explored | length),
      evidencePolicy:"No metrics means unknown, not zero performance."
    }
  | .deliberation.chosen = (.deliberation.alternatives | sort_by(-.priority, .id) | .[0])
  | .deliberation.reason = (if .deliberation.chosen.id == "explore" then "Repeated seed selections justify an exploration experiment."
     elif .deliberation.chosen.id == "new-angle" then "Try a distinct creative treatment and compare outcomes later."
     else "Verified analytics exist; assess them before drawing conclusions." end)
  | .nextAction = .deliberation.chosen.test
' garden/gerard-decision-explanation.json > /tmp/gerard-deliberation.json
mv /tmp/gerard-deliberation.json garden/gerard-decision-explanation.json
# Surface Publisher's pilot as evidence for deliberation, without replacing the selected candidate.
CASE_STUDY="$(curl --fail --silent --max-time 8 \
  'https://raw.githubusercontent.com/benoitlub/blacklace-publisher-ai/main/public/knowledge-packs/case-studies/terra-tiktok.json' || true)"
if printf '%s' "$CASE_STUDY" | jq -e '
  .contract == "publisher-case-study-v1" and .id == "terra-tiktok" and .seedId == "terra"
  and .status == "verified-media" and .publicationEnabled == false
  and .destination.brandId == "7653100" and .destination.network == "tiktok"
  and .media.contentType == "video/mp4"
  and .media.url == "https://blacklace-publisher-worker.benoitlubert.workers.dev/media/books/terra/teaser.mp4"
  and (.media.sha256 | test("^[0-9a-f]{64}$"))
' >/dev/null 2>&1 && [ -n "$CASE_STUDY" ]; then
  printf '%s' "$CASE_STUDY" | jq --slurpfile decision garden/gerard-decision-explanation.json '
    $decision[0] + {publisherCaseStudy: .}
  ' > /tmp/gerard-case-study.json
  mv /tmp/gerard-case-study.json garden/gerard-decision-explanation.json
  echo "Publisher case study received: terra-tiktok (advisory)."
else
  echo "Publisher case study unavailable or invalid."
fi
# Forecast before delivery, and retain in the existing private decision history.
# Absence of forecasts must never block creative experimentation or transport.
if [ -f scripts/gerard-predictive-learning.mjs ]; then
  node scripts/gerard-predictive-learning.mjs || echo "Predictive memory unavailable; proceeding without estimate."
fi
jq --slurpfile current garden/gerard-decision-explanation.json '
  ((if type == "array" then . else [] end) + [$current[0]])[-100:]
' /tmp/gerard-decision-history-before.json > garden/gerard-decision-history.json
jq '{seedId,reasoning,decision,repeatedSelection,previousSelectionsOfSameSeed,limits}' garden/gerard-decision-explanation.json

