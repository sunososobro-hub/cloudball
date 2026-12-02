/* #1226 part 2: newest-players list prefers the static file; falls back to the API; never throws */
import { newestRows, NEWEST_FILE } from '../ui/site/newest.js';
let bad = 0; const eq = (n, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', n, JSON.stringify(a), JSON.stringify(b)); } };
const calls = []; const api = async u => { calls.push(u); return { ok: true, players: [{ id: 'api' }] }; };
eq('static wins', await newestRows(async u => (calls.push(u), { ok: true, players: [{ id: 's' }] }), api), [{ id: 's' }]);
eq('static only, no api call', calls, [NEWEST_FILE]);
calls.length = 0;
eq('static null -> api', await newestRows(async () => null, api), [{ id: 'api' }]);
eq('malformed static -> api', await newestRows(async () => ({ players: 'x' }), api), [{ id: 'api' }]);
eq('static throws -> api', await newestRows(async () => { throw new Error('x'); }, api), [{ id: 'api' }]);
eq('both fail -> empty', await newestRows(async () => null, async () => ({ ok: false })), []);
eq('api throws -> empty', await newestRows(async () => null, async () => { throw new Error('x'); }), []);
if (bad) process.exit(1); console.log('newest_static ok');
