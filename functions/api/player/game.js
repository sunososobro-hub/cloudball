/* POST /api/player/game (#1073): one started 練習賽 / 開打 credits his daily growth bonus. See functions/lib/agents.js and league/effort.js. */
import { game, methodNotAllowed } from '../../lib/agents.js';
export const onRequestPost = game;
export const onRequest = methodNotAllowed('POST');
