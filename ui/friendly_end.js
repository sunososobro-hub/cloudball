/* 友誼賽 result card on play.html at 終 (#1634 part 4). Display only (rules 10, 24): the numbers are league/friendly_result.js friendlyResultAt(link)
 * (the same card the guild page draws on return, ui/friendly_log.js), so watching to the end and leaving early read the same.
 *
 *   findEntry(storage, link)       the entry ui/friendly_log.js kept for this link at 開始 (any guild's list), or null
 *   endCardOf(entry, link, result, o)   the card's texts (friendly_log cardOf) for the kept entry; with no entry (another browser) only what the
 *                                  game itself says: no growth, no turns line, no counted-game claim. o = { today, left }
 *   endCardNode(doc, card, back)   div.fr-card as the guild page's, its link goes to the guild page (「回球團」) */
import { LOG_KEY, readLog, cardOf, resultCard } from './friendly_log.js';

export function findEntry(storage, link) {
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (typeof k === 'string' && k.startsWith(LOG_KEY)) { const e = readLog(storage.getItem(k)).find(x => x.link === link); if (e) return e; }
    }
  } catch (e) { /* storage blocked: the card shows the game only */ }
  return null;
}

export function endCardOf(entry, link, result, o = {}) {
  if (entry) return { ...cardOf(entry, result, o), title: '這場友誼賽' + (entry.opp ? `　對 ${entry.opp}` : '') };
  const c = cardOf({ link, opp: '', label: '', day: '', n: 0, of: 0, lead: false }, result, o);
  return { ...c, title: '這場友誼賽', pick: result.pick ? c.pick : '', gain: '', turns: '' };
}

export function endCardNode(doc, card, back = 'guild.html') {
  const box = resultCard(doc, card, back), walk = n => [n, ...(n.children ? [...n.children].flatMap(walk) : (n.kids || []).flatMap(walk))];
  for (const n of walk(box)) if (n.className === 'fr-replay') n.textContent = '回球團';
  return box;
}
