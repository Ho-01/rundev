import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { chromium } from "@playwright/test";
import gifenc from "gifenc";
import sharp from "sharp";

const { GIFEncoder, applyPalette, quantize } = gifenc;

const root = process.cwd();
const distDir = path.join(root, "dist");
const outputDir = path.join(root, "docs", "assets", "readme");
const runners = [
  { id: "coding-cat" },
  { id: "coding-shrimp" },
  { id: "coding-chubby-cat" },
  { id: "coding-vtuber" },
  { id: "coding-hacker" }
];

await fs.mkdir(outputDir, { recursive: true });

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".png")) return "image/png";
  return "application/octet-stream";
}

const server = http.createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const relative = pathname === "/" ? "index.html" : pathname.slice(1);
    const requested = path.resolve(distDir, relative);
    const safePath = requested.startsWith(path.resolve(distDir))
      ? requested
      : path.join(distDir, "index.html");
    let filePath = safePath;
    try {
      const stat = await fs.stat(filePath);
      if (stat.isDirectory()) filePath = path.join(filePath, "index.html");
    } catch {
      filePath = path.join(distDir, "index.html");
    }
    response.writeHead(200, { "Content-Type": contentType(filePath) });
    response.end(await fs.readFile(filePath));
  } catch (error) {
    response.writeHead(500);
    response.end(String(error));
  }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
if (!address || typeof address === "string") throw new Error("Preview server did not start");

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 520 },
    deviceScaleFactor: 2,
    timezoneId: "Asia/Seoul"
  });
  for (const scenario of [
    { name: "dashboard-disconnected", captureTray: true, query: "?preview=disconnected&freezeRunner=1" },
    {
      name: "dashboard-connected",
      captureTray: true,
      query: "?preview=connected&runner=coding-chubby-cat&freezeRunner=1"
    },
    { name: "dashboard-active", captureTray: true, query: "?preview=active&runner=coding-chubby-cat&freezeRunner=1" },
    {
      name: "level-progression",
      query: "?preview=active&levelShowcase=1&freezeRunner=1",
      fullPage: true
    },
    {
      name: "runner-picker",
      captureTray: true,
      query: "?preview=disconnected&runner=coding-chubby-cat&freezeRunner=1",
      action: async () => {
        await page.getByRole("button", { name: "앱 메뉴" }).click();
        await page.getByRole("menuitem", { name: "개발자 컬렉션" }).click();
      }
    },
    {
      name: "tier-emblems",
      query: "?emblemShowcase=1",
      viewport: { width: 920, height: 1040 }
    },
    {
      name: "trait-bonuses",
      query: "?traitShowcase=1",
      viewport: { width: 920, height: 1040 },
      fullPage: true
    }
  ]) {
    // Native tray reserves hidden side panels in a wider canvas. Keep the
    // visible main panel inside the browser viewport, then crop its region.
    await page.setViewportSize(scenario.viewport ?? { width: scenario.captureTray ? 1024 : 320, height: 520 });
    await page.goto(`http://127.0.0.1:${address.port}/${scenario.query}`, {
      waitUntil: "networkidle"
    });
    await scenario.action?.();
    await page.evaluate(() => document.fonts.ready);
    let clip;
    if (scenario.captureTray) {
      await page.locator(".popover-main").waitFor({ state: "visible" });
      if (scenario.name === "runner-picker") await page.getByRole("dialog", { name: "개발자 컬렉션" }).waitFor();
      await page.waitForTimeout(450);
      const main = await page.locator(".popover-main").boundingBox();
      const shell = await page.locator(".popover-shell").boundingBox();
      if (!main || !shell) throw new Error(`Missing tray geometry: ${scenario.name}`);
      clip = { x: main.x - 13, y: Math.max(0, shell.y - 12), width: main.width + 26, height: Math.min(shell.height + 24, 520 - Math.max(0, shell.y - 12)) };
    }
    const output = path.join(outputDir, `${scenario.name}.png`);
    const screenshot = await page.screenshot({
      animations: "disabled",
      fullPage: !clip && (scenario.fullPage ?? false),
      ...(clip ? { clip } : {})
    });
    const stats = await sharp(screenshot).stats();
    if (stats.channels.slice(0, 3).every(channel => channel.stdev < 1)) {
      throw new Error(`Empty screenshot refused: ${scenario.name}`);
    }
    await fs.writeFile(output, screenshot);
  }
} finally {
  await browser.close();
  server.close();
}

for (const runner of runners) {
  const frames = [];
  for (let index = 1; index <= 4; index += 1) {
    const fileName = `${String(index).padStart(2, "0")}.png`;
    const framePath = path.join(
      root,
      "src",
      "assets",
      "runners",
      "ui",
      runner.id,
      fileName
    );
    const { data } = await sharp(framePath)
      .resize(128, 128, { kernel: sharp.kernel.lanczos3 })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    frames.push(new Uint8Array(data));
  }

  const combined = new Uint8Array(frames.reduce((size, frame) => size + frame.length, 0));
  let offset = 0;
  for (const frame of frames) {
    combined.set(frame, offset);
    offset += frame.length;
  }
  const palette = quantize(combined, 256, {
    format: "rgba4444",
    oneBitAlpha: 96
  });
  const transparentIndex = Math.max(
    0,
    palette.findIndex((color) => color[3] === 0)
  );
  const gif = GIFEncoder();
  frames.forEach((frame, index) => {
    gif.writeFrame(applyPalette(frame, palette, "rgba4444"), 128, 128, {
      palette: index === 0 ? palette : undefined,
      delay: 170,
      repeat: 0,
      dispose: 2,
      transparent: true,
      transparentIndex
    });
  });
  gif.finish();
  await fs.writeFile(path.join(outputDir, `${runner.id}.gif`), gif.bytes());
}

console.log(`Generated README assets in ${path.relative(root, outputDir)}`);
