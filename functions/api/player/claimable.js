/* GET /api/player/claimable: the 系統 二軍 fillers a fan may claim (#627 part 3a). See functions/lib/agents.js. */
import { claimable, methodNotAllowed } from '../../lib/agents.js';
export const onRequestGet = claimable;
export const onRequest = methodNotAllowed('GET');
