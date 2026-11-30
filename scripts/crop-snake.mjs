// Crops snk's snake SVGs to the contribution grid.
// snk routes the snake through a margin around the grid to reach the next cell; cropping hides those detours.
// Usage: node scripts/crop-snake.mjs <file.svg>...
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

// snk draws each cell as a 12px square; it sets the size in CSS, not on the rect.
const CELL = 12;
const PAD = 2;

for (const path of process.argv.slice(2)) {
  const svg = readFileSync(path, 'utf8');
  const cells = [...svg.matchAll(/<rect class="c[^"]*" x="([\d.]+)" y="([\d.]+)"/g)];
  if (cells.length === 0) throw new Error(path + ': no grid cells found; snk output format changed');
  const width = Math.max(...cells.map(m => +m[1])) + CELL + PAD;
  const height = Math.max(...cells.map(m => +m[2])) + CELL + PAD;
  const root = /<svg viewBox="[^"]*" width="[^"]*" height="[^"]*"/;
  if (!root.test(svg)) throw new Error(path + ': svg root tag not found; snk output format changed');
  const cropped = svg.replace(root, '<svg viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '"');
  // snk runs in Docker as root, so its files are read-only to the runner; replace the file instead of writing into it.
  writeFileSync(path + '.tmp', cropped);
  renameSync(path + '.tmp', path);
  console.log(path + ': cropped to ' + width + 'x' + height);
}
