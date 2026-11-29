/* POST /api/player/claim {id}: a fan takes over a 系統 二軍 filler instead of creating a player (#627 part 2). See functions/lib/agents.js. */
import { claim, methodNotAllowed } from '../../lib/agents.js';
export const onRequestPost = claim;
export const onRequest = methodNotAllowed('POST');
