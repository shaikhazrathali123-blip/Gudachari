// Builds people with Blender: node blender/people/build.mjs rhea [--preview]
// Needs Blender 4.4 and the MPFB add-on with its CC0 asset packs, kept apart from the normal Blender settings.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pack } from './pack.mjs';

const art = process.env.NINTH_TIDE_ART ?? join(homedir(), '.cache', 'ninth-tide-art');
const blender = process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 4.4/blender.exe';
const [name, ...rest] = process.argv.slice(2);
if (!name) throw new Error('Say who to build, for example: rhea');
const out = join(art, 'out');
mkdirSync(out, { recursive: true });
const run = spawnSync(blender, ['--background', '--python-exit-code', '3', '--python', 'blender/people/make_person.py', '--', name, out, ...rest], {
  env: { ...process.env, BLENDER_USER_RESOURCES: join(art, 'blender-user') },
  encoding: 'utf8',
});
const lines = `${run.stdout}\n${run.stderr}`.split(/\r?\n/);
console.log(lines.filter((l) => /^(TRIANGLES|GLB|LID|FOLDS|LIGHT|Traceback|  File|\w*Error|Missing|Unknown)/.test(l)).join('\n'));
if (run.status === 0) console.log('PACKED', Math.round(pack(join(out, `${name}.glb`)) / 1024), 'KB');
process.exit(run.status ?? 1);
