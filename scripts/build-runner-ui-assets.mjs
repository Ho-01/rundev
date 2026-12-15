import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const masterRoot = path.join(root, "src", "assets", "runners", "normalized");
const uiRoot = path.join(root, "src", "assets", "runners", "ui");
const runnerIds = [
  "coding-cat",
  "coding-cat/space-cat",
  "coding-shrimp",
  "coding-shrimp/crispy-shrimp",
  "coding-vtuber",
  "coding-vtuber/pool-party",
  "coding-vtuber/santa",
  "coding-chubby-cat",
  "coding-chubby-cat/teddy-hoodie",
  "coding-chubby-cat/cheese-cutlet",
  "coding-hacker",
  "coding-hacker/pool-party"
];
const uiScale = {};

for (const runnerId of runnerIds) {
  const outputDirectory = path.join(uiRoot, runnerId);
  const trayDirectory = path.join(root, "src-tauri/icons/tray", runnerId === "coding-cat" ? "coding" : runnerId.replaceAll("/", "-"));
  await fs.mkdir(outputDirectory, { recursive: true });
  await fs.mkdir(trayDirectory, { recursive: true });
  for (let frame = 1; frame <= 4; frame += 1) {
    const fileName = `${String(frame).padStart(2, "0")}.png`;
    const scale = uiScale[runnerId] ?? 1;
    const renderedSize = Math.round(128 * scale);
    let pipeline = sharp(path.join(masterRoot, runnerId, fileName)).resize(
      renderedSize,
      renderedSize,
      {
        fit: "fill",
        kernel: runnerId.startsWith("coding-chubby-cat") ? sharp.kernel.lanczos3 : sharp.kernel.nearest
      }
    );
    if (renderedSize > 128) {
      const inset = Math.floor((renderedSize - 128) / 2);
      pipeline = pipeline.extract({
        left: inset,
        top: inset,
        width: 128,
        height: 128
      });
    }
    await pipeline
      .png({ compressionLevel: 9 })
      .toFile(path.join(outputDirectory, fileName));
    await sharp(path.join(masterRoot, runnerId, fileName))
      .resize(32, 32, { kernel: runnerId.startsWith("coding-chubby-cat") ? sharp.kernel.lanczos3 : sharp.kernel.nearest })
      .png({ compressionLevel: 9 }).toFile(path.join(trayDirectory, fileName));
  }
}

console.log(`Generated 128×128 developer frames in ${path.relative(root, uiRoot)}`);

// App and preview use exactly the same generated effect rules.
const motion = JSON.parse(await fs.readFile(path.join(root, "src/content/runner-motion.json"), "utf8"));
const { typing, whip } = motion.effects;
const transform = (p, sign = 1) => `translate(${p.x * sign}px, ${p.y}px) rotate(${p.angle * sign}deg)`;
const keyframes = (name, sign, loop = false) => `@keyframes ${name} {\n${whip.poses.map(p => `  ${+(p.offset * (loop ? whip.durationMs / whip.loopMs : 1) * 100).toFixed(6)}% { transform: ${transform(p, sign)}; }`).join("\n")}\n${loop ? "  100% { transform: translate(0, 0) rotate(0); }\n" : ""}}`;
const easing = `cubic-bezier(${whip.easing.join(",")})`;
const effects = `/* Generated from src/content/runner-motion.json. */
.character-window.typing-motion-1 > img, .effect-typing-1 { transform: translateY(-${typing.liftPx}px) rotate(-${typing.tiltDeg}deg); }
.character-window.typing-motion-2 > img, .effect-typing-2 { transform: none; }
.character-window.typing-motion-3 > img, .effect-typing-3 { transform: translateY(-${typing.liftPx}px) rotate(${typing.tiltDeg}deg); }
.character-window.whip-pulse-1 > img, .effect-whip-a { animation: character-whip-a ${whip.durationMs}ms ${easing}; }
.character-window.whip-pulse-2 > img, .effect-whip-b { animation: character-whip-b ${whip.durationMs}ms ${easing}; }
.effect-whip-loop { animation: character-whip-loop ${whip.loopMs}ms ${easing} infinite; }
${keyframes("character-whip-a", 1)}
${keyframes("character-whip-b", -1)}
${keyframes("character-whip-loop", 1, true)}
@media (prefers-reduced-motion: reduce) {
  .character-window[class*="typing-motion-"] > img, .character-window[class*="whip-pulse-"] > img,
  [class*="effect-typing-"], [class*="effect-whip-"] { animation: none; transform: none; }
}
`;
await fs.writeFile(path.join(root, "src/components/characterEffects.css"), effects);
await fs.mkdir(path.join(root, "scripts/sprite-workbench"), { recursive: true });
await fs.writeFile(path.join(root, "scripts/sprite-workbench/effects.css"), effects);
