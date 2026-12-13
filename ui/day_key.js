/* 'YYYY-MM-DD' of the visitor's local day (the guild page picks today's practice opponent with it). */
const pad = n => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
