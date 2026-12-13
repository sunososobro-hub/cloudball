/* #1449 part 5 (F5): a member (anyone on the team page who is not its 領隊) does not get the founder's page. The page heading is the
 * team name, the 友誼賽 block stays first, and everything after it (roles, 戰力, 球團賽, roster, 打序, 邀請, 離團) folds into one closed
 * <details> below. The 領隊 page is unchanged. DOM work only through the `doc` passed in, so a check can run it on a fake DOM. */
export const MEMBER_MORE = '球團資料・打序・邀請・離團';
export const isMemberView = g => !!g && Array.isArray(g.members) && !g.members.some(m => m.leader && m.me);
export const memberTitle = g => `${g.name}・雲端職棒`;
/* moves every child of `s` after `keep` into one closed <details class="member-more">; returns it (null when nothing follows `keep`) */
export function foldMember(doc, s, keep) {
  const kids = Array.from(s.childNodes), at = kids.indexOf(keep), rest = at < 0 ? [] : kids.slice(at + 1);
  if (!rest.length) return null;
  const d = doc.createElement('details'), sum = doc.createElement('summary');
  d.className = 'member-more'; sum.textContent = MEMBER_MORE;
  d.append(sum, ...rest); s.appendChild(d);
  return d;
}
