/* POST /api/guild/rest (#978 part 2): the 領隊 sets or clears 休賽. See functions/lib/guild.js. */
import { rest, methodNotAllowed } from '../../lib/guild.js';
export const onRequestPost = rest;
export const onRequest = methodNotAllowed('POST');
