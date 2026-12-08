/* #1457 d: chest / cap logo at phone size. bleedLogo fills the clear texels of a straight-alpha logo with its mean colour, so a box mip chain
   (what generateMipmap does) keeps the mark's colour instead of darkening toward the near-black RGB the files hold under alpha 0.
   Same stub loader as cleat / body_vc. */
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const stub=()=>{const f=function(){};const p=new Proxy(f,{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:p,apply:()=>p,construct:()=>p,set:()=>true});return p};
globalThis.__THREE_STUB=stub();
const src=readFileSync(path.join(ROOT,'render/players.js'),'utf8')
  .replace(/^import \* as THREE from 'three\/webgpu';.*$/m,'const THREE=globalThis.__THREE_STUB;')
  .replace(/from '\.\.\/league\/players\.js'/,`from '${pathToFileURL(path.join(ROOT,'league/players.js')).href}'`);
const dir=mkdtempSync(path.join(tmpdir(),'logobleed-')),file=path.join(dir,'players_stub.mjs');
let M; try{writeFileSync(file,src);M=await import(pathToFileURL(file).href)}finally{rmSync(dir,{recursive:true,force:true})}
const {bleedLogo,DECAL_ALPHA_CUT}=M;
/* Synthetic logo: 32 x 32, a purple disc (like the owls mark) with a 1-texel soft rim, near-black RGB under alpha 0 (as in assets/logos) */
const N=32,INK=[117,98,114],DARK=[8,7,9];
const logo=()=>{const px=new Uint8ClampedArray(N*N*4);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=(y*N+x)*4,d=Math.hypot(x+.5-N/2,y+.5-N/2),a=d<10?255:d<11?128:0;
  const c=a?INK:DARK;px[i]=c[0];px[i+1]=c[1];px[i+2]=c[2];px[i+3]=a}return px};
/* Box mip (straight alpha, as GPU mip generation does): average each 2 x 2 block channel by channel */
const mip=(px,n)=>{const m=n/2,o=new Uint8ClampedArray(m*m*4);for(let y=0;y<m;y++)for(let x=0;x<m;x++)for(let k=0;k<4;k++){let s=0;for(const[dx,dy]of[[0,0],[1,0],[0,1],[1,1]])s+=px[((2*y+dy)*n+2*x+dx)*4+k];o[(y*m+x)*4+k]=Math.round(s/4)}return o};
/* Colour drawn where the decal shows: alpha-weighted mean RGB of the texels that pass the cut */
const shown=px=>{let r=0,g=0,b=0,w=0;for(let i=0;i<px.length;i+=4){const a=px[i+3];if(a/255<DECAL_ALPHA_CUT)continue;r+=px[i]*a;g+=px[i+1]*a;b+=px[i+2]*a;w+=a}return[r/w,g/w,b/w]};
const lumOf=c=>.2126*c[0]+.7152*c[1]+.0722*c[2],L0=lumOf(INK),TOL=.06;
let raw=logo(),bled=bleedLogo(logo()),n=N,rawWorst=1,bledWorst=1;
while(n>1){raw=mip(raw,n);bled=mip(bled,n);n/=2;
  const rr=lumOf(shown(raw))/L0,bb=lumOf(shown(bled))/L0;rawWorst=Math.min(rawWorst,rr);bledWorst=Math.min(bledWorst,bb);
  if(Math.abs(bb-1)>TOL)bad.push(`mip ${n}px: bled logo luminance ${bb.toFixed(3)} of the ink (want within ${TOL})`)}
if(rawWorst>1-TOL)bad.push(`unbled control no longer darkens (${rawWorst.toFixed(3)}): the synthetic logo does not model the files`);
/* Opaque texels keep their colour; an empty image stays as it is */
const b2=bleedLogo(logo()),i0=(16*N+16)*4;if(b2[i0]!==INK[0]||b2[i0+3]!==255)bad.push('bleedLogo changed an opaque texel');
const empty=new Uint8ClampedArray(16);if(bleedLogo(empty).some(v=>v))bad.push('bleedLogo wrote into a fully clear image');
if(!(DECAL_ALPHA_CUT>0&&DECAL_ALPHA_CUT<.1))bad.push(`DECAL_ALPHA_CUT ${DECAL_ALPHA_CUT}: a hard cut on low-mip alpha draws the rectangle again`);
if(bad.length){console.error('logo_bleed FAIL\n'+bad.join('\n'));process.exit(1)}
console.log(`logo_bleed OK: worst mip luminance raw ${rawWorst.toFixed(2)} -> bled ${bledWorst.toFixed(2)} of the ink`);
