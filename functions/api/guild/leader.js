/* POST /api/guild/leader (#1055): the 領隊 hands 領隊 to another fan member. See functions/lib/guild.js. */
import { leader, methodNotAllowed } from '../../lib/guild.js';
export const onRequestPost = leader;
export const onRequest = methodNotAllowed('POST');
