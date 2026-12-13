/* #1678 part 2: the jersey torso (part 3: and each pant leg) of the shipped pack (assets/players.b64.txt after assets/tools/garment_pass.py) is a loose garment on every
 * build: it falls from the chest instead of following the waist, it blouses over the belt, its seam with the belt did not open, and left
 * and right still match. Reads the pack the way players.js does (base + build offsets). */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const raw=Buffer.from(readFileSync(path.join(ROOT,'assets/players.b64.txt'),'utf8').trim(),'base64'),hl=raw.readUInt32LE(4);
const H=JSON.parse(raw.toString('utf8',8,8+hl)),n=H.n;let o=8+hl;
const take=(T,len)=>{const a=new T(raw.buffer.slice(raw.byteOffset+o,raw.byteOffset+o+len*T.BYTES_PER_ELEMENT));o+=len*T.BYTES_PER_ELEMENT;return a};
const Pq=take(Uint16Array,n*3),Dl={};for(const k of H.kinds.slice(1))Dl[k]=take(Int16Array,n*3);
const JI=take(Uint8Array,n*4),WQ=take(Uint8Array,n*4),IX=take(Uint16Array,H.ni);
if(!H.garment||H.garment.v!==2)bad.push('pack header has no `garment` v2: players.b64.txt was rebuilt without assets/tools/garment_pass.py (run it, then kit_ao.py)');
/* Torso piece as the tool cuts it: jersey vertices whose strongest old-16 bone group is spine or pelvis */
const grp=(H.groups.find(g=>g[2]==='jersey')||[0,0]),jer=new Uint8Array(n),other=new Uint8Array(n);
for(const [st,c,nm] of H.groups)for(let k=st;k<st+c;k++)(nm==='jersey'?jer:other)[IX[k]]=1;
const pantsV=new Uint8Array(n),sockV=new Uint8Array(n);for(const [st,c,nm] of H.groups)if(nm==='pants'||nm==='sock')for(let k=st;k<st+c;k++)(nm==='pants'?pantsV:sockV)[IX[k]]=1;
const want=new Set(['spine','pelvis'].map(b=>H.bones.indexOf(b))),tors=[];
for(let i=0;i<n;i++){if(!jer[i])continue;const w=new Float64Array(16);for(let k=0;k<4;k++)w[H.group[JI[i*4+k]]]+=WQ[i*4+k];let m=0;for(let k=1;k<16;k++)if(w[k]>w[m])m=k;if(want.has(m))tors.push(i)}
if(!grp[1]||tors.length<800)bad.push(`torso piece has ${tors.length} vertices (expected about 1300)`);
const J=H.joints,ax=[0,J.spine[2]],yTop=(J.shL[1]+J.shR[1])/2-.1,stats=[];
for(const kind of H.kinds){
  const P=i=>[0,1,2].map(k=>H.lo[k]+Pq[i*3+k]*H.ps[k]+(Dl[kind]?Dl[kind][i*3+k]*H.ds:0)),T=tors.map(P),tag=`${kind}:`;
  const band=(y0,y1,f)=>T.filter(p=>p[1]>=y0&&p[1]<y1&&(!f||f(p)));
  const half=b=>Math.max(...b.map(p=>Math.abs(p[0]))),side=(b,s)=>Math.max(...b.filter(p=>s*p[0]>0).map(p=>s*p[0]));
  /* 1. Fall: the half width 6-10 cm above the belt stays within 22 mm of the widest half width under the arms (the body tapers 4 cm or more) */
  const yS=Math.max(...tors.filter(i=>other[i]).map(P).filter(p=>p[1]<yTop-.12&&Math.abs(p[2]-ax[1])<.05).map(p=>p[1]));   /* seam height at the sides */
  const waist=band(yS+.06,yS+.10),chest=band(yTop-.08,yTop),hw=half(waist),hc=half(chest);
  if(!(hc-hw<.022))bad.push(`${tag} jersey half width ${hw.toFixed(3)} m above the belt vs ${hc.toFixed(3)} m under the arms: it follows the waist (taper ${(1000*(hc-hw)).toFixed(0)} mm, limit 22)`);
  if(!(hw-hc<.02))bad.push(`${tag} jersey is ${(1000*(hw-hc)).toFixed(0)} mm wider above the belt than under the arms: a bell, not a jersey`);
  /* 2. Blouse: in front and behind, the cloth 2-7 cm above the belt-line seam (torso vertices the belt also uses; the seam dips in front on
        the power / heavy builds) stands at least 12 mm outside the seam it is tucked into */
  const ring=tors.filter(i=>other[i]).map(P).filter(p=>p[1]<yTop-.12),mid=p=>Math.abs(p[0])<.08,avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const rf=ring.filter(p=>mid(p)&&p[2]>ax[1]),rb=ring.filter(p=>mid(p)&&p[2]<ax[1]);
  if(rf.length<3||rb.length<3){bad.push(`${tag} belt-line seam not found (${ring.length} seam vertices)`);continue}
  const yf=avg(rf.map(p=>p[1])),yb=avg(rb.map(p=>p[1]));
  const fr=Math.max(...T.filter(p=>mid(p)&&p[2]>ax[1]&&p[1]>yf+.02&&p[1]<yf+.07).map(p=>p[2]))-Math.max(...rf.map(p=>p[2]));
  const bk=Math.min(...rb.map(p=>p[2]))-Math.min(...T.filter(p=>mid(p)&&p[2]<ax[1]&&p[1]>yb+.02&&p[1]<yb+.07).map(p=>p[2]));
  if(!(fr>.012))bad.push(`${tag} front blouse over the belt ${(1000*fr).toFixed(1)} mm (needs > 12)`);
  if(!(bk>.012))bad.push(`${tag} back blouse over the belt ${(1000*bk).toFixed(1)} mm (needs > 12)`);
  if(fr>.07||bk>.07)bad.push(`${tag} blouse ${(1000*Math.max(fr,bk)).toFixed(0)} mm: a shelf, not a tuck`);
  /* 3. Left and right match within the sim's own unevenness */
  const lr=Math.abs(side(waist,1)-side(waist,-1));if(!(lr<.012))bad.push(`${tag} left / right half widths above the belt differ by ${(1000*lr).toFixed(1)} mm`);
  /* 4. The seam is still a level line on each side (a seam vertex the sim had moved sags or rides up) */
  const sp=a=>Math.max(...a.map(p=>p[1]))-Math.min(...a.map(p=>p[1]));if(sp(rf)>.02||sp(rb)>.02)bad.push(`${tag} belt-line seam is ragged (${(1000*sp(rf)).toFixed(0)} / ${(1000*sp(rb)).toFixed(0)} mm of height in front / behind)`);
  /* 5. Part 3, pant legs: 2-7 cm above the hem (the pants vertices the sock also uses), the leg stands out from the hem ring by more than
        13 mm on average around the leg's own hem centre (the pouch over the sock; build_players alone gave ~7 mm), less than 40 mm
        (a balloon), left and right within 4 mm, and the hem ring keeps its height spread (pinned: the tool never moves a seam) */
  const pouch=[],hem=[];
  for(const sg of [-1,1]){
    const leg=[],ring=[];for(let i=0;i<n;i++)if(pantsV[i]&&Math.sign(P(i)[0])===sg)(sockV[i]?ring:leg).push(P(i));
    const yMin=avg(ring.map(p=>p[1])),bandV=leg.filter(p=>p[1]>yMin+.02&&p[1]<yMin+.07);
    if(ring.length<10||bandV.length<8){bad.push(`${tag} pant leg ${sg}: hem ring ${ring.length} / band ${bandV.length} vertices`);continue}
    const cx=avg(ring.map(p=>p[0])),cz=avg(ring.map(p=>p[2])),rad=a=>avg(a.map(p=>Math.hypot(p[0]-cx,p[2]-cz)));
    pouch.push(rad(bandV)-rad(ring));hem.push(sp(ring));
  }
  if(pouch.length===2){
    for(const v of pouch){if(!(v>.013))bad.push(`${tag} pant pouch over the hem ${(1000*v).toFixed(1)} mm (needs > 13)`);if(v>.04)bad.push(`${tag} pant pouch ${(1000*v).toFixed(0)} mm: a balloon`)}
    if(Math.abs(pouch[0]-pouch[1])>.004)bad.push(`${tag} left / right pant pouch differ by ${(1000*Math.abs(pouch[0]-pouch[1])).toFixed(1)} mm`);
  }
  stats.push(`${kind} taper ${(1000*(hc-hw)).toFixed(0)} mm, blouse ${(1000*fr).toFixed(0)}/${(1000*bk).toFixed(0)} mm, pant pouch ${pouch.map(v=>(1000*v).toFixed(0)).join('/')} mm, hem spread ${hem.map(v=>(1000*v).toFixed(0)).join('/')} mm`);
}
if(bad.length){console.error('FAIL garment:\n- '+bad.join('\n- '));process.exit(1)}
console.log('ok garment: '+stats.join('; '));
