/**
 * Reads the newest version from CHANGELOG.md, the only source for releases.
 *
 * As a command it writes dist/release-notes.md and passes the tag to GitHub Actions.
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(import.meta.dirname, '..');

export interface Release {
  tag: string;
  previousTag: string | null;
  notes: string;
}

export function latestRelease(changelog: string): Release {
  const text = changelog.replace(/\r\n/g, '\n');
  const versions = [...text.matchAll(/^## \[(\d+\.\d+\.\d+)\] - \d{4}-\d{2}-\d{2}$/gm)];
  if (versions.length === 0) throw new Error('CHANGELOG.md: no version heading like "## [1.2.3] - 2026-01-31"');

  const [latest, previous] = versions;
  const start = latest.index + latest[0].length;
  const rest = text.slice(start);
  const end = rest.search(/^(## |\[[^\]]+\]: )/m);
  const notes = (end < 0 ? rest : rest.slice(0, end)).trim();
  if (!notes) throw new Error(`CHANGELOG.md: no notes for ${latest[1]}`);
  // Home Assistant puts the tag as a heading above the notes
  if (/^#{1,2} /m.test(notes)) throw new Error(`CHANGELOG.md: use ### or lower for headings in ${latest[1]}`);

  return { tag: `v${latest[1]}`, previousTag: previous ? `v${previous[1]}` : null, notes };
}

export function readLatestRelease(): Release {
  return latestRelease(readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { tag, notes } = readLatestRelease();
  mkdirSync(join(ROOT, 'dist'), { recursive: true });
  writeFileSync(join(ROOT, 'dist', 'release-notes.md'), `${notes}\n`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `tag=${tag}\n`);
  console.log(`${tag}\n\n${notes}`);
}
