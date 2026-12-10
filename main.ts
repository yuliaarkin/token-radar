// Token Radar: build the ranked board from the sealed DefiLlama snapshot.
//
// Reads the snapshot given with --input, scores every rankable pre-token
// protocol with the radar-2 model in lib/model.ts, and writes the board,
// the dashboard dataset and the dossier into the output directory named
// by MAKEFUN_OUTPUT_DIR (default "out").
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input snapshot.json
//
// Output layout:
//   board.json      {"rows": [...]} — the ranked board, strongest first
//   data.js         window.RADAR = {...}; — the dashboard's whole dataset
//   dashboard/      a copy of the static dashboard (index.html, app.css, app.js)
//   screenshots/    a copy of the board's screenshots (the dossier's cover)
//   dossier.json    buildDossier's canonical dossier of dashboard/ + screenshots/

import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODEL, boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const TEXT_MAX_BYTES = 65536;

function usage(): string {
  return 'usage: node main.ts --input <snapshot.json>';
}

function inputPath(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg === '--input') {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) throw new Error(`${usage()}: --input needs a path`);
      return next;
    }
    if (arg.startsWith('--input=')) {
      const value = arg.slice('--input='.length);
      if (value === '') throw new Error(`${usage()}: --input needs a path`);
      return value;
    }
  }
  throw new Error(`${usage()}: --input is required`);
}

function copyDirFiles(from: string, to: string): string[] {
  mkdirSync(to, { recursive: true });
  const names = readdirSync(from, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
  for (const name of names) copyFileSync(join(from, name), join(to, name));
  return names;
}

function main(): void {
  const snapshotFile = inputPath(process.argv.slice(2));
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || 'out';
  const root = dirname(fileURLToPath(import.meta.url));

  const snapshot = parseSnapshot(readFileSync(snapshotFile, 'utf8'));
  const { board, radar } = buildRadar(snapshot, MODEL);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) throw new Error(`board rejected: ${issue}`);

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`, 'utf8');
  writeFileSync(join(outDir, 'data.js'), dataScript(radar), 'utf8');
  copyDirFiles(join(root, 'dashboard'), join(outDir, 'dashboard'));
  copyDirFiles(join(root, 'screenshots'), join(outDir, 'screenshots'));
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, { text_max_bytes: TEXT_MAX_BYTES }));

  console.log(
    `token-radar: ${board.length} rows (${radar.watchlist_size} watchlist, ${radar.early_size} early), ` +
      `${radar.live_size} live, dossier written to ${join(outDir, 'dossier.json')}`,
  );
}

try {
  main();
} catch (err) {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
