/* #1465 B item 3: render/pxcap.js caps the drawing buffer at about 1440p worth of pixels. Runs the function. */
import {capRatio,PX_CAP} from '../render/pxcap.js';
const bad=[],near=(a,b)=>Math.abs(a-b)<1e-9;
const px=(r,w,h)=>Math.round(w*r)*Math.round(h*r);
// 1080p laptop at DPR 1.25, tier 0 (want 1.25): 2400 x 1350 = 3.24 M < cap, untouched
if(!near(capRatio(1.25,1920,1080),1.25))bad.push('1080p @1.25 should stay 1.25');
// 4K screen at DPR 2 (1920 x 1080 CSS), tier 0 want 2: 3840 x 2160 = 8.3 M -> capped to the cap
{const r=capRatio(2,1920,1080);if(!(r<2))bad.push('4K @2 not capped');if(px(r,1920,1080)>PX_CAP*1.01)bad.push(`4K @2 still ${px(r,1920,1080)} px`);if(px(r,1920,1080)<PX_CAP*.99)bad.push('4K @2 capped below the cap')}
// HiDPI MacBook 1512 x 982 CSS at DPR 2: 5.9 M -> capped
if(!(capRatio(2,1512,982)<2))bad.push('MacBook @2 not capped');
// owner desktop (#1465 12-08 table): 1740 x 1030 CSS, DPR 1.25 -> 2.8 M, under the cap
if(!near(capRatio(1.25,1740,1030),1.25))bad.push('owner desktop should stay 1.25');
// phone 390 x 844 at DPR 3 wanting 2: 1.3 M, untouched
if(!near(capRatio(2,390,844),2))bad.push('phone untouched');
// never raises, monotone in window size
for(const [w,h] of [[800,600],[1920,1080],[2560,1440],[3840,2160],[5120,2880]])for(const want of [1,1.25,2]){const r=capRatio(want,w,h);if(r>want+1e-12)bad.push(`raised ${want} at ${w}x${h}`);if(capRatio(want,w*1.5,h*1.5)>r+1e-12)bad.push(`bigger window got a higher ratio at ${w}x${h}`)}
// bad sizes leave the ratio as asked
for(const [w,h] of [[0,0],[NaN,500],[500,-1]])if(capRatio(1.5,w,h)!==1.5)bad.push(`bad size ${w}x${h} changed the ratio`);
if(bad.length){console.error('pxcap.check FAIL\n'+bad.join('\n'));process.exit(1)}
console.log('pxcap.check ok');
