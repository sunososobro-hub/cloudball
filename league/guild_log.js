/* #1377 B4: the member log of a guild page (server rows { at, kind, name } from functions/lib/guild.js, newest first). Pure; display only. */
const UTC8_MS = 8 * 3600000;
export const LOG_TEXT = { join: '加入', leave: '離團', sign: '簽下', remove: '被移除', gone: '離開（被球迷領走）' };
const pad = n => String(n).padStart(2, '0');
export const logDate = at => { const d = new Date(Number(at) + UTC8_MS); return `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`; };
export const logLine = e => `${logDate(e.at)}　${e.name || (e.kind === 'gone' ? '系統球員' : '領隊')}　${LOG_TEXT[e.kind] || ''}`.trimEnd();
export const logLines = log => (Array.isArray(log) ? log : []).filter(e => e && LOG_TEXT[e.kind] && Number.isFinite(Number(e.at))).map(logLine);
