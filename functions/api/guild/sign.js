/* POST /api/guild/sign (#1040): the 領隊 signs a 系統 filler. See functions/lib/guild.js. */
import { sign, methodNotAllowed } from '../../lib/guild.js';
export const onRequestPost = sign;
export const onRequest = methodNotAllowed('POST');
