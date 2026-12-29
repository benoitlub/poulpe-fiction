# Poulpe Fiction Studio — prototype
Poulpe owns the visible Production Pack, not provider execution. Octopus Engine executes; Publisher owns provider selection and costs. No external actions in this prototype.

| Stage | Deliverable |
|---|---|
| Supervisor | plan.md: goal, budget, rights, acceptance |
| Creative director | bible.md: story, style, canonical references |
| Storyboard | shots.md: stable shot IDs, duration, camera, continuity |
| Asset manager | assets.md: reference IDs, hashes, rights, approved variants |
| Image prompter | image-prompts.md: shot IDs, reference IDs, prompts |
| Previz | previz.md: camera path, geometry, Blender outputs or explicit not-needed rationale |
| Video prompter | video-prompts.md: motion, timing, input asset IDs |
| Editor | takes.md: selected/rejected takes, file paths, checks, final cut |

Run `python studio/pipeline.py PROJECT_DIR`. After reviewing a stage, use `--approve STAGE`. Receipts bind each stage to upstream hashes; edits invalidate downstream approvals. Approval is a manual review record, not proof of generated media.

Future adapter: dispatch through Octopus Engine using stable shot IDs and idempotency keys; record provider, cost, attempts, actual file hashes and validation. Retry only failed shots. No paid calls by default. Validate PNG/MP4/GLB with real decoding; no simulated success. Preview before external publication.

## Publisher Viral Engine contract
For each campaign: audience unfamiliar with lore, goal, 5–10 ordered concepts, hook (0–2s), observable payoff, retention hypothesis, CTA, variant ID. After authorized publication collect available Metricool metrics at 24h/72h/7d, including reach, watch time, shares and saves where available. Missing metrics are null, not zero. Compare like formats and age windows; do not infer causation from a single post. Feed validated lessons into future briefs. No automatic publishing in this prototype.

Pilot: Marty delivers to Birdy, 25 seconds, eight shots. Reuse canonical assets; no invented reference IDs. First prove free real generation and a playable final MP4 before declaring success.
