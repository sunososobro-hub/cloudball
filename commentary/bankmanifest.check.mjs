/* #604: the bank manifest (audio/bank/manifest.json) matches the clip files: every entry has its <id>.mp3 and a real `dur`, every
 * mp3 is listed, and a game drafted from the bank is voiced (#605: a line plays only when ALL its clips are listed). Plain Node. */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TEAMS } from '../engine/index.js';
import { parseRecording } from '../league/recording.js';
import { draftFromBank } from './player.js';
import { bankVoice } from './bankplay.js';
const here = path.dirname(fileURLToPath(import.meta.url)), dir = path.join(here, 'audio/bank'), bad = [];
const man = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8')), files = new Set(readdirSync(dir).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4)));
for (const id of Object.keys(man)) { if (!files.has(id)) bad.push(`${id}: in the manifest, no mp3`); if (!(man[id].dur > 0)) bad.push(`${id}: no dur`); }
for (const id of files) if (!man[id]) bad.push(`${id}: mp3 not in the manifest`);
const bank = JSON.parse(readFileSync(path.join(here, 'lines.json'), 'utf8')), op = parseRecording(readFileSync(path.join(here, '../league/preseason/opening.json'), 'utf8')), g = op.game;
const lines = bankVoice(draftFromBank(g.stream, bank, { seed: op.seed, teams: g.teams.map(i => TEAMS[i]), describe: x => g.ev[x.f].desc }), man);
const voiced = lines.filter(l => l.bank).length, FLOOR = 0.1;
if (voiced < lines.length * FLOOR) bad.push(`only ${voiced} of ${lines.length} drafted lines are voiced by the bank (floor ${FLOOR * 100}%)`);
console.log(`bank manifest: ${Object.keys(man).length} clips, ${voiced} of ${lines.length} drafted lines voiced`);
if (bad.length) { console.error('FAILED:\n  ' + bad.slice(0, 20).join('\n  ')); process.exit(1); }
