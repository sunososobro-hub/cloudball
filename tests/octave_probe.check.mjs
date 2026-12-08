/* #1465 B ground octaves: render/tools/octave_probe.mjs footprint math and survival table. Runs the module. */
import {footprint,table} from '../render/tools/octave_probe.mjs';
const bad=[],cam=['t',[0,10,0],[0,0,-10],60];/* looks down 45 deg */
const fp=footprint(cam,[[0,0,-10]],1000),want=Math.hypot(10,10)*2*Math.tan(Math.PI/6)/1000;
if(Math.abs(fp-want)>1e-9)bad.push(`footprint ${fp} want ${want}`);
if(footprint(cam,[[0,0,10]],1000)!==Infinity)bad.push('point behind the camera counted');
if(footprint(cam,[[200,0,-10]],1000)!==Infinity)bad.push('point outside the frustum counted');
const t=table(1080),by=n=>t.find(r=>r.name.startsWith(n));
if(t.some(r=>r.live<1||r.live>r.oct))bad.push('live out of range');
if(by('game.js ground big').live!==3)bad.push('ground big should keep its 3 octaves at 1080');
if(by('field.js chalk grain').live!==1)bad.push('chalk grain octave 2 is under 2 px at 1080 (tight shot): '+JSON.stringify(by('field.js chalk grain')));
if(table(1440).some(r=>r.live<r.oct))bad.push('at 1440 every octave should survive in some shot');
if(bad.length){console.error('octave_probe:\n '+bad.join('\n '));process.exit(1)}
console.log('octave_probe: ok');
