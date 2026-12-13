/* POST /api/guild/pred (#1303 part 5): a playerless 領隊 locks a team 預測 of his guild's 友誼賽. See functions/lib/guild.js. */
import { pred, methodNotAllowed } from '../../lib/guild.js';
export const onRequestPost = pred;
export const onRequest = methodNotAllowed('POST');
