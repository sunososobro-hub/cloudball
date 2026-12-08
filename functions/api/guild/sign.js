/* POST /api/guild/sign: the 領隊 signs a 系統 filler (#1040) or a 自由市場 player (#1001 item 5). See functions/lib/guild.js. */
import { sign, methodNotAllowed } from '../../lib/guild.js';
export const onRequestPost = sign;
export const onRequest = methodNotAllowed('POST');
