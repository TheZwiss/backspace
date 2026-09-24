#!/usr/bin/env node
/**
 * Writes the seed's image fixtures. Run from the repository root:
 *   node packages/server/scripts/seed-assets/generate.mjs
 *
 * The output is committed. It is generated rather than hand-written so the
 * repository never carries an opaque binary nobody can reproduce, and the
 * dimensions are deliberately above THUMBNAIL_MAX_WIDTH (800) so seeding
 * exercises the real thumbnail path instead of skipping it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '..', '..', 'package.json'));
const sharp = require('sharp');

const WIDTH = 1200;
const HEIGHT = 800;

/** Aether Drift pastel accents, so the fixtures look like the product. */
const FIXTURES = [
  { file: 'orbit-station.png', label: 'Orbit Station', from: '#13131a', to: '#3a5f5a', accent: '#8fd9c0' },
  { file: 'build-log-chart.png', label: 'Build log', from: '#13131a', to: '#4a3f5c', accent: '#c3b0e8' },
  { file: 'kobold-map.png', label: 'Kobold map', from: '#13131a', to: '#5c4438', accent: '#e8b48f' },
  { file: 'lounge-snapshot.png', label: 'Lounge', from: '#13131a', to: '#37485c', accent: '#9fc4e8' },
];

function svg({ label, from, to, accent }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${from}"/>
      <stop offset="100%" stop-color="${to}"/>
    </linearGradient>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#g)"/>
  <circle cx="${WIDTH - 220}" cy="200" r="120" fill="${accent}" fill-opacity="0.28"/>
  <circle cx="240" cy="${HEIGHT - 180}" r="80" fill="${accent}" fill-opacity="0.18"/>
  <rect x="80" y="${HEIGHT / 2 - 40}" width="${WIDTH - 160}" height="4" fill="${accent}" fill-opacity="0.5"/>
  <text x="80" y="${HEIGHT / 2 - 70}" font-family="Helvetica, Arial, sans-serif" font-size="64" fill="${accent}">${label}</text>
  <text x="80" y="${HEIGHT / 2 + 40}" font-family="Helvetica, Arial, sans-serif" font-size="28" fill="#f2f2f7" fill-opacity="0.65">Backspace seed fixture</text>
</svg>`;
}

mkdirSync(here, { recursive: true });
for (const fixture of FIXTURES) {
  const buffer = await sharp(Buffer.from(svg(fixture))).png({ compressionLevel: 9 }).toBuffer();
  const out = path.join(here, fixture.file);
  writeFileSync(out, buffer);
  console.log(`wrote ${path.relative(process.cwd(), out)} (${buffer.length} bytes)`);
}
