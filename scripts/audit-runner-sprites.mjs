import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';

const source = path.resolve('src/assets/runners/master');
const output = path.resolve('artifacts/sprite-workbench/audit');
await fs.mkdir(output, { recursive: true });
const variants = [];
for (const entry of await fs.readdir(source, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const base = path.join(source, entry.name);
  variants.push({ id: entry.name, dir: base });
  for (const skin of await fs.readdir(base, { withFileTypes: true })) if (skin.isDirectory()) variants.push({ id: `${entry.name}/${skin.name}`, dir: path.join(base, skin.name) });
}
const records = [];
const contact = [];
const sample = ['01.png', 'roam.png', 'grabbed.png', 'feed-ready.png', 'feed-swallow.png'];
const width = 850, rowHeight = 160;
for (const [row, variant] of variants.entries()) {
  const files = (await fs.readdir(variant.dir)).filter(name => name.endsWith('.png')).sort();
  for (const file of files) {
    const input = path.join(variant.dir, file);
    const bytes = await fs.readFile(input);
    const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let left = info.width, top = info.height, right = -1, bottom = -1, softAlpha = 0, pixels = 0;
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      const alpha = data[(y * info.width + x) * 4 + 3];
      if (alpha > 0 && alpha < 255) softAlpha++;
      if (alpha <= 32) continue;
      pixels++; left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
    const bounds = right < 0 ? null : { left, top, width: right - left + 1, height: bottom - top + 1, bottom: bottom + 1 };
    records.push({ variant: variant.id, file, width: info.width, height: info.height, bounds, pixels, softAlpha, touchesEdge: bounds ? left === 0 || top === 0 || right === info.width - 1 || bottom === info.height - 1 : false, sha256: crypto.createHash('sha256').update(bytes).digest('hex') });
  }
  const label = Buffer.from(`<svg width="850" height="26"><text x="10" y="18" font-family="sans-serif" font-size="13" fill="#ddd">${variant.id}</text></svg>`);
  contact.push({ input: label, left: 0, top: row * rowHeight });
  for (const [column, file] of sample.entries()) if (files.includes(file)) {
    contact.push({ input: await sharp(path.join(variant.dir, file)).resize(128, 128, { fit: 'contain' }).png().toBuffer(), left: 10 + column * 168, top: row * rowHeight + 26 });
  }
}
await sharp({ create: { width, height: variants.length * rowHeight, channels: 4, background: '#28282d' } }).composite(contact).png().toFile(path.join(output, 'source-contact.png'));
const report = { generatedAt: new Date().toISOString(), alphaThreshold: 32, frameCount: records.length, variants: variants.map(v => v.id), clippedFrames: records.filter(r => r.touchesEdge).map(r => `${r.variant}/${r.file}`), records };
await fs.writeFile(path.join(output, 'source-audit.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ frames: records.length, variants: report.variants, edgeContacts: report.clippedFrames.length, canvasSizes: [...new Set(records.map(r => `${r.width}x${r.height}`))] }));
