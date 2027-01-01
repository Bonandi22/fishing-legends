// Regenerates src/game/imagePlaceholders.json (a 16px preview of every fish and location image).
// Run after adding an image, with `npm run dev` up: node scripts/generate-image-placeholders.mjs [dev server URL]
import { readdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:8080';
const locations = readdirSync('src/assets/locations').map(f => [f.replace(/\.\w+$/, ''), `/src/assets/locations/${f}`]);

// Chromium embeds a 456-byte colour profile, more than the picture itself.
function stripProfile(dataUrl) {
  const [head, body] = dataUrl.split(',');
  const file = Buffer.from(body, 'base64');
  const chunks = [];
  for (let i = 12; i < file.length;) {
    const size = 8 + file.readUInt32LE(i + 4);
    const chunk = Buffer.from(file.subarray(i, i + size + (size % 2)));
    const type = chunk.toString('latin1', 0, 4);
    if (type === 'VP8X') chunk[8] &= ~0x20;
    if (type !== 'ICCP') chunks.push(chunk);
    i += chunk.length;
  }
  const out = Buffer.concat([file.subarray(0, 12), ...chunks]);
  out.writeUInt32LE(out.length - 8, 4);
  return `${head},${out.toString('base64')}`;
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(base);
const previews = await page.evaluate(async locations => {
  const { FISH_IMAGES } = await import('/src/game/fishImages.ts');
  const out = {};
  for (const [id, src] of [...Object.entries(FISH_IMAGES), ...locations]) {
    if (out[id]) throw new Error(`duplicate image id: ${id}`);
    const img = new Image();
    img.src = src;
    await img.decode();
    const k = 16 / Math.max(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    out[id] = canvas.toDataURL('image/webp', 0.5);
  }
  return out;
}, locations);
await browser.close();
for (const id in previews) previews[id] = stripProfile(previews[id]);

writeFileSync('src/game/imagePlaceholders.json', JSON.stringify(previews, null, 2) + '\n');
console.log(`${Object.keys(previews).length} previews`);
