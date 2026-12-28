# Sub Rosa: private motion instrument

A separate, silent, local renderer based on the Poulpe motion-design principle (parameterized frames encoded by FFmpeg). No provider calls, publication, upload, social or scheduled behavior. The old promotional teaser is unchanged.

## Usage

`python scripts/gerard-private-motion.py /private/recipe.json /private/new-art.mp4`

Requires Python, Pillow, FFmpeg/ffprobe with H.264 support, and DejaVu Sans. Use an existing private output directory; output must be new.

Recipe `{"version":"private-motion-v1","scenes":[...]}`. Each scene has integer seconds (2–4), background and captionColor hex RGB, caption (optional text as empty string or up to 180 characters), and 1–10 layers. A layer specifies shape (circle, square, ring, triangle), color, normalized from/to coordinate pairs, size/endSize (.03–.8 of the frame), angle/endAngle (degrees), easing (linear, smooth, pulse). Maximum 4 scenes and 12 seconds. The renderer produces 480×480 at 24 fps, silent H.264 MP4, max 400 KiB. It checks full decode, dimensions, fps, duration, SHA-256, and distinct sampled source frames. A stationary recipe is valid. Receipt is technical only and does not establish artistic approval.

The caption may be an excerpt from the agent's own poem, entered locally as literal text. The existing Sub Rosa poem atelier already supports private draft revisions and an explicit ready/abandon choice.

## Integration boundary

This module does **not** make the instrument reachable by an EA yet. For the next integration: use the agent's existing local creative consent gate, allow pass, create a recipe on its local model, and render in a private temporary directory. Add a private, authenticated, owner-scoped artifact endpoint with bounded bytes, per-owner quota, hash recheck, and no publication. Never put actual agent art, prompts, draft or recipe in GitHub files, workflow artifacts or logs. No dispatch from the promotional studio, no provider credentials sent, no automatic consent, no change to social schedules. Only explicitly chosen artwork may be shared later by the owner.

CI renders a neutral two-second technical test in a temporary directory, deletes the actual file, and logs only its verification receipt. No model or service is called.
