/* #1449 part 5 (F5): a member's team page = the team name as heading, the 友誼賽 block first, the rest folded in one closed <details>;
 * the 領隊 keeps the full page. Runs ui/guild_member.js on a small fake DOM. */
import { isMemberView, memberTitle, foldMember, MEMBER_MORE } from '../ui/guild_member.js';
let bad = 0; const fail = m => { console.log('FAIL', m); bad++; };
class Node { constructor(tag) { this.tagName = tag; this.childNodes = []; this.parentNode = null; this.textContent = ''; this.className = ''; }
  appendChild(c) { if (c.parentNode) c.parentNode.childNodes.splice(c.parentNode.childNodes.indexOf(c), 1); c.parentNode = this; this.childNodes.push(c); return c; }
  append(...cs) { for (const c of cs) this.appendChild(c); } }
const doc = { createElement: t => new Node(t) };
const member = { name: '台東宿醉山羌', members: [{ leader: true, npc: true }, { me: true, player: { name: 'A' } }] };
const leader = { name: '我的團', members: [{ leader: true, me: true }, { player: { name: 'B' } }] };
if (!isMemberView(member)) fail('a member of an NPC-led team must get the member view');
if (isMemberView(leader)) fail('the 領隊 must keep the full page');
if (isMemberView(null) || isMemberView({})) fail('no guild = no member view');
if (memberTitle(member) !== '台東宿醉山羌・雲端職棒') fail('title must be the team name');
const s = new Node('section'), fr = new Node('div'), rest = ['p', 'dl', 'h3', 'ul', 'button'].map(t => new Node(t));
s.append(fr, ...rest);
const d = foldMember(doc, s, fr);
if (!d || s.childNodes.length !== 2 || s.childNodes[0] !== fr || s.childNodes[1] !== d) fail('page must be: 友誼賽 block, then one fold');
if (d && (d.tagName !== 'details' || d.className !== 'member-more' || d.open)) fail('fold must be a closed details.member-more');
if (d && (d.childNodes[0].tagName !== 'summary' || d.childNodes[0].textContent !== MEMBER_MORE)) fail('fold needs its summary line');
if (d && rest.some((n, i) => d.childNodes[i + 1] !== n)) fail('fold must keep every later block, in order');
const s2 = new Node('section'), f2 = new Node('div'); s2.append(f2);
if (foldMember(doc, s2, f2) !== null || s2.childNodes.length !== 1) fail('nothing after the 友誼賽 block = no empty fold');
console.log(bad ? 'guild_member: FAIL' : 'guild_member: ok'); process.exit(bad ? 1 : 0);
