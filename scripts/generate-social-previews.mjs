import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// Run with the repository's locked dependencies: yarn node scripts/generate-social-previews.mjs
// Pass --check to verify committed PNGs without writing them. No network access is needed.
// The logo is the official file, tangle-logo.svg from https://tangle.tools/brand-kit/. Never type the name.
// Type is Inter, checked in, instead of whichever fonts happen to be installed on this machine.
const root = new URL("../", import.meta.url);
const asset = (path) => new URL(path, root);
const width = 1200;
const height = 630;
const check = process.argv.includes("--check");
const cards = [
  [
    "integrations-hub",
    "Integration Hub",
    "Connect the tools your business uses",
  ],
  ["cloudbeds", "Connect Cloudbeds", "Property data, housekeeping, and folios"],
  [
    "pricelabs",
    "Connect PriceLabs",
    "Pricing data, costs, and setup requirements",
  ],
  ["deepgram", "Connect Deepgram", "Voice notes for staff and vendors"],
  [
    "whatsapp",
    "WhatsApp business line",
    "Choose a number and verify your phone",
  ],
];
const escape = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

async function label(text, size, weight, color, spacing = 0) {
  return sharp({
    text: {
      text: `<span foreground="${color}" letter_spacing="${Math.round(size * spacing * 1024)}">${escape(text)}</span>`,
      font: `Inter ${weight} ${size}`,
      fontfile: fileURLToPath(asset(`scripts/assets/inter/Inter-${weight}.ttf`)),
      dpi: 72,
      rgba: true,
    },
  })
    .png()
    .toBuffer();
}

// The same place, size and margins as the pictures of tangle.tools: the drawing without its empty border.
const official = (await readFile(asset("scripts/assets/tangle-logo.svg"), "utf8")).replace(
  'width="564" height="228" viewBox="0 0 564 228"',
  'width="208" height="52" viewBox="26 50.5 509 127"',
);
if (!official.includes('viewBox="26 50.5 509 127"'))
  throw new Error("The official logo file has a new frame: update the crop");
const logo = await sharp(Buffer.from(official)).png().toBuffer();
const footer = await label("docs.tangle.tools", 30, "Regular", "#5f5c6b");

for (const [name, title, subtitle] of cards) {
  const titleImage = await label(title, 84, "Bold", "#0f0d17", -0.035);
  const subtitleImage = await label(subtitle, 34, "Regular", "#5f5c6b");
  for (const textImage of [titleImage, subtitleImage]) {
    const metadata = await sharp(textImage).metadata();
    if (metadata.width > width - 128)
      throw new Error(`${name}: text exceeds the card's safe width`);
  }
  const png = await sharp({
    create: { width, height, channels: 3, background: "#ffffff" },
  })
    .composite([
      { input: logo, left: 73, top: 58 },
      { input: titleImage, left: 73, top: 262 },
      { input: subtitleImage, left: 75, top: 378 },
      { input: footer, left: 75, top: 532 },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer();
  const output = asset(`public/images/og/${name}.png`);
  if (check) {
    if (!png.equals(await readFile(output)))
      throw new Error(`${name}.png is out of date`);
  } else {
    await writeFile(output, png);
  }
  console.log(
    `${check ? "Verified" : "Generated"} ${name}.png (${width} x ${height})`,
  );
}
