// Token Radar: build the ranked board from the sealed DefiLlama snapshot.
//
// The snapshot comes from --input when one is given; without it, from the
// harness's input directory ($MAKEFUN_INPUT_DIR/snapshot.json); and when that
// is unset too, from ./snapshot.json beside the working directory. Every
// rankable pre-token protocol is scored with the radar-2 model in
// lib/model.ts, and the board, the dashboard dataset and the dossier are
// written into the output directory named by MAKEFUN_OUTPUT_DIR
// (default "out").
//
//   node main.ts --input <snapshot.json>
//   node main.ts                                  (harness input directory)
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
//
// Requires Node.js 22.18 or later. Standard library only.

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MODEL, boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

/** The directory this file lives in: the entry's root, whatever the cwd is. */
const ROOT = dirname(fileURLToPath(import.meta.url));

/** Where the snapshot comes from: --input wins, then the harness's input dir, then ./snapshot.json. */
function snapshotPath(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--input' && i + 1 < argv.length) return argv[i + 1]!;
    if (arg.startsWith('--input=')) return arg.slice('--input='.length);
  }
  const inputDir = process.env.MAKEFUN_INPUT_DIR;
  if (inputDir !== undefined && inputDir !== '') return join(inputDir, 'snapshot.json');
  return './snapshot.json';
}

/** Where the outputs go: $MAKEFUN_OUTPUT_DIR, else "out". */
function outputDir(): string {
  const dir = process.env.MAKEFUN_OUTPUT_DIR;
  return dir !== undefined && dir !== '' ? dir : 'out';
}

/** Copy a directory fresh: drop a stale destination first, then copy. */
function copyFresh(src: string, dest: string): void {
  rmSync(dest, { recursive: true, force: true });
  cpSync(src, dest, { recursive: true });
}

function main(): void {
  const input = snapshotPath(process.argv.slice(2));
  if (!existsSync(input)) {
    throw new Error(`snapshot not found: ${input}`);
  }
  const snapshot = parseSnapshot(readFileSync(input, 'utf8'));
  const { board, radar } = buildRadar(snapshot, MODEL);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) {
    throw new Error(`board refused: ${issue}`);
  }

  const out = resolve(outputDir());
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`, 'utf8');
  writeFileSync(join(out, 'data.js'), dataScript(radar), 'utf8');
  copyFresh(join(ROOT, 'dashboard'), join(out, 'dashboard'));
  copyFresh(join(ROOT, 'screenshots'), join(out, 'screenshots'));
  rmSync(join(out, 'dossier.json'), { force: true });
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: 65536 }));
  console.log(`token-radar: ${board.length} rows, ${radar.live_size} live, wrote ${out}`);
}

try {
  main();
} catch (error) {
  console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
