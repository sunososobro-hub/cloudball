/* #1465 D4: render/probe.js. glCounter on a fake WebGL2 prototype counts draws, UBO uploads (UNIFORM_BUFFER only) and framebuffer
   binds per frame, sums the time inside the calls from the injected clock, keeps `this` and return values, and restore() puts the
   originals back. probeRun leaves out the first SKIP_MS, returns the medians after RUN_MS; probeTable / probeField print them. */
import {glCounter,probeRun,probeTable,probeField,PROBE} from '../render/probe.js';
const bad=[],ok=(c,m)=>{if(!c)bad.push(m)};
let clock=0;const now=()=>clock;
const calls=[];
const proto={
  drawElements(){calls.push('dE');clock+=2;return 'x'},
  drawArraysInstanced(){clock+=1},
  bufferData(target){clock+=.5;return this.tag},
  bufferSubData(){},
  bindFramebuffer(){},
  useProgram(){},
};
const orig={...proto};
const g=glCounter(proto,now);
ok(g.wrapped===6,`wraps only the methods that exist (${g.wrapped})`);
const ctx=Object.create(proto);ctx.tag='me';
ok(ctx.drawElements()==='x','return value kept');
ctx.drawArraysInstanced();
ok(ctx.bufferData(PROBE.UNIFORM_BUFFER)==='me','this kept');
ctx.bufferData(0x8892);ctx.bufferSubData(PROBE.UNIFORM_BUFFER);ctx.bindFramebuffer();ctx.bindFramebuffer();ctx.useProgram();
let f=g.frame();
ok(f.draws===2,`draws ${f.draws}`);ok(f.ubo===2,`ubo counts UNIFORM_BUFFER only (${f.ubo})`);ok(f.fb===2,`fb ${f.fb}`);ok(f.calls===8,`calls ${f.calls}`);
ok(Math.abs(f.gl-4)<1e-9,`gl ms ${f.gl}`);
f=g.frame();ok(f.draws===0&&f.gl===0,'frame() starts a new frame');
g.restore();for(const k in orig)ok(proto[k]===orig[k],`restore ${k}`);
ctx.drawElements();ok(g.frame().draws===0,'nothing counted after restore');

const run=probeRun({skipMs:100,runMs:1000});let s=null,n=0;
while(!s&&n<1000){const i=n++;s=run.push({dt:20,cb:i%2?10:12,gl:3,draws:100+(i%3),ubo:50,fb:4})}
ok(s&&s.frames===50,`frames after skip ${s&&s.frames}`);ok(s.fps===50,`fps ${s.fps}`);ok(s.cb===11,`cb median ${s.cb}`);ok(s.draws===101,`draws median ${s.draws}`);
ok(run.push({dt:999})===s,'done stays done');
const t=probeTable(s,{canvas:'486x287',tier:0,backend:'WebGL 2',gpu:'AMD Radeon 760M'});
for(const w of ['fps','50','draw calls / frame','101','486x287','WebGL 2','760M'])ok(t.includes(w),`table has ${w}`);
ok(probeField(s)==='probe=fps50,cb11,gl3,dr101,ubo50,fb4',`field ${probeField(s)}`);
const gpu=probeRun({skipMs:0,runMs:40});let s2=null;for(let i=0;i<5&&!s2;i++)s2=gpu.push({dt:20,cb:8,gl:NaN,draws:NaN,ubo:NaN,fb:NaN});
ok(s2&&probeField(s2)==='probe=fps50,cb8,gl-,dr-,ubo-,fb-',`WebGPU field ${s2&&probeField(s2)}`);
if(bad.length){console.error('probe.check FAIL\n'+bad.join('\n'));process.exit(1)}
console.log('probe.check ok');
