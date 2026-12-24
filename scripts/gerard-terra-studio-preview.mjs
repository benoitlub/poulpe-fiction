import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { verifyStudioProbe } from "./gerard-av-studio.mjs";

const exec = promisify(execFile);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const [manifestPath, sourcePath, outputPath] = process.argv.slice(2);
if (!manifestPath || !sourcePath || !outputPath) {
  throw new Error("Usage: node scripts/gerard-terra-studio-preview.mjs manifest.json source.mp4 output-directory");
}

const dossier = JSON.parse(await readFile(manifestPath, "utf8"));
const source = await readFile(sourcePath);
if (dossier.contract !== "publisher-case-study-v1" || dossier.id !== "terra-tiktok" ||
    dossier.status !== "verified-media" || dossier.publicationEnabled !== false ||
    dossier.media?.contentType !== "video/mp4" || dossier.media.bytes !== source.length ||
    dossier.media.sha256 !== digest(source)) {
  throw new Error("TERRA: source vidéo différente du dossier vérifié par Publisher");
}

const opening = "Et si la Terre n’était qu’un commencement ?";
const duration = 10;
const output = resolve(outputPath);
await mkdir(output, { recursive: true });
await writeFile(resolve(output, "opening.txt"), opening, "utf8");
const video = resolve(output, "terra-preview.mp4");
await exec("ffmpeg", [
  "-y", "-nostdin", "-v", "error", "-i", resolve(sourcePath),
  "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
  "-map", "0:v:0", "-map", "1:a:0", "-t", String(duration),
  "-vf", "scale=1080:1920,fps=30,drawbox=x=0:y=110:w=iw:h=130:color=black@0.68:t=fill:enable='lt(t,2.4)',drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:textfile=opening.txt:expansion=none:fontsize=39:fontcolor=white:x=(w-tw)/2:y=155:enable='lt(t,2.4)'",
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast",
  "-c:a", "aac", "-movflags", "+faststart", video,
], { cwd: output, timeout: 90000 });
const { stdout } = await exec("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", video]);
verifyStudioProbe(JSON.parse(stdout), "video", duration);
await exec("ffmpeg", ["-v", "error", "-xerror", "-nostdin", "-i", video, "-f", "null", "-"], { timeout: 30000 });

await writeFile(resolve(output, "report.json"), JSON.stringify({
  status: "ready-for-review",
  project: dossier.seedId,
  sourceSha256: dossier.media.sha256,
  variantSha256: digest(await readFile(video)),
  variable: "accroche à l’écran",
  opening,
  durationSeconds: duration,
  publicationEnabled: false,
}, null, 2) + "\n");
console.log("TERRA : variante Studio vérifiée et prête pour revue.");
