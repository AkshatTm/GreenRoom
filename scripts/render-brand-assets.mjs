import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";

const repoRoot = path.resolve(import.meta.dirname, "..");
const iconSvgPath = path.join(repoRoot, "assets", "brand", "greenroom-icon.svg");
const iconSvg = fs.readFileSync(iconSvgPath, "utf8");

function renderPng(svgText, width) {
  const resvg = new Resvg(svgText, {
    fitTo: { mode: "width", value: width },
    font: {
      loadSystemFonts: true,
      defaultFontFamily: "Segoe UI",
    },
  });
  return resvg.render().asPng();
}

const innerMatch = iconSvg.match(/<svg[^>]*>([\s\S]*)<\/svg>/i);
const iconInner = innerMatch ? innerMatch[1] : "";

const socialSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="640" viewBox="0 0 1280 640">
  <rect width="1280" height="640" fill="#161B22"/>
  <rect x="64" y="64" width="1152" height="512" rx="20" fill="#1F2630" stroke="#2C3542" stroke-width="2"/>
  <g transform="translate(144, 192) scale(4)">${iconInner}</g>
  <text x="456" y="286" fill="#E7EBF0" font-family="Inter, Segoe UI, sans-serif" font-size="76" font-weight="600" letter-spacing="-1.5">Green Room</text>
  <text x="456" y="348" fill="#8B96A5" font-family="Inter, Segoe UI, sans-serif" font-size="26" font-weight="400">Local-only Windows desktop app for speech practice.</text>
  <text x="456" y="394" fill="#8B96A5" font-family="Inter, Segoe UI, sans-serif" font-size="21" font-weight="400">Native webcam capture · Verbatim CrisperWhisper · 3-pass self-review</text>
  <rect x="456" y="438" width="176" height="40" rx="8" fill="#262E3A" stroke="#3A4555" stroke-width="1.5"/>
  <text x="544" y="464" text-anchor="middle" fill="#7FB4FF" font-family="Inter, Segoe UI, sans-serif" font-size="18" font-weight="500">150-topic bank</text>
  <rect x="648" y="438" width="176" height="40" rx="8" fill="#262E3A" stroke="#3A4555" stroke-width="1.5"/>
  <text x="736" y="464" text-anchor="middle" fill="#4CC38A" font-family="Inter, Segoe UI, sans-serif" font-size="18" font-weight="500">Offline CUDA ASR</text>
  <rect x="840" y="438" width="212" height="40" rx="8" fill="#262E3A" stroke="#3A4555" stroke-width="1.5"/>
  <text x="946" y="464" text-anchor="middle" fill="#E7EBF0" font-family="Inter, Segoe UI, sans-serif" font-size="18" font-weight="500">Evaluator pack export</text>
</svg>`;

const socialOut = path.join(repoRoot, "assets", "brand", "greenroom-social-preview.png");
fs.writeFileSync(socialOut, renderPng(socialSvg, 1280));

const previewDir = path.join(repoRoot, "dist", "brand-check");
fs.mkdirSync(previewDir, { recursive: true });
for (const size of [16, 32, 48]) {
  fs.writeFileSync(path.join(previewDir, `icon-${size}.png`), renderPng(iconSvg, size));
}
console.log("Rendered social preview and 16/32/48 icon checks.");
