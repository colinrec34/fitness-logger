// Renders public/icon.svg into the PNG app icons (run after changing the SVG):
//   node scripts/make-icons.mjs
// Uses the Chromium that the browser tests install.
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const svg = readFileSync("public/icon.svg", "utf8");
// Maskable and Apple icons are cropped by the system, so they get square corners.
const square = svg.replace(' rx="96"', "");
const icons = [
  { file: "icon-192.png", size: 192, source: svg },
  { file: "icon-512.png", size: 512, source: svg },
  { file: "icon-maskable-512.png", size: 512, source: square },
  { file: "apple-touch-icon.png", size: 180, source: square },
];

const browser = await chromium.launch();
for (const { file, size, source } of icons) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
  await page.screenshot({ path: `public/${file}`, omitBackground: true });
  await page.close();
  console.log(`public/${file}`);
}
await browser.close();
