/* POST /api/player/claim: this agent takes an existing 系統 二軍 player instead of creating one (#627 part 2). See functions/lib/agents.js. */
import { claim, methodNotAllowed } from '../../lib/agents.js';
export const onRequestPost = claim;
export const onRequest = methodNotAllowed('POST');
