/* render/park_looks/dump_layout.mjs: writes the static park numbers (layout.js) as JSON for bake.py. Usage: node render/park_looks/dump_layout.mjs [out.json] (stdout when no file) */
import { writeFileSync } from 'node:fs';
import { parkLayout } from './layout.js';
const json = JSON.stringify(parkLayout());
if (process.argv[2]) writeFileSync(process.argv[2], json); else console.log(json);
