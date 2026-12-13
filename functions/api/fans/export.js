/* GET /api/fans/export (#627 part 9): claimed players with a team seat, keyset paged, for the nightly site export. See functions/lib/agents.js. */
import { fansExport, methodNotAllowed } from '../../lib/agents.js';
export const onRequestGet = fansExport;
export const onRequest = methodNotAllowed('GET');
