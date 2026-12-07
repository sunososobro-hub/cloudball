/* #1449 part 1 (F1): the one primary action of a new player, 「打友誼賽」. It leads to the 友誼賽 + 預測 block, which guild.html draws first
 * (container id FRIENDLY_ANCHOR). Shared by agent.html (right after 建立球員) and the 我的 tab (top of the player card). */
export const FRIENDLY_CTA = '打友誼賽', FRIENDLY_ANCHOR = 'friendly', FRIENDLY_HREF = `guild.html#${FRIENDLY_ANCHOR}`;
export const ctaHtml = () => `<p class="agent-entry play-cta"><a href="${FRIENDLY_HREF}">▶ ${FRIENDLY_CTA}</a></p>`;
