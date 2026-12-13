/* #1678 part 3: render/cap_panels.js, the six-panel cap crown, and its use in render/players.js fitCapGeometry.
 * Fails when
 *   - CAP_SEG in render/players.js is not a multiple of the panel count (a seam would fall between vertex columns and no crease shows);
 *   - a seam column is not a local minimum of the radius between its neighbours at mid-crown (no crease), or a panel centre is not the
 *     panel's widest point;
 *   - the puff is negative anywhere (the cap could clip the head), non-zero at the band (the brim joint moves) or at the button;
 *   - the peak puff on a 9.5 cm crown is outside 1..4 mm (invisible, or a pumpkin);
 *   - the six panels are not the same shape (rotating by 60 deg changes the puff), or the front seam is not straight ahead (under the logo).
 * Deterministic. Usage: node tests/cap_panels.check.mjs */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {capPanelPuff,capSegOk,PANEL} from '../render/cap_panels.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const src=readFileSync(path.join(ROOT,'render/players.js'),'utf8');
const SEG=+(/const CAP_SEG = (\d+);/.exec(src)||[])[1];
if(!capSegOk(SEG))bad.push(`CAP_SEG ${SEG} is not a multiple of ${PANEL.n} panels (>= ${PANEL.n*4})`);
const R=.095,RING=18,rows=[];   /* the shell's ring heights, as in fitCapGeometry */
for(let r=0;r<=RING;r++)rows.push(Math.sin(r/RING*Math.PI/2)*.985);
const col=j=>j/SEG*2*Math.PI,per=SEG/PANEL.n;
let peak=0;
for(const h of rows){
  for(let j=0;j<SEG;j++){const p=capPanelPuff(col(j),h);if(p<0)bad.push(`negative puff ${p} at seg ${j} h ${h.toFixed(3)}`);peak=Math.max(peak,p)
    const q=capPanelPuff(col(j)+2*Math.PI/PANEL.n,h);if(Math.abs(p-q)>1e-9)bad.push(`panels differ at seg ${j} h ${h.toFixed(3)}`)}
}
if(capPanelPuff(0,0)!==0||capPanelPuff(.5,0)!==0)bad.push('puff at the band is not zero (the brim joint would move)');
if(capPanelPuff(.5,1)!==0)bad.push('puff at the button is not zero');
if(capPanelPuff(0,.5)!==0)bad.push('the front seam is not straight ahead (th 0)');
const mm=peak*R*1000;if(mm<1||mm>4)bad.push(`peak puff ${mm.toFixed(2)} mm on a ${R*100} cm crown, want 1..4 mm`);
/* Crease: at mid-crown each seam column is narrower than both neighbours, each panel centre is the widest column of its panel */
const mid=rows[Math.round(RING/2)];
for(let s=0;s<PANEL.n;s++){
  const j=s*per,r=k=>capPanelPuff(col(((k%SEG)+SEG)%SEG),mid);
  if(!(r(j)<r(j-1)&&r(j)<r(j+1)))bad.push(`seam ${s} (seg ${j}) is not a crease at mid-crown`);
  const c=j+per/2;for(let k=j+1;k<j+per;k++)if(r(k)>r(c)+1e-12)bad.push(`panel ${s}: seg ${k} wider than the centre ${c}`);
}
if(!/CAPP\.capPanelPuff\(th, h\)/.test(src))bad.push('render/players.js fitCapGeometry does not use capPanelPuff on the shell');
if(bad.length){console.error('cap_panels FAIL\n'+bad.slice(0,20).join('\n'));process.exit(1)}
console.log(`cap_panels ok: ${PANEL.n} panels on ${SEG} segments, peak puff ${mm.toFixed(2)} mm`);
