/* #1678 parts 2 + 3 + 4 (sleeves, the same fall and a pouch over the cuff): the pant legs (part 3) follow the same rule as the jersey torso: a straight fall with a pouch over the hem. The jersey torso of the shipped pack (assets/players.b64.txt after assets/tools/garment_pass.py) is a loose garment on every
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
if(!H.garment||H.garment.v<4)bad.push('pack header has no `garment` v4: players.b64.txt was rebuilt without assets/tools/garment_pass.py (run it, then kit_ao.py)');
/* Torso piece as the tool cuts it: jersey vertices whose strongest old-16 bone group is spine or pelvis */
const grp=(H.groups.find(g=>g[2]==='jersey')||[0,0]),jer=new Uint8Array(n),other=new Uint8Array(n);
for(const [st,c,nm] of H.groups)for(let k=st;k<st+c;k++)(nm==='jersey'?jer:other)[IX[k]]=1;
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
  stats.push(`${kind} taper ${(1000*(hc-hw)).toFixed(0)} mm, blouse ${(1000*fr).toFixed(0)}/${(1000*bk).toFixed(0)} mm`);
}
/* Part 3: each pant leg (pants vertices whose strongest old bone group is the thigh or the knee), radius around its thigh -> knee -> ankle line */
const pan=new Uint8Array(n);for(const [st,c,nm] of H.groups)if(nm==='pants')for(let k=st;k<st+c;k++)pan[IX[k]]=1;
const bi=b=>H.bones.indexOf(b),lerpAx=(s,y)=>{const th=J['th'+s],kn=J['kn'+s],ft=J['ft'+s],[a,b,t]=y>kn[1]?[kn,th,(y-kn[1])/(th[1]-kn[1])]:[ft,kn,(y-ft[1])/(kn[1]-ft[1])];return [a[0]+(b[0]-a[0])*t,a[2]+(b[2]-a[2])*t]};
const legR={};
for(const kind of H.kinds)for(const s of ['L','R']){
  const P=i=>[0,1,2].map(k=>H.lo[k]+Pq[i*3+k]*H.ps[k]+(Dl[kind]?Dl[kind][i*3+k]*H.ds:0)),tag=`${kind} leg ${s}:`,leg=[];
  for(let i=0;i<n;i++){if(!pan[i])continue;const w=new Float64Array(16);for(let k=0;k<4;k++)w[H.group[JI[i*4+k]]]+=WQ[i*4+k];let m=0;for(let k=1;k<16;k++)if(w[k]>w[m])m=k;if(m===bi('th'+s)||m===bi('kn'+s))leg.push(P(i))}
  if(leg.length<400){bad.push(`${tag} pant leg has ${leg.length} vertices (expected about 465)`);continue}
  const rad=p=>{const a=lerpAx(s,p[1]);return Math.hypot(p[0]-a[0],p[2]-a[1])},mx=(y0,y1)=>Math.max(...leg.filter(p=>p[1]>=y0&&p[1]<y1).map(rad));
  const hem=Math.min(...leg.map(p=>p[1])),thigh=mx(.75,.85),knee=mx(.50,.56),seam=mx(hem,hem+.01),pouch=mx(hem+.02,hem+.06);
  /* 1. Fall: the cloth is no narrower at the knee than 30 mm under the thigh (the body tapers about 40 mm there; a bell is out too) */
  if(!(thigh-knee<.03))bad.push(`${tag} pants narrow from ${thigh.toFixed(3)} m at the thigh to ${knee.toFixed(3)} m at the knee (limit 30 mm): they follow the leg`);
  if(!(knee-thigh<.01))bad.push(`${tag} pants are wider at the knee than at the thigh (${(1000*(knee-thigh)).toFixed(0)} mm)`);
  /* 2. Pouch: 2-6 cm above the hem seam the cloth stands at least 12 mm outside the seam it is tucked into, and is no shelf (< 50 mm) */
  if(!(pouch-seam>.012))bad.push(`${tag} pouch over the hem ${(1000*(pouch-seam)).toFixed(1)} mm (needs > 12)`);
  if(pouch-seam>.05)bad.push(`${tag} pouch over the hem ${(1000*(pouch-seam)).toFixed(0)} mm: a shelf, not a break`);
  legR[kind+s]=thigh;stats.push(`${kind}${s} legs taper ${(1000*(thigh-knee)).toFixed(0)} mm, hem pouch ${(1000*(pouch-seam)).toFixed(0)} mm`);
}
for(const kind of H.kinds)if(legR[kind+'L']!==undefined&&Math.abs(legR[kind+'L']-legR[kind+'R'])>.012)bad.push(`${kind}: left / right thigh radius differ by ${(1000*Math.abs(legR[kind+'L']-legR[kind+'R'])).toFixed(1)} mm`);
/* Part 4: each sleeve (jersey vertices whose strongest old bone group is the shoulder), radius around the shoulder -> elbow line, s = distance down it */
const sleR={};
for(const kind of H.kinds)for(const sd of ['L','R']){
  const P=i=>[0,1,2].map(k=>H.lo[k]+Pq[i*3+k]*H.ps[k]+(Dl[kind]?Dl[kind][i*3+k]*H.ds:0)),tag=`${kind} sleeve ${sd}:`,sh=J['sh'+sd],el=J['el'+sd],sl=[];
  for(let i=0;i<n;i++){if(!jer[i])continue;const w=new Float64Array(16);for(let k=0;k<4;k++)w[H.group[JI[i*4+k]]]+=WQ[i*4+k];let m=0;for(let k=1;k<16;k++)if(w[k]>w[m])m=k;if(m===bi('sh'+sd))sl.push(P(i))}
  if(sl.length<100){bad.push(`${tag} sleeve has ${sl.length} vertices (expected 157)`);continue}
  const L=Math.hypot(el[0]-sh[0],el[1]-sh[1],el[2]-sh[2]),u=el.map((v,k)=>(v-sh[k])/L),sr=p=>{const d=p.map((v,k)=>v-sh[k]),t=d[0]*u[0]+d[1]*u[1]+d[2]*u[2];return [t,Math.hypot(d[0]-t*u[0],d[1]-t*u[1],d[2]-t*u[2])]};
  const q=sl.map(sr),sMax=Math.max(...q.map(a=>a[0])),mx=(a,b)=>Math.max(...q.filter(v=>v[0]>=a&&v[0]<b).map(v=>v[1]));
  const upper=mx(.03,.09),mid=mx(sMax-.10,sMax-.07),seam=mx(sMax-.01,sMax+1),pouch=mx(sMax-.06,sMax-.02);
  /* 1. Fall: the sleeve is no narrower 7-10 cm above the cuff than 30 mm under the cap (a loose tube, not a bell either) */
  if(!(upper-mid<.03))bad.push(`${tag} sleeve narrows from ${upper.toFixed(3)} m under the cap to ${mid.toFixed(3)} m above the cuff (limit 30 mm): it follows the arm`);
  if(!(mid-upper<.01))bad.push(`${tag} sleeve is wider above the cuff than under the cap (${(1000*(mid-upper)).toFixed(0)} mm)`);
  /* 2. Pouch: 2-6 cm above the cuff seam the cloth stands at least 8 mm outside the seam, and is no shelf (< 50 mm) */
  if(!(pouch-seam>.008))bad.push(`${tag} pouch over the cuff ${(1000*(pouch-seam)).toFixed(1)} mm (needs > 8)`);
  if(pouch-seam>.05)bad.push(`${tag} pouch over the cuff ${(1000*(pouch-seam)).toFixed(0)} mm: a shelf, not a cuff`);
  sleR[kind+sd]=upper;stats.push(`${kind}${sd} sleeve taper ${(1000*(upper-mid)).toFixed(0)} mm, cuff pouch ${(1000*(pouch-seam)).toFixed(0)} mm`);
}
for(const kind of H.kinds)if(sleR[kind+'L']!==undefined&&Math.abs(sleR[kind+'L']-sleR[kind+'R'])>.012)bad.push(`${kind}: left / right sleeve radius under the cap differ by ${(1000*Math.abs(sleR[kind+'L']-sleR[kind+'R'])).toFixed(1)} mm`);
/* Part 5: cloth thickness at the collar and the cuffs. Seam vertices (jersey vertices a skin triangle also uses) stay on the skin; the cloth
 * vertices next to them stand off it (G_HEM_LIP in garment_pass.py), so the radius steps up from the seam into the cloth: around the neck
 * joint's vertical line for the collar, around the shoulder -> elbow line for a cuff. Before part 5 the collar step was 4-5 mm on the
 * normal / slim builds (cloth running onto the neck), after it 7-11 mm on every build. */
{const jf=new Uint8Array(H.ni/3);for(const [st,c,nm] of H.groups)if(nm==='jersey')for(let k=st/3;k<(st+c)/3;k++)jf[k]=1;
 const sk=new Uint8Array(n);for(let t=0;t<H.ni/3;t++)if(!jf[t])for(let a=0;a<3;a++)sk[IX[t*3+a]]=1;
 const nb=Array.from({length:n},()=>[]);for(let t=0;t<H.ni/3;t++)if(jf[t])for(let a=0;a<3;a++)for(let b=0;b<3;b++)if(a!==b)nb[IX[t*3+a]].push(IX[t*3+b]);
 for(const kind of H.kinds){
  const P=i=>[0,1,2].map(k=>H.lo[k]+Pq[i*3+k]*H.ps[k]+(Dl[kind]?Dl[kind][i*3+k]*H.ds:0)),st={collar:[],cuffL:[],cuffR:[]};
  const rad=(key,q)=>{if(key==='collar')return Math.hypot(q[0]-J.neck[0],q[2]-J.neck[2]);const sd=key.slice(-1),sh=J['sh'+sd],el=J['el'+sd],L=Math.hypot(...el.map((v,k)=>v-sh[k])),u=el.map((v,k)=>(v-sh[k])/L),d=q.map((v,k)=>v-sh[k]),t=d[0]*u[0]+d[1]*u[1]+d[2]*u[2];return Math.hypot(d[0]-t*u[0],d[1]-t*u[1],d[2]-t*u[2])};
  for(let i=0;i<n;i++){if(!jer[i]||!sk[i])continue;const p=P(i),key=p[1]>yTop&&Math.abs(p[0])<.12?'collar':p[1]>yTop-.3&&Math.abs(p[0])>.15?((p[0]>0)===(J.shL[0]>0)?'cuffL':'cuffR'):null;if(!key)continue;
    const r0=rad(key,p);for(const j of nb[i])if(!sk[j])st[key].push(rad(key,P(j))-r0)}
  const m=a=>a.reduce((s,v)=>s+v,0)/Math.max(a.length,1),lim={collar:.006,cuffL:.002,cuffR:.002};
  for(const [k,a] of Object.entries(st)){if(a.length<20){bad.push(`${kind} ${k}: ${a.length} cloth edges off the seam (expected 40+)`);continue}
    if(!(m(a)>lim[k]))bad.push(`${kind} ${k}: the cloth steps ${(1000*m(a)).toFixed(1)} mm off the seam (needs > ${1000*lim[k]}): no hem edge`)}
  stats.push(`${kind} collar / cuff step ${(1000*m(st.collar)).toFixed(1)} / ${(1000*m(st.cuffL)).toFixed(1)} mm`);
 }}
if(bad.length){console.error('FAIL garment:\n- '+bad.join('\n- '));process.exit(1)}
console.log('ok garment: '+stats.join('; '));
