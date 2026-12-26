import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { prisma } from './db.js';

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data');

/** Loads the puzzle collection (from the free Lichess puzzle database, CC0) into the database once. */
export async function ensureSeeded() {
  const count = await prisma.puzzle.count();
  if (count > 0) return;
  const puzzles = JSON.parse(fs.readFileSync(path.join(dataDir, 'puzzles.json'), 'utf8'));
  console.log(`[QUESS] importing ${puzzles.length} puzzles...`);
  for (let i = 0; i < puzzles.length; i += 500) {
    await prisma.puzzle.createMany({ data: puzzles.slice(i, i + 500), skipDuplicates: true });
  }
  console.log('[QUESS] puzzles ready');
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  ensureSeeded()
    .then(() => prisma.$disconnect())
    .catch((e) => { console.error(e); process.exit(1); });
}
