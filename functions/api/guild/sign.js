/* POST /api/guild/sign (#1001 item 5). See functions/lib/guild.js. */
import { sign, methodNotAllowed } from '../../lib/guild.js';
export const onRequestPost = sign;
export const onRequest = methodNotAllowed('POST');
