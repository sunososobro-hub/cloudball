/* POST /api/guild/autofill (#1040): the 領隊 fills every open seat with 系統 fillers. See functions/lib/guild.js. */
import { autofill, methodNotAllowed } from '../../lib/guild.js';
export const onRequestPost = autofill;
export const onRequest = methodNotAllowed('POST');
