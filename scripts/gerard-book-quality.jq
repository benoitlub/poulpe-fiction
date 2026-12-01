. as $candidate
| ($ARGS.named.catalogue // {references:[]}) as $catalogue
| (.seedId // "") as $seed
| (.title // "" | ascii_downcase) as $title
| (.copy.text // "") as $copy
| ($copy | ascii_downcase) as $text
| ([$catalogue.references[] | select(.seedId == $seed or (.aliases | index($seed)) != null or (.title | ascii_downcase) == $title)][0] // null) as $book
| ($book.url // null) as $destination
| ([$copy | scan("https?://[^\\s<>]+")]) as $urls
| ([$book.rules.forbiddenMentions[]? | select(. as $term | $text | contains($term | ascii_downcase))]) as $forbidden
| ([$book.media.cover, $book.media.photos[]?] | map(select(.approved == true and ((.url // "") | startswith("https://")))) | map(.url)) as $approvedMedia
| ((.media.url // null) as $url | $url != null and ($approvedMedia | index($url)) != null and (.media.official == true or .media.approved == true)) as $matchingMedia
| ((.compatibleNetworks // ["instagram"]) == ["facebook"] and .transport.textOnlyVerified == true and (.media.url // null) == null) as $textOnly
| (($book.rules.approvedCopyOnly != true) or ([$book.fallbacks[]? | select(.approved == true) | .text, ($book.title+"\n\n"+.text+"\n\n"+$book.url)] | index($copy)) != null) as $approvedCopy
| ([if $book == null then "BOOK_NOT_IN_CATALOG" else empty end,
    if $book != null and ($book.inScope != true or $book.editorial.approved != true or $book.editorial.allowPromotion != true) then "OWNER_VETO_OR_REVIEW_REQUIRED" else empty end,
    if ($book.summary // "") == "" or ($book.editorialAngle // "") == "" then "EDITORIAL_METADATA_MISSING" else empty end,
    if $book.availability.status != "available" then "AVAILABILITY_UNCONFIRMED" else empty end,
    if $book.verifiedMapping != true or $destination == null or $urls != [$destination] then "DESTINATION_UNVERIFIED_OR_MISMATCHED" else empty end,
    if ($matchingMedia or $textOnly) | not then "APPROVED_MEDIA_REQUIRED" else empty end,
    if ($forbidden | length) > 0 then "EDITORIAL_RULE_VIOLATION" else empty end,
    if $approvedCopy | not then "UNREVIEWED_COPY" else empty end]) as $issues
| .editorialQuality = {kind:"book",catalogueVersion:$catalogue.version,issues:$issues,
    crossWorkMentions:$forbidden,officialCover:(if $matchingMedia then .media.url else null end),
    verifiedDestination:(if $destination != null and $urls == [$destination] and $book.verifiedMapping == true then $destination else null end),
    status:(if ($issues | length) == 0 then "complete" else "incomplete" end)}
| if ($issues | length) > 0 then
    .status="blocked" | .reason="book-editorial-metadata-incomplete" | .action="do-not-schedule"
    | .delivery={status:"not-attempted",publishingEnabled:false}
  else .authorizationPolicy = (.authorizationPolicy // {externalAction:"requires-human-approval"})
    | .approval = (.approval // {status:"pending"}) end
