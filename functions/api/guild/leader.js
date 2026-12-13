/* POST /api/guild/leader (#1055): 交棒領隊 ended with #1303 part 4 (one account = one role): always 409 role. See functions/lib/guild.js. */
import { leader, methodNotAllowed } from '../../lib/guild.js';
export const onRequestPost = leader;
export const onRequest = methodNotAllowed('POST');
