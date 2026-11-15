const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const dir = path.join(__dirname, '../../uploads');

// Mohimo og kopya nga naay watermark, ibalik ang filename
module.exports = async function addWatermark(filename) {
  const input = path.join(dir, filename);
  const outName = `wm-${filename.replace(/\.[^.]+$/, '')}.jpg`;
  const output = path.join(dir, outName);

  const meta = await sharp(input).metadata();
  const w = meta.width || 800;
  const h = meta.height || 600;
  const fontSize = Math.max(24, Math.round(w / 14));

  const svg = Buffer.from(`
    <svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <style>
        .t { fill: rgba(255,255,255,0.55); font-size: ${fontSize}px; font-weight: bold;
             font-family: Arial, sans-serif; stroke: rgba(0,0,0,0.25); stroke-width: 1; }
      </style>
      <g transform="rotate(-30 ${w / 2} ${h / 2})">
        <text x="${w * 0.05}" y="${h * 0.35}" class="t">DRAFT - PRINT &amp; DESIGN SHOP</text>
        <text x="${w * 0.05}" y="${h * 0.55}" class="t">DRAFT - PRINT &amp; DESIGN SHOP</text>
        <text x="${w * 0.05}" y="${h * 0.75}" class="t">DRAFT - PRINT &amp; DESIGN SHOP</text>
      </g>
    </svg>`);

  await sharp(input)
    .composite([{ input: svg, top: 0, left: 0 }])
    .jpeg({ quality: 80 })
    .toFile(output);

  return outName;
};