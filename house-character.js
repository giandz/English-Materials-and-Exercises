/* ══════════════════════════════════════════════════════════════════════════
   HouseCharacter — poseable SVG character engine. No DOM access, no ids,
   so any number of characters can share a page. Lift this whole block into
   house.js (or another lesson) unchanged.

     HouseCharacter.defaults()            → a fresh character object
     HouseCharacter.normalize(data)       → validated copy (safe for any JSON)
     HouseCharacter.render(data, opts)    → '<svg>…</svg>' string
         opts.fit    crop the viewBox to the figure (for inline use)
         opts.ground draw a floor line (stage mode only)
     HouseCharacter.pivots(data)          → joint pivots in stage coordinates
     HouseCharacter.describe(data)        → "Sam is holding a wrench."
     HouseCharacter.speech(text, opts)    → lip-sync mouth keys for a line of text (see the speech section)
     HouseCharacter.prosody(text, sp, o)  → brow, nod, tilt and blink events for that line (see the prosody section)
     HouseCharacter.prosodyAt(events, f)  → what those events add at frame f
     HouseCharacter.EASES                 → [id, label, curve] for each easing (linear, sine, quad … bounce)
     HouseCharacter.ease(s, out, in)      → s (0–1) eased: out shapes the departure, in the arrival
     HouseCharacter.jointDelta(j, a, b)   → degrees joint j turns from a to b, the natural way (see below)

   Angles are degrees, clockwise on screen, relative to the parent segment.
   0 = limb straight / torso and head upright. L and R are the character's own.
   pelvisOrientation does the same for the pelvis, hips and leg layering.
   headNod tips the head forward (chin down, positive) or back (chin up, negative), −30…30. From the front
   the face slides down or up within the head (eyes and brows most, the mouth least) and the ears the
   other way; in profile the head turns about the neck.
   torsoOrientation is a pseudo-rotation of the trunk: −90 = profile facing
   left, 0 = front, 90 = profile facing right. It narrows torso and pelvis,
   pulls the shoulder and hip attachments together, and puts the far arm
   behind the body.
   ══════════════════════════════════════════════════════════════════════════ */
const HouseCharacter = (function(){
'use strict';

const SCHEMA = 'house-character/1';

/* Fitzpatrick skin phototypes I–VI */
const SKIN = [
  {id:1,label:'Type I',hex:'#f7e0d2'},{id:2,label:'Type II',hex:'#f0cdb0'},
  {id:3,label:'Type III',hex:'#deb08a'},{id:4,label:'Type IV',hex:'#bf8a5e'},
  {id:5,label:'Type V',hex:'#8e5d3d'},{id:6,label:'Type VI',hex:'#553625'}];

/* Martin–Schultz eye-colour scale, 1 (lightest) – 16 (darkest) */
const EYES = [
  {id:1,label:'1 · light blue',hex:'#a9c9e8'},{id:2,label:'2 · blue',hex:'#7fb0dc'},
  {id:3,label:'3 · blue-grey',hex:'#7d9bb5'},{id:4,label:'4 · grey',hex:'#8e9aa3'},
  {id:5,label:'5 · blue-grey, brown flecks',hex:'#8fa3a8',fleck:1},
  {id:6,label:'6 · grey-green, brown flecks',hex:'#8d9c82',fleck:1},
  {id:7,label:'7 · green',hex:'#6f9a5a'},{id:8,label:'8 · green, brown flecks',hex:'#7c8f4a',fleck:1},
  {id:9,label:'9 · hazel',hex:'#b08a4a'},{id:10,label:'10 · light brown',hex:'#a37a3c'},
  {id:11,label:'11 · light brown',hex:'#946a30'},{id:12,label:'12 · medium brown',hex:'#7d5326'},
  {id:13,label:'13 · medium brown',hex:'#6b4420'},{id:14,label:'14 · dark brown',hex:'#54341a'},
  {id:15,label:'15 · dark brown',hex:'#3f2613'},{id:16,label:'16 · black-brown',hex:'#2a190d'}];

/* Schwarzkopf shade codes (depth-tone). Grey and white are off-chart extras. */
const HAIR = [
  {id:'1-0',label:'1-0 Black',hex:'#17120f'},{id:'3-0',label:'3-0 Dark Brown',hex:'#2e1f18'},
  {id:'4-0',label:'4-0 Medium Brown',hex:'#46301f'},{id:'5-0',label:'5-0 Light Brown',hex:'#5e4128'},
  {id:'6-0',label:'6-0 Dark Blonde',hex:'#7b5a38'},{id:'7-0',label:'7-0 Medium Blonde',hex:'#9a7648'},
  {id:'8-0',label:'8-0 Light Blonde',hex:'#b9955c'},{id:'9-0',label:'9-0 Extra Light Blonde',hex:'#d6b77c'},
  {id:'10-0',label:'10-0 Ultra Blonde',hex:'#ead7a4'},{id:'9-1',label:'9-1 Extra Light Blonde Cendré',hex:'#cfc3a8'},
  {id:'8-4',label:'8-4 Light Blonde Beige',hex:'#c2a172'},{id:'5-6',label:'5-6 Light Brown Chocolate',hex:'#5a3524'},
  {id:'5-7',label:'5-7 Light Brown Copper',hex:'#7a4526'},{id:'7-77',label:'7-77 Medium Blonde Copper Extra',hex:'#b5551f'},
  {id:'6-88',label:'6-88 Dark Blonde Red Extra',hex:'#8f1f1c'},{id:'5-99',label:'5-99 Light Brown Violet Extra',hex:'#5a2540'},
  {id:'grey',label:'Grey (off-chart)',hex:'#9a9a98'},{id:'white',label:'White (off-chart)',hex:'#e6e4de'}];

const HAIR_STYLES = [['bald','Bald'],['buzz','Buzz cut'],['short','Short'],['sidepart','Side part'],
  ['curly','Curly'],['afro','Afro'],['bob','Bob'],['long','Long'],['ponytail','Ponytail'],['bun','Bun'],['pigtails','Pigtails'],['crew','Crew cut'],['pompadour','Pompadour'],['ringlets','Ringlets'],['braids','Braids'],['dreadlocks','Dreadlocks']];
const FACIAL = [['none','None'],['stubble','Stubble'],['moustache','Moustache'],['handlebar','Handlebar moustache'],
  ['soulpatch','Soul patch'],['goatee','Goatee'],['chinstrap','Chin strap'],['chops','Mutton chops'],
  ['beard','Short beard'],['fullbeard','Full beard']];
const HEIGHTS = ['Very short','Short','Average','Tall','Very tall'];
/* the height selector's choices, child first: height 0 is a child of about ten (about four fifths of an average
   adult's height, with a bigger head for the body, a slimmer build and no adult body features) */
const HEIGHT_OPTIONS = [[0,'Child (about 10)'],...HEIGHTS.map((l,i)=>[i+1,l])];
const WEIGHTS = ['Very slim','Slim','Average','Heavy','Very heavy'];
const HEADS = ['left','front','right'];

const JOINTS = [
  ['root','Whole body'],['pelvis','Pelvis'],['torso','Torso'],['neck','Head tilt'],
  ['shoulderL','Left shoulder'],['elbowL','Left elbow'],['wristL','Left wrist'],
  ['shoulderR','Right shoulder'],['elbowR','Right elbow'],['wristR','Right wrist'],
  ['hipL','Left hip'],['kneeL','Left knee'],['ankleL','Left ankle'],
  ['hipR','Right hip'],['kneeR','Right knee'],['ankleR','Right ankle']];

const STAND = {shoulderL:-8,elbowL:-5,shoulderR:8,elbowR:5,ankleL:-35,ankleR:35};
const POSES = [
  {id:'standing',label:'Standing',head:'front',joints:STAND},
  {id:'waving',label:'Waving',head:'front',joints:{...STAND,shoulderR:125,elbowR:60,wristR:10}},
  {id:'pointing',label:'Pointing',head:'left',joints:{...STAND,shoulderR:88,elbowR:0}},
  {id:'hips',label:'Hands on hips',head:'front',joints:{...STAND,shoulderL:-50,elbowL:95,shoulderR:50,elbowR:-95}},
  /* on the phone (a call: at the ear; a video call: held out in front, looking at it): the phone in the right hand, the
     left hand free (house-vn.js keeps the phone hand while a line's pose moves the other one: holdPhone) */
  {id:'phone_call',label:'On a phone call',head:'front',held:{left:'hand_closed',right:'phone'},extra:{heldLeftGrip:45,heldRightGrip:90},
    joints:{...STAND,shoulderR:20,elbowR:140}},
  {id:'phone_video',label:'On a video call',head:'front',held:{left:'hand_closed',right:'phone'},extra:{heldLeftGrip:45,heldRightGrip:45},
    joints:{...STAND,shoulderR:35,elbowR:105}},
  {id:'carrying',label:'Carrying a box',head:'front',held:{left:'box',right:null},
    joints:{...STAND,shoulderL:-30,elbowL:65,shoulderR:30,elbowR:-65}},
  {id:'reaching',label:'Reaching up',head:'front',joints:{...STAND,shoulderL:-172,elbowL:-4}},
  {id:'walking',label:'Walking',head:'left',turn:-90,joints:{torso:-3,shoulderL:-25,elbowL:20,shoulderR:25,elbowR:25,
    hipL:25,kneeL:-8,ankleL:58,hipR:-22,kneeR:-22,ankleR:94}},
  {id:'running',label:'Running',head:'left',turn:-90,joints:{torso:-12,shoulderL:-55,elbowL:85,shoulderR:50,elbowR:85,
    hipL:60,kneeL:-75,ankleL:85,hipR:-30,kneeR:-70,ankleR:60}},
  {id:'floor',label:'Sitting on the floor',head:'left',turn:-90,joints:{torso:4,shoulderL:-28,elbowL:8,shoulderR:-18,elbowR:6,
    hipL:88,kneeL:-4,ankleL:75,hipR:96,kneeR:-6,ankleR:75}},
  {id:'chair',label:'Sitting (chair height)',head:'left',turn:-90,joints:{shoulderL:10,elbowL:60,shoulderR:20,elbowR:50,
    hipL:90,kneeL:-88,ankleL:80,hipR:93,kneeR:-88,ankleR:80}},
  {id:'profile',label:'Standing in profile',head:'left',turn:-90,joints:{shoulderL:4,elbowL:8,shoulderR:-4,elbowR:8,ankleL:80,ankleR:80}},
  {id:'kick',label:'Kicking',head:'left',turn:-90,joints:{torso:12,pelvis:18,shoulderL:-40,elbowL:60,shoulderR:60,elbowR:40,
    hipL:70,kneeL:-5,ankleL:60,hipR:-18,ankleR:80}},
  {id:'warrior',label:'Warrior pose',head:'right',joints:{shoulderL:-90,shoulderR:90,
    hipL:-65,kneeL:65,ankleL:-80,hipR:40,ankleR:20}},
  {id:'sidebend',label:'Side bend',head:'front',joints:{torso:-22,pelvis:10,neck:-8,shoulderL:-20,elbowL:-10,shoulderR:170,elbowR:25,
    hipL:-22,ankleL:-35,hipR:2,ankleR:35}},
  {id:'lying',label:'Lying down',head:'front',joints:{root:-90,shoulderL:-8,elbowL:-5,shoulderR:8,elbowR:5}}];

/* ── colour + geometry helpers ─────────────────────────────────────────── */
function shade(hex,f){
  const n=parseInt(hex.slice(1),16); let r=n>>16,g=(n>>8)&255,b=n&255;
  const t=f<0?0:255, a=Math.abs(f);
  r=Math.round(r+(t-r)*a); g=Math.round(g+(t-g)*a); b=Math.round(b+(t-b)*a);
  return '#'+((1<<24)|(r<<16)|(g<<8)|b).toString(16).slice(1);
}
const n2=v=>+v.toFixed(2);
const Mx={
  mul(m,n){return [m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],
                   m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];},
  tr(m,x,y,deg){const r=deg*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return Mx.mul(m,[c,s,-s,c,x,y]);},
  pt(m,x,y){return [m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];}
};
/* tapered capsule from (0,0) radius r1 down to (0,len) radius r2 */
function capsule(r1,r2,len){
  return `M${n2(-r1)},0A${n2(r1)},${n2(r1)} 0 0 1 ${n2(r1)},0L${n2(r2)},${n2(len)}A${n2(r2)},${n2(r2)} 0 0 1 ${n2(-r2)},${n2(len)}Z`;
}
/* the covered top part of a capsule (sleeve / shorts leg) */
function sleeve(r1,r2,len,frac){
  const L=len*frac, rm=r1+(r2-r1)*frac+0.5, a=r1+0.5;
  return `M${n2(-a)},0A${n2(a)},${n2(a)} 0 0 1 ${n2(a)},0L${n2(rm)},${n2(L)}L${n2(-rm)},${n2(L)}Z`;
}
/* curly hair as one outline: bumps of radius r along an ellipse (centre cx,cy; rx, ry), from angle a0 to a1 in n bumps.
   The points between bumps sit on the ellipse; each bump is an arc bulging away from the centre.
   Returns path commands starting with M (or L when join is set, to continue another path). */
function scallop(cx,cy,rx,ry,a0,a1,n,r,join){
  const P=a=>{const t=a*Math.PI/180; return [n2(cx+rx*Math.cos(t)),n2(cy+ry*Math.sin(t))];};
  let p0=P(a0), s=`${join?'L':'M'}${p0[0]},${p0[1]}`;
  for(let i=1;i<=n;i++){ const p=P(a0+(a1-a0)*i/n), c=Math.hypot(p[0]-p0[0],p[1]-p0[1]), rr=n2(Math.max(r,c/2+0.01));
    s+=`A${rr},${rr} 0 0 ${a1>a0?1:0} ${p[0]},${p[1]}`; p0=p; }
  return s;
}
/* a few small open arcs, for the texture of curls inside a curly outline */
const curlMarks=(cx,cy,rx,ry,n,r,st)=>`<path d="${Array.from({length:n},(_,i)=>{const t=(i*137.5+20)*Math.PI/180, f=Math.sqrt((i+0.5)/n), x=n2(cx+rx*f*Math.cos(t)), y=n2(cy+ry*f*Math.sin(t)); return `M${n2(x-r)},${y}a${r},${r} 0 0 1 ${2*r},0`;}).join('')}" fill="none" stroke="${st}" stroke-width=".9" stroke-opacity=".7"/>`;
function ring(cx,cy,rx,ry,a0,a1,n,r){
  let s='';
  for(let i=0;i<n;i++){const a=(a0+(a1-a0)*i/(n-1))*Math.PI/180;
    s+=`<circle cx="${n2(cx+rx*Math.cos(a))}" cy="${n2(cy+ry*Math.sin(a))}" r="${r}"/>`;}
  return s;
}

/* ── held items. Origin = grip point in the palm.
      upright:false → drawn in the hand's frame (+y continues the forearm)
      upright:true  → stays vertical whatever the arm does
      side = +1 for the character's left hand, −1 for the right            ── */
/* props stand on the floor. Chair, stool and bicycle are pinned to the pelvis; the rest stand next to the character. */
const PROPS={chair:{label:'Chair',col:'#CC9966'},stool:{label:'Stool',col:'#CC9966'},desk:{label:'School desk',col:'#CC9966'},
  beachchair:{label:'Beach chair',col:'#FF6600'},stroller:{label:'Stroller',col:'#0066CC'},bmx:{label:'BMX bicycle',col:'#CC0000'},roadbike:{label:'Road bicycle',col:'#0066CC'},
  mtb:{label:'Mountain bicycle',col:'#00CC66'},skis:{label:'Skis (standing on them)',col:'#CC0000'},snowboard:{label:'Snowboard (standing on it)',col:'#0066CC'},
  scooter:{label:'Scooter',col:'#CC0000'},skateboard:{label:'Skateboard',col:'#00CC66'},car:{label:'Car',col:'#CC0000'},
  /* musical instruments in General MIDI order (programme numbers): pianos 1–8, chromatic percussion 9–16, organs 17–21, strings 47–48,
     ethnic 108, percussive 115 and 117, then the drum kit (the GM percussion channel) and the empty microphone stand */
  piano:{label:'Grand piano and stool',col:'#000000',gm:1},upright:{label:'Upright piano and stool',col:'#3a2418',gm:2},egrand:{label:'Electric grand piano and stool',col:'#000000',gm:3},
  rhodes:{label:'Electric piano (Rhodes)',col:'#2b2b2b',gm:5},keyboard:{label:'Electronic keyboard',col:'#333333',gm:6},harpsichord:{label:'Harpsichord and stool',col:'#1b4d3e',gm:7},
  clavinet:{label:'Clavinet',col:'#5a3d22',gm:8},celesta:{label:'Celesta and stool',col:'#6b3e1f',gm:9},glockenspiel:{label:'Glockenspiel',col:'#333333',gm:10},
  vibraphone:{label:'Vibraphone',col:'#333333',gm:12},marimba:{label:'Marimba',col:'#5a3d22',gm:13},xylophone:{label:'Xylophone',col:'#5a3d22',gm:14},
  tubularbells:{label:'Tubular bells',col:'#D4A017',gm:15},dulcimer:{label:'Hammered dulcimer',col:'#5a3d22',gm:16},hammond:{label:'Hammond organ and bench',col:'#6b3e1f',gm:17},
  churchorgan:{label:'Church organ and bench',col:'#5a3d22',gm:20},harmonium:{label:'Harmonium (reed organ) and stool',col:'#6b3e1f',gm:21},
  harp:{label:'Harp and stool',col:'#C9955B',gm:47},timpani:{label:'Timpani',col:'#B87333',gm:48},koto:{label:'Koto',col:'#8B5A2B',gm:108},
  steeldrums:{label:'Steel drums',col:'#b4bcc4',gm:115},taiko:{label:'Taiko drum',col:'#8B4513',gm:117},
  /* folk instruments (not in General MIDI) */
  santour:{label:'Santour (Persian) and stool',col:'#8B5A2B'},furruco:{label:'Furruco (Venezuelan friction drum)',col:'#8B4513'},
  tambora:{label:'Tambora (Venezuelan, sat astride)',col:'#6b3e1f'},djembe:{label:'Djembe (Malian)',col:'#7a4a24'},tabla:{label:'Tabla (Indian) on their cushions',col:'#7a4a24'},
  drums:{label:'Drum set',col:'#CC0000'},micstand:{label:'Microphone stand (empty)',col:'#333333'}};
/* Side-view bicycle geometry in stage pixels (about 227 px per metre), saddle at the origin, facing +x.
   G floor · R wheel radius · tw tyre width · A/F rear and front axle · BB bottom bracket · J where seat stays and top tube meet the seat tube ·
   HT/HB head tube top and bottom · bar handlebar point · k drawing scale */
const BIKES={
  bmx:{k:1.6,G:104,R:34,tw:5,A:[-48,70],F:[87,70],BB:[18,68],J:[4,18],HT:[67.4,4.4],HB:[67.4,4.4],bar:[63.4,-21.6],barW:30,rx:4.5},      /* 20" wheels */
  roadbike:{k:1,G:192,R:80,tw:5,A:[-60,112],F:[165,112],BB:[30,128],J:[8,34],HT:[128,2],HB:[135,28],bar:[140,-12],barW:44,drop:1,rx:5},       /* 28" wheels, drop bar */
  mtb:{k:1,G:197,R:77,tw:10,A:[-66,120],F:[186,120],BB:[34,128],J:[10,40],HT:[142,4],HB:[152,36],bar:[150,-12],barW:76,susp:1,rx:10}           /* 26" wheels, double suspension */
};
function propSVG(id,c,o){   /* o = {x,y: hip point, g: floor, side: profile view?, dir: facing (-1 left, +1 right), hw} → [{z, svg, bottom?, span?}] */
  const e=edge(c), F=`fill="${c}" stroke="${e}"`, D=`fill="${shade(c,-0.25)}" stroke="${e}"`, T='fill="#2b2b2b" stroke="#111"', Mt='fill="#b4bcc4" stroke="#5f6870"';
  const {x,y,g,side,dir}=o, sy=n2(y+13), R=(a,b,w,h,f,r)=>`<rect x="${n2(a)}" y="${n2(b)}" width="${n2(w)}" height="${n2(h)}" rx="${r||0}" ${f}/>`;
  const at=(X,Y,body,k,flip)=>`<g transform="translate(${n2(X)} ${n2(Y)}) scale(${(flip===false?1:dir)*(k||1)} ${k||1})">${body}</g>`;
  const P=p=>`${p[0]},${p[1]}`;
  const tube=(d,w,col)=>`<path d="${d}" fill="none" stroke="${col?'#111':e}" stroke-width="${w+2.4}" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${col||c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
  /* wheel: translucent spokes, tyre, rim, hub */
  const wheel=(cx,cy,r,tw,knob)=>{ tw=tw||5; let sp=''; for(let i=0;i<14;i++){const a=i*Math.PI/7; sp+=`M${cx},${cy}L${n2(cx+(r-tw)*Math.cos(a))},${n2(cy+(r-tw)*Math.sin(a))}`;}
    return `<path d="${sp}" stroke="#5f6870" stroke-opacity=".35" stroke-width="1.2" fill="none"/><circle cx="${cx}" cy="${cy}" r="${n2(r-tw/2)}" fill="none" stroke="#222" stroke-width="${tw}"/>`
      +(knob?`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#222" stroke-width="3" stroke-dasharray="4 5"/>`:'')
      +`<circle cx="${cx}" cy="${cy}" r="${n2(r-tw-1.5)}" fill="none" stroke="#9aa3ab" stroke-width="1.6"/><circle cx="${cx}" cy="${cy}" r="${Math.max(2.5,r*0.07)}" ${Mt}/>`; };
  if(BIKES[id]){
    const b=BIKES[id], Y=y+13, k=b.k, wy=b.G-b.R;
    if(side){
      let fr=wheel(b.A[0],b.A[1],b.R,b.tw,b.susp)+wheel(b.F[0],b.F[1],b.R,b.tw,b.susp);
      if(b.susp){   /* swingarm, rear shock, telescopic fork */
        fr+=tube(`M${b.BB[0]-2},${b.BB[1]-26}L${P(b.A)}L${b.J[0]+6},${b.J[1]+34}`,5)
          +`<path d="M${b.J[0]+8},${b.J[1]+30}L${b.BB[0]+22},${b.BB[1]-44}" stroke="#333" stroke-width="9" stroke-linecap="round" fill="none"/><path d="M${b.J[0]+8},${b.J[1]+30}L${b.BB[0]+22},${b.BB[1]-44}" stroke="#FFCC00" stroke-width="5" stroke-dasharray="3 3" fill="none"/>`
          +tube(`M${P(b.BB)}L${P(b.J)}M${P(b.J)}L${P(b.HT)}L${P(b.HB)}L${P(b.BB)}`,7)
          +`<path d="M${P(b.HB)}L${n2((b.HB[0]+b.F[0])/2)},${n2((b.HB[1]+b.F[1])/2)}" stroke="#b4bcc4" stroke-width="5" fill="none"/>`+tube(`M${n2((b.HB[0]+b.F[0])/2)},${n2((b.HB[1]+b.F[1])/2)}L${P(b.F)}`,8,'#333');
      } else {
        fr+=tube(`M${P(b.BB)}L${P(b.A)}L${P(b.J)}M${P(b.J)}L${P(b.HT)}L${P(b.HB)}L${P(b.BB)}L${P(b.J)}`,id==='bmx'?4:4.5)
          +tube(id==='roadbike'?`M${P(b.HB)}Q${b.HB[0]+14},${b.F[1]-30} ${P(b.F)}`:`M${P(b.HB)}L${P(b.F)}`,id==='bmx'?4:4);
      }
      fr+=`<path d="M${P(b.J)}L0,3" stroke="#b4bcc4" stroke-width="${id==='bmx'?3:4}" fill="none"/><path d="M${id==='bmx'?-12:-20},1H${id==='bmx'?13:16}" stroke="#222" stroke-width="${id==='bmx'?6:7}" stroke-linecap="round" fill="none"/>`
        +`<path d="M${P(b.HT)}L${P(b.bar)}" stroke="#b4bcc4" stroke-width="${id==='bmx'?3:4.5}" stroke-linecap="round" fill="none"/>`
        +(b.drop?`<path d="M${P(b.bar)}h16q14,2 10,18q-6,12 -20,10" stroke="#222" stroke-width="5" stroke-linecap="round" fill="none"/>`
                :`<path d="M${b.bar[0]-(id==='bmx'?8:7)},${b.bar[1]-(id==='bmx'?1:0)}L${b.bar[0]+(id==='bmx'?10:11)},${b.bar[1]+(id==='bmx'?1:0)}" stroke="#222" stroke-width="${id==='bmx'?5:7}" stroke-linecap="round" fill="none"/>`)
        +`<circle cx="${b.BB[0]}" cy="${b.BB[1]}" r="${id==='bmx'?7:11}" ${Mt}/><path d="M${P(b.BB)}l${id==='bmx'?'10,16m-6,0h12':'14,34m-10,0h20'}" stroke="#333" stroke-width="${id==='bmx'?3.4:4.5}" stroke-linecap="round" fill="none"/>`;
      const far=`<path d="M${P(b.BB)}l${id==='bmx'?'-10,-16m-6,0h12':'-14,-34m-10,0h20'}" stroke="#333" stroke-width="${id==='bmx'?3.4:4.5}" stroke-linecap="round" fill="none"/>`;   /* the other pedal */
      return [{z:5,svg:at(x,Y,far,k)},{z:24,bottom:Y+b.G*k,span:(Math.max(-b.A[0],b.F[0])+b.R)*k,svg:at(x,Y,fr,k)}];
    }
    const bw=b.barW, by=b.bar[1], col=`stroke="${e}"`;
    return [{z:33,bottom:Y+b.G*k,span:bw*k+8,svg:at(x,Y,`<ellipse cx="0" cy="${wy}" rx="${b.rx}" ry="${b.R}" ${T}/>`+tube(`M-9,${by+10}L-${b.rx+3},${wy}M9,${by+10}L${b.rx+3},${wy}M-9,${by+10}H9`,id==='mtb'?6:4)+`<path d="M-14,2H14" stroke="#222" stroke-width="7" stroke-linecap="round" fill="none"/>`,k,false)},
            {z:45,svg:at(x,Y,`<path d="M${-bw},${by}H${bw}" stroke="#5f6870" stroke-width="${id==='mtb'?5:4}" stroke-linecap="round" fill="none"/>`
              +(b.drop?`<path d="M${-bw},${by}q-7,2 -5,18q2,10 9,10M${bw},${by}q7,2 5,18q-2,10 -9,10" stroke="#222" stroke-width="5" stroke-linecap="round" fill="none"/>`
                      :`<path d="M${-bw-2},${by}H${-bw+12}M${bw-12},${by}H${bw+2}" stroke="#111" stroke-width="7" stroke-linecap="round" fill="none"/>`),k,false)}];
  }
  /* ── the General MIDI props. Keyboards in cabinets are seen from the side (like the grand piano), with a bench pinned to the
     pelvis; the stage pianos, mallet instruments, drums and the koto stand in front of the player in either view; the harp
     stands between the seated harpist's knees. Units: stage pixels (about 227 per metre), y up from the floor = negative. ── */
  const gmBench=(col)=>{ const seat=g-sy, bc=col||'#3a2418', be=edge(bc);
    return R(x-26,sy,52,9,'fill="#7a1f1f" stroke="#3d0f0f"',3)+R(x-24,sy+8,48,6,`fill="${bc}" stroke="${be}"`)+R(x-21,sy+13,5,seat-13,`fill="${bc}" stroke="${be}"`)+R(x+16,sy+13,5,seat-13,`fill="${bc}" stroke="${be}"`); };
  const KH=-166;   /* the key tops of a seated player's keyboard */
  /* a strip of keys seen from the side, from x0 to x1 at height y (white keys and the black ones' line) */
  const keySide=(x0,x1,yy)=>R(x0,yy,x1-x0,9,'fill="#fff" stroke="#555"')+`<path d="M${x0+8},${yy}v9M${x0+16},${yy}v9M${x0+24},${yy}v9M${x0+32},${yy}v9" stroke="#555" stroke-width=".8" fill="none"/><path d="M${x0+4},${yy-3}H${x1-2}" stroke="#111" stroke-width="3" fill="none"/>`;
  /* a keyboard seen from behind (front view of the player): the instrument's top edge at -h, its keys just showing along it */
  const keyTop=(w,hh)=>{ let k=''; for(let i=-w+6;i<w-6;i+=8) k+=`M${i},${-hh-3}v3`; return `<rect x="${-w+4}" y="${-hh-4}" width="${2*w-8}" height="5" fill="#fff" stroke="#555" stroke-width=".7"/><path d="${k}" stroke="#555" stroke-width=".6" fill="none"/>`; };
  const fl=b=>o.flip?`<g transform="scale(-1 1)">${b}</g>`:b;
  const GMP={
    /* [2] upright piano, [9] celesta, [21] harmonium (reed organ): a cabinet in front of the keys. k: {H height, D depth, wood col}. */
    upright:{H:290,D:62}, celesta:{H:226,D:54,gold:1}, harmonium:{H:250,D:56,treadle:1},
    hammond:{H:212,D:96,manuals:2}, churchorgan:{H:240,D:110,manuals:3,pipes:1}
  };
  if(GMP[id]){
    const k=GMP[id], H=k.H, X1=92+k.D, man=k.manuals||1;
    const back=Array.from({length:man},(_,i)=>keySide(44+i*14,92,KH-i*15)).join('')
      +(k.manuals?`<path d="M60,-8H${X1-20}" stroke="#222" stroke-width="7" stroke-linecap="round" fill="none"/>`+[70,82,94,106].map(xx=>`<path d="M${xx},-12V-2" stroke="#fff" stroke-width="3" fill="none"/>`).join(''):'')   /* the organ's pedalboard */
      +(k.treadle?`<path d="M52,-6L84,-18" stroke="#222" stroke-width="5" stroke-linecap="round" fill="none"/>`:`<path d="M84,-14H100" stroke="#e2b23a" stroke-width="4" stroke-linecap="round" fill="none"/>`);
    let front=`<path d="M40,${KH+9}H92V${KH+30}H48Q40,${KH+30} 40,${KH+22}Z" ${F}/>`   /* key bed */
      +`<path d="M${92-man*14+14},${KH-man*15+6}H${X1}V-6H92V${KH+30}" ${F}/>`
      +R(92,-H,k.D,H-6,F,3)+R(88,-H-8,k.D+10,10,D,3)   /* the case and its lid */
      +R(100,KH-60,k.D-22,44,D,2)   /* music desk / front panel */
      +(k.gold?`<path d="M100,${KH+50}H${X1-8}" stroke="#d7b54a" stroke-width="3" fill="none"/>`:'')
      +(k.manuals?Array.from({length:8},(_,i)=>R(96+i*((k.D-12)/8),KH-man*15-6,4,10,`fill="${['#fff','#8b4513','#000','#fff','#d32','#fff','#8b4513','#000'][i]}" stroke="#333" stroke-width=".5"`)).join(''):'')   /* drawbars / stops */
      +R(68,KH+30,10,-KH-36,F,3)   /* the front leg (toe block) under the keys */
      +R(X1-14,-8,14,8,D);
    if(k.pipes) front=Array.from({length:9},(_,i)=>{const px=X1-12-i*12, ph=230+[0,40,80,120,150,120,80,40,0][i]; return R(px-5,-H-ph,10,ph-6,'fill="#cfd4d8" stroke="#5f6870"',2)+`<path d="M${px-4},${-H-14}h8" stroke="#333" stroke-width="2" fill="none"/>`;}).join('')+front;
    return [{z:-1.5,svg:gmBench(k.manuals?'#3a2418':c)},{z:-1,span:X1+40,svg:at(x,g,back)},{z:90,svg:at(x,g,front)}];
  }
  /* [1/3] grand pianos: [3] electric grand (a short case), [7] harpsichord (long and slim, two manuals, no pedals) */
  if(id==='egrand'||id==='harpsichord'){
    const L=id==='egrand'?300:430, hp=id==='harpsichord', top=hp?-188:-192, bot=hp?-150:-128;
    const back=(hp?'':`<path d="M108,-128L120,-22M100,-128L88,-22" stroke="${e}" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M84,-16H126" stroke="#e2b23a" stroke-width="5" stroke-linecap="round" fill="none"/>`)
      +`<path d="M40,-170Q40,-178 48,-178H92V-156H40Z" ${F}/>`+keySide(44,88,-166)+(hp?keySide(56,92,-180):'');
    const lid=hp?`<path d="M112,${top}L${L-20},${top-120}L${L-12},${top-114}L130,${top+2}Z" fill="#8b3a1e" stroke="#4a1e0e"/>`:`<path d="M112,-192L${L-18},-268L${L-8},-262L130,-190Z" ${F}/>`;
    const front=lid+`<path d="M86,${top}H${L-30}Q${L},${top} ${L},${top+30}V${bot-14}Q${L},${bot} ${L-18},${bot}H86Z" ${F}/>`
      +(hp?`<path d="M90,${top+12}H${L-20}" stroke="#d7b54a" stroke-width="2.4" fill="none"/>`:'')
      +`<path d="M40,-157H92V-128H48Q40,-128 40,-136Z" ${F}/>`;
    const legs=hp?R(70,bot-2,12,-bot-4,D,2)+R(L-50,bot-2,12,-bot-4,D,2)
      :R(66,-130,14,124,F,3)+R(L-46,-130,14,124,F,3)+`<circle cx="73" cy="-5" r="5" ${Mt}/><circle cx="${L-39}" cy="-5" r="5" ${Mt}/>`;
    return [{z:-1.5,svg:gmBench(hp?c:null)},{z:-1,span:L+50,svg:at(x,g,back)},{z:34,svg:at(x,g,legs)},{z:90,svg:at(x,g,front)}];
  }
  /* [5] electric piano (a Rhodes stage piano on chrome legs), [8] clavinet (a small keyboard on wooden legs): standing in front of the player */
  if(id==='rhodes'||id==='clavinet'){
    const cl=id==='clavinet', h=Math.max(130,Math.min(200,g-y+10)), W2=cl?120:150, dep=cl?40:62, lid=cl?24:34;
    const leg=(a,b)=>cl?`<path d="M${a},${-h+lid}L${b},0" stroke="#6e4a26" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M${a},${-h+lid}L${b},0" stroke="#b98a55" stroke-width="4.6" stroke-linecap="round" fill="none"/>`
      :`<path d="M${a},${-h+lid}L${b},0" stroke="#5f6870" stroke-width="6" stroke-linecap="round" fill="none"/><path d="M${a},${-h+lid}L${b},0" stroke="#d7dce0" stroke-width="3.6" stroke-linecap="round" fill="none"/>`;
    if(side){ const X=x+dir*46;
      return [{z:28,span:dep*2+40,svg:at(X,g,leg(6,0)+leg(dep-6,dep)+`<path d="M-4,${-h}H${dep}Q${dep+4},${-h} ${dep+4},${-h+6}V${-h+lid}H-4Z" ${F}/>`+R(-8,-h-2,30,6,'fill="#fff" stroke="#555"',1)
        +(cl?'':`<path d="M-4,${-h+lid-8}H${dep+4}" stroke="#d7dce0" stroke-width="2" fill="none"/>`))}];
    }
    const slab=`<rect x="${-W2}" y="${-h}" width="${W2*2}" height="${lid}" rx="${cl?3:8}" ${F}/>`+keyTop(W2,h)+(cl?`<rect x="${-W2+6}" y="${-h+6}" width="${2*W2-12}" height="${lid-12}" fill="#b98a55" stroke="#6e4a26" stroke-width=".8"/>`
      :`<path d="M${-W2+2},${-h+lid-9}H${W2-2}" stroke="#d7dce0" stroke-width="3" fill="none"/><text x="0" y="${-h+16}" font-size="11" font-family="sans-serif" font-weight="700" fill="#d7dce0" text-anchor="middle">Rhodes</text>`);
    return [{z:45,span:W2+10,svg:at(x,g,fl(slab),1,false)},{z:90,svg:at(x,g,fl(leg(-W2+14,-W2+2)+leg(W2-14,W2-2)+(cl?'':`<path d="M${-W2+30},-6H${-W2+46}" stroke="#333" stroke-width="5" stroke-linecap="round" fill="none"/>`)),1,false)}];
  }
  /* [10] glockenspiel, [12] vibraphone, [13] marimba, [14] xylophone, [16] dulcimer (hammered): bars or strings on a frame in front of the player */
  const BARS={glockenspiel:{W:90,h:200,bar:'#d7dce0',frame:'#333'},vibraphone:{W:150,h:196,bar:'#c8ced4',res:'#d7b54a',tube:[90,90],frame:'#333'},
    marimba:{W:190,h:200,bar:'#a0522d',res:'#333',tube:[150,40],frame:'#5a3d22'},xylophone:{W:140,h:194,bar:'#d2a26a',res:'#555',tube:[60,24],frame:'#5a3d22'},
    dulcimer:{W:112,h:190,frame:'#5a3d22',box:1}};
  if(BARS[id]){
    const b=BARS[id], h=b.h, W=b.W, n=id==='glockenspiel'?16:id==='dulcimer'?0:Math.round(W/7);
    const legs=`<path d="M${-W+16},${-h+20}L${-W+8},-3M${W-16},${-h+20}L${W-8},-3M${-W+12},-40H${W-12}" stroke="${shade(b.frame,-0.4)}" stroke-width="6.4" stroke-linecap="round" fill="none"/><path d="M${-W+16},${-h+20}L${-W+8},-3M${W-16},${-h+20}L${W-8},-3M${-W+12},-40H${W-12}" stroke="${b.frame}" stroke-width="4" stroke-linecap="round" fill="none"/>`;
    if(side){ const X=x+dir*58, d=id==='glockenspiel'?40:64;
      const sec=b.box?`<path d="M0,${-h}L${d},${-h-12}V${-h+8}H0Z" fill="#b98a55" stroke="#6e4a26"/>`
        :R(0,-h,d*0.45,7,`fill="${b.bar}" stroke="${edge(b.bar)}"`,2)+R(d*0.55,-h-8,d*0.45,7,`fill="${b.bar}" stroke="${edge(b.bar)}"`,2)+(b.res?R(d*0.3,-h+8,10,b.tube[0],`fill="${b.res}" stroke="${edge(b.res)}"`,3):'');
      return [{z:28,span:d+40,svg:at(X,g,`<path d="M6,${-h+8}L2,-3M${d-6},${-h+8}L${d-2},-3" stroke="${b.frame}" stroke-width="5" stroke-linecap="round" fill="none"/>`+R(-2,-h+6,d+4,6,`fill="${b.frame}" stroke="${shade(b.frame,-0.4)}"`)+sec)}];
    }
    let top='';
    if(b.box){   /* the dulcimer: a trapezoid soundbox seen from above at a slant, the strings across it, two bridges */
      top=`<path d="M${-W},${-h}L${-W+30},${-h-34}H${W-30}L${W},${-h}Z" fill="#b98a55" stroke="#6e4a26"/>`+Array.from({length:12},(_,i)=>`<path d="M${n2(-W+4+i*2.4)},${n2(-h-2-i*2.7)}H${n2(W-4-i*2.4)}" stroke="#e8e2d0" stroke-width=".7" fill="none"/>`).join('')
        +`<path d="M${-W*0.35},${-h-2}L${-W*0.25},${-h-32}M${W*0.4},${-h-2}L${W*0.3},${-h-32}" stroke="#3a2a1c" stroke-width="2.4" fill="none"/><circle cx="0" cy="${-h-16}" r="5" fill="#2a1a0e" stroke="none"/>`
        +R(-W,-h,2*W,9,'fill="#8b5a2b" stroke="#4a2e14"');
    } else {   /* bars: the naturals (the row nearer the player, higher in the picture) and the accidentals, the low notes on the player's left */
      const bw=(2*W-8)/n;
      for(let i=0;i<n;i++){ const L=n2(20-10*i/n);
        top+=R(-W+4+i*bw+0.6,-h-3-L,bw-1.2,L,`fill="${b.bar}" stroke="${edge(b.bar)}" stroke-width=".7"`,1);
        if([0,1,3,4,5].includes(i%7)&&i<n-1) top+=R(-W+4+(i+0.55)*bw,-h-2-L*0.45,bw*0.9,L*0.45,`fill="${shade(b.bar,-0.12)}" stroke="${edge(b.bar)}" stroke-width=".7"`,1); }
      top+=R(-W,-h-4,2*W,6,`fill="${b.frame}" stroke="${shade(b.frame,-0.4)}"`,2);
      if(b.res) for(let i=0;i<n;i+=1){ const L=n2(b.tube[0]-(b.tube[0]-b.tube[1])*i/n); top+=R(-W+4+i*bw+bw*0.15,-h+2,bw*0.7,L,`fill="${b.res}" stroke="${edge(b.res)}" stroke-width=".6"`,2); }
      if(id==='vibraphone') top+=`<path d="M${-W+6},${-h+14}H${W-6}" stroke="#777" stroke-width="2" fill="none"/><circle cx="${W-8}" cy="${-h+14}" r="4" fill="#333"/><path d="M-20,-4H0" stroke="#333" stroke-width="5" stroke-linecap="round" fill="none"/>`;
    }
    return [{z:45,span:W+14,svg:at(x,g,fl(legs+top),1,false)}];
  }
  /* [15] tubular bells: a row of chimes hanging from a tall frame in front of the player */
  if(id==='tubularbells'){
    const X=side?x+dir*60:x, n=side?2:12, W=side?20:110;
    let t=''; for(let i=0;i<n;i++){ const L=n2(260-(side?0:i*9)), xx=n2(-W+12+i*(2*W-24)/Math.max(1,n-1)); t+=`<rect x="${xx-4}" y="-330" width="8" height="${L}" rx="2" fill="#e8c66a" stroke="#8c7220" stroke-width=".8"/><rect x="${xx-5}" y="-330" width="10" height="7" rx="2" fill="#d7b54a" stroke="#8c7220"/>`; }
    const fr=`<path d="M${-W},-3V-346H${W}V-3M${-W-16},-3H${-W+16}M${W-16},-3H${W+16}M${-W},-60H${W}" fill="none" stroke="#111" stroke-width="6" stroke-linecap="round"/><path d="M${-W},-3V-346H${W}V-3M${-W-16},-3H${-W+16}M${W-16},-3H${W+16}M${-W},-60H${W}" fill="none" stroke="#3a3f45" stroke-width="3.6" stroke-linecap="round"/>`;
    return [{z:side?28:45,span:W+20,svg:at(X,g,fl(fr+t),1,false)}];
  }
  /* [47] harp: between the seated harpist's knees, leaning back on the right shoulder; seen face-on from the side, edge-on from the front */
  if(id==='harp'){
    const sh=g-y+96;   /* the shoulder's height above the floor */
    const pillar=`<path d="M150,-6V${-sh-120}" stroke="${e}" stroke-width="12" stroke-linecap="round" fill="none"/><path d="M150,-6V${-sh-120}" stroke="${c}" stroke-width="8" stroke-linecap="round" fill="none"/>`;
    if(side){
      let str=''; for(let i=1;i<14;i++){ const t=i/14, bx=n2(40-30*t), by=n2(-24-(sh-20)*t), nx=n2(146-110*t), ny=n2(-sh-120+70*t*t-20*t); str+=`M${bx},${by}L${nx},${ny}`; }
      return [{z:-1.5,svg:gmBench(c)},{z:28,span:200,svg:at(x,g,pillar+`<path d="M150,${-sh-120}Q120,${-sh-150} 80,${-sh-90}Q50,${-sh-60} 10,${-sh-10}" stroke="${e}" stroke-width="12" stroke-linecap="round" fill="none"/><path d="M150,${-sh-120}Q120,${-sh-150} 80,${-sh-90}Q50,${-sh-60} 10,${-sh-10}" stroke="${c}" stroke-width="8" stroke-linecap="round" fill="none"/>`
        +`<path d="${str}" stroke="#e8e2d0" stroke-width=".9" fill="none"/><path d="M46,-6L38,-26L4,${-sh-14}L14,${-sh}L58,-26Z" fill="${c}" stroke="${e}"/>`+R(30,-14,140,12,D,4))}];
    }
    return [{z:-1.5,svg:gmBench(c)},{z:45,span:30,svg:at(x+18,g,`<path d="M0,-10L-14,${-sh}" stroke="${e}" stroke-width="18" stroke-linecap="round" fill="none"/><path d="M0,-10L-14,${-sh}" stroke="${c}" stroke-width="14" stroke-linecap="round" fill="none"/>`
      +`<path d="M6,-6V${-sh-120}" stroke="${e}" stroke-width="9" stroke-linecap="round" fill="none"/><path d="M6,-6V${-sh-120}" stroke="${shade(c,0.25)}" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M6,${-sh-120}Q-2,${-sh-90} -14,${-sh}" stroke="${e}" stroke-width="8" fill="none"/><path d="M-2,-12L4,${-sh-110}" stroke="#e8e2d0" stroke-width="2" fill="none"/>`+R(-20,-14,40,12,D,4),1,false)}];
  }
  /* [48] timpani: two copper kettledrums in front of the player (one, side-on, in profile) */
  if(id==='timpani'){
    const kettle=(X,r)=>`<path d="M${X-r},-168Q${X-r},-80 ${X},-70Q${X+r},-80 ${X+r},-168Z" ${F}/><path d="M${X-r*0.7},-150Q${X-r*0.6},-100 ${X-r*0.2},-86" stroke="#fff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round" fill="none"/>`
      +`<ellipse cx="${X}" cy="-168" rx="${r+2}" ry="${n2(r*0.2)}" fill="#f3ead8" stroke="#5f6870"/><path d="M${X-r*0.6},-70L${X-r*0.7},-4M${X+r*0.6},-70L${X+r*0.7},-4M${X},-70V-4" stroke="#5f6870" stroke-width="4" stroke-linecap="round" fill="none"/>`
      +R(X-12,-12,24,8,'fill="#333" stroke="#111"',2);
    if(side) return [{z:28,span:110,svg:at(x+dir*80,g,kettle(0,56))}];
    return [{z:45,span:200,svg:at(x,g,fl(kettle(-78,64)+kettle(76,56)),1,false)}];
  }
  /* [108] koto: a long zither on low stands in front of the kneeling or seated player */
  if(id==='koto'){
    if(side) return [{z:28,span:110,svg:at(x+dir*60,g,R(-4,-60,52,14,F,6)+`<path d="M4,-46V-4M40,-46V-4" stroke="#3a2418" stroke-width="5" fill="none"/>`+`<path d="M8,-66l6,-6l6,6M28,-66l6,-6l6,6" stroke="#f4f0e6" stroke-width="2" fill="none"/>`)}];
    let br=''; for(let i=0;i<13;i++){const bx=n2(-150+i*22+(i%3)*4); br+=`<path d="M${bx-4},-58l4,-6l4,6" fill="#f4f0e6" stroke="#8a8270" stroke-width=".6"/>`;}
    return [{z:45,span:220,svg:at(x,g,fl(`<path d="M-210,-46Q-210,-58 -196,-60H196Q210,-58 210,-46V-40H-210Z" ${F}/>`+R(-212,-42,424,6,D,2)+`<path d="M-196,-55H196M-196,-52H196" stroke="#e8e2d0" stroke-width=".7" fill="none"/>`+br
      +`<path d="M-180,-40V-4M180,-40V-4" stroke="#3a2418" stroke-width="7" stroke-linecap="round" fill="none"/>`),1,false)}];
  }
  /* [115] steel drums: a pan on a stand at waist height */
  if(id==='steeldrums'){
    const h=Math.max(150,Math.min(200,g-y+6));
    if(side) return [{z:28,span:80,svg:at(x+dir*52,g,`<path d="M30,${-h+20}V-4M10,-4H50" stroke="#5f6870" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M0,${-h}H64V${-h+26}Q32,${-h+30} 0,${-h+26}Z" ${F}/><path d="M2,${-h+2}Q32,${-h+12} 62,${-h+2}" stroke="#d7dce0" stroke-width="2" fill="none"/>`)}];
    return [{z:45,span:80,svg:at(x,g,`<path d="M-50,${-h+20}L-60,-4M50,${-h+20}L60,-4" stroke="#5f6870" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M-64,${-h}A64,18 0 0 0 64,${-h}V${-h+26}A64,18 0 0 1 -64,${-h+26}Z" ${F}/>`
      +`<ellipse cx="0" cy="${-h}" rx="64" ry="18" fill="#d7dce0" stroke="#5f6870"/>`+[[-30,-2,14],[0,-8,12],[28,-2,13],[-12,8,10],[16,8,10],[0,0,7]].map(([a,b,r])=>`<ellipse cx="${a}" cy="${n2(-h+b*0.9)}" rx="${r}" ry="${n2(r*0.28)}" fill="none" stroke="#8a929a" stroke-width="1.2"/>`).join(''),1,false)}];
  }
  /* [117] taiko: a big barrel drum on a slanted stand, its head toward the player */
  if(id==='taiko'){
    const tacks=(r,cy)=>Array.from({length:18},(_,i)=>{const a=i*Math.PI/9; return `<circle cx="${n2(r*Math.cos(a))}" cy="${n2(cy+r*Math.sin(a))}" r="1.8" fill="#222" stroke="none"/>`;}).join('');
    if(side) return [{z:28,span:110,svg:at(x+dir*70,g,`<path d="M-6,-4L20,-110M80,-4L54,-110" stroke="#3a2418" stroke-width="8" stroke-linecap="round" fill="none"/><path d="M0,-200Q36,-212 72,-200V-60Q36,-48 0,-60Z" ${F}/>`
      +R(-6,-206,8,152,'fill="#f3ead8" stroke="#8a8270"',3)+R(70,-206,8,152,'fill="#f3ead8" stroke="#8a8270"',3)+`<circle cx="36" cy="-130" r="6" fill="#d7b54a" stroke="#8c7220"/>`)}];
    return [{z:45,span:90,svg:at(x,g,`<path d="M-50,-60L-80,-4M50,-60L80,-4M-60,-40H60" stroke="#3a2418" stroke-width="9" stroke-linecap="round" fill="none"/><circle cx="0" cy="-130" r="80" ${F}/><circle cx="0" cy="-130" r="72" fill="#f3ead8" stroke="#8a8270"/>`
      +`<g transform="translate(0 -130)">${tacks(76,0)}</g><circle cx="0" cy="-130" r="18" fill="none" stroke="#c9bfa6" stroke-width="1.4"/>`,1,false)}];
  }
  /* ── folk props: the Persian santour (on a low stand before the seated player), the Venezuelan furruco (an upright
     friction drum, its cane rubbed), the Venezuelan tambora (a horizontal drum the player sits astride, with the square
     wooden pad on its top, before the player's knees, for the second stick) and the Malian djembe (a goblet drum standing on the floor) ── */
  if(id==='santour'){
    const h=Math.max(70,g-y+14), W=86;
    if(side) return [{z:-1.5,svg:gmBench(c)},{z:28,span:80,svg:at(x+dir*36,g,`<path d="M6,${-h+8}L2,-3M44,${-h+8}L48,-3" stroke="#3a2418" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M0,${-h}L50,${-h-10}V${-h+8}H0Z" ${F}/>`)}];
    let st=''; for(let i=0;i<9;i++){ const y0=-h-2-i*3.2, hw=W-4-i*2.6; st+=`<path d="M${n2(-hw)},${n2(y0)}H${n2(hw)}" stroke="#e8e2d0" stroke-width=".8" fill="none"/>`; }
    let br=''; for(let i=0;i<9;i++){ const y0=n2(-h-2-i*3.2); br+=`<path d="M${n2(-W*0.42+(i%2)*6)},${y0}l1.6,-2.4l1.6,2.4M${n2(W*0.3+(i%2)*-6)},${y0}l1.6,-2.4l1.6,2.4" fill="#f4f0e6" stroke="#5a4a30" stroke-width=".5"/>`; }
    return [{z:-1.5,svg:gmBench(c)},{z:45,span:W+10,svg:at(x,g,fl(`<path d="M${-W+20},${-h+6}L${-W+24},-3M${W-20},${-h+6}L${W-24},-3" stroke="#3a2418" stroke-width="5" stroke-linecap="round" fill="none"/>`
      +`<path d="M${-W},${-h}L${-W+26},${-h-30}H${W-26}L${W},${-h}Z" fill="#8b5a2b" stroke="#4a2e14"/>`+st+br
      +`<circle cx="${-W*0.12}" cy="${-h-16}" r="3.4" fill="#2a1a0e" stroke="#d7b54a" stroke-width=".8"/><circle cx="${W*0.12}" cy="${-h-16}" r="3.4" fill="#2a1a0e" stroke="#d7b54a" stroke-width=".8"/>`
      +R(-W,-h,2*W,10,'fill="#6b3e1f" stroke="#3a1e0e"')+`<path d="M${-W+8},${-h+5}H${W-8}" stroke="#d7b54a" stroke-width="1.2" stroke-dasharray="3 3" fill="none"/>`),1,false)}];
  }
  if(id==='furruco'){   /* the drum 25% wider and 15% taller than at first; the rod, a plain wooden stick, 322 px (two heads longer) */
    const H=138, r=42.5, L=322, cane=`<path d="M0,${-H-2}V${-H-L}" stroke="#3e2512" stroke-width="5.6" stroke-linecap="round" fill="none"/><path d="M0,${-H-2}V${-H-L}" stroke="#8b5a2b" stroke-width="3.8" stroke-linecap="round" fill="none"/><path d="M-.8,${-H-6}V${-H-L+4}" stroke="#b07a45" stroke-width="1" fill="none"/>`;
    const body=`<path d="M${-r},${-H}Q${-r-7.5},${-H/2} ${-r},-4H${r}Q${r+7.5},${-H/2} ${r},${-H}Z" ${F}/>`
      +[-H+14,-14].map(yy=>`<path d="M${-r-3},${yy}H${r+3}" stroke="#3a2418" stroke-width="3" fill="none"/>`).join('')
      +Array.from({length:7},(_,i)=>{ const xx=-r+4+i*(2*r-8)/6; return `<path d="M${n2(xx)},${-H+16}L${n2(xx+(2*r-8)/12)},-16" stroke="#e8dcc0" stroke-width="1.4" fill="none"/>`; }).join('')
      +`<ellipse cx="0" cy="${-H}" rx="${r+1}" ry="7" fill="#e9dcc0" stroke="#8a7a5a"/>`;
    if(side) return [{z:28,span:60,svg:at(x+dir*44,g,body+cane)}];
    return [{z:45,span:r+6,svg:at(x,g,body+cane,1,false)}];
  }
  if(id==='tambora'){
    const seat=g-sy, rr=Math.min(44,Math.max(26,seat/2)), cy=-rr;   /* a drum on its side under the hips, its top the seat */
    if(side){ const L=150, X0=-30;
      let lace=''; for(let i=0;i<8;i++){ const xx=X0+8+i*(L-16)/8; lace+=`M${n2(xx)},${n2(cy-rr+3)}L${n2(xx+(L-16)/16)},${n2(cy+rr-3)}L${n2(xx+(L-16)/8)},${n2(cy-rr+3)}`; }
      return [{z:-1,span:L,svg:at(x,g,`<path d="M${X0},${n2(cy-rr)}H${X0+L}V${n2(cy+rr)}H${X0}Z" ${F}/><path d="${lace}" stroke="#e8dcc0" stroke-width="1.2" fill="none"/>`
        +`<ellipse cx="${X0+L}" cy="${n2(cy)}" rx="6" ry="${n2(rr)}" fill="#e9dcc0" stroke="#8a7a5a"/><ellipse cx="${X0}" cy="${n2(cy)}" rx="5" ry="${n2(rr)}" fill="#e9dcc0" stroke="#8a7a5a"/>`
        +[X0+6,X0+L-6].map(xx=>`<path d="M${xx},${n2(cy-rr)}V${n2(cy+rr)}" stroke="#3a2418" stroke-width="3" fill="none"/>`).join(''))},
        {z:28,svg:at(x,g,R(X0+L-52,n2(cy-rr-5),42,6,'fill="#b98a55" stroke="#6e4a26"',1.5))}];
    }
    return [{z:45,span:rr+30,svg:at(x,g,fl(`<circle cx="0" cy="${n2(cy)}" r="${n2(rr)}" ${F}/><circle cx="0" cy="${n2(cy)}" r="${n2(rr-5)}" fill="#e9dcc0" stroke="#8a7a5a"/>`
      +Array.from({length:12},(_,i)=>{const t=i*Math.PI/6; return `<circle cx="${n2((rr-2.5)*Math.cos(t))}" cy="${n2(cy+(rr-2.5)*Math.sin(t))}" r="1.3" fill="#3a2418" stroke="none"/>`;}).join('')
      +`<rect x="-21" y="${n2(cy-rr-6)}" width="42" height="7" rx="1.5" fill="#b98a55" stroke="#6e4a26"/>`),1,false)}];
  }
  /* Indian tabla: the dayan (the small wooden drum, the player's right) and the bayan (the larger metal bowl, the left), each on
     its ring cushion on the floor before the seated player, the black syahi patch on their heads */
  if(id==='tabla'){
    const cush=(X,r)=>`<ellipse cx="${X}" cy="-7" rx="${r+5}" ry="7" fill="#8e1b1b" stroke="#4a0d0d"/><path d="M${X-r-3},-8Q${X},-2 ${X+r+3},-8" stroke="#d7b54a" stroke-width="1" fill="none"/>`;
    const dayan=X=>{ let st=''; for(let i=0;i<7;i++){ const xx=X-13+i*26/6; st+=`M${n2(xx)},-62L${n2(X-15+i*5)},-14`; }
      return cush(X,16)+`<path d="M${X-14},-64Q${X-18},-38 ${X-16},-12H${X+16}Q${X+18},-38 ${X+14},-64Z" fill="#7a4a24" stroke="#3a2418"/><path d="${st}" stroke="#3a2418" stroke-width="1.2" fill="none"/>`
        +[-11,-4,4,11].map(dx=>`<rect x="${X+dx-2.4}" y="-34" width="4.8" height="9" rx="2" fill="#5a3d22" stroke="#2a1a0e" stroke-width=".6"/>`).join('')
        +`<ellipse cx="${X}" cy="-64" rx="15" ry="4" fill="#e9dcc0" stroke="#8a7a5a"/><ellipse cx="${X}" cy="-64" rx="6.5" ry="1.7" fill="#111" stroke="none"/>`; };
    const bayan=X=>cush(X,24)+`<path d="M${X-24},-50Q${X-30},-22 ${X-14},-10H${X+14}Q${X+30},-22 ${X+24},-50Z" fill="#b87333" stroke="#6a3d18"/><path d="M${X-20},-40Q${X},-34 ${X+20},-40" stroke="#e0a868" stroke-width="1.6" fill="none"/>`
      +`<ellipse cx="${X}" cy="-50" rx="24" ry="5.6" fill="#e9dcc0" stroke="#8a7a5a"/><ellipse cx="${X+7}" cy="-50" rx="8" ry="2" fill="#111" stroke="none"/>`;
    if(side) return [{z:28,span:70,svg:at(x+dir*56,g,bayan(14)+dayan(-6))}];
    return [{z:45,span:70,svg:at(x,g,fl(dayan(-30)+bayan(34)),1,false)}];
  }
  if(id==='djembe'){
    const H=136, r=34;
    let rope=''; for(let i=0;i<10;i++){ const xx=-r+2+i*(2*r-4)/9; rope+=`M${n2(xx)},${-H+8}L${n2(xx*0.45)},${-H+62}`; }
    const d=`<path d="M${-r},${-H}Q${-r+2},${-H+46} -13,${-H+66}Q-11,-40 -24,-4H24Q11,-40 13,${-H+66}Q${r-2},${-H+46} ${r},${-H}Z" ${F}/>`
      +`<path d="${rope}" stroke="#e8dcc0" stroke-width="1.2" fill="none"/><path d="M${-r-1},${-H+8}H${r+1}M-15,${-H+62}H15" stroke="#1d1d1d" stroke-width="2.4" fill="none"/>`
      +`<path d="M-18,-26H18" stroke="${shade(c,-0.35)}" stroke-width="2" fill="none"/><ellipse cx="0" cy="${-H}" rx="${r+1}" ry="7" fill="#e9dcc0" stroke="#8a7a5a"/>`;
    if(side) return [{z:28,span:60,svg:at(x+dir*50,g,d)}];
    return [{z:45,span:r+6,svg:at(x,g,d,1,false)}];
  }
  switch(id){
    case 'chair': return side
      ?[{z:-1,svg:R(x-dir*20-3.5,y-64,7,g-y+64,F)+R(x+dir*20-3.5,sy+6,7,g-sy-6,F)+R(x-27,sy,54,8,F,2)+R(x-dir*20-5,y-64,10,34,D,3)}]
      :[{z:-1,svg:R(x-24,y-68,7,g-y+68,F)+R(x+17,y-68,7,g-y+68,F)+R(x-24,y-66,48,30,D,4)+R(x-28,sy,56,8,F,2)+R(x-26,sy+6,6,g-sy-6,F)+R(x+20,sy+6,6,g-sy-6,F)}];
    case 'beachchair': {   /* low folding deck chair: reclined striped sling on a crossed wooden frame, seat pinned to the pelvis */
      const W='#b98a55', frame=dd=>`<path d="${dd}" fill="none" stroke="#6e4a26" stroke-width="7.4" stroke-linecap="round"/><path d="${dd}" fill="none" stroke="${W}" stroke-width="5" stroke-linecap="round"/>`;
      if(!side) return [{z:-1,span:44,svg:frame(`M${n2(x-34)},${n2(y-78)}V${n2(g)}M${n2(x+34)},${n2(y-78)}V${n2(g)}M${n2(x-34)},${n2(g-4)}H${n2(x+34)}`)+R(x-30,y-76,60,g-y+52-(g-sy)+8,F,3)
        +[-20,-6,8].map(k=>R(x+k,y-76,7,g-y+52-(g-sy)+8,'fill="#fff" fill-opacity=".85" stroke="none"')).join('')}];
      const sling=`M${n2(x-dir*56)},${n2(y-74)}Q${n2(x-dir*22)},${n2(sy+10)} ${n2(x+dir*2)},${n2(sy+6)}L${n2(x+dir*46)},${n2(sy-2)}`;
      return [{z:-1,span:70,svg:frame(`M${n2(x-dir*60)},${n2(y-80)}L${n2(x+dir*34)},${n2(g)}M${n2(x+dir*50)},${n2(sy-6)}L${n2(x-dir*44)},${n2(g)}`)
        +`<path d="${sling}" fill="none" stroke="${e}" stroke-width="9.4" stroke-linecap="round"/><path d="${sling}" fill="none" stroke="${c}" stroke-width="7" stroke-linecap="round"/><path d="${sling}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="7" stroke-dasharray="9 11"/>`}]; }
    case 'micstand': {   /* an empty stand on the floor in front of the character, up to about shoulder height; behind the arms so a hand can rest on it */
      const h=Math.max(150,Math.min(300,g-y+96)), X=side?x+dir*54:x;
      const pole=dd=>`<path d="${dd}" fill="none" stroke="${e}" stroke-width="5.6" stroke-linecap="round"/><path d="${dd}" fill="none" stroke="${c}" stroke-width="3.4" stroke-linecap="round"/>`;
      return [{z:45,span:side?90:30,svg:at(X,g,pole(`M0,-16L-24,-1M0,-16L24,-1M0,-16V-3`)+pole(`M0,-16V${-h}`)
        +`<rect x="-4" y="${n2(-h*0.56)}" width="8" height="12" rx="2" ${Mt}/>`
        +`<path d="M0,${-h}l-9,-9" fill="none" stroke="${e}" stroke-width="5" stroke-linecap="round"/><path d="M-12.5,-${h+5.5}a5,5 0 1 0 7,-7" fill="none" stroke="#111" stroke-width="2.6" stroke-linecap="round"/><circle cx="0" cy="${-h}" r="3" ${Mt}/>`)}]; }
    case 'keyboard': {   /* electronic keyboard on a folding X stand. It stands on the floor at about waist height, lower for a seated player. */
      const h=Math.max(130,Math.min(215,g-y+12)), tube=dd=>`<path d="${dd}" fill="none" stroke="#111" stroke-width="6.4" stroke-linecap="round"/><path d="${dd}" fill="none" stroke="#3a3f45" stroke-width="4" stroke-linecap="round"/>`;
      if(side){   /* seen from its end: the slab in section, the stand edge-on */
        const X=x+dir*64;
        return [{z:28,span:110,svg:at(X,g,tube(`M0,${-h+12}V-3M-20,-3H20M-15,${-h+13}H15`)
          +`<path d="M-20,${-h}H16Q20,${-h} 20,${-h+4}V${-h+11}H-20Z" ${F}/><rect x="-20" y="${-h-2.5}" width="26" height="4" rx="1" fill="#fff" stroke="#555" stroke-width=".8"/><rect x="-8" y="${-h-4}" width="14" height="3" rx="1" fill="#161616" stroke="none"/>`)}];
      }
      /* front view: the keyboard is between the viewer and the player, so it is drawn in front */
      const W2=150, kw=276, n=28; let keys='';
      for(let i=1;i<n;i++) keys+=`M${n2(-kw/2+kw*i/n)},${-h+8}V${-h+22}`;
      let blacks=''; for(let i=0;i<n;i++){ if([0,1,3,4,5].includes(i%7)) blacks+=`<rect x="${n2(-kw/2+kw*(i+1)/n-3)}" y="${-h+8}" width="6" height="8.5" fill="#161616" stroke="none"/>`; }
      const stand=tube(`M-104,-3L92,${-h+26}M104,-3L-92,${-h+26}M-118,-3H-88M88,-3H118M-108,${-h+27}H-76M76,${-h+27}H108`)+`<circle cx="0" cy="${n2((-h+26-3)/2)}" r="4.5" ${Mt}/>`
        ;
      const slab=`<g transform="translate(0 ${-2*h+26}) scale(1 -1)"><rect x="${-W2}" y="${-h}" width="${W2*2}" height="26" rx="5" ${F}/><rect x="${-kw/2}" y="${-h+8}" width="${kw}" height="14" fill="#fff" stroke="#555" stroke-width=".8"/><path d="${keys}" stroke="#777" stroke-width=".7" fill="none"/>${blacks}`
        +`<rect x="-26" y="${-h+2}" width="52" height="4.5" rx="1" fill="#7fd0e6" stroke="none"/>`+[-120,-104,-88,88,104,120].map(k=>`<circle cx="${k}" cy="${-h+4.3}" r="1.8" fill="#b4bcc4" stroke="none"/>`).join('')+'</g>';
      /* controls strip along the lower edge, redrawn on the front layer */
      const panel=`<path d="M${-W2},${n2(-h+18.5)}H${W2}V${-h+21}Q${W2},${-h+26} ${W2-5},${-h+26}H${-W2+5}Q${-W2},${-h+26} ${-W2},${-h+21}Z" ${F}/><rect x="-26" y="${n2(-h+19.5)}" width="52" height="4.5" rx="1" fill="#7fd0e6" stroke="none"/>`+[-120,-104,-88,88,104,120].map(k=>`<circle cx="${k}" cy="${n2(-h+21.7)}" r="1.8" fill="#b4bcc4" stroke="none"/>`).join('');
      /* keys and the top edge sit behind the arms, so the hands rest on them; the stand and the controls strip are in front of the hands */
      const fl=b=>o.flip?`<g transform="scale(-1 1)">${b}</g>`:b;   /* a mirrored player gets a mirrored keyboard */
      return [{z:45,span:W2+10,svg:at(x,g,fl(slab),1,false)},{z:90,svg:at(x,g,fl(stand+panel),1,false)}]; }   /* the keyboard itself is flipped top to bottom: keys along the top edge, controls below */
    case 'drums': {   /* the throne is pinned to the pelvis; the kit stands in front of the drummer, in side or front view. The colour is only the drum shells. */
      const seat=g-sy, H='fill="#f3ead8" stroke="#5f6870"', K='#d7b54a', KS='#8c7220';
      const stand=dd=>`<path d="${dd}" fill="none" stroke="#5f6870" stroke-width="4" stroke-linecap="round"/><path d="${dd}" fill="none" stroke="#b4bcc4" stroke-width="2" stroke-linecap="round"/>`;
      const throne=`<g transform="translate(${n2(x)} ${sy})">${stand(`M0,8V${n2(seat-4)}M0,${n2(seat*0.55)}L-20,${n2(seat)}M0,${n2(seat*0.55)}L20,${n2(seat)}`)}<rect x="-24" y="0" width="48" height="10" rx="5" fill="#2b2b2b" stroke="#111"/></g>`;
      /* a drum seen side-on: coloured shell between two metal hoops */
      const drum=(w,h)=>`<rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" ${F}/><rect x="${-w/2-2}" y="${-h/2-3}" width="${w+4}" height="4" rx="1.5" ${Mt}/><rect x="${-w/2-2}" y="${h/2-1}" width="${w+4}" height="4" rx="1.5" ${Mt}/>`+[-0.3,0,0.3].map(k=>`<rect x="${n2(w*k-1.2)}" y="-4" width="2.4" height="8" ${Mt} stroke-width=".6"/>`).join('');
      const put=(X,Y,r,body)=>`<g transform="translate(${X} ${Y}) rotate(${r})">${body}</g>`;
      const cym=(X,Y,r,rx)=>put(X,Y,r,`<ellipse cx="0" cy="0" rx="${rx}" ry="${n2(rx*0.11)}" fill="${K}" stroke="${KS}"/><circle cx="0" cy="-2" r="2.6" fill="${K}" stroke="${KS}" stroke-width=".8"/>`);
      if(!side){   /* front view: the kit faces the viewer and stands in front of the drummer */
        const head=(w)=>`<ellipse cx="0" cy="0" rx="${n2(w/2)}" ry="${n2(w*0.13)}" fill="#f3ead8" stroke="#5f6870"/>`;
        /* a drum seen from the front and a little above: coloured shell, pale head on top */
        const tom=(X,Y,w,h,r)=>put(X,Y,r||0,`<path d="M${n2(-w/2)},0V${n2(h)}A${n2(w/2)},${n2(w*0.13)} 0 0 0 ${n2(w/2)},${n2(h)}V0Z" ${F}/><path d="M${n2(-w/2)},${n2(h*0.5)}A${n2(w/2)},${n2(w*0.13)} 0 0 0 ${n2(w/2)},${n2(h*0.5)}" fill="none" stroke="${e}" stroke-opacity=".5"/>`+[-0.32,0,0.32].map(k=>`<rect x="${n2(w*k-1.2)}" y="${n2(h*0.3)}" width="2.4" height="${n2(h*0.4)}" ${Mt} stroke-width=".6"/>`).join('')+head(w));
        const kit=stand('M-96,0L-104,-212M-102,-16L-118,0M-102,-16L-84,0')+cym(-104,-214,6,48)                 /* ride */
          +stand('M118,0V-196M118,-10L102,0M118,-10L134,0')+cym(118,-190,0,32.4)+cym(118,-195,0,32.4)            /* hi-hat */
          +stand('M52,-126L78,-262')+cym(78,-264,-8,42)                                                          /* crash */
          +stand('M-140,-60V0M-84,-60V0')+tom(-112,-115,64.4,80.5)                                                   /* floor tom */
          +stand('M-24,-145V-168M26,-145V-166')+tom(-32,-196,52.9,32.2,-4)+tom(34,-197,57.5,34.5,4)                      /* rack toms */
          +stand('M70,-112L56,0M70,-112L84,0')+tom(70,-128,50,16)                                                /* snare */
          +`<circle cx="0" cy="-73.6" r="73.6" fill="#2b2b2b" stroke="#111"/><circle cx="0" cy="-73.6" r="65.5" fill="#f3ead8" stroke="#5f6870"/><circle cx="0" cy="-73.6" r="23" fill="none" stroke="#b9b29c" stroke-width="1.2"/>`
          +[0,45,90,135,180,225,270,315].map(a=>{const r=a*Math.PI/180; return `<rect x="-2" y="-4" width="4" height="8" transform="translate(${n2(69.6*Math.cos(r))} ${n2(-73.6+69.6*Math.sin(r))}) rotate(${a+90})" ${Mt} stroke-width=".6"/>`;}).join('')
          +stand('M-60,-25L-76,0M60,-25L76,0');                                                                   /* bass drum: we see its front head, so no shell colour here */
        return [{z:-1.5,svg:throne},{z:90,span:170,svg:at(x,g,o.flip?`<g transform="scale(-1 1)">${kit}</g>`:kit,1,false)}];   /* a mirrored drummer gets a mirrored kit */
      }
      const back=stand('M24,0V-196M24,-10L8,0M24,-10L40,0')+cym(24,-190,0,32.4)+cym(24,-195,0,32.4)
        +stand('M176,0L170,-210M172,-14L158,0M172,-14L190,0')+cym(170,-212,8,48)
        +stand('M150,-40V0M196,-40V0')+put(173,-80,0,drum(52.9,85.1));                                  /* hi-hat, ride cymbal, floor tom */
      const front=stand('M112,-128L128,-262')+cym(128,-264,-10,42)                                   /* crash cymbal */
        +`<rect x="78" y="-146.6" width="69" height="142.6" ${F}/><rect x="73" y="-151" width="8" height="151" rx="2" fill="#2b2b2b" stroke="#111"/><rect x="144" y="-151" width="8" height="151" rx="2" fill="#2b2b2b" stroke="#111"/>`
        +[-115,-76,-37].map(yy=>`<rect x="108" y="${yy}" width="8" height="3" ${Mt} stroke-width=".6"/>`).join('')+stand('M84,-6L70,0M141,-6L157,0')
        +stand('M100,-147V-170M134,-147V-166')+put(100,-188,-14,drum(50.6,29.9))+put(146,-182,-8,drum(55.2,34.5))   /* bass drum and two rack toms */
        +stand('M52,-132L40,0M52,-132L64,0M52,-132V-60')+put(52,-142,0,drum(44,15))                          /* snare on its stand */
        +`<path d="M46,-3H76L78,-9" fill="none" stroke="#333" stroke-width="4" stroke-linecap="round"/><path d="M70,-6L75,-58" stroke="#5f6870" stroke-width="2.4" fill="none"/><circle cx="75" cy="-60" r="5" ${H}/>`;
      return [{z:-1.5,svg:throne},{z:-1,span:230,svg:at(x,g,back)},{z:28,svg:at(x,g,front)}]; }
    case 'piano': {   /* the stool is pinned to the pelvis; the piano stands in front of the player, keyboard toward them, always seen from the side */
      const seat=g-sy, W='#b98a55';
      const bench=R(x-26,sy,52,9,'fill="#7a1f1f" stroke="#3d0f0f"',3)+R(x-24,sy+8,48,6,`fill="${c}" stroke="${e}"`)+R(x-21,sy+13,5,seat-13,`fill="${c}" stroke="${e}"`)+R(x+16,sy+13,5,seat-13,`fill="${c}" stroke="${e}"`);
      /* behind the player: pedals and keys (the hands go over them) */
      const back=`<path d="M108,-128L120,-22M100,-128L88,-22" stroke="${e}" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M84,-16H126" stroke="#e2b23a" stroke-width="5" stroke-linecap="round" fill="none"/>`
        +`<path d="M40,-170Q40,-178 48,-178H92V-156H40Z" ${F}/>`   /* only the strip the keys sit in stays behind the hands */
        +R(44,-166,44,9,'fill="#fff" stroke="#555"')+`<path d="M52,-166v9M60,-166v9M68,-166v9M76,-166v9" stroke="#555" stroke-width=".8" fill="none"/><path d="M48,-169H86" stroke="#111" stroke-width="3" fill="none"/>`;
      /* in front of the player: lid, prop stick, music desk, the case and the key bed */
      const front=`<path d="M112,-192L452,-318L462,-312L130,-190Z" ${F}/><path d="M300,-192L330,-270" stroke="${e}" stroke-width="4" stroke-linecap="round" fill="none"/>`
        +`<path d="M94,-194L102,-226" stroke="${e}" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M94,-194L102,-226" stroke="${W}" stroke-width="3" stroke-linecap="round" fill="none"/>`
        +`<path d="M86,-192H440Q470,-192 470,-162V-142Q470,-128 452,-128H86Z" ${F}/>`
        +`<path d="M40,-157H92V-128H48Q40,-128 40,-136Z" ${F}/>`;   /* key bed: in front of the player, whose legs go under it */
      const legs=R(66,-130,14,124,F,3)+R(424,-130,14,124,F,3)+`<circle cx="73" cy="-5" r="5" ${Mt}/><circle cx="431" cy="-5" r="5" ${Mt}/>`;   /* in front of the player's legs */
      return [{z:-1.5,svg:bench},{z:-1,span:520,svg:at(x,g,back)},{z:34,svg:at(x,g,legs)},{z:90,svg:at(x,g,front)}]; }
    case 'stool': { const legs=`M${n2(x-12)},${sy+6}L${n2(x-21)},${n2(g)}M${n2(x+12)},${sy+6}L${n2(x+21)},${n2(g)}M${n2(x)},${sy+6}V${n2(g)}`;
      return [{z:-1,svg:tube(legs,4.4)+R(x-17,(sy+g)/2,34,4,D,2)+R(x-20,sy,40,8,F,4)}]; }
    case 'desk': { const X=side?x+dir*74:x, w=side?52:82, h=150;   /* a real desk height: about 75 cm */
      return [{z:90,span:side?130:w,svg:R(X-w+6,g-h+6,6,h-6,Mt)+R(X+w-12,g-h+6,6,h-6,Mt)+(side?'':R(X-w+10,g-h+8,w*2-20,46,D))+R(X-w+10,g-h+22,w*2-20,6,D)+R(X-w,g-h,w*2,10,F,2)}]; }
    case 'stroller': { const X=side?x+dir*170:x+(o.flip?-1:1)*(o.hw+112);
      return side?[{z:90,span:260,svg:at(X,g,`<path d="M-30,-70L-56,-104" stroke="#333" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M-62,-102L-50,-106" stroke="#111" stroke-width="6" stroke-linecap="round" fill="none"/><path d="M-22,-36L-24,-14M22,-36L24,-14M-22,-36L24,-14" stroke="#555" stroke-width="3" fill="none"/><path d="M-32,-72H32Q32,-36 0,-34Q-32,-36 -32,-72Z" ${F}/><path d="M-2,-72A34,34 0 0 1 32,-106L32,-72Z" ${D}/>`+wheel(-24,-13,13,3)+wheel(24,-13,13,3),2)}]
        :[{z:-1,span:o.hw+180,svg:at(X,g,`<path d="M-22,-104H22" stroke="#111" stroke-width="6" stroke-linecap="round" fill="none"/><path d="M-22,-104L-24,-70M22,-104L24,-70" stroke="#333" stroke-width="4" fill="none"/><ellipse cx="-24" cy="-13" rx="4.5" ry="13" ${T}/><ellipse cx="24" cy="-13" rx="4.5" ry="13" ${T}/><path d="M-26,-112Q0,-128 26,-112V-78H-26Z" ${D}/><rect x="-28" y="-80" width="56" height="48" rx="8" ${F}/><path d="M-22,-34V-20M22,-34V-20" stroke="#555" stroke-width="3" fill="none"/>`,2,false)}]; }
    case 'skateboard': {   /* the character stands on the deck, so the wheels (not the feet) are on the floor */
      const wh=(cx)=>`<circle cx="${cx}" cy="9.5" r="5.5" fill="#f1ede0" stroke="#5f6870"/><circle cx="${cx}" cy="9.5" r="1.6" ${Mt} stroke-width=".6"/>`;
      return side
        ?[{z:19,bottom:g+15,span:70,svg:at(x,g,`<path d="M-38,5.5v3M38,5.5v3" stroke="#5f6870" stroke-width="5" fill="none"/>${wh(-38)}${wh(38)}<path d="M-64,-7Q-58,0 -48,0H48Q58,0 64,-7L66,-4Q60,5.5 48,5.5H-48Q-60,5.5 -66,-4Z" ${F}/><path d="M-62,-6Q-57,0 -48,0H48Q57,0 62,-6" fill="none" stroke="#222" stroke-width="1.6"/>`)}]
        :[{z:19,bottom:g+15,span:20,svg:at(x,g,`<path d="M-15,8H15" stroke="#5f6870" stroke-width="4" fill="none"/><rect x="-19" y="4" width="7" height="11" rx="3" fill="#f1ede0" stroke="#5f6870"/><rect x="12" y="4" width="7" height="11" rx="3" fill="#f1ede0" stroke="#5f6870"/><rect x="-13" y="0" width="26" height="5.5" rx="2.5" ${F}/><path d="M-12,0.6H12" stroke="#222" stroke-width="1.6" fill="none"/>`,1,false)}]; }
    case 'skis': {   /* standing on a pair of skis: tips curl up in front; seen from the front, the tips come toward the viewer */
      const fx=n2(Math.max(10,(o.hw||24)*0.55));
      const ski=(dx,dy,f)=>`<path d="M${-200+dx},${dy}H${168+dx}Q${192+dx},${dy} ${202+dx},${dy-15}L${208+dx},${dy-12}Q${198+dx},${dy+6} ${168+dx},${dy+6}H${-200+dx}Q${-205+dx},${dy+6} ${-205+dx},${dy+3}Q${-205+dx},${dy} ${-200+dx},${dy}Z" ${f}/>`;
      return side
        ?[{z:19,bottom:g+6,span:205,svg:at(x,g,ski(-12,-2,D)+ski(0,0,F)+R(-20,-7,40,7,T,2)+`<path d="M-160,3H150" stroke="#fff" stroke-opacity=".5" stroke-width="1.6" fill="none"/>`)}]
        :[{z:19,bottom:g+6,span:fx+10,svg:at(x,g,[-fx,+fx].map(X=>`<path d="M${X-8},-2H${X+8}V16Q${X+8},28 ${X},30Q${X-8},28 ${X-8},16Z" ${F}/><rect x="${X-9}" y="-5" width="18" height="7" rx="2" ${T}/><path d="M${X},2V24" stroke="#fff" stroke-opacity=".5" stroke-width="1.6" fill="none"/>`).join(''),1,false)}]; }
    case 'snowboard': {   /* both feet on one board, across the stance: long from the front, end-on in profile */
      const fx=n2(Math.max(14,(o.hw||24)*0.75));
      return side
        ?[{z:19,bottom:g+8,span:32,svg:at(x,g,`<rect x="-30" y="0" width="60" height="8" rx="4" ${F}/><rect x="-22" y="-6" width="44" height="7" rx="2" ${T}/>`)}]
        :[{z:19,bottom:g+8,span:170,svg:at(x,g,`<path d="M-150,0H150Q168,0 170,-10L176,-8Q172,8 150,8H-150Q-172,8 -176,-8L-170,-10Q-168,0 -150,0Z" ${F}/><path d="M-120,4H-40M40,4H120" stroke="#fff" stroke-opacity=".6" stroke-width="2.4" fill="none"/>`
            +[-fx,fx].map(X=>R(X-13,-6,26,7,T,2)).join(''),1,false)}]; }
    case 'scooter': return side
      ?[{z:24,span:150,svg:at(x,g,wheel(-66,-22,22,5)+wheel(80,-22,22,5)+tube('M-58,-24H58L80,-22',7)+`<path d="M80,-22L66,-236" stroke="#5f6870" stroke-width="8" stroke-linecap="round" fill="none"/><path d="M80,-22L66,-236" stroke="#b4bcc4" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M54,-238H78" stroke="#111" stroke-width="8" stroke-linecap="round" fill="none"/>`)}]
      :[{z:33,span:60,svg:at(x,g,`<ellipse cx="0" cy="-22" rx="6" ry="22" ${T}/>`+R(-16,-30,32,8,F,3)+`<path d="M0,-30V-236" stroke="#5f6870" stroke-width="8" fill="none"/><path d="M0,-30V-236" stroke="#b4bcc4" stroke-width="5" fill="none"/>`,1,false)},
        {z:45,svg:at(x,g,`<path d="M-46,-238H46" stroke="#5f6870" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M-48,-238H-34M34,-238H48" stroke="#111" stroke-width="8" stroke-linecap="round" fill="none"/>`,1,false)}];
    case 'car': { /* the character drives: the seat is pinned to the pelvis, the body shell is in front, and you see them through the window */
      const k=3, X=x-dir*34*k, Y=y+13+38*k;
      const body='M-170,-22V-58Q-168,-70 -150,-72L-100,-76L-66,-112Q-60,-118 -48,-118H52Q64,-118 72,-110L112,-76L156,-70Q170,-66 170,-50V-22Z', w1='M-58,-110L-90,-78H-6V-110Z', w2='M6,-110V-78H96L64,-110Z';
      const wh=cx=>`<circle cx="${cx}" cy="-24" r="24" ${T}/><circle cx="${cx}" cy="-24" r="12" ${Mt}/><circle cx="${cx}" cy="-24" r="3" fill="#5f6870" stroke="none"/>`;
      return [{z:-2,bottom:Y,span:170*k,svg:at(X,Y,`<path d="${body}" fill="${shade(c,-0.55)}" stroke="${e}" stroke-width=".6"/><rect x="10" y="-100" width="12" height="66" rx="5" fill="#3a3f45" stroke="none"/>`,k)},
              {z:95,svg:at(X,Y,`<path d="${body}${w1}${w2}" fill="${c}" fill-rule="evenodd" stroke="${e}" stroke-width=".6"/><path d="${w1}${w2}" fill="#bcdcf0" fill-opacity=".3" stroke="${e}" stroke-width=".6"/><path d="M0,-78V-26M-96,-78V-30M100,-76V-30" stroke="${e}" stroke-width=".6" fill="none"/><rect x="-24" y="-66" width="14" height="4" rx="2" ${Mt} stroke-width=".5"/><rect x="74" y="-66" width="14" height="4" rx="2" ${Mt} stroke-width=".5"/><rect x="158" y="-64" width="12" height="10" rx="3" fill="#FFFF99" stroke="${e}" stroke-width=".6"/><rect x="-170" y="-64" width="8" height="12" rx="2" fill="#CC0000" stroke="${e}" stroke-width=".6"/>`+wh(-100)+wh(104),k)}]; }
  }
  return [];
}
const ITEM_CATS=[['Hand shapes',['hand_closed','hand_open','hand_point','hand_pointback']],['Tools',['wrench','hammer','screwdriver','pliers','paintbrush','flashlight','multimeter','solderingiron','toolbox']],
  ['Kitchen',['fork','knife','spoon','pan','cup','mug','bowl','plate','cake','pizzabox']],['Everyday',['book','newspaper','newspaperfolded','magazine','magazineopen','phone','tablet','keys','balloon','teddy','camera','dslr','camcorder']],
  ['Sports',['beachball','soccerball','basketball','volleyball','football','tennisball','baseball','tennisracket','baseballbat','mitt','skateboard','skis','snowboard','skipole']],
  ['Cleaning',['broom','mop','duster']],
  ['Bags and luggage',['box','bag','purse','briefcase','suitcase']],['Umbrellas and canes',['cane','parasol','umbrella','parasolclosed','umbrellaclosed']],
  /* music: the General MIDI families in GM order (the synths, sound effects, ensembles and the drum kit's own percussion left out;
     the keyboards, mallet instruments, harp, timpani, koto, steel drums and taiko are props), then the rest */
  ['Music · chromatic percussion',['musicbox']],['Music · organ',['accordion','harmonica','bandoneon']],
  ['Music · guitar',['classicalguitar','guitar','jazzguitar','electricguitar']],['Music · bass',['bass']],
  ['Music · strings',['violin','viola','cello','doublebass']],['Music · brass',['trumpet','trombone','tuba','frenchhorn']],
  ['Music · reed',['sopranosax','altosax','tenorsax','barisax','oboe','englishhorn','bassoon','clarinet']],
  ['Music · pipe',['piccolo','flute','recorder','panflute','bottle','shakuhachi','whistle','ocarina']],
  ['Music · ethnic',['sitar','banjo','shamisen','kalimba','bagpipe','shehnai']],['Music · percussive',['handbell','agogo']],
  ['Music · folk',['bouzouki','charango','cuatro','guitarron','erhu','erhubow','guiro','guirostick','kotsuzumi','tamborastick']],
  ['Music · other',['mandolin','concertina','bongos','tambourine','maraca','drumstick','mallet','violinbow','microphone','micstand','boombox']],
  ['Hats',['hat_cap','hat_beanie','hat_sunhat','hat_hardhat','hat_fedora','hat_motohelmet']]];
/* Grip: items that turn with the hand (everything not marked upright or cane) can be held at an angle.
   0° = the item runs along the fingers; positive angles swing its far end away from the body's centre (arm hanging), in 45° steps.
   An item's own `grip` is its default; heldLeftGrip / heldRightGrip override it. */
const GRIPS=[-180,-135,-90,-45,0,45,90,135,180];
/* each item: col = default colour, draw(side, colour). cane:true items are sized to reach the floor. */
const ITEMS = (()=>{
  const F=(c,x)=>`fill="${c}" stroke="${edge(c)}"${x||''}`, M='#b4bcc4', MS='#5f6870', W='#b98a55', WS='#6e4a26';
  const metal=`fill="${M}" stroke="${MS}"`, wood=`fill="${W}" stroke="${WS}"`;
  const handle=(w,y1,attr)=>`<rect x="${-w}" y="-9" width="${w*2}" height="${y1+9}" rx="${Math.min(w,2)}" ${attr}/>`;
  const steam=(x,y)=>[-6,0,6].map((dx,i)=>`<path d="M${x+dx},${y-(i%2)*3}q-4,-6 0,-12t0,-12" fill="none" stroke="#8fa0aa" stroke-opacity=".5" stroke-width="2.6" stroke-linecap="round"/>`).join('');
  /* Violin family, drawn once in violin-sized units and scaled: violin 1, viola 1.18, cello 3.6, double bass 5.4.
     Origin = the hand on the neck. Scroll and peg box with four black tuning pegs, black fingerboard, waisted body with
     C-bouts and corners, f-holes, white bridge, black tailpiece and end button, four strings. */
  const viol=(c,k,o)=>{ o=o||{}; const w=v=>n2(v/k), dk=edge(c), BK='fill="#161616" stroke="#000"';
    const sh=o.bass?'C2.5,22 9.5,26 10.9,33':'C6,22 11.6,24.6 11.6,31';        /* a double bass has sloping shoulders */
    const shM=o.bass?'C-9.5,26 -2.5,22 0,22':'C-11.6,24.6 -6,22 0,22';
    const body=`M0,22${sh}C11.6,35.4 10,37.6 8.7,38.5L9.9,39.8C7.3,42.2 7.2,47.4 10,50.3L8.9,51.7C12.4,53.2 14.2,57 14.2,61.6C14.2,67.8 8,71.4 0,71.4C-8,71.4 -14.2,67.8 -14.2,61.6C-14.2,57 -12.4,53.2 -8.9,51.7L-10,50.3C-7.2,47.4 -7.3,42.2 -9.9,39.8L-8.7,38.5C-10,37.6 -11.6,35.4 ${o.bass?'-10.9,33':'-11.6,31'}${shM}Z`;
    const pegs=[[-1,-13.2],[-1,-9.6],[1,-11.4],[1,-7.8]].map(([sd,y])=>`<rect x="${sd<0?-6.6:2}" y="${y}" width="4.6" height="1.7" rx=".85" ${BK} stroke-width="${w(0.5)}"/>`).join('');
    const fhole=sd=>`<path d="M${sd*4.9},42.6Q${sd*6.6},47.6 ${sd*4.7},52.8" fill="none" stroke="#1d140c" stroke-width="${w(1.1)}" stroke-linecap="round"/><circle cx="${sd*4.5}" cy="42.2" r=".75" fill="#1d140c" stroke="none"/><circle cx="${sd*5.1}" cy="53.2" r=".75" fill="#1d140c" stroke="none"/>`;
    const strings=[-1,-0.34,0.34,1].map(t=>`M${n2(t*1.1)},-6L${n2(t*2.5)},49.6L${n2(t*1.7)},57.4`).join('');
    return `<g transform="scale(${k})" stroke-width="${w(1.3)}" stroke-linejoin="round">`
      +(o.pin?`<path d="M0,71V${71+o.pin}" stroke="#333" stroke-width="${w(2.4)}" stroke-linecap="round" fill="none"/>`:'')
      +pegs+`<path d="M-2.3,-14.6H2.3L1.9,-5.6H-1.9Z" fill="${shade(c,-0.35)}" stroke="${dk}"/><circle cx="0" cy="-16.6" r="3" fill="${shade(c,-0.35)}" stroke="${dk}"/><circle cx="0" cy="-16.6" r="1.1" fill="none" stroke="${dk}" stroke-width="${w(0.8)}"/>`
      +`<path d="${body}" fill="${c}" stroke="${dk}"/><path d="${body}" fill="none" stroke="${shade(c,-0.22)}" stroke-width="${w(0.9)}" transform="translate(0 2.34) scale(0.95)"/>`
      +fhole(-1)+fhole(1)
      +`<path d="M-1.7,-6H1.7L2.9,41H-2.9Z" ${BK} stroke-width="${w(0.6)}"/>`
      +`<path d="M-2.8,57.2H2.8L1.7,68.6H-1.7Z" ${BK} stroke-width="${w(0.6)}"/><circle cx="0" cy="71" r="1.1" ${BK} stroke-width="${w(0.5)}"/>`
      +(o.chin?`<ellipse cx="-7.6" cy="65.4" rx="4.6" ry="3.4" ${BK} stroke-width="${w(0.6)}"/>`:'')
      +`<path d="M-4.1,48.8H4.1L3.5,50.9H-3.5Z" fill="#ffffff" stroke="#8a8a8a" stroke-width="${w(0.6)}"/>`
      +`<path d="${strings}" fill="none" stroke="#e8e2d0" stroke-width="${w(0.5)}"/><path d="M-1.9,-5.8H1.9" stroke="#f1ede0" stroke-width="${w(1)}" fill="none"/></g>`; };
  /* Solid-body electric guitar / bass. o: k scale · nut, joint: where the neck starts and meets the body · head: headstock length ·
     strings · body, guard: outlines · pickups: [y, tilt, x-shift] · bridge: y · knobs: [x,y]. Origin = the hand on the neck. */
  const solid=(c,o)=>{ const k=o.k, w=v=>n2(v/k), dk=edge(c), n=o.strings, hy=o.nut-o.head, maple='#dfc08a', mapleS='#8a6a34', rose='#3a2a1c';
    const tuners=Array.from({length:n},(_,i)=>{const y=n2(hy+4+(o.head-8)*i/(n-1)); return `<rect x="-9.4" y="${n2(y-1)}" width="5" height="2" rx="1" ${metal} stroke-width="${w(0.5)}"/><circle cx="-1.6" cy="${y}" r="1.2" ${metal} stroke-width="${w(0.5)}"/>`;}).join('');
    const frets=Array.from({length:9},(_,i)=>`M-3,${n2(o.nut+(o.joint+6-o.nut)*(1-Math.pow(0.84,i+1))/(1-Math.pow(0.84,10)))}h6`).join('');
    const sx=i=>n2(-2.1+4.2*i/(n-1));
    return `<g transform="scale(${k})" stroke-width="${w(1.3)}" stroke-linejoin="round">`
      +`<path d="M-3,${o.nut}V${hy+8}Q-3,${hy} 3.5,${hy}L${n>4?8.5:10},${hy+5}L5,${o.nut}Z" fill="${maple}" stroke="${mapleS}"/>${tuners}`
      +`<path d="${o.body}" fill="${c}" stroke="${dk}"/><path d="${o.guard}" fill="#f4f4f2" stroke="#8a8a8a" stroke-width="${w(0.8)}"/>`
      +`<rect x="-3" y="${o.nut}" width="6" height="${o.joint+8-o.nut}" fill="${rose}" stroke="#1d140c" stroke-width="${w(0.8)}"/><path d="${frets}" stroke="#cfd4d8" stroke-width="${w(0.7)}" fill="none"/><path d="M-3,${o.nut}h6" stroke="#f1ede0" stroke-width="${w(1.4)}" fill="none"/>`
      +o.pickups.map(([y,t,dx])=>`<rect x="${n2(-5.5+(dx||0))}" y="${y}" width="${dx?5.6:11}" height="3.6" rx="1.2" fill="#161616" stroke="#000" stroke-width="${w(0.5)}" transform="rotate(${t||0} 0 ${y+1.8})"/>`).join('')
      +`<rect x="-6" y="${o.bridge}" width="12" height="4.4" rx="1" ${metal} stroke-width="${w(0.6)}"/>`
      +o.knobs.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="2" ${metal} stroke-width="${w(0.6)}"/>`).join('')
      +`<path d="${Array.from({length:n},(_,i)=>`M${sx(i)},${o.nut}V${o.bridge+2}`).join('')}" stroke="#e8e2d0" stroke-width="${w(n>4?0.45:0.7)}" fill="none"/></g>`; };
  const hat=(id,label,noun)=>({label:label+' (in hand)',noun,phrase:`${/^[aeiou]/.test(noun)?'an':'a'} ${noun}`,verb:'holding',get col(){return HEADWEAR[id].col;},
    draw:(s,c)=>`<g transform="translate(${-s*24} 31)">${headwearSVG(id,false,c)}</g>`});
  /* a furled umbrella lies along the hand: hooked handle in the fist, folded canopy beyond it */
  /* a furled umbrella lies along the hand: hooked handle in the fist, folded canopy beyond it */
  const furled=(k,c,s)=>{const L=n2(96*k); return `<path d="M0,${L}V${n2(L+9)}" stroke="#5b4636" stroke-width="2.4" stroke-linecap="round" fill="none"/><path d="M0,12V-8Q0,-17 ${-s*7},-17Q${-s*13},-17 ${-s*13},-10" fill="none" stroke="#5b4636" stroke-width="3.4" stroke-linecap="round"/><path d="M0,10Q${n2(5+2*k)},22 ${n2(4+k)},${n2(L-12)}L0,${L}L${n2(-4-k)},${n2(L-12)}Q${n2(-5-2*k)},22 0,10Z" ${F(c)}/><path d="M0,12V${n2(L-2)}M${n2(2+k)},24L${n2(1.5+k*0.5)},${n2(L-10)}M${n2(-2-k)},24L${n2(-1.5-k*0.5)},${n2(L-10)}" stroke="${edge(c)}" stroke-width=".8" fill="none"/><path d="M${n2(-5-2*k)},30H${n2(5+2*k)}" stroke="${edge(c)}" stroke-width="2.2" fill="none"/>`;};
  /* open: the canopy top sits 96k above the grip (the furled length), with the same bare tip above it and the same hooked handle below */
  const canopy=(k,c)=>`<path d="M0,${n2(-96*k-9)}V${n2(-96*k)}" stroke="#5b4636" stroke-width="2.4" stroke-linecap="round" fill="none"/><path d="M0,${n2(-96*k)}V8Q0,17 7,17Q13,17 13,10" fill="none" stroke="#5b4636" stroke-width="3" stroke-linecap="round"/><path transform="translate(0 ${n2(40*k)}) scale(${k})" d="M-64,-92Q-60,-132 0,-136Q60,-132 64,-92Q48,-101 32,-92Q16,-101 0,-92Q-16,-101 -32,-92Q-48,-101 -64,-92Z" ${F(c)} stroke-width="${n2(1.3/k)}"/>`;
  /* ── the General MIDI instruments held in the hand (GM programme numbers in brackets), with what plays the props
     (mallets). Origin = the grip point, +y down the fingers, as every item. Woodwinds and brass lie along the hand
     (the mouth end up), the plucked ones lie across it like the guitar (grip 90), the bagpipes and the tuba sit
     across the body like the accordion. ── */
  const art=n=>/^[aeiou]/.test(n)?'an':'a';
  const mi=(label,noun,col,o,draw)=>Object.assign({label,noun,phrase:`${art(noun)} ${noun}`,verb:'holding',col,draw},o||{});
  const sk=(d,w,c,cap)=>`<path d="${d}" fill="none" stroke="${edge(c)}" stroke-width="${n2(w+1.8)}" stroke-linecap="${cap||'round'}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="${cap||'round'}" stroke-linejoin="round"/>`;
  const dot=(x,y,r,f)=>`<circle cx="${n2(x)}" cy="${n2(y)}" r="${r}" ${f}/>`;
  /* the open mouth of a bell (an ellipse cx, cy, rx, ry, turned by rot): the rim, the dark hollow inside it, and its shine */
  const mouth=(c,cx,cy,rx,ry,rot)=>`<g transform="translate(${n2(cx)} ${n2(cy)})${rot?` rotate(${rot})`:''}"><ellipse rx="${n2(rx)}" ry="${n2(ry)}" fill="${shade(c,0.25)}" stroke="${edge(c)}" stroke-width=".8"/><ellipse cy="${n2(ry*0.12)}" rx="${n2(rx*0.8)}" ry="${n2(ry*0.62)}" fill="${shade(c,-0.55)}" stroke="none"/><ellipse cy="${n2(ry*0.3)}" rx="${n2(rx*0.3)}" ry="${n2(ry*0.25)}" fill="#000" fill-opacity=".5" stroke="none"/></g>`;
  const KEY=`fill="${M}" stroke="${MS}" stroke-width=".5"`, HOLE='fill="#161616" stroke="none"';
  /* a woodwind: y0 (mouth end) to y1 (bell end), half-width r (r2 at the bell end: a cone); top: reed · mouthpiece · beak ·
     cap · cut (the shakuhachi's slanted lip); bell: flare · bulb · root; keys / holes: y positions; rings: joints */
  const ww=(c,o)=>{ const {y0,y1,r}=o, r2=o.r2||r, b=o.bellCol||c; let s='';
    if(o.top==='reed') s+=`<path d="M-.8,${y0-o.reed}H.8L1.4,${y0}H-1.4Z" fill="#d8b878" stroke="#8a6a34" stroke-width=".6"/><rect x="${n2(-r*0.7)}" y="${y0-1.6}" width="${n2(r*1.4)}" height="2" ${KEY}/>`;
    if(o.top==='mouthpiece') s+=`<path d="M${n2(-r*0.9)},${y0}L${n2(-r*0.55)},${y0-11}H${n2(r*0.35)}L${n2(r*0.9)},${y0}Z" fill="#161616" stroke="#000" stroke-width=".7"/><rect x="${n2(-r-0.4)}" y="${y0-5}" width="${n2(2*r+0.8)}" height="2.4" ${KEY}/>`;
    if(o.top==='beak') s+=`<path d="M${-r},${y0}V${y0-8}Q${-r},${y0-11} ${n2(-r+2)},${y0-11}H${n2(r-2)}Q${r},${y0-11} ${r},${y0-8}V${y0}Z" ${F(o.beakCol||c)}/><rect x="${n2(-r*0.5)}" y="${y0-4}" width="${r}" height="2" fill="#2a1a0e" stroke="none"/>`;
    if(o.top==='cap') s+=`<rect x="${n2(-r-0.4)}" y="${y0-3}" width="${n2(2*r+0.8)}" height="3" rx="1" ${F(c)}/>`;
    s+=`<path d="M${-r},${y0}H${r}L${r2},${y1}H${-r2}Z" ${F(c)} stroke-width=".9"/>`;
    if(o.top==='cut') s+=`<path d="M${-r},${y0}L${r},${y0+3}" stroke="#2a1a0e" stroke-width="1.2" fill="none"/>`;
    if(o.bell==='flare'){ const R2=r2*(o.fl||2.3); s+=`<path d="M${-r2},${y1-6}Q${-r2},${y1+3} ${n2(-R2)},${y1+5}H${n2(R2)}Q${r2},${y1+3} ${r2},${y1-6}Z" ${F(b)}/>`+mouth(b,0,y1+5,R2,Math.max(1.2,R2*0.28)); }
    if(o.bell==='bulb') s+=`<ellipse cx="0" cy="${n2(y1+r2*2)}" rx="${n2(r2*1.9)}" ry="${n2(r2*2.6)}" ${F(b)}/>`;
    if(o.bell==='root') s+=`<path d="M${-r2},${y1-4}Q${n2(-r2*1.5)},${y1+3} 0,${y1+4}Q${n2(r2*1.5)},${y1+3} ${r2},${y1-4}Z" ${F(c)}/>`;
    for(const y of o.rings||[]) s+=`<rect x="${n2(-r-0.6)}" y="${y-1.2}" width="${n2(2*r+1.2)}" height="2.4" fill="${o.ringCol||M}" stroke="${o.ringCol?edge(o.ringCol):MS}" stroke-width=".5"/>`;
    for(const y of o.keys||[]) s+=dot(0,y,Math.min(1.6,r*0.75),KEY);
    for(const y of o.holes||[]) s+=dot(0,y,Math.min(1.4,r*0.6),HOLE);
    if(o.emb!=null) s+=`<ellipse cx="0" cy="${o.emb}" rx="1" ry="1.6" ${HOLE}/>`;
    return s; };
  /* a saxophone: the neck from the mouthpiece to the body, the body (a cone) down to the bow, the bow, and the bell
     going back up; k its size (alto 1), loop: the baritone's loop in the neck */
  /* the saxophones' necks (2D units at k = 1, y down): from the body's top (0, −32) to the mouthpiece; *end: [x, y, and the
     direction the neck leaves it]. The baritone's goes up, round its loop and on to the mouth. */
  const SAX={neck:'M0,-32Q-3,-42 -14,-44',end:[-14,-44,-0.984,-0.179],loop:'M0,-32V-40Q0,-50 -9,-50Q-17,-50 -17,-43Q-17,-37 -11,-37Q-6,-37 -6,-43',
    bneck:'M-6,-43Q-6,-52 -14,-58',bend:[-14,-58,-0.8,-0.6]};
  const sax=(c,k,o)=>{ o=o||{}; const dk=edge(c), w=v=>n2(v/k);
    const keys=[-22,-14,-6,2,10,18,26].map((y,i)=>dot(i%2?-1.3:1.3,y,1.7,`fill="#f4f0e6" stroke="${dk}" stroke-width="${w(0.5)}"`)).join('');
    return `<g transform="scale(${k})" stroke-width="${w(1)}" stroke-linejoin="round">`
      +(o.loop?sk(SAX.loop,3.2,c):'')+sk(o.loop?SAX.bneck:SAX.neck,2.4,c)
      +(()=>{ const [x,y,ux,uy]=o.loop?SAX.bend:SAX.end, nx=-uy, ny=ux, q=(L,w)=>[n2(x+ux*L+nx*w),n2(y+uy*L+ny*w)].join(',');
        return `<path d="M${q(-1,1.3)}L${q(8,0.8)}L${q(8,-0.8)}L${q(-1,-1.3)}Z" fill="#161616" stroke="#000" stroke-width="${w(0.6)}"/><path d="M${q(1,1.5)}L${q(3,1.5)}L${q(3,-1.5)}L${q(1,-1.5)}Z" fill="${M}" stroke="${MS}" stroke-width="${w(0.4)}"/>`; })()
      +`<path d="M-2.2,-32H2.2L4.6,38H-4.6Z" fill="${c}" stroke="${dk}"/>`
      +sk('M0,36Q0,52 8,52Q16,52 16,38',9,c)
      +`<path d="M11,40L11.5,12H20.5L21,40Z" fill="${c}" stroke="${dk}"/>`
      +`<path d="M11.5,13Q11,5 3,2H29Q21,5 20.5,13Z" fill="${c}" stroke="${dk}"/>`+mouth(c,16,2.2,13,2.6)
      +keys+`<path d="M5,4V30" stroke="${dk}" stroke-width="${w(0.7)}" fill="none"/></g>`; };
  /* the plucked lutes, lying across the hand as the guitar does: o: neck from nut to joint, head, body (a path, or a
     circle: pot), strings, extras */
  const pegRow=(n,x,y0,y1,f)=>Array.from({length:n},(_,i)=>`<rect x="${x-2.2}" y="${n2(y0+(y1-y0)*i/Math.max(1,n-1)-0.9)}" width="4.4" height="1.8" rx=".9" ${f}/>`).join('');
  const GM={
    /* [11] music box: a small wooden box with a brass crank on its side */
    musicbox:mi('Music box','music box','#993300',{plural:'music boxes'},(s,c)=>
      `<rect x="-13" y="1" width="26" height="19" rx="2" ${F(c)}/><path d="M-13,6H13" stroke="${edge(c)}" stroke-width=".9" fill="none"/><rect x="-3" y="2.5" width="6" height="2" rx=".6" fill="#d7b54a" stroke="#8c7220" stroke-width=".5"/>`
      +`<path d="M13,13H17V20" fill="none" stroke="#8c7220" stroke-width="2.6" stroke-linecap="round"/><path d="M13,13H17V20" fill="none" stroke="#d7b54a" stroke-width="1.4" stroke-linecap="round"/>`),
    /* [23] harmonica: across the fingers, the metal covers over the comb's holes */
    harmonica:mi('Harmonica','harmonica','#b4bcc4',{},(s,c)=>
      `<rect x="-15" y="3" width="30" height="10" rx="1.6" ${F(c)}/><rect x="-14" y="6.6" width="28" height="2.8" fill="#3a2a1c" stroke="none"/>`
      +Array.from({length:10},(_,i)=>`<rect x="${n2(-13.2+i*2.75)}" y="7.1" width="1.6" height="1.8" fill="#0e0e0e" stroke="none"/>`).join('')),
    /* [24] bandoneon (the tango accordion): square ends with rows of buttons, bellows between */
    bandoneon:mi('Bandoneon (tango accordion)','bandoneon','#1d1d1d',{upright:true},(s,c)=>{   /* square ends; the buttons on the end caps, facing out to the sides */
      const end=k=>{ const x0=k*13, x1=k*29, xc=k*35;
        let b=''; for(const dy of [-15,-9,-3,3,9,15]) for(const t of [0.2,0.5,0.8]) b+=`<ellipse cx="${n2(x1+k*(0.8+t*4.6))}" cy="${n2(dy*(0.9+0.1*t))}" rx="1.2" ry="1.8" fill="#fff" stroke="#333" stroke-width=".5"/>`;
        return `<path d="M${x0},-22H${x1}V22H${x0}Z" ${F(c)}/><path d="M${x0+k*3},-19H${x1-k*3}V19H${x0+k*3}Z" fill="none" stroke="#c9a04a" stroke-width=".7"/><path d="M${x1},-22L${xc},-19V19L${x1},22Z" fill="${shade(c,0.22)}" stroke="#000"/>${b}`; };
      return `<g transform="translate(${-s*30},-6)"><path d="M-13,-19H13V19H-13Z" fill="#e9e4d6" stroke="#6b6557"/><path d="M-8.7,-19V19M-4.3,-19V19M0,-19V19M4.3,-19V19M8.7,-19V19" stroke="#6b6557" fill="none"/>${end(-1)}${end(1)}</g>`;}),
    /* [25] classical guitar: nylon strings, a wide neck, the slotted headstock and the rosette */
    classicalguitar:mi('Classical guitar (nylon strings)','classical guitar','#E0B070',{handed:true,grip:90,behindArms:true},(s,c)=>
      `<g transform="scale(1.3)" stroke-width="1"><path d="M-5,-50H5L4,-34H-4Z" fill="#5a3d22" stroke="#1d140c"/><rect x="-3" y="-47" width="1.6" height="11" fill="#1d140c" stroke="none"/><rect x="1.4" y="-47" width="1.6" height="11" fill="#1d140c" stroke="none"/>`
      +`<rect x="-3.5" y="-35" width="7" height="84" fill="#3a2a1c" stroke="#1d140c"/><g transform="translate(0 44) scale(1.25) translate(0 -44)"><path d="M0,44C-18,42 -19,58 -15,66C-26,72 -26,106 0,107C26,106 26,72 15,66C19,58 18,42 0,44Z" ${F(c)}/>`
      +`<circle cx="0" cy="68" r="8.5" fill="none" stroke="#2e7d32" stroke-width="2"/><circle cx="0" cy="68" r="6.5" fill="#2a1a0e" stroke="none"/><rect x="-9" y="88" width="18" height="4" fill="#3a2a1c" stroke="none"/></g>`
      +`<path d="M-2,-34V101M-1.2,-34V101M-.4,-34V101M.4,-34V101M1.2,-34V101M2,-34V101" stroke="#f4f0e6" stroke-width=".45" fill="none"/></g>`),
    /* [27] jazz guitar: a big archtop, f-holes, a floating pickguard and a trapeze tailpiece */
    jazzguitar:mi('Jazz guitar (archtop)','jazz guitar','#993300',{handed:true,grip:90,behindArms:true},(s,c)=>
      `<g transform="scale(1.3)" stroke-width="1"><path d="M-5,-50H5L4,-34H-4Z" fill="#161616" stroke="#000"/><rect x="-3" y="-35" width="6" height="84" fill="#3a2a1c" stroke="#1d140c"/>`
      +`<g transform="translate(0 44) scale(1.42) translate(0 -44)"><path d="M0,44C-18,42 -19,58 -15,66C-26,72 -26,106 0,107C26,106 26,72 15,66C19,58 13,48 9,51C6,47 4,44 0,44Z" ${F(c)}/>`
      +`<path d="M0,46C-16,45 -17,58 -13,66C-23,72 -23,103 0,104" fill="none" stroke="${shade(c,0.25)}" stroke-width=".7"/>`
      +`<path d="M-9,72Q-12,78 -9,84Q-6,90 -9,95M9,72Q12,78 9,84Q6,90 9,95" fill="none" stroke="#1d140c" stroke-width="1.3" stroke-linecap="round"/>`
      +`<path d="M5,60L13,62Q16,78 9,86L6,80Z" fill="#2b1a10" stroke="#000" stroke-width=".6"/><rect x="-5" y="68" width="10" height="4" rx="1" fill="#161616" stroke="none"/><rect x="-6" y="86" width="12" height="2" fill="#3a2a1c" stroke="none"/><path d="M-4,96L-2,104H2L4,96Z" fill="#d7b54a" stroke="#8c7220" stroke-width=".6"/></g>`
      +`<path d="M-1.6,-34V100M1.6,-34V100" stroke="#e8e2d0" stroke-width=".6" fill="none"/></g>`),
    /* [58] trombone: the slide along the hand, the bell section beside it, its bell facing the slide's way */
    trombone:mi('Trombone','trombone','#FFCC00',{behindArms:true},(s,c)=>
      sk('M2,-34V-6',2.2,c)+`<rect x="0" y="-38" width="4" height="5" rx="1.4" ${F(c)}/>`
      +sk('M-1,-6V104Q-1,110 3,110Q7,110 7,104V-6',2.2,c)+sk('M-1,-6H7',1.6,c)
      +sk('M2,-6V-30Q2,-40 -6,-40Q-13,-40 -13,-30V22',2.6,c)
      +`<path d="M-15.5,20L-14.5,26Q-14,32 -24,40H-2Q-12,32 -11.5,26L-10.5,20Z" ${F(c)}/>`+mouth(c,-13,40,11,2.6)),
    /* [59] tuba: held upright in front of the body, the bell up, the valves on its side */
    tuba:mi('Tuba','tuba','#FFCC00',{upright:true,plural:'tubas'},(s,c)=>
      `<g transform="translate(${-s*22},-20)">`+sk('M0,40Q0,56 -14,56Q-28,56 -28,40V-30',8,c)+sk('M0,40V-20Q0,-34 12,-34',5,c)
      +`<path d="M-33,-28L-31,-46Q-31,-62 -48,-70H-8Q-25,-62 -25,-46L-23,-28Z" ${F(c)}/>`+mouth(c,-28,-70,20,4.4)
      +[-6,2,10,18].map(y=>`<rect x="2" y="${y}" width="7" height="7" rx="1.6" ${F(c)}/><circle cx="9.5" cy="${y+3.5}" r="1.6" fill="#f4f0e6" stroke="${edge(c)}" stroke-width=".5"/>`).join('')
      +`<rect x="10" y="-37" width="3" height="5" rx="1" fill="#d7d7d7" stroke="#777"/></g>`),
    /* [61] French horn: the coiled tubing round, the bell out to one side, the rotary valves by the hand */
    frenchhorn:mi('French horn','French horn','#E8B84A',{behindArms:true},(s,c)=>
      `<circle cx="0" cy="18" r="20" fill="none" stroke="${edge(c)}" stroke-width="4.6"/><circle cx="0" cy="18" r="20" fill="none" stroke="${c}" stroke-width="2.8"/>`
      +`<circle cx="0" cy="18" r="15" fill="none" stroke="${edge(c)}" stroke-width="3.8"/><circle cx="0" cy="18" r="15" fill="none" stroke="${c}" stroke-width="2.2"/>`
      +sk(`M${s*14},30Q${s*22},40 ${s*30},44`,3,c)+`<path d="M${s*26},38Q${s*31},37 ${s*36},30L${s*48},56Q${s*37},49 ${s*30},50Z" ${F(c)}/>`+mouth(c,s*42,43,4.6,14,s*-25)+``
      +[-4,2,8].map(x=>`<circle cx="${x}" cy="2" r="2.6" ${F(c)}/>`).join('')+sk(`M${-s*12},4L${-s*22},-12`,1.6,c)+`<rect x="${-s*22-2}" y="-17" width="4" height="5" rx="1.2" fill="#d7d7d7" stroke="#777"/>`),
    /* [65–68] the saxophones: soprano straight, the others with their bow and bell */
    sopranosax:mi('Soprano saxophone','soprano saxophone','#D4A017',{behindArms:true},(s,c)=>
      ww(c,{y0:-26,y1:56,r:1.8,r2:4,top:'mouthpiece',bell:'flare',fl:2.2})+[-16,-8,0,8,16,24,32].map((y,i)=>dot(i%2?-1.1:1.1,y,1.5,`fill="#f4f0e6" stroke="${edge(c)}" stroke-width=".5"`)).join('')),
    altosax:mi('Alto saxophone','alto saxophone','#D4A017',{behindArms:true},(s,c)=>sax(c,1)),
    tenorsax:mi('Tenor saxophone','tenor saxophone','#D4A017',{behindArms:true},(s,c)=>sax(c,1.22)),
    barisax:mi('Baritone saxophone','baritone saxophone','#D4A017',{behindArms:true},(s,c)=>sax(c,1.5,{loop:1})),
    /* [69–72] the double reeds and the clarinet */
    oboe:mi('Oboe','oboe','#1d1d1d',{behindArms:true},(s,c)=>ww(c,{y0:-30,y1:64,r:1.9,r2:2.6,top:'reed',reed:9,bell:'flare',fl:1.8,rings:[-14,22],keys:[-24,-8,0,8,16,30,38,46,54]})),
    englishhorn:mi('English horn','English horn','#3a2418',{behindArms:true},(s,c)=>
      `<path d="M0,-34Q0,-40 -5,-44" fill="none" stroke="#777" stroke-width="1.6"/>`+ww(c,{y0:-34,y1:74,r:2.2,r2:2.8,top:'none',bell:'bulb',rings:[-16,26],keys:[-26,-10,-2,6,14,34,42,50,58]})
      +`<g transform="translate(-5 -44) rotate(-35)"><path d="M-.8,-8H.8L1.3,0H-1.3Z" fill="#d8b878" stroke="#8a6a34" stroke-width=".6"/></g>`),
    bassoon:mi('Bassoon','bassoon','#6b2e1f',{behindArms:true},(s,c)=>
      `<path d="M4,-80H10V118H4Z" ${F(c)}/><path d="M-6,-22H1V118H-6Z" ${F(c)}/><rect x="-7" y="96" width="18" height="28" rx="5" ${F(c)}/>`
      +`<rect x="3.4" y="-84" width="7.2" height="5" rx="1" fill="#f4f0e6" stroke="#8a8270"/>`+[-58,-30,0,30].map(y=>`<rect x="3.6" y="${y}" width="6.8" height="2" ${KEY}/>`).join('')
      +[-10,10,30,50].map(y=>dot(-2.5,y,1.3,HOLE)).join('')+[64,74,84].map(y=>dot(7,y,1.5,KEY)).join('')
      +`<path d="M-2.5,-22Q-3,-34 -12,-40Q-18,-44 -20,-50" fill="none" stroke="#777" stroke-width="2" stroke-linecap="round"/><g transform="translate(-20 -50) rotate(-30)"><path d="M-.9,-8H.9L1.4,0H-1.4Z" fill="#d8b878" stroke="#8a6a34" stroke-width=".6"/></g>`),
    clarinet:mi('Clarinet','clarinet','#1d1d1d',{behindArms:true},(s,c)=>ww(c,{y0:-26,y1:68,r:2.4,r2:2.6,top:'mouthpiece',bell:'flare',fl:2.4,rings:[-20,-14,24],keys:[-6,2,10,18,32,40,48,56],holes:[-2,6,14]})),
    /* [73–80] the flutes and pipes */
    piccolo:mi('Piccolo','piccolo','#CCCCCC',{behindArms:true},(s,c)=>ww(c,{y0:-18,y1:38,r:1.5,top:'cap',emb:-12,keys:[0,6,12,20,26,32]})),
    recorder:mi('Recorder','recorder','#C9955B',{behindArms:true},(s,c)=>ww(c,{y0:-26,y1:54,r:2.8,r2:2.2,top:'beak',bell:'flare',fl:1.7,rings:[-14,36],holes:[-6,2,10,18,26,32,42]})),
    panflute:mi('Pan flute','pan flute','#C9A96A',{behindArms:true},(s,c)=>
      Array.from({length:8},(_,i)=>`<rect x="${-16+i*4}" y="0" width="4" height="${36-i*3}" rx="1.6" ${F(c)}/><ellipse cx="${-14+i*4}" cy="1.2" rx="1.2" ry=".8" ${HOLE}/>`).join('')
      +`<rect x="-17" y="8" width="34" height="3" fill="#6b2e1f" stroke="#3a160e" stroke-width=".6"/>`),
    bottle:mi('Bottle (blown across)','bottle','#2E8B57',{},(s,c)=>
      `<path d="M-2.6,-8H2.6V4Q2.6,8 7,11Q10,13 10,18V46Q10,49 7,49H-7Q-10,49 -10,46V18Q-10,13 -7,11Q-2.6,8 -2.6,4Z" fill="${c}" fill-opacity=".85" stroke="${edge(c)}"/><rect x="-3.2" y="-9" width="6.4" height="2.6" rx="1" ${F(c)}/><path d="M-6,18V42" stroke="#fff" stroke-opacity=".45" stroke-width="1.8" stroke-linecap="round" fill="none"/>`),
    shakuhachi:mi('Shakuhachi','shakuhachi','#C8A96A',{behindArms:true},(s,c)=>ww(c,{y0:-34,y1:58,r:3.6,r2:4.2,top:'cut',bell:'root',rings:[-8,16,40],ringCol:shade(c,-0.25),holes:[6,14,22,30]})),
    whistle:mi('Tin whistle','tin whistle','#CCCCCC',{behindArms:true},(s,c)=>ww(c,{y0:-18,y1:38,r:1.8,top:'beak',beakCol:'#1b6b3a',holes:[-6,0,6,14,20,26]})),
    ocarina:mi('Ocarina','ocarina','#CC9966',{},(s,c)=>
      `<path d="M-16,8Q-20,6 -20,10Q-20,14 -14,14Z" ${F(c)}/><ellipse cx="0" cy="13" rx="15" ry="9" ${F(c)}/><ellipse cx="-11" cy="10" rx="1.6" ry="1" ${HOLE}/>`+[[-4,9],[1,8],[6,9],[10,12],[-2,16],[4,16]].map(([x,y])=>dot(x,y,1.3,HOLE)).join('')),
    /* [105–112] from around the world */
    sitar:mi('Sitar','sitar','#8B4513',{handed:true,grip:90,behindArms:true},(s,c)=>
      `<g transform="translate(0 66)">`+`<circle cx="0" cy="-104" r="9" ${F(shade(c,-0.15))}/><rect x="-4.5" y="-100" width="9" height="134" fill="#5a3d22" stroke="#2e1e0f"/>`
      +Array.from({length:14},(_,i)=>`<path d="M-4.5,${n2(-92+i*8)}Q0,${n2(-94+i*8)} 4.5,${n2(-92+i*8)}" stroke="#cfd4d8" stroke-width=".7" fill="none"/>`).join('')
      +pegRow(4,-6.5,-96,-60,KEY)+pegRow(3,6.5,-80,-56,KEY)+`<ellipse cx="0" cy="62" rx="28" ry="30" ${F(c)}/><ellipse cx="0" cy="54" rx="20" ry="16" fill="${shade(c,0.25)}" stroke="${edge(c)}" stroke-width=".7"/>`
      +`<rect x="-6" y="70" width="12" height="3" fill="#f4f0e6" stroke="#8a8270" stroke-width=".5"/><path d="M-1.6,-96V72M0,-96V72M1.6,-96V72" stroke="#e8e2d0" stroke-width=".45" fill="none"/>`+'</g>'),
    banjo:mi('Banjo','banjo','#5a3d22',{handed:true,grip:90,behindArms:true},(s,c)=>
      `<g transform="translate(0 14)">`+`<path d="M-5,-62H5L4,-48H-4Z" ${F(c)}/><rect x="-3" y="-49" width="6" height="80" fill="#3a2a1c" stroke="#1d140c"/>`+pegRow(2,-6.5,-60,-52,KEY)+pegRow(2,6.5,-60,-52,KEY)+`<rect x="3" y="-14" width="4.4" height="1.8" rx=".9" ${KEY}/>`
      +`<circle cx="0" cy="58" r="30" ${metal}/><circle cx="0" cy="58" r="27" fill="#f3ead8" stroke="#b9b29c"/>`+Array.from({length:16},(_,i)=>{const a=i*Math.PI/8; return dot(28.5*Math.cos(a),58+28.5*Math.sin(a),0.9,`fill="#5f6870" stroke="none"`);}).join('')
      +`<rect x="-6" y="62" width="12" height="2.4" fill="#5a3d22" stroke="none"/><path d="M-4,80L-2.6,88H2.6L4,80Z" ${metal}/><path d="M-1.6,-48V82M-.5,-48V82M.5,-48V82M1.6,-48V82M2.6,-12V82" stroke="#e8e2d0" stroke-width=".45" fill="none"/>`+'</g>'),
    shamisen:mi('Shamisen','shamisen','#3a2418',{handed:true,grip:90,behindArms:true},(s,c)=>
      `<g transform="translate(0 84)">`+`<path d="M-2.6,-124L2.6,-124L3,-108L-2.4,-108Z" ${F(c)}/>`+pegRow(2,-5.5,-120,-112,'fill="#f4f0e6" stroke="#8a8270" stroke-width=".5"')+pegRow(1,5.5,-116,-116,'fill="#f4f0e6" stroke="#8a8270" stroke-width=".5"')
      +`<rect x="-2.2" y="-108" width="4.4" height="138" fill="${c}" stroke="${edge(c)}"/><path d="M-14,30Q-15,30 -15,32V54Q-15,58 -11,58H11Q15,58 15,54V32Q15,30 14,30Z" ${F(c)}/><path d="M-12,32H12V55H-12Z" fill="#f3ead8" stroke="#b9b29c" stroke-width=".7"/>`
      +`<rect x="-4" y="47" width="8" height="2" fill="#8a6a34" stroke="none"/><path d="M-1,-110V56M0,-110V56M1,-110V56" stroke="#e8e2d0" stroke-width=".4" fill="none"/>`+'</g>'),
    kalimba:mi('Kalimba','kalimba','#CC9966',{},(s,c)=>
      `<rect x="-15" y="1" width="30" height="30" rx="3" ${F(c)}/><circle cx="0" cy="24" r="3.5" fill="#2a1a0e" stroke="none"/><rect x="-12" y="5" width="24" height="2" ${KEY}/>`
      +[20,16,13,10,10,13,16,20].map((l,i)=>`<rect x="${-11+i*2.9}" y="3" width="1.8" height="${l}" rx=".7" ${KEY}/>`).join('')),
    bagpipe:mi('Bagpipes','bagpipes','#B71C1C',{upright:true,phrase:'bagpipes',plural:'sets of bagpipes'},(s,c)=>
      `<g transform="translate(${-s*14},-34)">`+[[-6,-70],[2,-82],[10,-92]].map(([x,y])=>sk(`M${x},-10L${x+8},${y}`,3.4,'#1d1d1d')+`<rect x="${x+5}" y="${y-5}" width="7" height="5" rx="1" fill="#f4f0e6" stroke="#8a8270" transform="rotate(${n2(Math.atan2(8,-y)*-57.3)} ${x+8} ${y})"/>`).join('')
      +`<path d="M-8,-12L6,-82M2,-14L14,-90" stroke="#CC0000" stroke-width="1" fill="none"/>`
      +`<ellipse cx="0" cy="0" rx="22" ry="16" ${F(c)}/><path d="M-20,-6H20M-21,4H21M-10,-15V15M8,-15V15" stroke="#1b5e20" stroke-width="2.4" fill="none" stroke-opacity=".8"/>`
      +sk('M-14,-10L-26,-28',2,'#1d1d1d')+sk('M-4,14V60',2.8,'#1d1d1d')+`<path d="M-6.5,56L-8,64H0L-1.5,56Z" fill="#1d1d1d" stroke="#000"/></g>`),
    shehnai:mi('Shehnai','shehnai','#2a1a0e',{behindArms:true},(s,c)=>ww(c,{y0:-22,y1:34,r:1.8,r2:3.2,top:'reed',reed:6,bell:'flare',fl:2.8,bellCol:'#D4A017',holes:[-12,-6,0,6,12,18,24]})),
    /* [113] tinkle bell: a handbell */
    handbell:mi('Handbell','handbell','#D4A017',{},(s,c)=>
      `<rect x="-2.6" y="-10" width="5.2" height="14" rx="2" fill="#1d1d1d" stroke="#000"/><path d="M-4,4H4Q5,16 13,26Q15,29 12,30H-12Q-15,29 -13,26Q-5,16 -4,4Z" ${F(c)}/><path d="M-11,26H11" stroke="${shade(c,0.3)}" stroke-width="1.2" fill="none"/>`),
    /* mallets, for the vibraphone, marimba, xylophone, glockenspiel, tubular bells and timpani */
    mallet:mi('Mallet','mallet','#663399',{},(s,c)=>
      `<path d="M0,-10V50" stroke="#6e4a26" stroke-width="3.4" stroke-linecap="round" fill="none"/><path d="M0,-10V50" stroke="#b98a55" stroke-width="2" stroke-linecap="round" fill="none"/><circle cx="0" cy="54" r="5.6" ${F(c)}/>`),
    /* ── folk instruments from around the world (not in General MIDI, except the agogô [114]) ── */
    /* [114] agogô: two cone bells on a bent rod, held by the rod; struck with a drumstick */
    agogo:mi('Agogô (double bell)','agogô','#B4BCC4',{},(s,c)=>
      sk('M-7,16V6Q-7,-2 0,-2Q7,-2 7,6V16',1.8,'#8a929a')
      +`<path d="M-9,14H-5L-1,40H-13Z" ${F(c)}/>`+mouth(c,-7,40,6,1.8)+`<path d="M4,14H10L15,46H-1Z" ${F(c)}/>`+mouth(c,7,46,8,2.2)),
    /* Greek bouzouki: a long neck, a deep round-backed pear body, a pickguard and four double courses */
    bouzouki:mi('Bouzouki (Greek)','bouzouki','#8B4513',{handed:true,grip:90,behindArms:true},(s,c)=>
      `<path d="M-5,-50H5L4,-36H-4Z" fill="#1d1d1d" stroke="#000"/>`+pegRow(4,-6.5,-48,-38,KEY)+pegRow(4,6.5,-48,-38,KEY)
      +`<rect x="-3" y="-37" width="6" height="96" fill="#2a1a0e" stroke="#000"/>`+Array.from({length:12},(_,i)=>`<path d="M-3,${n2(-30+i*7.2)}H3" stroke="#cfd4d8" stroke-width=".5" fill="none"/>`).join('')
      +`<path d="M0,52C-14,54 -27,70 -27,92C-27,112 -14,124 0,124C14,124 27,112 27,92C27,70 14,54 0,52Z" ${F(c)}/>`
      +`<path d="M0,56C-11,58 -23,72 -23,92" fill="none" stroke="#f4f0e6" stroke-width="1.2" stroke-dasharray="1.6 1.6"/><circle cx="0" cy="80" r="7" fill="#2a1a0e" stroke="#f4f0e6" stroke-width="1.4"/>`
      +`<path d="M6,86Q16,90 18,104L8,108Z" fill="#1d1d1d" stroke="#000" stroke-width=".6"/><rect x="-6" y="104" width="12" height="2.6" fill="#f4f0e6" stroke="none"/><path d="M-4,116H4L3,122H-3Z" ${KEY}/>`
      +`<path d="M-1.8,-36V118M-.6,-36V118M.6,-36V118M1.8,-36V118" stroke="#e8e2d0" stroke-width=".4" fill="none"/>`),
    /* Andean charango: a small guitar shape (often armadillo-backed), five double courses */
    charango:mi('Charango (Andean)','charango','#C9955B',{handed:true,grip:90,behindArms:true},(s,c)=>
      `<path d="M-5,-42H5L4,-28H-4Z" fill="#5a3d22" stroke="#1d140c"/>`+pegRow(5,-6.5,-40,-30,KEY)+pegRow(5,6.5,-40,-30,KEY)
      +`<rect x="-3" y="-29" width="6" height="54" fill="#3a2a1c" stroke="#1d140c"/><path d="M0,20C-13,19 -14,30 -11,36C-19,40 -19,62 0,63C19,62 19,40 11,36C14,30 13,19 0,20Z" ${F(c)}/>`
      +`<circle cx="0" cy="36" r="5" fill="#2a1a0e" stroke="#7a1f1f" stroke-width="1.4"/><rect x="-6" y="51" width="12" height="2.6" fill="#3a2a1c" stroke="none"/>`
      +`<path d="M-2,-28V52M-1,-28V52M0,-28V52M1,-28V52M2,-28V52" stroke="#e8e2d0" stroke-width=".35" fill="none"/>`),
    /* Venezuelan cuatro: a small guitar with four nylon strings */
    cuatro:mi('Cuatro (Venezuelan)','cuatro','#D2A26A',{handed:true,grip:90,behindArms:true},(s,c)=>
      `<path d="M-5,-46H5L4,-31H-4Z" fill="#5a3d22" stroke="#1d140c"/>`+pegRow(2,-6.5,-43,-35,KEY)+pegRow(2,6.5,-43,-35,KEY)
      +`<rect x="-3" y="-32" width="6" height="62" fill="#3a2a1c" stroke="#1d140c"/>`+Array.from({length:10},(_,i)=>`<path d="M-3,${n2(-26+i*5.6)}H3" stroke="#cfd4d8" stroke-width=".5" fill="none"/>`).join('')
      +`<path d="M0,24C-15,23 -16,36 -13,43C-22,47 -22,73 0,74C22,73 22,47 13,43C16,36 15,23 0,24Z" ${F(c)}/>`
      +`<circle cx="0" cy="44" r="6" fill="#2a1a0e" stroke="#7a4a24" stroke-width="1.6"/><rect x="-7" y="61" width="14" height="3" fill="#3a2a1c" stroke="none"/>`
      +`<path d="M-1.6,-31V62M-.55,-31V62M.55,-31V62M1.6,-31V62" stroke="#f4f0e6" stroke-width=".4" fill="none"/>`),
    /* Mexican guitarrón: a big, deep-bodied bass guitar with a short neck, from the mariachi band */
    guitarron:mi('Guitarrón (Mexican)','guitarrón','#C9955B',{handed:true,grip:90,behindArms:true},(s,c)=>
      `<g transform="scale(1.3)" stroke-width=".9"><path d="M-5,-48H5L4,-34H-4Z" fill="#3a2418" stroke="#1d140c"/>`+pegRow(3,-6.5,-46,-38,KEY)+pegRow(3,6.5,-46,-38,KEY)
      +`<rect x="-3.4" y="-35" width="6.8" height="64" fill="#3a2a1c" stroke="#1d140c"/>`
      +`<path d="M0,24C-20,22 -30,34 -30,46L-36,56C-40,90 -30,112 0,112C30,112 40,90 36,56L30,46C30,34 20,22 0,24Z" ${F(c)}/>`
      +`<circle cx="0" cy="58" r="10" fill="#2a1a0e" stroke="#3a2418" stroke-width="2.4"/>`
      +`<path d="M-12,86H12V90H-12Z" fill="#3a2a1c" stroke="none"/><path d="M-6,84Q0,80 6,84" stroke="#f4f0e6" stroke-width="1.2" fill="none"/>`
      +`<path d="M-2.4,-34V88M-1.4,-34V88M-.5,-34V88M.5,-34V88M1.4,-34V88M2.4,-34V88" stroke="#e8e2d0" stroke-width=".5" fill="none"/></g>`),
    /* Chinese erhu: two strings on a long rod, the small hexagonal box (python skin) at its foot; held upright, bowed */
    erhu:mi('Erhu (Chinese fiddle)','erhu','#5a2e1a',{behindArms:true},(s,c)=>
      `<path d="M-1.4,-92Q-1.4,-104 4,-104Q8,-104 8,-98" fill="none" stroke="${edge(c)}" stroke-width="3.4" stroke-linecap="round"/><path d="M-1.4,-92Q-1.4,-104 4,-104Q8,-104 8,-98" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`
      +`<path d="M-1.6,-94H1.6V34H-1.6Z" ${F(c)}/>`+[-86,-76].map(y=>`<path d="M-7,${y}H7" stroke="${edge(c)}" stroke-width="2.8" stroke-linecap="round" fill="none"/><path d="M-7,${y}H7" stroke="${shade(c,0.2)}" stroke-width="1.6" stroke-linecap="round" fill="none"/>`).join('')
      +`<path d="M-2.4,-42H2.4" stroke="#e8e2d0" stroke-width="1.6" fill="none"/>`
      +`<path d="M-9,34L-4.5,30H4.5L9,34V46L4.5,50H-4.5L-9,46Z" ${F(c)}/><path d="M-6.5,35L-3,32.4H3L6.5,35V45L3,47.6H-3L-6.5,45Z" fill="#e8e0c8" stroke="#5a4a30" stroke-width=".5"/>`
      +Array.from({length:12},(_,i)=>`<circle cx="${n2(-4.5+(i%4)*3+(Math.floor(i/4)%2)*1.5)}" cy="${n2(35.5+Math.floor(i/4)*4)}" r="1.1" fill="none" stroke="#5a4a30" stroke-width=".45"/>`).join('')
      +`<rect x="-3" y="39" width="6" height="2" fill="#3a2a1c" stroke="none"/><path d="M-.7,-84V40M.7,-76V40" stroke="#e8e2d0" stroke-width=".45" fill="none"/>`),
    /* the erhu's bow: a bamboo stick, slightly bent, its hair passing between the two strings */
    erhubow:mi('Erhu bow','erhu bow','#C8A96A',{},(s,c)=>
      `<path d="M${s*3},-4Q${s*4},54 ${s*3},112" stroke="#f1ede0" stroke-width="1.4" fill="none"/>`
      +`<path d="M0,-8Q${-s*3},54 0,116" stroke="${edge(c)}" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M0,-8Q${-s*3},54 0,116" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/>`
      +[10,40,70,100].map(y=>`<path d="M-1.2,${y}H1.2" stroke="${edge(c)}" stroke-width=".8" fill="none"/>`).join('')+`<path d="M0,-4H${s*3}M0,112H${s*3}" stroke="#3a2a1c" stroke-width="1.4" fill="none"/>`),
    /* Caribbean güiro: a long gourd cut with ridges, held by the finger holes on its back, scraped with its stick */
    guiro:mi('Güiro (Caribbean)','güiro','#C9955B',{},(s,c)=>
      `<path d="M0,-6C-10,-6 -12,6 -11,24C-10,44 -6,58 0,58C6,58 10,44 11,24C12,6 10,-6 0,-6Z" ${F(c)}/>`
      +Array.from({length:14},(_,i)=>{const y=14+i*2.8, w=n2(10.6-Math.pow(i/13,2)*4.5); return `<path d="M${-w},${y}Q0,${y+1.4} ${w},${y}" stroke="${edge(c)}" stroke-width=".7" fill="none"/>`;}).join('')
      +`<ellipse cx="0" cy="2" rx="3" ry="4" fill="#2a1a0e" stroke="none"/><path d="M-6,-2Q0,-6 6,-2" stroke="${shade(c,0.3)}" stroke-width="1.2" fill="none"/>`),
    guirostick:mi('Güiro scraper','güiro scraper','#B98A55',{},(s,c)=>
      `<path d="M0,-6V44" stroke="${edge(c)}" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M0,-6V44" stroke="${c}" stroke-width="1.4" stroke-linecap="round" fill="none"/>`),
    /* Japanese kotsuzumi: an hourglass drum, its two heads laced with orange cords; held by the cords, played on the right shoulder */
    kotsuzumi:mi('Kotsuzumi (Japanese shoulder drum)','kotsuzumi','#1d1d1d',{},(s,c)=>{
      let lace=''; for(let i=0;i<6;i++){const y=-14+i*28/6, y2=y+28/6; lace+=`M-14,${n2(y)}L14,${n2(y2)}M-14,${n2(y2)}L14,${n2(y)}`;}
      return `<g transform="translate(0 20)"><path d="M-14,-14Q-3,-6 -3,0Q-3,6 -14,14H14Q3,6 3,0Q3,-6 14,-14Z" fill="${c}" stroke="#000"/><path d="M-3,-4Q0,-2 3,-4" stroke="#d7b54a" stroke-width=".8" fill="none"/>`
        +`<path d="${lace}" stroke="#E65100" stroke-width="1" fill="none"/><path d="M-6,0H6" stroke="#E65100" stroke-width="3" fill="none"/>`
        +`<ellipse cx="-15" cy="0" rx="3.4" ry="18" fill="#f3ead8" stroke="#8a8270"/><ellipse cx="15" cy="0" rx="3.4" ry="18" fill="#f3ead8" stroke="#8a8270"/><path d="M-15,-18V18M15,-18V18" stroke="#1d1d1d" stroke-width="1.6" fill="none"/></g>`
        +`<path d="M-3,0V8M3,0V8" stroke="#E65100" stroke-width="1.6" fill="none"/>`; }),
    /* the Venezuelan tambora's stick: one strikes the head, the other the wooden pad on its side */
    tamborastick:mi('Tambora stick','tambora stick','#B98A55',{},(s,c)=>
      `<path d="M0,-10V56" stroke="${edge(c)}" stroke-width="4.2" stroke-linecap="round" fill="none"/><path d="M0,-10V56" stroke="${c}" stroke-width="2.8" stroke-linecap="round" fill="none"/>`)
  };
  return Object.assign({
  /* tools */
  wrench:{label:'Wrench',noun:'wrench',plural:'wrenches',phrase:'a wrench',verb:'holding',col:'#999999',draw:(s,c)=>
    `<path d="M-3,-8L3,-8L3,33C9,35 10,42 8,48L4,47L4,40L-4,40L-4,47L-8,48C-10,42 -9,35 -3,33Z" ${F(c)}/>`},
  hammer:{label:'Hammer',noun:'hammer',phrase:'a hammer',verb:'holding',col:'#666666',draw:(s,c)=>
    handle(2.2,36,wood)+`<path d="M-11,29H7Q10,29 10,32V37Q10,40 7,40H-11Z" ${F(c)}/>`},
  screwdriver:{label:'Screwdriver',noun:'screwdriver',phrase:'a screwdriver',verb:'holding',col:'#CC0000',draw:(s,c)=>
    `<path d="M-1.2,12V40L-2,44H2L1.2,40V12Z" ${metal}/><rect x="-4.6" y="-10" width="9.2" height="24" rx="3.5" ${F(c)}/>`},
  pliers:{label:'Pliers',phrase:'a pair of pliers',plural:'pairs of pliers',verb:'holding',col:'#CC0000',draw:(s,c)=>
    [-1,1].map(k=>`<path d="M${k},13L${k*6.5},-12Q${k*5},-14 ${k*3.2},-12L${-k*1.5},13Z" ${F(c)}/><path d="M${-k*3.2},13L${-k*4},31L${-k*0.4},35L${k*0.6},15Z" ${metal}/>`).join('')+`<circle cx="0" cy="14" r="2.6" ${metal}/>`},
  paintbrush:{label:'Paintbrush',noun:'paintbrush',plural:'paintbrushes',phrase:'a paintbrush',verb:'holding',col:'#0066CC',draw:(s,c)=>
    handle(2.2,25,wood)+`<rect x="-3.6" y="24" width="7.2" height="7" ${metal}/><path d="M-3.6,31Q-4.8,39 0,47Q4.8,39 3.6,31Z" ${F(c)}/>`},
  flashlight:{label:'Flashlight',noun:'flashlight',phrase:'a flashlight',verb:'holding',col:'#333333',draw:(s,c)=>
    `<path d="M-8.5,33L-24,74H24L8.5,33Z" fill="#FFFF99" fill-opacity=".4" stroke="none"/><rect x="-4.2" y="-10" width="8.4" height="33" rx="2" ${F(c)}/><path d="M-4.2,22H4.2L8.5,29V33H-8.5V29Z" ${F(c)}/><path d="M-8.5,33H8.5" stroke="#FFCC00" stroke-width="2" fill="none"/>`},
  solderingiron:{label:'Soldering iron',noun:'soldering iron',phrase:'a soldering iron',verb:'holding',col:'#0066CC',draw:(s,c)=>
    `<path d="M0,-11Q${-s*10},-26 ${-s*4},-38T${-s*12},-58" fill="none" stroke="#222" stroke-width="2" stroke-linecap="round"/><rect x="-1.8" y="18" width="3.6" height="26" ${metal}/><path d="M-1.8,44H1.8L0,54Z" ${metal}/><rect x="-4" y="16" width="8" height="5" rx="1" fill="#222" stroke="#000" stroke-width=".8"/><rect x="-4.4" y="-11" width="8.8" height="28" rx="3.6" ${F(c)}/>`},
  toolbox:{label:'Toolbox',noun:'toolbox',plural:'toolboxes',phrase:'a toolbox',verb:'carrying',upright:true,col:'#CC0000',draw:(s,c)=>
    `<path d="M-18,14V4Q-18,0 -14,0H14Q18,0 18,4V14" fill="none" stroke="#111" stroke-width="5.4"/><path d="M-18,14V4Q-18,0 -14,0H14Q18,0 18,4V14" fill="none" stroke="#444" stroke-width="3"/><path d="M-40,26L-34,12H34L40,26Z" ${F(shade(c,-0.18))}/><rect x="-42" y="26" width="84" height="34" rx="3" ${F(c)}/><path d="M-42,34H42" stroke="${edge(c)}" fill="none"/><rect x="-28" y="27" width="9" height="10" rx="1.5" ${metal}/><rect x="19" y="27" width="9" height="10" rx="1.5" ${metal}/>`},
  /* hand shapes — chosen like a held item, but they are not objects: they replace the drawing of the hand (see handShape) */
  hand_closed:{label:'Hand: closed',hand:'closed'},   /* the fist an empty hand used to have; a hand holding an object is always closed */
  hand_rest:{label:'Hand: resting',hand:'rest'},        /* the default for an empty hand, so it is not listed */
  hand_open:{label:'Hand: palm outstretched',hand:'open'},
  hand_point:{label:'Hand: pointing',hand:'point'},
  hand_pointback:{label:'Hand: pointing (back of hand)',hand:'pointback'},
  /* kitchen */
  fork:{label:'Fork',noun:'fork',phrase:'a fork',verb:'holding',col:'#CCCCCC',draw:(s,c)=>
    handle(1.7,30,F(c))+`<path d="M-4.6,29H4.6V46H3V35H0.8V46H-0.8V35H-3V46H-4.6Z" ${F(c)}/>`},
  knife:{label:'Butter knife',noun:'butter knife',plural:'butter knives',phrase:'a butter knife',verb:'holding',col:'#CCCCCC',draw:(s,c)=>
    handle(2.1,20,F(c))+`<path d="M-2.1,19V44Q-2,50 2.6,48Q5.2,40 4.2,19Z" ${F(c)}/>`},
  spoon:{label:'Spoon',noun:'spoon',phrase:'a spoon',verb:'holding',col:'#CCCCCC',draw:(s,c)=>
    handle(1.7,34,F(c))+`<ellipse cx="0" cy="41" rx="5.2" ry="7.2" ${F(c)}/>`},
  pan:{label:'Frying pan',noun:'frying pan',phrase:'a frying pan',verb:'holding',col:'#333333',draw:(s,c)=>
    handle(2.4,28,F(shade(c,-0.2)))+`<circle cx="0" cy="45" r="18" ${F(c)}/><circle cx="0" cy="45" r="14" fill="${shade(c,0.18)}" stroke="none"/>`},
  cup:{label:'Cup',noun:'cup',phrase:'a cup',verb:'holding',upright:true,col:'#FFFFFF',draw:(s,c)=>
    `<g transform="translate(${-s*12},-4)"><path d="M${s*8},-6Q${s*17},-6 ${s*17},2Q${s*17},9 ${s*8},9" fill="none" stroke="${edge(c)}" stroke-width="3.2"/><path d="M-10,-12H10L8,11Q8,13 6,13H-6Q-8,13 -8,11Z" ${F(c)}/></g>`},
  mug:{label:'Mug',noun:'mug',phrase:'a mug',verb:'holding',upright:true,col:'#CC0000',draw:(s,c)=>
    `<g transform="translate(${-s*12},-4)">${steam(0,-20)}<path d="M${s*8},-9Q${s*18},-9 ${s*18},-1Q${s*18},7 ${s*8},7" fill="none" stroke="${edge(c)}" stroke-width="5"/><path d="M${s*8},-9Q${s*18},-9 ${s*18},-1Q${s*18},7 ${s*8},7" fill="none" stroke="${c}" stroke-width="3"/><path d="M-9,-16H9V10Q9,13 6,13H-6Q-9,13 -9,10Z" ${F(c)}/></g>`},
  bowl:{label:'Bowl',noun:'bowl',phrase:'a bowl',verb:'holding',upright:true,col:'#0066CC',draw:(s,c)=>
    `<g transform="translate(${-s*14},-2)">${steam(0,-12)}<path d="M-17,-6H17Q17,12 0,13Q-17,12 -17,-6Z" ${F(c)}/><ellipse cx="0" cy="-6" rx="17" ry="4" fill="#f4d58a" stroke="${edge(c)}"/></g>`},
  plate:{label:'Plate of food',noun:'plate',phrase:'a plate of food',plural:'plates of food',verb:'holding',upright:true,col:'#FFFFFF',draw:(s,c)=>
    `<g transform="translate(${-s*16},0)">${steam(0,-16)}<ellipse cx="0" cy="2" rx="23" ry="5.5" ${F(c)}/><path d="M-13,1Q-12,-11 0,-12Q12,-11 13,1Z" fill="#CC6600" stroke="#7a3d00"/><circle cx="6" cy="-6" r="3.4" fill="#00CC66" stroke="#007a3d" stroke-width=".8"/><circle cx="-6" cy="-4" r="2.6" fill="#CC0000" stroke="#7a0000" stroke-width=".8"/></g>`},
  cake:{label:'Cake',noun:'cake',phrase:'a cake',verb:'carrying',upright:true,col:'#FF66CC',draw:(s,c)=>
    `<g transform="translate(${-s*20},-2)"><ellipse cx="0" cy="2" rx="27" ry="5" fill="#FFFFFF" stroke="#999"/>`+[-11,0,11].map(x=>`<rect x="${x-1.6}" y="-40" width="3.2" height="13" fill="#0066CC" stroke="none"/><ellipse cx="${x}" cy="-44" rx="2.6" ry="4.4" fill="#FFCC00" stroke="none"/>`).join('')+`<rect x="-22" y="-28" width="44" height="29" rx="5" ${F(shade(c,0.55))}/><path d="M-22,-18q5.5,7 11,0t11,0t11,0t11,0V-23Q22,-28 17,-28H-17Q-22,-28 -22,-23Z" fill="${c}" stroke="none"/></g>`},
  pizzabox:{label:'Pizza box',noun:'pizza box',plural:'pizza boxes',phrase:'a pizza box',verb:'carrying',upright:true,col:'#CC9966',draw:(s,c)=>
    `<g transform="translate(${-s*30},-1)"><rect x="-33" y="-10" width="66" height="12" rx="1.5" ${F(c)}/><path d="M-33,-5.5H33" stroke="${edge(c)}" fill="none"/><circle cx="0" cy="-5" r="3.6" fill="#CC0000" stroke="none"/></g>`},
  /* everyday */
  newspaper:{label:'Newspaper (open)',noun:'newspaper',phrase:'a newspaper',verb:'reading',upright:true,col:'#F4F1E8',draw:(s,c,d)=>{   /* a broadsheet held open in front, with a black-and-white photo */
    const x0=s>0?-112:-8, txt=(x,y,w,n)=>Array.from({length:n},(_,i)=>`M${x},${y+i*4.2}h${w}`).join('');
    return `<rect x="${x0}" y="-50" width="120" height="88" fill="${c}" stroke="#8a8578"/><path d="M${x0+60},-50V38" stroke="#b8b3a6" fill="none"/>`
      +`<text x="${x0+60}" y="-39" font-size="10" font-weight="700" font-family="Georgia, 'Times New Roman', serif" text-anchor="middle" fill="#1b1b1b">THE DAILY NEWS</text><path d="M${x0+4},-35h112M${x0+4},-33.6h112" stroke="#1b1b1b" stroke-width=".6" fill="none"/>`
      +`<rect x="${x0+5}" y="-30" width="50" height="5" fill="#1b1b1b"/>`+pressPhoto(d,7,x0+5,-22,50,40,true)
      +`<path d="${txt(x0+5,22,50,4)}${txt(x0+65,-29,50,14)}${txt(x0+65,33.5,50,1)}" stroke="#77736a" stroke-width="1.6" fill="none"/><rect x="${x0+65}" y="-25" width="50" height="4" fill="#1b1b1b" transform="translate(0 -6)"/>`; }},
  newspaperfolded:{label:'Newspaper (folded)',noun:'newspaper',phrase:'a newspaper',verb:'holding',col:'#F4F1E8',draw:(s,c)=>
    `<g transform="translate(${-s*12},6)"><rect x="-14" y="-6" width="28" height="44" rx="1" fill="${c}" stroke="#8a8578"/><path d="M-14,-6l3,2h22l3,-2" fill="none" stroke="#b8b3a6"/><rect x="-11" y="0" width="22" height="4" fill="#1b1b1b"/><path d="M-11,8h22M-11,12h22M-11,16h22M-11,20h12M-11,25h22M-11,29h22M-11,33h17" stroke="#77736a" stroke-width="1.4" fill="none"/></g>`},
  magazine:{label:'Magazine (closed)',noun:'magazine',phrase:'a magazine',verb:'holding',col:'#CC0066',draw:(s,c,d)=>{   /* a glossy cover in full colour; turns with the hand, so it can be held at any angle */
    const x0=-22, music=(()=>{let h=3; for(const ch of String(d&&d.name||'')) h=(h*31+ch.charCodeAt(0))>>>0; return h%4>=2;})();
    return `<g transform="translate(${-s*16},-2)">`+pressPhoto(d,3,x0,-6,44,48,false)+`<rect x="${x0}" y="-17" width="44" height="59" fill="none" stroke="#555"/>`
      +`<rect x="${x0}" y="-17" width="44" height="11" fill="${c}"/><text x="0" y="-8.5" font-size="9.5" font-weight="900" font-family="Helvetica, Arial, sans-serif" text-anchor="middle" fill="#fff" letter-spacing=".4">${music?'MUSIC':'STYLE'}</text>`
      +`<path d="M${x0+4},34h17M${x0+4},37.5h11" stroke="#fff" stroke-width="1.8" fill="none"/></g>`; }},
  magazineopen:{label:'Magazine (open)',noun:'magazine',phrase:'a magazine',verb:'reading',upright:true,col:'#CC0066',draw:(s,c,d)=>{   /* a double-page spread held open in front: colour photo on the left, article on the right */
    const x0=s>0?-98:-8, W=106, H=72, y0=-42, txt=(x,y,w,n)=>Array.from({length:n},(_,i)=>`M${x},${y+i*4}h${w}`).join('');
    return `<rect x="${x0}" y="${y0}" width="${W}" height="${H}" fill="#fdfcf9" stroke="#8a8578"/>`
      +pressPhoto(d,11,x0+3,y0+3,48,H-6,false)
      +`<path d="M${x0+W/2},${y0}V${y0+H}" stroke="#c9c4b8" stroke-width="1.4" fill="none"/>`
      +`<rect x="${x0+57}" y="${y0+5}" width="44" height="6" fill="${c}"/><rect x="${x0+57}" y="${y0+14}" width="30" height="3.5" fill="#333"/>`
      +`<path d="${txt(x0+57,y0+23,20,11)}${txt(x0+81,y0+23,20,6)}${txt(x0+81,y0+55,20,3)}" stroke="#8d8a83" stroke-width="1.4" fill="none"/>`
      +`<rect x="${x0+81}" y="${y0+45}" width="20" height="6" fill="${c}" fill-opacity=".25"/>`; }},
  skis:{label:'Skis',noun:'skis',phrase:'skis',plural:'pairs of skis',verb:'holding',upright:true,col:'#CC0000',draw:(s,c)=>{   /* a pair standing on the ground beside the hand, tips up */
    const x=s>0?-6:-12, e=edge(c);
    return [0,11].map(k=>`<path d="M${x+k},232V-196Q${x+k},-214 ${x+k+5},-222L${x+k+9},-218Q${x+k+9},-206 ${x+k+9},-196V232Z" fill="${c}" stroke="${e}" stroke-width="1.6"/>`).join('')
      +`<rect x="${x-2}" y="120" width="24" height="16" rx="3" fill="#333" stroke="#111"/><path d="M${x+2},-150v300M${x+13},-150v300" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>`; }},
  snowboard:{label:'Snowboard',noun:'snowboard',phrase:'a snowboard',verb:'holding',upright:true,col:'#0066CC',draw:(s,c)=>{   /* standing on its tail beside the hand */
    const x=s>0?-26:-6;
    return `<rect x="${x}" y="-205" width="32" height="437" rx="16" fill="${c}" stroke="${edge(c)}" stroke-width="1.8"/><path d="M${x+5},-120L${x+27},-60M${x+5},-90L${x+27},-30" stroke="#fff" stroke-width="6" stroke-opacity=".8"/>`
      +[40,150].map(y=>`<rect x="${x+3}" y="${y}" width="26" height="20" rx="4" fill="#333" stroke="#111"/>`).join(''); }},
  skipole:{label:'Ski pole',noun:'ski pole',phrase:'a ski pole',plural:'ski poles',pairPhrase:'ski poles',verb:'holding',upright:true,col:'#333333',draw:(s,c)=>   /* one pole, from the hand down to the snow */
    `<path d="M0,-14L5,232" stroke="#9aa3ad" stroke-width="3.4" stroke-linecap="round"/><ellipse cx="4.6" cy="212" rx="10" ry="3.2" fill="none" stroke="#333" stroke-width="2.2"/><rect x="-5" y="-26" width="10" height="22" rx="4" fill="${c}" stroke="${edge(c)}"/><path d="M-5,-24Q-11,-12 -5,-4" fill="none" stroke="${c}" stroke-width="1.6"/>`},
  book:{label:'Book',noun:'book',phrase:'a book',verb:'holding',col:'#CC0000',draw:(s,c)=>
    `<rect x="-15" y="-10" width="30" height="42" rx="2" ${F(c)}/><path d="M-11,-10V32" stroke="${edge(c)}" fill="none"/><rect x="-5" y="-2" width="14" height="5" fill="#f1dcc0" stroke="none"/>`},
  phone:{label:'Phone',noun:'phone',phrase:'a phone',verb:'holding',col:'#333333',draw:(s,c)=>
    `<rect x="-8" y="-12" width="16" height="31" rx="3" ${F(c)}/><rect x="-6" y="-9" width="12" height="24" rx="1" fill="#7fb6e6" stroke="none"/>`},
  keys:{label:'Keys',phrase:'some keys',plural:'sets of keys',verb:'holding',upright:true,col:'#CC0000',draw:(s,c)=>   /* hangs straight down */
    `<circle cx="0" cy="13" r="5" fill="none" stroke="${MS}" stroke-width="1.6"/><path d="M-2.5,17.5L-6,36L-3.6,36.5L-3.4,32.5L-1.6,32.8L-1.2,29L0.6,29.2L0,18Z" fill="#d7b54a" stroke="#8c7220"/><circle cx="-1.6" cy="20.5" r="1" fill="#8c7220" stroke="none"/><rect x="2" y="17.5" width="7.5" height="14" rx="2.2" ${F(c)}/>`},
  balloon:{label:'Balloon',noun:'balloon',phrase:'a balloon',verb:'holding',upright:true,col:'#CC0000',draw:(s,c)=>   /* floats straight up */
    `<path d="M0,8Q9,-30 0,-66" fill="none" stroke="#777"/><path d="M-4,-64H4L0,-70Z" ${F(c)}/><ellipse cx="0" cy="-98" rx="24" ry="30" ${F(c)}/><ellipse cx="-8" cy="-110" rx="5" ry="8" fill="#fff" fill-opacity=".45" stroke="none"/>`},
  teddy:{label:'Teddy bear',noun:'teddy bear',phrase:'a teddy bear',verb:'holding',upright:true,col:'#CC6600',draw:(s,c)=>{   /* dangles by one paw */
    const f=F(c), l=shade(c,0.45);
    return `<g transform="translate(${s*9},4)"><path d="M${-s*7},4L${-s*10},-4" stroke="${c}" stroke-width="7" stroke-linecap="round" fill="none"/><ellipse cx="${s*9}" cy="22" rx="3.6" ry="6" transform="rotate(${-s*30} ${s*9} 22)" ${f}/><ellipse cx="-5.5" cy="41" rx="4.6" ry="6" ${f}/><ellipse cx="5.5" cy="41" rx="4.6" ry="6" ${f}/><ellipse cx="0" cy="28" rx="10.5" ry="12.5" ${f}/><ellipse cx="0" cy="30" rx="6" ry="7.5" fill="${l}" stroke="none"/>`
      +`<circle cx="-7" cy="3" r="3.6" ${f}/><circle cx="7" cy="3" r="3.6" ${f}/><circle cx="0" cy="10.5" r="9.5" ${f}/><ellipse cx="0" cy="13.5" rx="4.4" ry="3.4" fill="${l}" stroke="none"/><circle cx="-3.4" cy="8.5" r="1.1" fill="#111" stroke="none"/><circle cx="3.4" cy="8.5" r="1.1" fill="#111" stroke="none"/><circle cx="0" cy="12.2" r="1.3" fill="#111" stroke="none"/></g>`;}},
  box:{label:'Box',noun:'box',plural:'boxes',phrase:'a box',verb:'carrying',upright:true,col:'#CC9966',draw:(s,c)=>
    `<g transform="translate(${-s*36},-20)"><rect x="-37" y="-28" width="74" height="56" rx="2" ${F(c)}/><path d="M-37,-14H37" stroke="${edge(c)}" fill="none"/><rect x="-6" y="-28" width="12" height="20" fill="${shade(c,0.4)}" stroke="none"/></g>`},
  bag:{label:'Bag',noun:'bag',phrase:'a bag',verb:'carrying',upright:true,col:'#663300',draw:(s,c)=>
    `<path d="M-11,24Q0,-8 11,24" fill="none" stroke="${edge(c)}" stroke-width="2.6"/><path d="M-22,22H22L25,62Q25,66 21,66H-21Q-25,66 -25,62Z" ${F(c)}/>`},
  purse:{label:'Purse',noun:'purse',phrase:'a purse',verb:'carrying',upright:true,col:'#CC0066',draw:(s,c)=>   /* hangs from its strap */
    `<g transform="translate(0 -18) scale(1.4)"><path d="M-9,36Q0,-10 9,36" fill="none" stroke="${edge(c)}" stroke-width="2.2"/><path d="M-15,33H15Q18.5,33 18,37L16,53Q15.6,57 12,57H-12Q-15.6,57 -16,53L-18,37Q-18.5,33 -15,33Z" ${F(c)}/><path d="M-17.6,40Q0,50 17.6,40" fill="none" stroke="${edge(c)}"/><circle cx="0" cy="45.5" r="2.2" fill="#e2b23a" stroke="#9c7716" stroke-width=".8"/></g>`},   /* larger; the top of the strap sits in the fist */
  cane:{label:'Cane',noun:'cane',phrase:'a cane',verb:'holding',upright:true,cane:true,col:'#663300',draw:(s,c,len)=>
    `<path d="M0,0V${n2(len-3)}" stroke="${edge(c)}" stroke-width="5.6" stroke-linecap="round" fill="none"/><path d="M0,0V${n2(len-3)}" stroke="${c}" stroke-width="3.6" stroke-linecap="round" fill="none"/><path d="M0,0Q0,-9 ${-s*8},-9Q${-s*14},-9 ${-s*14},-3" fill="none" stroke="${edge(c)}" stroke-width="5.6" stroke-linecap="round"/><path d="M0,0Q0,-9 ${-s*8},-9Q${-s*14},-9 ${-s*14},-3" fill="none" stroke="${c}" stroke-width="3.6" stroke-linecap="round"/><path d="M0,${n2(len-5)}V${n2(len-1.5)}" stroke="#222" stroke-width="5" stroke-linecap="round" fill="none"/>`},
  parasol:{label:'Parasol',noun:'parasol',phrase:'a parasol',verb:'holding',upright:true,col:'#0066CC',draw:(s,c)=>canopy(1,c)},
  umbrella:{label:'Umbrella',noun:'umbrella',phrase:'an umbrella',verb:'holding',upright:true,col:'#CC0000',draw:(s,c)=>canopy(1.5,c)},
  briefcase:{label:'Briefcase',noun:'briefcase',phrase:'a briefcase',verb:'carrying',upright:true,col:'#663300',draw:(s,c)=>
    `<g transform="translate(0 -16) scale(1.35)"><path d="M-8,22V15Q-8,11 -4,11H4Q8,11 8,15V22" fill="none" stroke="${edge(c)}" stroke-width="2.6"/><rect x="-27" y="21" width="54" height="36" rx="3" ${F(c)}/><path d="M-27,33H27" stroke="${edge(c)}" fill="none"/><rect x="-4" y="30" width="8" height="6" rx="1" fill="#e2b23a" stroke="#9c7716" stroke-width=".8"/></g>`},   /* larger; the handle sits in the fist */
  suitcase:{label:'Suitcase',noun:'suitcase',phrase:'a suitcase',verb:'carrying',upright:true,col:'#006666',draw:(s,c)=>
    `<g transform="translate(0 -12) scale(1.3)"><path d="M-9,24V12Q-9,8 -5,8H5Q9,8 9,12V24" fill="none" stroke="${edge(c)}" stroke-width="2.8"/><circle cx="-16" cy="93" r="3.4" fill="#222" stroke="none"/><circle cx="16" cy="93" r="3.4" fill="#222" stroke="none"/><rect x="-25" y="23" width="50" height="68" rx="5" ${F(c)}/><path d="M-12,23V91M12,23V91" stroke="${edge(c)}" fill="none"/></g>`},   /* larger; the handle sits in the fist */
  multimeter:{label:'Multimeter',noun:'multimeter',phrase:'a multimeter',verb:'holding',col:'#FFCC00',draw:(s,c)=>
    `<path d="M-5,25Q-22,44 -10,58T-16,78" fill="none" stroke="#CC0000" stroke-width="1.3"/><path d="M5,25Q24,42 12,58T18,80" fill="none" stroke="#111" stroke-width="1.3"/><path d="M-16,76L-20,98" stroke="#CC0000" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M-20.4,100L-22,110" stroke="#8a9299" stroke-width="1.6" stroke-linecap="round" fill="none"/><path d="M18,78L22,100" stroke="#222" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M22.4,102L24,112" stroke="#8a9299" stroke-width="1.6" stroke-linecap="round" fill="none"/><rect x="-11" y="-14" width="22" height="42" rx="4" ${F(c)}/><rect x="-8" y="-10" width="16" height="10" rx="1.5" fill="#cfe0c8" stroke="#555" stroke-width=".8"/><circle cx="0" cy="12" r="6.5" fill="#333" stroke="#111"/><path d="M0,12L3.5,7.5" stroke="#fff" stroke-width="1.4" fill="none"/><circle cx="-5" cy="24" r="1.6" fill="#CC0000" stroke="none"/><circle cx="5" cy="24" r="1.6" fill="#111" stroke="none"/>`},
  /* cameras stay level whatever the arm does; the hand grips the body's side, the lens faces the viewer (camcorder: side view, lens pointing outward) */
  camera:{label:'Camera (point-and-shoot)',noun:'camera',phrase:'a camera',verb:'holding',upright:true,col:'#CCCCCC',draw:(s,c)=>
    `<g transform="translate(${-s*14},-4)"><rect x="-17" y="-11" width="34" height="22" rx="4" ${F(c)}/><rect x="${s>0?-14:8}" y="-15" width="6" height="4" rx="1" ${F(shade(c,-0.25))}/>`
    +`<circle cx="${-s*3}" cy="1" r="8" fill="#333" stroke="#111"/><circle cx="${-s*3}" cy="1" r="5" fill="#2a3b55" stroke="#5f6870"/><circle cx="${-s*4.6}" cy="-0.6" r="1.4" fill="#fff" fill-opacity=".7" stroke="none"/>`
    +`<rect x="${s>0?7:-14}" y="-8" width="7" height="4" rx=".8" fill="#fffbe0" stroke="#8a8a8a" stroke-width=".7"/></g>`},
  dslr:{label:'Camera (professional)',noun:'camera',phrase:'a camera',verb:'holding',upright:true,col:'#333333',draw:(s,c)=>{
    const dk=edge(c);
    return `<g transform="translate(${-s*19},-6)"><path d="M-24,-12H-9L-6,-20H6L9,-12H24Q26,-12 26,-10V13Q26,15 24,15H-24Q-26,15 -26,13V-10Q-26,-12 -24,-12Z" ${F(c)}/>`
      +`<path d="M${s*14},-12H${s*24}Q${s*29},-12 ${s*29},-6V9Q${s*29},15 ${s*23},15H${s*14}Z" fill="${shade(c,-0.25)}" stroke="${dk}"/>`   /* hand grip */
      +`<rect x="${-s*21-3}" y="-17" width="6" height="5" rx="1" fill="${shade(c,0.2)}" stroke="${dk}"/>`
      +`<circle cx="${-s*2}" cy="3" r="13" fill="#1b1b1b" stroke="#000"/><circle cx="${-s*2}" cy="3" r="10" fill="none" stroke="#555" stroke-width="2.4" stroke-dasharray="1.6 1.6"/><circle cx="${-s*2}" cy="3" r="6.5" fill="#24324a" stroke="#5f6870"/><circle cx="${-s*4}" cy="1" r="1.8" fill="#fff" fill-opacity=".6" stroke="none"/>`
      +`<path d="M-4,-17H4" stroke="#CC0000" stroke-width="1.6" fill="none"/></g>`; }},
  camcorder:{label:'Video camera',noun:'video camera',phrase:'a video camera',verb:'holding',upright:true,col:'#333333',draw:(s,c)=>{   /* a handycam in profile: lens barrel pointing away from the body, strap over the back of the hand, screen flipped open on the near side */
    const dk=edge(c);
    return `<g transform="translate(0,-2) scale(${s} 1)"><rect x="-20" y="-10" width="40" height="20" rx="6" ${F(c)}/>`
      +`<path d="M20,-7H30Q32,-7 32,-5V5Q32,7 30,7H20Z" fill="${shade(c,-0.25)}" stroke="${dk}"/><rect x="31" y="-6" width="3" height="12" rx="1" fill="#24324a" stroke="#5f6870"/>`
      +`<path d="M-16,11Q0,17 16,11" fill="none" stroke="#1b1b1b" stroke-width="3"/>`   /* hand strap */
      +`<rect x="-26" y="-12" width="15" height="11" rx="1.5" fill="${shade(c,0.15)}" stroke="${dk}"/><rect x="-24.5" y="-10.5" width="12" height="8" fill="#7fb6e6" stroke="none"/>`
      +`<circle cx="-14" cy="-13" r="2" fill="#CC0000" stroke="none"/></g>`; }},
  tablet:{label:'Tablet',noun:'tablet',phrase:'a tablet',verb:'holding',col:'#333333',draw:(s,c)=>
    `<rect x="-17" y="-16" width="34" height="48" rx="3.5" ${F(c)}/><rect x="-14" y="-13" width="28" height="40" rx="1.5" fill="#7fb6e6" stroke="none"/>`},
  /* sports */
  beachball:{label:'Beach ball',noun:'beach ball',phrase:'a beach ball',verb:'holding',col:'#CC0000',draw:(s,c)=>{   /* panels: the colour, its two triad partners, and white between */
    const h=c.slice(1), cols=[c,'#FFFFFF','#'+h.slice(2)+h.slice(0,2),'#FFFFFF','#'+h.slice(4)+h.slice(0,4),'#FFFFFF'], r=36, cy=30; let w='';
    for(let i=0;i<6;i++){const a=i*Math.PI/3-Math.PI/2, b=a+Math.PI/3; w+=`<path d="M0,${cy}L${n2(r*Math.cos(a))},${n2(cy+r*Math.sin(a))}A${r},${r} 0 0 1 ${n2(r*Math.cos(b))},${n2(cy+r*Math.sin(b))}Z" fill="${cols[i]}" stroke="none"/>`;}
    return w+`<circle cx="0" cy="${cy}" r="${r}" fill="none" stroke="${edge(c)}"/><circle cx="0" cy="${cy}" r="5" fill="#FFFFFF" stroke="${edge(c)}" stroke-width=".8"/>`;}},
  soccerball:{label:'Soccer ball',noun:'soccer ball',phrase:'a soccer ball',verb:'holding',col:'#FFFFFF',draw:(s,c)=>
    `<circle cx="0" cy="22" r="25" ${F(c)}/><path d="M0,13L8.5,19.2L5.3,29.2H-5.3L-8.5,19.2Z" fill="#222" stroke="none"/><path d="M0,13V-3M8.5,19.2L23,14M5.3,29.2L14,42M-5.3,29.2L-14,42M-8.5,19.2L-23,14" stroke="#222" fill="none"/><path d="M-7,-2L0,-3L7,-2L4,-1H-4ZM21,9L23,14L24,22L20,17ZM17,40L14,42L7,46L11,41ZM-17,40L-14,42L-7,46L-11,41ZM-21,9L-23,14L-24,22L-20,17Z" fill="#222" stroke="none"/>`},
  basketball:{label:'Basketball',noun:'basketball',phrase:'a basketball',verb:'holding',col:'#FF6600',draw:(s,c)=>
    `<circle cx="0" cy="24" r="27" ${F(c)}/><path d="M-27,24H27M0,-3V51M-19,5Q-6,24 -19,43M19,5Q6,24 19,43" stroke="#222" stroke-width="1.4" fill="none"/>`},
  volleyball:{label:'Volleyball',noun:'volleyball',phrase:'a volleyball',verb:'holding',col:'#FFFFFF',draw:(s,c)=>
    `<circle cx="0" cy="21" r="24" ${F(c)}/><path d="M0,21Q-4,6 6,-2M0,21Q16,22 22,12M0,21Q-12,32 -10,43M-7,-1Q-18,12 -23,16M24,20Q14,36 4,44M-22,30Q-10,24 -3,10" stroke="#5f6870" fill="none"/>`},
  football:{label:'American football',noun:'football',phrase:'a football',verb:'holding',col:'#663300',draw:(s,c)=>
    `<path d="M0,-8Q20,8 20,24Q20,40 0,56Q-20,40 -20,24Q-20,8 0,-8Z" ${F(c)}/><path d="M0,10V38M-4,14H4M-4,20H4M-4,26H4M-4,32H4" stroke="#fff" stroke-width="1.6" fill="none"/><path d="M-12,2Q0,8 12,2M-12,46Q0,40 12,46" stroke="#fff" stroke-width="2" fill="none"/>`},
  tennisball:{label:'Tennis ball',noun:'tennis ball',phrase:'a tennis ball',verb:'holding',col:'#CCFF00',draw:(s,c)=>
    `<circle cx="0" cy="11" r="8.6" ${F(c)}/><path d="M-7,5Q-1,11 -7,17M7,5Q1,11 7,17" stroke="#fff" stroke-width="1.4" fill="none"/>`},
  baseball:{label:'Baseball',noun:'baseball',phrase:'a baseball',verb:'holding',col:'#FFFFFF',draw:(s,c)=>
    `<circle cx="0" cy="11" r="9.4" ${F(c)}/><path d="M-7.6,5Q-1.5,11 -7.6,17M7.6,5Q1.5,11 7.6,17" stroke="#CC0000" stroke-width="1.2" stroke-dasharray="1.6 1.4" fill="none"/>`},
  tennisracket:{label:'Tennis racket',behindArms:true,noun:'tennis racket',phrase:'a tennis racket',verb:'holding',col:'#CC0000',draw:(s,c)=>
    `<rect x="-2.8" y="-10" width="5.6" height="34" rx="2" fill="#222" stroke="#000"/><path d="M-2,24L-9,46M2,24L9,46" stroke="${edge(c)}" stroke-width="4.6" fill="none"/><path d="M-2,24L-9,46M2,24L9,46" stroke="${c}" stroke-width="2.8" fill="none"/><ellipse cx="0" cy="70" rx="19" ry="27" fill="#fff" fill-opacity=".25" stroke="none"/><path d="M-12,48V92M-6,44V96M0,43V97M6,44V96M12,48V92M-18,60H18M-19,70H19M-18,80H18M-14,52H14M-14,88H14" stroke="#5f6870" stroke-opacity=".45" stroke-width=".8" fill="none"/><ellipse cx="0" cy="70" rx="19" ry="27" fill="none" stroke="${edge(c)}" stroke-width="5.4"/><ellipse cx="0" cy="70" rx="19" ry="27" fill="none" stroke="${c}" stroke-width="3.4"/>`},
  baseballbat:{label:'Baseball bat',behindArms:true,noun:'baseball bat',phrase:'a baseball bat',verb:'holding',col:'#CC9966',draw:(s,c)=>
    `<g transform="translate(0 -30) scale(1 1.25)"><path d="M-2.2,-9H2.2L6.4,84Q6.6,100 0,100Q-6.6,100 -6.4,84Z" ${F(c)}/><ellipse cx="0" cy="-10" rx="4" ry="2.6" ${F(c)}/></g>`},   /* 25% longer; held 1.5 hand lengths up from the knob */
  mitt:{label:'Baseball mitt',noun:'baseball mitt',phrase:'a baseball mitt',verb:'holding',col:'#663300',draw:(s,c)=>
    `<path d="M-13,2Q-19,-12 -11,-16Q-6,-17 -5,-9Q-3,-22 3,-21Q8,-20 7,-9Q11,-18 15,-14Q19,-9 15,4Q22,10 18,22Q12,34 -2,33Q-16,31 -17,16Q-18,8 -13,2Z" ${F(c)}/><path d="M-5,-9V2M7,-9V1M15,4Q8,10 -2,9Q-10,8 -13,2" stroke="${edge(c)}" fill="none"/>`},
  skateboard:{label:'Skateboard',behindArms:true,noun:'skateboard',phrase:'a skateboard',verb:'carrying',col:'#00CC66',draw:(s,c)=>   /* carried by one end, wheels turned away from the body */
    `<path d="M${s*4},8h${s*4}M${s*4},86h${s*4}" stroke="#5f6870" stroke-width="5" fill="none"/><circle cx="${s*9.5}" cy="8" r="5.5" fill="#f1ede0" stroke="#5f6870"/><circle cx="${s*9.5}" cy="86" r="5.5" fill="#f1ede0" stroke="#5f6870"/><path d="M${-s*7},-18Q0,-12 0,-2V96Q0,106 ${-s*7},112L${-s*4},114Q${s*5.5},108 ${s*5.5},96V-2Q${s*5.5},-14 ${-s*4},-20Z" ${F(c)}/><path d="M${-s*6},-17Q0,-11 0,-2V96Q0,105 ${-s*6},111" fill="none" stroke="#222" stroke-width="1.6"/>`},
  /* cleaning — long handles run through the fist; no floor rule */
  broom:{label:'Broom',behindArms:true,noun:'broom',phrase:'a broom',verb:'holding',col:'#FFCC00',draw:(s,c)=>
    `<g transform="scale(1 1.25)"><rect x="-2.4" y="-70" width="4.8" height="162" rx="2" ${wood}/><path d="M-9,90H9L17,128H-17Z" ${F(c)}/><path d="M-9,96H9" stroke="#CC0000" stroke-width="3" fill="none"/><path d="M-9,104L-11,127M-3,104L-4,127M3,104L4,127M9,104L11,127" stroke="${edge(c)}" stroke-width=".8" fill="none"/></g>`},
  mop:{label:'Mop',behindArms:true,noun:'mop',phrase:'a mop',verb:'holding',col:'#CCCCCC',draw:(s,c)=>
    `<g transform="scale(1 1.25)"><rect x="-2.4" y="-70" width="4.8" height="166" rx="2" ${wood}/><path d="M-12,94H12Q20,106 18,124Q14,132 10,124Q8,132 4,125Q0,133 -4,125Q-8,132 -10,124Q-14,132 -18,124Q-20,106 -12,94Z" ${F(c)}/><path d="M-6,100V122M0,100V124M6,100V122" stroke="${edge(c)}" stroke-width=".8" fill="none"/><rect x="-12" y="90" width="24" height="6" rx="2" fill="#0066CC" stroke="#003d7a"/></g>`},
  duster:{label:'Duster',noun:'duster',phrase:'a duster',verb:'holding',col:'#FF66CC',draw:(s,c)=>
    `<rect x="-2" y="-9" width="4" height="34" rx="2" ${wood}/>`+[[0,60,9,14],[-8,50,8,13],[8,50,8,13],[-5,38,8,12],[5,38,8,12],[0,28,7,9]].map(([x,y,rx,ry])=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" ${F(c)}/>`).join('')},
  /* music — guitar, bass and violin lie across the hand (neck in the fist, body pointing away from the player's centre when the arm hangs); the rest lie along it */
  microphone:{label:'Microphone',noun:'microphone',phrase:'a microphone',verb:'holding',col:'#333333',draw:(s,c)=>
    `<g><path d="M-2.4,-8H2.4L3.4,19H-3.4Z" ${F(c)}/><circle cx="0" cy="24" r="6.8" ${metal}/><path d="M-6.4,22H6.4M-6.4,26H6.4M-3,18V30M3,18V30" stroke="${MS}" stroke-width=".7" fill="none"/></g>`},   /* across the hand; the head points away from the body's centre when the arm hangs */
  micstand:{label:'Microphone stand',across:true,noun:'microphone stand',phrase:'a microphone stand',verb:'holding',upright:true,cane:true,col:'#333333',draw:(s,c,len)=>   /* same floor rule as the cane */
    `<path d="M0,-48V${n2(len-2)}" stroke="${edge(c)}" stroke-width="4.6" stroke-linecap="round" fill="none"/><path d="M0,-48V${n2(len-2)}" stroke="${c}" stroke-width="2.8" stroke-linecap="round" fill="none"/><path d="M-20,${n2(len-1.5)}L0,${n2(len-12)}L20,${n2(len-1.5)}" stroke="${c}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`
    +`<g transform="translate(0 -48) rotate(${-s*35})"><path d="M-2.4,4H2.4L3.2,-14H-3.2Z" fill="#333" stroke="#111"/><circle cx="0" cy="-19" r="6.6" ${metal}/></g>`},
  guitar:{label:'Guitar',handed:true,grip:90,behindArms:true,noun:'guitar',phrase:'a guitar',verb:'holding',col:'#CC6600',draw:(s,c)=>
    `<g transform="scale(1.3)" stroke-width="1"><path d="M-5,-48H5L4,-34H-4Z" fill="#3a2a1c" stroke="#1d140c"/><rect x="-3" y="-35" width="6" height="84" fill="#5a3d22" stroke="#2e1e0f"/><g transform="translate(0 44) scale(1.25) translate(0 -44)"><path d="M0,44C-18,42 -19,58 -15,66C-26,72 -26,106 0,107C26,106 26,72 15,66C19,58 18,42 0,44Z" ${F(c)}/><circle cx="0" cy="68" r="6.5" fill="#2a1a0e" stroke="none"/><rect x="-8" y="88" width="16" height="4" fill="#3a2a1c" stroke="none"/></g><path d="M-1.6,-34V101M1.6,-34V101" stroke="#e8e2d0" stroke-width=".6" fill="none"/></g>`},
  electricguitar:{label:'Electric guitar',handed:true,behindArms:true,grip:90,noun:'electric guitar',phrase:'an electric guitar',verb:'holding',col:'#0066CC',draw:(s,c)=>solid(c,{k:1.25,nut:-36,joint:39,head:22,strings:6,
    body:'M-5,38C-8,30 -16,25 -19,29C-23,35 -20,46 -18,52C-16,60 -24,66 -24,78C-24,92 -12,98 0,98C12,98 24,92 24,78C24,66 17,60 18,52C20,44 20,38 16,34C12,31 8,34 5,40Z',
    guard:'M-4,44L9,43Q16,51 15,62Q14,75 4,83Q-7,85 -11,74Q-13,59 -4,44Z',pickups:[[52,0],[62,0],[72,-8]],bridge:80,knobs:[[11,77],[14,84],[9,89]]})},
  bass:{label:'Bass guitar',handed:true,behindArms:true,grip:90,noun:'bass guitar',phrase:'a bass guitar',verb:'holding',col:'#CC0000',draw:(s,c)=>solid(c,{k:1.2,nut:-48,joint:52,head:26,strings:4,
    body:'M-5,50C-8,40 -17,29 -22,33C-27,39 -23,52 -20,60C-18,68 -26,74 -26,88C-26,104 -13,112 0,112C13,112 26,104 26,88C26,74 18,68 19,60C21,52 21,46 17,42C13,39 8,44 5,52Z',
    guard:'M-4,57L8,56Q16,63 15,75Q13,87 3,91Q-8,91 -11,81Q-13,67 -4,57Z',pickups:[[74,0,-3],[78,0,3]],bridge:99,knobs:[[10,92],[13,99]]})},
  violin:{label:'Violin',handed:true,behindArms:true,grip:90,noun:'violin',phrase:'a violin',verb:'holding',col:'#CC6600',draw:(s,c)=>viol(c,1,{chin:1})},
  viola:{label:'Viola',handed:true,behindArms:true,grip:90,noun:'viola',phrase:'a viola',verb:'holding',col:'#CC6600',draw:(s,c)=>viol(c,1.18,{chin:1})},
  cello:{label:'Cello',handed:true,behindArms:true,grip:180,noun:'cello',phrase:'a cello',verb:'holding',col:'#CC6600',draw:(s,c)=>viol(c,3.6,{pin:12})},          /* default grip 180°: raise the hand to the neck and the body hangs down to its end pin */
  doublebass:{label:'Double bass',handed:true,behindArms:true,grip:180,noun:'double bass',plural:'double basses',phrase:'a double bass',verb:'holding',col:'#663300',draw:(s,c)=>viol(c,5.4,{pin:3,bass:1})},
  bongos:{label:'Bongos',phrase:'bongos',plural:'pairs of bongos',verb:'holding',upright:true,col:'#CC6600',draw:(s,c)=>   /* two small drums joined side by side, held across the body */
    `<g transform="translate(${-s*30},-4)"><rect x="-4" y="-4" width="8" height="12" fill="#3a2a1c" stroke="#1d140c"/><path d="M-26,-12H-4L-6,16H-24Z" ${F(c)}/><path d="M3,-13H29L27,18H5Z" ${F(c)}/><ellipse cx="-15" cy="-12" rx="11.5" ry="3" fill="#f3ead8" stroke="${MS}"/><ellipse cx="16" cy="-13" rx="13.5" ry="3.4" fill="#f3ead8" stroke="${MS}"/><path d="M-25,-7H-5M4,-8H28" stroke="${MS}" stroke-width="1.6" fill="none"/></g>`},
  violinbow:{label:'Violin bow',noun:'violin bow',phrase:'a violin bow',verb:'holding',col:'#663300',draw:(s,c)=>
    `<path d="M${s*3.4},-6V110" stroke="#f1ede0" stroke-width="1.6" fill="none"/><path d="M0,-10V112Q0,116 ${s*3.4},112" stroke="${edge(c)}" stroke-width="3.2" stroke-linecap="round" fill="none"/><path d="M0,-10V112Q0,116 ${s*3.4},112" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/><rect x="${s>0?0:-5}" y="-8" width="5" height="9" rx="1" fill="#222" stroke="#000" stroke-width=".8"/>`},
  mandolin:{label:'Mandolin',handed:true,grip:90,behindArms:true,noun:'mandolin',phrase:'a mandolin',verb:'holding',col:'#CC9966',draw:(s,c)=>
    `<g><path d="M-4.5,-34H4.5L3.5,-22H-3.5Z" fill="#3a2a1c" stroke="#1d140c"/><rect x="-2.6" y="-23" width="5.2" height="54" fill="#5a3d22" stroke="#2e1e0f"/><path d="M0,26C-9,28 -20,40 -20,54C-20,68 -10,76 0,76C10,76 20,68 20,54C20,40 9,28 0,26Z" ${F(c)}/><ellipse cx="0" cy="48" rx="5.5" ry="4" fill="#2a1a0e" stroke="none"/><rect x="-6" y="63" width="12" height="3" fill="#3a2a1c" stroke="none"/><path d="M-1.3,-22V65M1.3,-22V65" stroke="#e8e2d0" stroke-width=".6" fill="none"/></g>`},
  accordion:{label:'Piano accordion',noun:'accordion',phrase:'an accordion',verb:'holding',upright:true,col:'#CC0000',draw:(s,c)=>   /* sits across the body, like the box */
    `<g transform="translate(${-s*34},-8)"><path d="M-14,-24H14V24H-14Z" fill="#e9e4d6" stroke="#6b6557"/><path d="M-9,-24V24M-4.5,-24V24M0,-24V24M4.5,-24V24M9,-24V24" stroke="#6b6557" fill="none"/><rect x="-36" y="-27" width="22" height="54" rx="3" ${F(c)}/><rect x="14" y="-27" width="22" height="54" rx="3" ${F(c)}/><rect x="-32" y="-22" width="7" height="44" fill="#fff" stroke="#333" stroke-width=".8"/><path d="M-32,-15H-25M-32,-8H-25M-32,-1H-25M-32,6H-25M-32,13H-25" stroke="#333" stroke-width=".8" fill="none"/>`
    +[-14,-4,6,16].map(y=>[20,26,32].map(x=>`<circle cx="${x}" cy="${y}" r="1.6" fill="#fff" stroke="#333" stroke-width=".6"/>`).join('')).join('')+'</g>'},
  concertina:{label:'Concertina',noun:'concertina',phrase:'a concertina',verb:'holding',upright:true,col:'#663300',draw:(s,c)=>{   /* two six-sided ends, bellows between; the buttons (2-3-2) on the end caps, which face out to the sides */
    const end=k=>{ const x0=k*13, x1=k*23, xc=k*30;   /* the end box from the bellows to the cap, then the cap, foreshortened */
      return `<path d="M${x0},-22H${x1}V22H${x0}Z" ${F(c)}/><path d="M${x0},-11H${x1}M${x0},11H${x1}" stroke="${edge(c)}" stroke-width=".7" fill="none"/>`
        +`<path d="M${x1},-22L${xc},-11V11L${x1},22Z" fill="${shade(c,0.18)}" stroke="${edge(c)}"/>`
        +[[-8,0],[0,-4],[0,4],[-8,8],[8,0],[8,-8],[-8,-8],[8,8]].slice(0,7).map(([dy,dz])=>{ const t=(dz+8)/16; return `<ellipse cx="${n2(x1+k*(1+t*5))}" cy="${n2(dy*(1-0.3*Math.abs(dz-0)/8))}" rx="1.5" ry="2.2" fill="#fff" stroke="#333" stroke-width=".5"/>`; }).join(''); };
    return `<g transform="translate(${-s*30},-6)"><path d="M-13,-20H13V20H-13Z" fill="#e9e4d6" stroke="#6b6557"/><path d="M-8.7,-20V20M-4.3,-20V20M0,-20V20M4.3,-20V20M8.7,-20V20" stroke="#6b6557" fill="none"/>${end(-1)}${end(1)}</g>`;}},
  trumpet:{label:'Trumpet',behindArms:true,noun:'trumpet',phrase:'a trumpet',verb:'holding',col:'#FFCC00',draw:(s,c)=>
    `<path d="M-2,-24H2V36Q2,50 11,54H-11Q-2,50 -2,36Z" ${F(c)}/>`+mouth(c,0,54,11,2.8)+[2,9,16].map(y=>`<rect x="${s>0?-9:3}" y="${y}" width="6" height="5" rx="1.2" ${F(c)}/>`).join('')+`<rect x="-2.6" y="-28" width="5.2" height="5" rx="1.5" ${F(c)}/>`},
  flute:{label:'Flute',behindArms:true,noun:'flute',phrase:'a flute',verb:'holding',col:'#CCCCCC',draw:(s,c)=>
    `<rect x="-2" y="-34" width="4" height="88" rx="2" ${F(c)}/>`+[-18,2,12,22,32,42].map(y=>`<circle cx="0" cy="${y}" r="1.3" fill="${edge(c)}" stroke="none"/>`).join('')},
  tambourine:{label:'Tambourine',noun:'tambourine',phrase:'a tambourine',verb:'holding',col:'#CC6600',draw:(s,c)=>
    `<circle cx="0" cy="20" r="17" fill="#f3ead8" stroke="${edge(c)}"/><circle cx="0" cy="20" r="17" fill="none" stroke="${c}" stroke-width="5"/>`+[30,90,150,210,270,330].map(a=>{const r=a*Math.PI/180; return `<circle cx="${n2(17*Math.cos(r))}" cy="${n2(20+17*Math.sin(r))}" r="2.6" ${metal}/>`;}).join('')},
  maraca:{label:'Maraca',noun:'maraca',phrase:'a maraca',verb:'holding',col:'#CC0000',draw:(s,c)=>
    handle(2,20,wood)+`<ellipse cx="0" cy="31" rx="9.5" ry="12.5" ${F(c)}/><path d="M-9,27Q0,31 9,27M-9,34Q0,38 9,34" stroke="#FFCC00" stroke-width="1.6" fill="none"/>`},
  drumstick:{label:'Drumstick',noun:'drumstick',phrase:'a drumstick',verb:'holding',col:'#CC9966',draw:(s,c)=>
    `<path d="M0,-10V48" stroke="${edge(c)}" stroke-width="4.4" stroke-linecap="round" fill="none"/><path d="M0,-10V48" stroke="${c}" stroke-width="2.8" stroke-linecap="round" fill="none"/><ellipse cx="0" cy="49" rx="2.6" ry="3.6" ${F(c)}/>`},
  parasolclosed:{label:'Parasol (closed)',behindArms:true,noun:'parasol',phrase:'a parasol',verb:'holding',col:'#0066CC',draw:(s,c)=>furled(1,c,s)},
  umbrellaclosed:{label:'Umbrella (closed)',behindArms:true,noun:'umbrella',phrase:'an umbrella',verb:'holding',col:'#CC0000',draw:(s,c)=>furled(1.5,c,s)},
  boombox:{label:'Boombox',noun:'boombox',plural:'boomboxes',phrase:'a boombox',verb:'carrying',upright:true,col:'#333333',draw:(s,c)=>
    `<path d="M-30,16V4Q-30,0 -26,0H26Q30,0 30,4V16" fill="none" stroke="${edge(c)}" stroke-width="5"/><path d="M-30,16V4Q-30,0 -26,0H26Q30,0 30,4V16" fill="none" stroke="#b4bcc4" stroke-width="2.6"/><path d="M34,14L52,-22" stroke="#b4bcc4" stroke-width="1.6" stroke-linecap="round" fill="none"/><rect x="-52" y="14" width="104" height="56" rx="6" ${F(c)}/>`
    +[-30,30].map(x=>`<circle cx="${x}" cy="46" r="17" fill="#1b1b1b" stroke="#b4bcc4" stroke-width="1.6"/><circle cx="${x}" cy="46" r="7" fill="#b4bcc4" stroke="#5f6870"/>`).join('')
    +`<rect x="-11" y="30" width="22" height="16" rx="2" fill="#cfd6dc" stroke="#5f6870"/><circle cx="-5" cy="38" r="3" fill="#333" stroke="none"/><circle cx="5" cy="38" r="3" fill="#333" stroke="none"/><path d="M-9,54H9M-9,60H9" stroke="#b4bcc4" stroke-width="2.4" stroke-linecap="round" fill="none"/><path d="M-46,20H46" stroke="#b4bcc4" stroke-width="1.6" fill="none"/>`},
  /* hats, carried rather than worn */
  hat_cap:hat('cap','Cap','cap'), hat_beanie:hat('beanie','Beanie','beanie'), hat_sunhat:hat('sunhat','Sun hat','sun hat'),
  hat_hardhat:hat('hardhat','Hard hat','hard hat'), hat_fedora:hat('fedora','Fedora','fedora'),
  /* a full-face helmet carried by the side of its shell: the dark inside shows through the window */
  hat_motohelmet:Object.assign(hat('motohelmet','Motorcycle helmet','motorcycle helmet'),{draw:(s,c)=>`<g transform="translate(${s*12} 44)"><path d="M-25,-16Q0,-22 25,-16Q28,-3 24,10Q0,15 -24,10Q-28,-3 -25,-16Z" fill="#141414"/>${headwearSVG('motohelmet',false,c)}</g>`})
  }, GM);
})();

/* ── hair. Head-centre coordinates, skull spans x ±29, y −36…35.
      view 'front' or 'side' (side = facing left; the caller mirrors it). ── */
const HAIRLINE_K=0.22, HAIR_R=32;
/* how far a point on top of the head moves down on screen when the head nods (front view): a0 = where it sits,
   in degrees from the crown toward the face, r = its distance from the middle of the head. Scaled like the face. */
const crownDy=(nod,a0,r)=>{ if(!nod) return 0; const R=Math.PI/180; return 0.48*r*(Math.cos(a0*R)-Math.cos((a0+nod)*R)); };
function hair(style,view,col,hat,nod){
  /* a front nod: the inner hairline (not the head's outline) follows the face, most in the middle and fading
     to nothing at the temples along a sine curve; things on the crown (a bun, a quiff) turn with the skull */
  nod=view==='front'?Number(nod)||0:0;
  const bend=str=>nod?str.replace(/(-?\d*\.?\d+),(-?\d*\.?\d+)/g,(m,x,y)=>`${x},${n2(+y+nod*HAIRLINE_K*Math.sin(Math.PI*(Math.max(-HAIR_R,Math.min(HAIR_R,+x))+HAIR_R)/(2*HAIR_R)))}`):str;
  const mid=svg=>nod?`<g transform="translate(0 ${n2(nod*HAIRLINE_K)})">${svg}</g>`:svg;   /* curls along the middle of the hairline */
  const crown=(svg,a0,r)=>{ const dy=crownDy(nod,a0,r); return dy?`<g transform="translate(0 ${n2(dy)})">${svg}</g>`:svg; };
  const st=shade(col,-0.3), A=`fill="${col}" stroke="${st}"`, B=`fill="${col}" stroke="none"`;
  const p=(d,a)=>`<path d="${d}" ${a||A}/>`;
  let back='',front=''; const hang=[];   /* hang = pieces that always fall straight down, each pinned at its own point on the head */
  const H=(inFront,x,y,svg)=>hang.push({front:inFront,x,y,svg:`<g transform="translate(${-x} ${-y})">${svg}</g>`});
  const hangP=(fillD,strokeD)=>`<path d="${fillD}" fill="${col}" stroke="none"/><path d="${strokeD}" fill="none" stroke="${st}"/>`;
  if(style==='bald') return {back,front,hang};
  /* long textured lengths, each one outline: a ringlet (bumps down both sides), a plait (bumps and V crossings), a dreadlock (a rope) */
  const bumps=(x0,y0,x1,y1,n,r)=>{ let d=''; for(let i=1;i<=n;i++) d+=`A${r},${r} 0 0 1 ${n2(x0+(x1-x0)*i/n)},${n2(y0+(y1-y0)*i/n)}`; return d; };
  const ringlet=(x,y0,len,w)=>{ const n=Math.max(3,Math.round(len/7)), a=n2(x-w/2), b=n2(x+w/2), y1=n2(y0+len), r=n2(len/n*0.62);
    return p(`M${a},${y0}L${b},${y0}${bumps(b,y0,b,y1,n,r)}A${n2(w/2)},${n2(w/2)} 0 0 1 ${a},${y1}${bumps(a,y1,a,y0,n,r)}Z`); };
  const braid=(x,y0,len,w,open)=>{ const n=Math.max(3,Math.round(len/8)), a=n2(x-w/2), b=n2(x+w/2), y1=n2(y0+len), r=n2(len/n*0.75);
    let v=''; for(let i=1;i<n;i++){ const y=n2(y0+len*i/n); v+=`M${a},${n2(y-3)}L${x},${y}L${b},${n2(y-3)}`; }
    return p(`M${a},${y0}L${b},${y0}${bumps(b,y0,b,y1,n,r)}L${a},${y1}${bumps(a,y1,a,y0,n,r)}Z`)
      +`<path d="${v}" fill="none" stroke="${st}" stroke-width=".9"/>`
      +(open?'':`<rect x="${n2(x-w/2+0.5)}" y="${y1}" width="${n2(w-1)}" height="3" rx="1" fill="${st}"/>`+p(`M${n2(x-w/2+1)},${n2(y1+3)}L${x},${n2(y1+10)}L${n2(x+w/2-1)},${n2(y1+3)}Z`)); };
  const rope=(x0,y0,x1,y1,w)=>{ const d=`M${x0},${y0}Q${n2((x0+x1)/2+(x1>x0?-2:2))},${n2((y0+y1)/2)} ${x1},${y1}`;
    return `<path d="${d}" fill="none" stroke="${st}" stroke-width="${w}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${n2(w-2.4)}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${st}" stroke-width="${n2(w-2.4)}" stroke-dasharray="1 5" stroke-opacity=".35"/>`; };
  /* a mass of hair behind the head ending in curls (ringlets) */
  const curlMass=(x0,x1,y)=>`<circle cx="0" cy="-2" r="34" ${A}/>`+p(`M-34,-12Q-35,-22 -28,-22L28,-22Q35,-22 34,-12L${x1},${y}${bumps(x1,y,x0,y,8,6.5)}Z`);
  if(view==='back'){   /* seen from behind: hair covers the back of the skull; long lengths and tails fall in front of the body */
    const cov=(yb,a)=>p(`M-31.5,${yb}C-32.5,-30 -18,-40 0,-40C18,-40 32.5,-30 31.5,${yb}Q0,${yb+7} -31.5,${yb}Z`,a);
    if(hat&&(style==='afro'||style==='curly'||style==='bun'||style==='pompadour')){
      front=cov(12);
      if(style==='afro') front+=p(scallop(0,-10,44,44,-6,186,9,10)+'Z');
      if(style==='curly') front+=p(scallop(0,-4,30,31,-10,190,8,8.5)+'Q0,20 '+n2(30*Math.cos(-10*Math.PI/180))+','+n2(-4+31*Math.sin(-10*Math.PI/180))+'Z');
      if(style==='bun') front+=`<circle cx="0" cy="27" r="13" ${A}/>`;
      return {back,front,hang};
    }
    switch(style){
      case 'buzz': front=`<path d="M-30,6C-31,-29 -17,-37.5 0,-37.5C17,-37.5 31,-29 30,6Q0,12 -30,6Z" fill="${col}" opacity=".55"/>`; break;
      case 'crew': front=cov(8); break;
      case 'short': front=p('M-31.5,8C-32.5,-30 -18,-40 0,-40C18,-40 32.5,-30 31.5,8L24,12L17,9L10,13L3,10L-4,13L-11,9L-18,12L-25,9Z'); break;
      case 'sidepart': front=cov(10); break;
      case 'pompadour': front=p('M-23,-21C-28,-44 -13,-55 2,-53C17,-52 27,-42 23,-23Z')+cov(8); break;
      case 'curly': front=p(scallop(0,-6,31,35,0,360,15,10)+'Z')+curlMarks(0,-10,18,20,9,3.5,st); break;
      case 'afro': front=p(scallop(0,-10,44,44,0,360,15,10)+'Z')+curlMarks(0,-10,32,32,16,4,st); break;
      case 'bob': H(true,0,-2,`<circle cx="0" cy="-2" r="34" ${A}/>`+p('M-35,-12Q-36,-22 -29,-22L29,-22Q36,-22 35,-12L36,26Q36,32 28,32L-28,32Q-36,32 -36,26Z')); front=cov(10); break;
      case 'long': H(true,0,-2,`<circle cx="0" cy="-2" r="34" ${A}/>`+p('M-34,-12Q-35,-22 -28,-22L28,-22Q35,-22 34,-12L36,74Q0,88 -36,74Z')); front=cov(10); break;
      case 'ponytail': front=cov(8); H(true,0,-12,p('M-6,-10C-12,14 -9,40 -3,56Q0,62 3,56C9,40 12,14 6,-10Z')+`<circle cx="0" cy="-12" r="6.5" ${A}/>`); break;
      case 'bun': front=cov(6)+`<circle cx="0" cy="-30" r="12" ${A}/>`; break;
      case 'ringlets': front=p(`${scallop(0,-6,32,34,180,360,10,14)}L32,10Q0,17 -32,10Z`);
        [-28,-20,-12,-4,4,12,20,28].forEach((x,i)=>H(true,x,-6,`<g transform="rotate(${n2(-x/28*9)} ${x} -6)">${ringlet(x,-6,58+(i%2)*6,8.5)}</g>`)); break;   /* fanning out like the front ones */
      case 'braids': front=cov(8); [1,-1].forEach(k=>H(true,k*12,8,braid(k*13,8,72,9))); break;
      case 'dreadlocks': front=cov(6); H(true,0,-6,[-3,-2,-1,0,1,2,3].map(i=>rope(i*9,-6,i*11,56-Math.abs(i)*3,7)).join('')); break;
      case 'pigtails': front=cov(6);
        [1,-1].forEach(k=>H(true,k*29,-8,p(`M${k*26},-11C${k*42},-11 ${k*45},40 ${k*40},74Q${k*35},79 ${k*32},72C${k*35},44 ${k*33},8 ${k*25},-2Z`)+`<circle cx="${k*29}" cy="-8" r="6" ${A}/>`)); break;
    }
    return {back,front,hang};
  }
  if(hat&&(style==='afro'||style==='curly'||style==='bun'||style==='pompadour')){
    /* under a hat: nothing above the brim, the volume moves to the sides and nape */
    const F=view==='front', cx=F?0:5;
    const capF='M-30,2C-30,-28 -18,-37 0,-37C18,-37 30,-28 30,2'+bend('L27.5,2C27,-12 14,-24 0,-24C-14,-24 -27,-12 -27.5,2')+'Z';
    const capS='M-26,-20C-26,-36 -12,-39 2,-39C22,-39 33,-24 32,-2C32,10 28,18 24,24L14,14C16,6 15,-4 12,-8L2,-9L1,3L-4,3C-5,-10 -12,-20 -26,-20Z';
    front=p(F?capF:capS,style==='bun'||style==='pompadour'?A:B);
    if(style==='afro') back=p(scallop(cx,-10,44,44,-6,186,9,10)+'Z');
    if(style==='curly') front+=`<g ${A}>`+(F?[[-29,-7],[-29,5],[29,-7],[29,5]]:[[31,-8],[30,5],[25,17]]).map(([x,y])=>`<circle cx="${x}" cy="${y}" r="8"/>`).join('')+'</g>';
    if(style==='bun') back=F?`<circle cx="0" cy="27" r="13" ${A}/>`:`<circle cx="31" cy="17" r="11.5" ${A}/>`;
    return {back,front,hang};
  }
  if(view==='front'){
    const capF=(rx,ry,y0,line)=>`M${-rx},${y0}C${-rx},${-ry*0.75} ${-rx*0.6},${-ry} 0,${-ry}C${rx*0.6},${-ry} ${rx},${-ry*0.75} ${rx},${y0}${bend(line)}Z`;
    const round='L27.5,4C27,-12 14,-24 0,-24C-14,-24 -27,-12 -27.5,4';
    /* curly cap as one outline: bumps over the crown, a straight run down each side, and curls along the hairline
       (the hairline bends with a nod) */
    const hairline=()=>{ const dy=nod?n2(nod*HAIRLINE_K):0; return scallop(0,-23.5+dy,18,0.01,0,180,5,4.6,true); };
    const curlCap=(outer)=>`<path d="${outer}L29,4L27.5,4C27,-12 23,-20 18,${n2(-23.5+(nod?nod*HAIRLINE_K:0))}${hairline()}C-23,-20 -27,-12 -27.5,4L-29,4Z" ${A}/>`;
    switch(style){
      case 'crew': front=p(capF(30,37.5,-2,'L27.5,-2C27,-14 14,-25 0,-25C-14,-25 -27,-14 -27.5,-2')); break;
      case 'pompadour': front=p(capF(31,39,4,round))+crown(p('M-23,-21C-28,-44 -13,-55 2,-53C17,-52 27,-42 23,-23C12,-30 -8,-30 -23,-21Z'),15,48); break;
      case 'pigtails': front=p(capF(31.5,39,6,'L27,6C27,-10 16,-22 0,-29C-16,-22 -27,-10 -27,6'));
        /* behind the head, pinned high behind each ear, as long as the long style */
        [1,-1].forEach(k=>H(false,k*29,-8,`<circle cx="${k*29}" cy="-8" r="6" ${A}/>`+p(`M${k*26},-11C${k*42},-11 ${k*45},40 ${k*40},74Q${k*35},79 ${k*32},72C${k*35},44 ${k*33},8 ${k*25},-2Z`))); break;
      case 'buzz': front=`<path d="${capF(29.4,36.4,0,'L27.5,0C27,-14 14,-26 0,-26C-14,-26 -27,-14 -27.5,0')}" fill="${col}" opacity=".55"/>`; break;
      case 'short': front=p(capF(31,39,4,'L27.5,4C27,-10 20,-20 10,-22L4,-18.5L-3,-23L-10,-19.5C-20,-20 -27,-10 -27.5,4')); break;
      case 'sidepart': front=p(capF(31.5,39.5,6,'L27.5,6C28,-8 24,-19 13,-26C4,-15 -14,-11 -28,-5L-31.5,6')); break;
      case 'curly': front=curlCap(`M-29,4L${n2(30.5*Math.cos(185*Math.PI/180))},${n2(-6+35*Math.sin(185*Math.PI/180))}`+scallop(0,-6,30.5,35,185,355,9,10,true)); break;
      case 'afro':
        back=p(scallop(0,-10,44,44,0,360,15,10)+'Z');
        front=curlCap(`M-30,2C-30,-28 -18,-37 0,-37C18,-37 30,-28 30,2`); break;
      case 'bob':
        H(false,0,-2,`<circle cx="0" cy="-2" r="34" ${A}/>`+p('M-35,-12Q-36,-22 -29,-22L29,-22Q36,-22 35,-12L36,26Q36,32 28,32L-28,32Q-36,32 -36,26Z'));
        front=p(capF(32,39.5,10,'L27,10L27,-11Q27,-15 22,-15L-22,-15Q-27,-15 -27,-11L-27,10')); break;
      case 'long':
        H(false,0,-2,`<circle cx="0" cy="-2" r="34" ${A}/>`+p('M-34,-12Q-35,-22 -28,-22L28,-22Q35,-22 34,-12L36,74Q0,88 -36,74Z'));
        [1,-1].forEach(k=>{const L=`M${k*26},-2C${k*34},10 ${k*36},50 ${k*31},72Q${k*26},76 ${k*23},69C${k*26},44 ${k*24},20 ${k*22},6`; H(true,k*25,1,hangP(L+'Z',L));});
        front=p(capF(32,39.5,8,'L27,8C27,-10 16,-22 0,-29C-16,-22 -27,-10 -27,8')); break;
      case 'ringlets':
        [[8,4,58,2],[16,3,58,4],[24,2,56,6],[28,4,52,12]].forEach(([x,y,len,an])=>[1,-1].forEach(k=>H(false,k*x,y,`<g transform="rotate(${-k*an} ${k*x} ${y})">${ringlet(k*x,y,len,8.5)}</g>`)));   /* curls behind, peeking out between the front ones */
        /* fanning out a little from the head, like the dreadlocks (rotated about their own attachment point) */
        [[25,-3,58,5],[28,-1,52,9]].forEach(([x,y,len,a])=>[1,-1].forEach(k=>H(true,k*x,y,`<g transform="rotate(${-k*a} ${k*x} ${y})">${ringlet(k*x,y,len,7)}</g>`)));
        front=p(`M-32,8L-32,-4${scallop(0,-4,32,36,180,360,10,14,true)}L32,8${bend('L27,8C27,-10 16,-22 0,-29C-16,-22 -27,-10 -27,8')}Z`); break;   /* a wavy crown, so the curls don't start abruptly */
      case 'braids':
        [1,-1].forEach(k=>H('mid',k*22.8,11,braid(k*22.8,11,72,9)));   /* one length per side, under the head, over the neck and chest */
        front=p(capF(32,39.5,6,'L27,6C27,-10 14,-24 1,-25L0,-31L-1,-25C-14,-24 -27,-10 -27,6')); break;
      case 'dreadlocks':
        H(false,0,-4,[-3,-2,-1,0,1,2,3].map(i=>rope(i*10,-8,i*13,52-Math.abs(i)*2,7)).join(''));
        [1,-1].forEach(k=>H(true,k*28,0,rope(k*31,0,k*34,54,7)+rope(k*25,2,k*27,48,7)));
        front=p(capF(32,39.5,6,'L27,6C27,-12 14,-24 0,-26C-14,-24 -27,-12 -27,6')); break;
      case 'ponytail':
        H(false,25,0,`<circle cx="25" cy="0" r="6.5" ${A}/>`+p('M22,-6C40,-8 44,22 39,52Q33,58 29,48C33,26 30,10 20,6Z'));
        front=p(capF(30.5,38,2,'L27.5,2C27,-12 14,-23 0,-23C-14,-23 -27,-12 -27.5,2')); break;
      case 'bun':
        front=crown(`<circle cx="0" cy="-43" r="11.5" ${A}/>`,-10,43)+p(capF(30.5,38,2,'L27.5,2C27,-12 14,-23 0,-23C-14,-23 -27,-12 -27.5,2')); break;
    }
  } else {
    const capS=(fx,fy)=>`M${fx},${fy}C${fx},-36 -12,-39 2,-39C22,-39 33,-24 32,-2C32,10 28,18 24,24L14,14C16,6 15,-4 12,-8L2,-9L1,3L-4,3C-5,${fy+10} -12,${fy} ${fx},${fy}Z`;
    const std=capS(-26,-20);
    switch(style){
      case 'crew': front=p(std); break;
      case 'pompadour': front=p(std)+p('M-27,-18C-37,-34 -25,-53 -4,-51C12,-50 25,-43 29,-30C14,-38 -6,-36 -27,-18Z'); break;
      case 'pigtails': front=p(std); H(true,20,-6,`<circle cx="20" cy="-6" r="6" ${A}/>`+p('M17,-9C32,-9 35,44 30,76Q25,80 22,73C25,46 23,14 15,0Z')); break;
      case 'buzz': front=`<path d="${std}" fill="${col}" opacity=".55"/>`; break;
      case 'short': front=p(std)+p('M-27,-19L-31,-13L-22,-17Z'); break;
      case 'sidepart': front=p(capS(-29,-10)); break;
      case 'curly': { const E=(rx,ry,a)=>n2(2+rx*Math.cos(a*Math.PI/180))+','+n2(-6+ry*Math.sin(a*Math.PI/180));   /* a band of curls round the head: bumps outside, a smooth edge inside */
        front=p(std,B)+p(scallop(2,-6,31,35,200,400,10,9.5)+`L${E(21,25,400)}A21,25 0 1 0 ${E(21,25,200)}Z`); break; }
      case 'afro':
        back=p(scallop(5,-10,43,43,0,360,15,10)+'Z');
        front=p(std,B)+p(scallop(-12,-24,13,5,170,330,4,7)+'Z'); break;
      case 'bob': front=p(capS(-29,-13)); H(true,17,-7,`<circle cx="17" cy="-7" r="17.5" fill="${col}" stroke="none"/>`+hangP('M0,-12L33,-6C37,10 37,24 34,30Q20,36 4,31C0,20 0,0 0,-12Z','M33,-6C37,10 37,24 34,30Q20,36 4,31C0,20 0,0 0,-12')); break;
      case 'long': front=p(std); H(true,17,-7,`<circle cx="17" cy="-7" r="17.5" fill="${col}" stroke="none"/>`+hangP('M0,-12L33,-6C38,20 38,60 34,78Q20,85 8,79C4,50 2,20 0,-12Z','M33,-6C38,20 38,60 34,78Q20,85 8,79C4,50 2,20 0,-12')); break;
      case 'ringlets': front=p(`${scallop(2,-7,32.5,35,190,350,8,14)}L33,0C32,10 28,18 24,24L14,14C16,6 15,-4 12,-8L2,-9L1,3L-4,3C-5,-10 -12,-20 -26,-20Z`); [6,13,20,27].forEach((x,i)=>{ const y=-10+i*1.5; H(true,x,y,`<g transform="rotate(${-2-i*2.5} ${x} ${y})">${ringlet(x,y,58+(i%2)*5,8)}</g>`); }); break;
      case 'braids': front=p(std); H(true,24,0,braid(26,0,78,9)); break;
      case 'dreadlocks': front=p(std); [8,15,22,29,35].forEach((x,i)=>{ const y=-10+i*2; H(true,x,y,rope(x,y,x+4+i*1.5,50-i*3,7)); }); break;
      case 'ponytail': H(false,26,0,`<circle cx="26" cy="0" r="6.5" ${A}/>`+p('M24,-8C44,-10 46,30 39,56Q33,59 31,50C36,30 33,10 22,6Z')); front=p(std); break;
      case 'bun': front=`<circle cx="21" cy="-35" r="11.5" ${A}/>`+p(std); break;
    }
  }
  return {back,front,hang};
}

/* the face outline as points (M, C and Q commands), for beards that follow the jaw */
function facePoints(d){
  const t=d.match(/[MCQZ]|-?\d*\.?\d+/g), pts=[]; let i=0, cur=[0,0], cmd='';
  const num=()=>+t[i++];
  while(i<t.length){
    if(/[MCQZ]/.test(t[i])) cmd=t[i++];
    if(cmd==='Z') break;
    if(cmd==='M'){ cur=[num(),num()]; pts.push(cur); cmd='C'; continue; }
    if(cmd==='C'){ const a=cur,b=[num(),num()],c=[num(),num()],e=[num(),num()];
      for(let k=1;k<=12;k++){ const u=k/12,v=1-u; pts.push([v*v*v*a[0]+3*v*v*u*b[0]+3*v*u*u*c[0]+u*u*u*e[0],v*v*v*a[1]+3*v*v*u*b[1]+3*v*u*u*c[1]+u*u*u*e[1]]); } cur=e; }
    else if(cmd==='Q'){ const a=cur,b=[num(),num()],e=[num(),num()];
      for(let k=1;k<=12;k++){ const u=k/12,v=1-u; pts.push([v*v*a[0]+2*v*u*b[0]+u*u*e[0],v*v*a[1]+2*v*u*b[1]+u*u*e[1]]); } cur=e; }
  }
  return pts;
}
/* the jaw line below y0, right side down round the chin and up the left, pushed out by off(y) (in when negative) */
function jawLine(pts,y0,off){
  let top=0; pts.forEach((p,i)=>{ if(p[1]<pts[top][1]) top=i; });
  const ring=pts.slice(top).concat(pts.slice(0,top)), out=[];
  for(let i=0;i<ring.length;i++){ const p=ring[i]; if(p[1]<y0) continue;
    const a=ring[Math.max(0,i-1)], b=ring[Math.min(ring.length-1,i+1)]; let nx=b[1]-a[1], ny=-(b[0]-a[0]); const L=Math.hypot(nx,ny)||1; nx/=L; ny/=L;
    if(nx*p[0]+ny*(p[1]+4)<0){ nx=-nx; ny=-ny; }
    const o=off(p[1]); out.push([n2(p[0]+nx*o),n2(p[1]+ny*o)]); }
  /* exactly at y0 on both sides */
  return out;
}
const halfW=(pts,y)=>{ let best=0; for(const p of pts) if(p[0]>0&&Math.abs(p[1]-y)<Math.abs(best?best[1]-y:1e9)) best=p; return best?best[0]:29; };
function facial(style,view,col,faceD){
  const st=shade(col,-0.3), A=`fill="${col}" stroke="${st}"`;
  const p=(d,a)=>`<path d="${d}" ${a||A}/>`, soft=`fill="${col}" stroke="none" opacity=".3"`;
  if(view==='front'&&faceD&&['stubble','beard','fullbeard','chinstrap'].includes(style)){
    /* jaw beards are built from the face's own outline, offset outward, so they fit every face shape */
    const P=facePoints(faceD), L=a=>a.map(q=>q.join(',')).join('L');
    const y0=style==='beard'||style==='stubble'?-2:-4, wi=n2(halfW(P,y0)-3.5), k=wi/25.5;
    const outer=jawLine(P,y0,style==='fullbeard'?y=>0.5+Math.max(0,y-8)*0.45:()=>0.5);
    if(style==='chinstrap'){ const inner=jawLine(P,y0,()=>-5).reverse(); return p(`M${L(outer)}L${L(inner)}Z`); }
    const inner=style==='fullbeard'?`L${-wi},-4C${n2(-wi+1.5)},8 ${n2(-18*k)},12 -11,13.5Q0,9.5 11,13.5C${n2(18*k)},12 ${n2(wi-1.5)},8 ${wi},-4Z`
      :`L${-wi},-2C${n2(-wi+1.5)},8 ${n2(-18*k)},13 -11,14.5Q0,10 11,14.5C${n2(18*k)},13 ${n2(wi-1.5)},8 ${wi},-2Z`;
    return p(`M${L(outer)}${inner}`,style==='stubble'?soft:A);
  }
  if(view==='front'){
    const mou='M-11,16Q-6,11 0,13.5Q6,11 11,16Q5,15.5 0,16.5Q-5,15.5 -11,16Z';
    const beard='M-29.5,-2C-29.5,18 -16,36.5 0,36.5C16,36.5 29.5,18 29.5,-2L25.5,-2C24,8 18,13 11,14.5Q0,10 -11,14.5C-18,13 -24,8 -25.5,-2Z';
    switch(style){
      case 'stubble': return p(beard,soft);
      case 'moustache': return p(mou);
      case 'handlebar': return p('M-16,11Q-14,16 -8,15.5Q-3,15.5 0,13.5Q3,15.5 8,15.5Q14,16 16,11Q16.5,19 8,18.5Q3,18.5 0,16.5Q-3,18.5 -8,18.5Q-16.5,19 -16,11Z');
      case 'soulpatch': return p('M-3.5,25.5Q0,24.5 3.5,25.5L0,31.5Z');
      case 'goatee': return p(mou)+p('M-11,16Q-12,30 -6,34Q0,37 6,34Q12,30 11,16L7.5,17Q8,25.5 0,26.5Q-8,25.5 -7.5,17Z');
      case 'chinstrap': return p('M-29.5,-4C-29.5,16 -16,36 0,36C16,36 29.5,16 29.5,-4L25,-4C25,14 13,30.5 0,30.5C-13,30.5 -25,14 -25,-4Z');
      case 'chops': return p('M29.5,-6C29.5,10 25,22 17,29L11,22C17,16 21,8 22,-6Z')+p('M-29.5,-6C-29.5,10 -25,22 -17,29L-11,22C-17,16 -21,8 -22,-6Z');
      case 'beard': return p(beard);
      case 'fullbeard': return p('M-30,-4C-31,24 -18,47 0,47C18,47 31,24 30,-4L25.5,-4C24,8 18,12 11,13.5Q0,9.5 -11,13.5C-18,12 -24,8 -25.5,-4Z');
    }
  } else {
    const mou='M-29,13Q-22,11.5 -15,16Q-20,18 -29,17Z';
    const beard='M-1,0L5,0C8,16 14,24 10,31C2,37 -16,38 -24,33C-28,29 -29,22 -28.5,13Q-22,11.5 -15,15C-10,15 -4,10 -1,0Z';
    switch(style){
      case 'stubble': return p(beard,soft);
      case 'moustache': return p(mou);
      case 'handlebar': return p('M-29,13Q-20,11 -11,11Q-10,19.5 -17,18.5Q-22,17 -29,17.5Z');
      case 'soulpatch': return p('M-26,25.5L-19.5,25L-23,31.5Z');
      case 'goatee': return p(mou)+p('M-27.5,25Q-20,27 -14,23Q-9,30 -8,36Q-16,38.5 -23,34Q-28,30 -27.5,25Z');
      case 'chinstrap': return p('M0,2L5,2C6,18 2,30 -8,35.8C-16,36.5 -23,33 -27,26L-23,24C-20,29 -15,31.5 -9,31C-3,27 0,16 0,2Z');
      case 'chops': return p('M-1,0L5,0C7,12 6,22 0,28L-8,22C-4,16 -2,8 -1,0Z');
      case 'beard': return p(beard);
      case 'fullbeard': return p('M-1,-2L5,-2C9,14 18,26 12,36C2,48 -20,48 -27,38C-31,30 -30,20 -28.5,12.5Q-22,11 -15,14C-10,14 -4,8 -1,-2Z');
    }
  }
  return '';
}

const EYEWEAR = {
  glasses:{label:'Glasses',phrase:'glasses',lens:'#CCFFFF',op:0.35,frame:'#2b2b2b'},
  round:{label:'Round glasses',phrase:'round glasses',lens:'#CCFFFF',op:0.35,frame:'#8a5a2b',shape:'round'},
  sunglasses:{label:'Sunglasses',phrase:'sunglasses',lens:'#000000',op:0.92,frame:'#15171a'},
  aviators:{label:'Aviator sunglasses',phrase:'aviator sunglasses',lens:'#666600',op:0.82,frame:'#b8902c',shape:'aviator'},
  cycling:{label:'Cycling sunglasses',phrase:'cycling sunglasses',lens:'#FF6600',op:0.9,frame:'#222222',shape:'shield'},
  sports:{label:'Sports sunglasses',phrase:'sports sunglasses',lens:'#0066CC',op:0.9,frame:'#222222',shape:'sport'}
};
const HEADWEAR = {
  cap:{label:'Cap',noun:'cap',col:'#0066CC'},
  beanie:{label:'Beanie',noun:'beanie',col:'#CC0000'},
  sunhat:{label:'Sun hat',noun:'sun hat',col:'#FFFFCC'},
  hardhat:{label:'Hard hat',noun:'hard hat',col:'#FFCC00'},
  fedora:{label:'Fedora',noun:'fedora',col:'#666666'},
  bikehelmet:{label:'Bicycle helmet',noun:'bicycle helmet',col:'#CC0000'},
  headband:{label:'Headband',noun:'headband',col:'#FF66CC'},
  bow:{label:'Bow hairband',noun:'bow hairband',col:'#CC0000'},
  headphones:{label:'Headphones',noun:'headphones',pl:1,col:'#333333'},
  headset:{label:'Headset',noun:'headset',col:'#333333'},
  skimask:{label:'Ski mask',noun:'ski mask',col:'#333333',mask:true},
  motohelmet:{label:'Motorcycle helmet',noun:'motorcycle helmet',col:'#222222',mask:true}
};
const ACCESSORIES = {
  watchL:{label:'Watch (L)'},watchR:{label:'Watch (R)'},braceletL:{label:'Bracelet (L)'},braceletR:{label:'Bracelet (R)'},
  ringL:{label:'Ring (L)'},ringR:{label:'Ring (R)'},glovesL:{label:'Glove (L)'},glovesR:{label:'Glove (R)'},
  elbowpadL:{label:'Elbow pad (L)'},elbowpadR:{label:'Elbow pad (R)'},kneepadL:{label:'Knee pad (L)'},kneepadR:{label:'Knee pad (R)'},
  mascara:{label:'Mascara'},blush:{label:'Blush'},lipstick:{label:'Lipstick'},necklace:{label:'Necklace'},choker:{label:'Choker'},backpack:{label:'Backpack'},fannypack:{label:'Fanny pack'},studs:{label:'Stud earrings'},drops:{label:'Drop earrings'},scarf:{label:'Scarf'},tie:{label:'Tie'}
};
/* a scarf's three stripes: the chosen colour and the two a third of the colour wheel away (white and black for a grey) */
function scarfColours(c){ const n=parseInt(c.slice(1),16), r=n>>16, g=(n>>8)&255, b=n&255; return Math.max(r,g,b)-Math.min(r,g,b)<24?[c,'#FFFFFF','#000000']:[c,hueRotate(c,120),hueRotate(c,240)]; }
/* rotate a colour's hue by deg degrees */
function hueRotate(hex,deg){
  const n=parseInt(hex.slice(1),16), r=(n>>16)/255, g=((n>>8)&255)/255, b=(n&255)/255, mx=Math.max(r,g,b), mn=Math.min(r,g,b), l=(mx+mn)/2, dl=mx-mn;
  let h=0, sat=0; if(dl){ sat=dl/(1-Math.abs(2*l-1)); h=mx===r?((g-b)/dl)%6:mx===g?(b-r)/dl+2:(r-g)/dl+4; h*=60; }
  h=((h+deg)%360+360)%360; const c=(1-Math.abs(2*l-1))*sat, x=c*(1-Math.abs((h/60)%2-1)), m=l-c/2;
  const [R,G,B]=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return '#'+[R,G,B].map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('').toUpperCase();
}
function eyewearSVG(id,side,tint){
  const e=EYEWEAR[id]; if(!e) return '';
  if(e.shape==='shield'||e.shape==='sport'){
    /* mirror-tinted lenses: the colour runs from the tint at the outer edges to a 60° hue rotation at the nose,
       so the front view is symmetrical. The side view shows one half: rotated at the front, plain tint at the temple. */
    const c=tint||e.lens, c30=hueRotate(c,30), c60=hueRotate(c,60), st=`stroke="${e.frame}" stroke-width="1.4"`, op=`fill-opacity="${e.op}"`;
    const grad=(id,stops)=>`<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">${stops.map(([o,col])=>`<stop offset="${o}" stop-color="${col}"/>`).join('')}</linearGradient>`;
    const arm=d=>`<path d="${d}" fill="none" stroke="${e.frame}" stroke-width="2.4" stroke-linecap="round"/>`, brow=d=>`<path d="${d}" fill="none" stroke="${e.frame}" stroke-width="2.6" stroke-linecap="round"/>`;
    const g1='hcg'+(++UID), g2='hcg'+(++UID);
    if(e.shape==='shield') return side
      ?grad(g1,[[0,c60],[1,c]])+arm('M-7,-6L8,-5')+`<path d="M-27.5,-9Q-16,-11 -6,-9Q-4,-2 -9,3Q-17,6.5 -27,2.5Q-29,-3 -27.5,-9Z" fill="url(#${g1})" ${op} ${st}/>`+brow('M-27,-8.6Q-16,-10.6 -6.4,-8.6')
      :grad(g1,[[0,c],[0.25,c30],[0.5,c60],[0.75,c30],[1,c]])+arm('M-21,-6L-29,-5M21,-6L29,-5')+`<path d="M-22,-8.5Q0,-11.5 22,-8.5Q24,0 17.5,4Q9,6.5 3,1.5Q0,-0.5 -3,1.5Q-9,6.5 -17.5,4Q-24,0 -22,-8.5Z" fill="url(#${g1})" ${op} ${st}/>`+brow('M-21.6,-8.2Q0,-11.2 21.6,-8.2');
    /* sport: two separate angular lenses; m = +1 when the outer corner is on the +x side */
    const lens=(cx,m,id)=>`<path d="M${cx-m*7.5},-7.5L${cx+m*9},-6.5Q${cx+m*10.5},-1 ${cx+m*6},3.6Q${cx-m},5.6 ${cx-m*7},2Z" fill="url(#${id})" ${op} ${st}/>`;
    return side
      ?grad(g1,[[0,c60],[1,c]])+arm('M-7,-5L8,-5')+lens(-16,1,g1)
      :grad(g1,[[0,c],[1,c60]])+grad(g2,[[0,c60],[1,c]])+arm('M-21,-6L-29,-5M21,-6L29,-5')+lens(-11.5,-1,g1)+lens(11.5,1,g2)+brow('M-4,-5Q0,-7 4,-5');
  }
  const w=e.shape==='aviator'?1.1:1.6;
  const fr=`fill="${tint||e.lens}" fill-opacity="${e.op}" stroke="${e.frame}" stroke-width="${w}"`, ln=`fill="none" stroke="${e.frame}" stroke-width="${w}" stroke-linecap="round"`;
  /* m = +1 when the outer corner of the lens is on the +x side */
  const lens=(cx,m)=>e.shape==='round'?`<circle cx="${cx}" cy="-2" r="6.6" ${fr}/>`
    :e.shape==='aviator'?`<path d="M${cx-m*7},-7.5Q${cx},-9 ${cx+m*7.5},-7Q${cx+m*9},0 ${cx+m*4},5Q${cx-m},7.5 ${cx-m*5.5},3.5Q${cx-m*8},-2 ${cx-m*7},-7.5Z" ${fr}/>`
    :`<rect x="${cx-7}" y="-7.5" width="14" height="11" rx="2.5" ${fr}/>`;
  const bridge=e.shape==='aviator'?'M-4.5,-6.5H4.5M-4.5,-2.5Q0,-4.5 4.5,-2.5':'M-4.5,-3Q0,-5.5 4.5,-3';
  if(!side) return lens(-11.5,-1)+lens(11.5,1)+`<path d="${bridge}M-18.5,-3L-28,-4M18.5,-3L28,-4" ${ln}/>`;
  return lens(-15.5,1)+`<path d="M-8.5,-3L7,-4M-22.5,-3L-27,-3" ${ln}/>`;
}
/* ── face parts ─────────────────────────────────────────────────────────── */
const BROWS=[['neutral','Neutral'],['raised','Raised'],['sad','Sad'],['angry','Angry'],['flat','Flat'],['skeptical','One raised']];
const EYE_SHAPES=[['open','Open'],['wide','Wide'],['narrow','Narrow'],['happy','Happy'],['closed','Closed'],['sad','Sad'],['angry','Angry'],['wink','Wink']];
/* the first six are expression mouths; the rest follow the Hanna-Barbera lip-sync chart */
const MOUTHS=[['smile','Smile'],['grin','Grin'],['frown','Frown'],['gritted','Gritted teeth'],['sneer','Sneer'],['wavy','Wavy'],
  ['rest','Rest'],['mbp','M · B · P'],['ai','A · I'],['e','E'],['o','O'],['u','U'],
  ['cdg','C · D · G · K · N · R · S · Th · Y · Z'],['fv','F · V'],['l','L'],['wq','W · Q']];
function mouthSVG(id,lip){
  const In='#4a1717', T='#fff', Tg='#e07a78', G='#b9b9b9';
  const line=(d,w)=>`<path d="${d}" fill="none" stroke="${lip}" stroke-width="${w||2.2}" stroke-linecap="round"/>`;
  const shape=(d,fill)=>`<path d="${d}" fill="${fill}" stroke="${lip}" stroke-width="1.6"/>`;
  const flat=(d,fill)=>`<path d="${d}" fill="${fill}" stroke="none"/>`;
  const rim=d=>`<path d="${d}" fill="none" stroke="${lip}" stroke-width="1.6"/>`;   /* the lip outline, drawn last so it covers the teeth's edges */
  const open='M-7,18.5Q0,16.5 7,18.5Q6,28 0,28.5Q-6,28 -7,18.5Z', teeth='M-5.8,18.7Q0,17.5 5.8,18.7L5.3,20.8Q0,20.1 -5.3,20.8Z';
  switch(id){
    case 'grin': return shape('M-9.5,17.5Q0,21 9.5,17.5Q8,28 0,28.5Q-8,28 -9.5,17.5Z',In)+flat('M-8.3,18.3Q0,21.3 8.3,18.3L7.6,20.9Q0,23.4 -7.6,20.9Z',T)+`<ellipse cx="0" cy="26.3" rx="3.8" ry="1.7" fill="${Tg}" stroke="none"/>`;
    case 'frown': return line('M-7,23.5Q0,18.5 7,23.5');
    case 'gritted': return shape('M-8,19Q0,18 8,19L7.5,24.5Q0,25.5 -7.5,24.5Z',T)+`<path d="M-7.7,21.8H7.7M-4,18.6V25M0,18.5V25.2M4,18.6V25" fill="none" stroke="${G}" stroke-width=".8"/>`;
    case 'sneer': return line('M-7,22.5Q-2,20 2,21.5Q5,22.5 7.5,18.5');
    case 'wavy': return line('M-7.5,22Q-5,19.5 -2.5,22T2.5,22T7.5,22');
    case 'rest': return line('M-6,21.5Q0,23 6,21.5');
    case 'mbp': return line('M-6.5,21.6Q0,20.7 6.5,21.6',2.6);
    case 'ai': return shape(open,In)+flat(teeth,T)+`<ellipse cx="0" cy="26" rx="3.6" ry="1.8" fill="${Tg}" stroke="none"/>`;
    case 'e': { const m='M-9,18.5Q0,20 9,18.5Q7,25.5 0,26Q-7,25.5 -9,18.5Z'; return flat(m,In)   /* wide, the jaw slightly dropped: upper and lower teeth with a dark gap between */
      +flat('M-8.3,18.9Q0,20.3 8.3,18.9L7.7,21.1Q0,22.4 -7.7,21.1Z',T)+flat('M-6.9,23.5Q0,24.6 6.9,23.5Q5.5,25.4 0,25.7Q-5.5,25.4 -6.9,23.5Z',T)+rim(m); }
    case 'o': return `<ellipse cx="0" cy="22" rx="4.2" ry="5.5" fill="${In}" stroke="${lip}" stroke-width="2"/>`;
    case 'u': return `<ellipse cx="0" cy="22" rx="2.5" ry="3.1" fill="${In}" stroke="${lip}" stroke-width="2.4"/>`;
    case 'cdg': { const m='M-7.5,19.5Q0,18.5 7.5,19.5Q6,24.5 0,24.8Q-6,24.5 -7.5,19.5Z'; return flat(m,T)+`<path d="M-7,21.9H7" fill="none" stroke="${G}" stroke-width=".8"/>`+rim(m); }
    case 'fv': return line('M-6.5,19.2Q0,18.2 6.5,19.2',1.6)+`<path d="M-4.6,19H4.6V22Q0,22.9 -4.6,22Z" fill="${T}" stroke="${lip}" stroke-width=".9"/>`+line('M-6.5,23Q0,25 6.5,23');
    case 'l': return shape(open,In)+flat(teeth,T)+`<ellipse cx="0" cy="22" rx="3.4" ry="2.7" fill="${Tg}" stroke="none"/>`;
    case 'wq': return `<ellipse cx="0" cy="22" rx="3.3" ry="3.9" fill="${In}" stroke="${lip}" stroke-width="2.8"/>`;
  }
  return line('M-7,20.5Q0,25 7,20.5');   /* smile */
}
/* Plutchik's wheel: eight petals, each mild → basic → intense. [id, label, eyebrows, eyes, mouth] */
const EMOTIONS=[
  ['Joy',[['serenity','Serenity','neutral','closed','smile'],['joy','Joy','raised','happy','e'],['ecstasy','Ecstasy','raised','wide','grin']]],
  ['Trust',[['acceptance','Acceptance','neutral','open','smile'],['trust','Trust','raised','open','smile'],['admiration','Admiration','raised','wide','e']]],
  ['Fear',[['apprehension','Apprehension','sad','open','mbp'],['fear','Fear','sad','wide','wavy'],['terror','Terror','sad','wide','ai']]],
  ['Surprise',[['distraction','Distraction','skeptical','open','u'],['surprise','Surprise','raised','wide','o'],['amazement','Amazement','raised','wide','ai']]],
  ['Sadness',[['pensiveness','Pensiveness','sad','narrow','mbp'],['sadness','Sadness','sad','sad','frown'],['grief','Grief','sad','closed','wavy']]],
  ['Disgust',[['boredom','Boredom','flat','narrow','rest'],['disgust','Disgust','flat','narrow','sneer'],['loathing','Loathing','angry','narrow','sneer']]],
  ['Anger',[['annoyance','Annoyance','angry','open','mbp'],['anger','Anger','angry','angry','frown'],['rage','Rage','angry','angry','gritted']]],
  ['Anticipation',[['interest','Interest','skeptical','open','smile'],['anticipation','Anticipation','raised','open','cdg'],['vigilance','Vigilance','angry','wide','mbp']]]
];
const NEUTRAL_FACE=['neutral','Neutral','neutral','open','rest'];
/* Body language for each Plutchik emotion, front view, with the face of the matching EMOTIONS entry.
   Same shape as POSES (applyPose takes either id), plus group (the petal), face and extra (other fields it sets,
   such as thumbFlipL / thumbFlipR). Ids are 'em_' + emotion. */
const CROUCH=(h,k,a)=>({hipL:-h,kneeL:k,ankleL:-a,hipR:h,kneeR:-k,ankleR:a});
const EMO_BODY={
  serenity:{joints:{...STAND,neck:5}},
  joy:{joints:{...STAND,shoulderL:-32,elbowL:-18,shoulderR:32,elbowR:18}},
  ecstasy:{joints:{...STAND,shoulderL:-150,elbowL:-12,shoulderR:150,elbowR:12},held:{left:'hand_open',right:'hand_open'}},
  acceptance:{joints:{...STAND,neck:5,shoulderR:38,elbowR:-139},held:{left:'hand_open',right:'hand_open'}},
  trust:{joints:{...STAND,shoulderL:-55,elbowL:-15,shoulderR:55,elbowR:15},held:{left:'hand_open',right:'hand_open'}},
  admiration:{joints:{...STAND,neck:-4,shoulderL:-25,elbowL:131,shoulderR:25,elbowR:-131},held:{left:'hand_open',right:'hand_open'}},
  apprehension:{joints:{...STAND,torso:-3,shoulderR:-75,elbowR:-132}},
  fear:{joints:{...STAND,...CROUCH(8,14,42),shoulderL:-43,elbowL:164,shoulderR:43,elbowR:-164},held:{left:'hand_open',right:'hand_open'}},
  terror:{joints:{...STAND,...CROUCH(16,28,48),shoulderL:-135,elbowL:-127,shoulderR:135,elbowR:127},held:{left:'hand_open',right:'hand_open'},extra:{thumbFlipL:true,thumbFlipR:true}},
  distraction:{head:'left',joints:{...STAND,neck:8,shoulderR:134,elbowR:88}},
  surprise:{joints:{...STAND,shoulderL:-43,elbowL:-136,shoulderR:43,elbowR:136},held:{left:'hand_open',right:'hand_open'}},
  amazement:{joints:{...STAND,neck:-3,shoulderL:-135,elbowL:-127,shoulderR:135,elbowR:127},held:{left:'hand_open',right:'hand_open'},extra:{thumbFlipL:true,thumbFlipR:true}},
  pensiveness:{head:'left',joints:{...STAND,neck:6,shoulderR:-59,elbowR:-140,shoulderL:-38,elbowL:139}},
  sadness:{joints:{...STAND,neck:12,shoulderL:-2,elbowL:-2,shoulderR:2,elbowR:2}},
  grief:{joints:{...STAND,...CROUCH(10,18,44),shoulderL:92,elbowL:115,shoulderR:-92,elbowR:-115}},
  boredom:{joints:{...STAND,neck:10,shoulderL:22,elbowL:112,shoulderR:-22,elbowR:-112}},
  disgust:{head:'left',joints:{...STAND,torso:-8,neck:-8,shoulderL:-43,elbowL:-136},held:{left:'hand_open'}},
  loathing:{head:'left',joints:{...STAND,torso:-12,neck:-10,shoulderL:-82,elbowL:20},held:{left:'hand_open'}},
  annoyance:{joints:{...STAND,shoulderL:-50,elbowL:95,shoulderR:50,elbowR:-95},held:{left:'hand_closed',right:'hand_closed'}},
  anger:{joints:{...STAND,...CROUCH(10,0,45),shoulderL:-20,elbowL:28,shoulderR:20,elbowR:-28},held:{left:'hand_closed',right:'hand_closed'}},
  rage:{joints:{...STAND,...CROUCH(12,6,48),shoulderL:-105,elbowL:-55,shoulderR:105,elbowR:55},held:{left:'hand_closed',right:'hand_closed'}},
  interest:{head:'left',joints:{...STAND,neck:8,shoulderR:-59,elbowR:-140,shoulderL:-50,elbowL:95},held:{left:'hand_open',right:'hand_point'}},
  anticipation:{joints:{...STAND,shoulderL:-26,elbowL:97,shoulderR:26,elbowR:-97},held:{left:'hand_open',right:'hand_open'}},
  vigilance:{joints:{...STAND,...CROUCH(12,22,46),shoulderL:-32,elbowL:72,shoulderR:32,elbowR:-72}}
};
/* how far each emotion tips the head: chin down for sad, shy or angry looks, chin up for joy, surprise or scorn */
const EMO_NOD={serenity:4,ecstasy:-10,admiration:-5,apprehension:6,fear:5,distraction:-4,surprise:-6,amazement:-8,
  pensiveness:9,sadness:14,grief:16,boredom:7,disgust:-5,loathing:-8,annoyance:4,anger:7,rage:5,interest:3,vigilance:5};
/* The 3D version of a preset (house-character-three.js and the 3D editors), where it differs from the 2D drawing:
     joints   joint angles that are different in 3D (all the others are the 2D ones)
     x3       the 3D extras, as the 3D editors' sliders show them: the head turn (headYaw) and neck flexion (neckFlex) are
              the whole turn, with the 2D head facing and nod already in them (a preset without them keeps those)
   applyPose() puts these on the character as joints3d (the 3D joints minus the 2D ones) and pose3d (the 3D extras on
   top of what the 2D head facing and nod already turn), which the 3D renderers add to the 2D pose. The 2D drawing
   ignores both. Wrist and arm rolls also keep the hands clear of the body. */
const POSE_3D={
  em_ecstasy:{x3:{wristLRoll:180,wristRRoll:180}},
  em_surprise:{x3:{armLRoll:-77,armRRoll:83,wristLRoll:180,wristRRoll:180}},
  em_distraction:{x3:{headYaw:-26}},
  em_fear:{x3:{shoulderLSwing:50,armLRoll:90,shoulderRSwing:50,armRRoll:-90}},   /* hands up in front of the chest (in 2D they fold back into the shoulders) */
  phone_call:{joints:{neck:1,shoulderL:-15,elbowL:0,wristL:12,shoulderR:8,elbowR:-127,wristR:-71},
    x3:{neckFlex:0,shoulderLSwing:-8,armLRoll:57,wristLRoll:-62,shoulderRSwing:113,armRRoll:-96,wristRSwing:5,wristRRoll:-171}},
  phone_video:{joints:{neck:1,shoulderL:-8,elbowL:104,wristL:12,shoulderR:8,elbowR:-103,wristR:-16},
    x3:{neckFlex:25,shoulderLSwing:45,armLRoll:57,wristLRoll:-62,shoulderRSwing:45,armRRoll:-60,wristRSwing:27,wristRRoll:70,itemRRot:-45}},
  /* hands on hips, as in Annoyance (the 2D angles alone put the forearms through the waist in 3D) */
  hips:{joints:{shoulderL:-47,elbowL:105,wristL:0,shoulderR:46,elbowR:-106,wristR:-180},
    x3:{shoulderLSwing:-20,armLRoll:12,wristLSwing:90,wristLRoll:80,shoulderRSwing:-12,armRRoll:-16,wristRSwing:-80,wristRRoll:92}},
  em_pensiveness:{x3:{shoulderLSwing:40,armLRoll:20}},   /* the forearm under the other elbow, in front of the body */
  em_admiration:{joints:{neck:-8,shoulderL:-21,elbowL:139,wristL:-29,shoulderR:12,elbowR:-140,wristR:0},
    x3:{neckFlex:-5,shoulderLSwing:30,armLRoll:40,wristLSwing:-6,wristLRoll:-136,shoulderRSwing:28,armRRoll:-38,wristRSwing:0,wristRRoll:132}},
  em_acceptance:{joints:{neck:5,shoulderL:-8,elbowL:24,wristL:-11,shoulderR:38,elbowR:-139,wristR:0},
    x3:{neckFlex:0,shoulderLSwing:13,armLRoll:40,wristLSwing:-6,wristLRoll:-136,shoulderRSwing:28,armRRoll:-38,wristRRoll:132}},
  em_annoyance:{joints:{neck:0,shoulderL:-47,elbowL:105,wristL:0,shoulderR:46,elbowR:-106,wristR:-180},
    x3:{neckFlex:4,shoulderLSwing:-20,armLRoll:12,wristLSwing:90,wristLRoll:80,shoulderRSwing:-12,armRRoll:-16,wristRSwing:-80,wristRRoll:92}},
  em_anticipation:{joints:{shoulderL:-14,elbowL:101,wristL:-41,shoulderR:19,elbowR:-101,wristR:28},
    x3:{shoulderLSwing:22,armLRoll:51,wristLSwing:-57,wristLRoll:135,shoulderRSwing:28,armRRoll:-42,wristRSwing:-66,wristRRoll:-141}},
  em_interest:{joints:{neck:8,shoulderL:-4,elbowL:88,wristL:0,shoulderR:-16,elbowR:-131,wristR:-35},
    x3:{headYaw:14,neckFlex:13,shoulderLSwing:22,armLRoll:34,wristLSwing:9,wristLRoll:-75,shoulderRSwing:58,armRRoll:-39,wristRSwing:23,wristRRoll:123}}
};
/* the 3D pose of preset p as the 3D editors set it (their sliders): { x3, joints? }. x3 has the head turn and neck flexion
   the 2D head facing and nod give (profile nods stay in the neck angle, as the editors fold them), the preset's own 3D
   extras, and 0 for the other arm, wrist and head turns any 3D preset uses (so one preset doesn't keep the last one's
   arm rolls); joints, for a preset with 3D joint changes, every joint. house-character-view3d.js puts this in each
   preset's extra, which the 3D keyframe editor applies with the preset (applyPose itself leaves both out). */
const X3_RESET=[...new Set(['headYaw','neckFlex',...Object.values(POSE_3D).flatMap(o=>Object.keys(o.x3||{}))])].filter(k=>!/^item/.test(k));   /* (an item's rotation stays: it belongs to what is held) */
function pose3dFull(p){
  const o=POSE_3D[p.id]||{}, t=p.turn||0, prof=Math.abs(t)>=45, wrapD=v=>((v+180)%360+360)%360-180, x3={};
  for(const k of X3_RESET) x3[k]=0;
  const yaw=!prof?({left:-90,right:90}[p.head]||0):t<0?({right:180,front:90}[p.head]||0):({left:180,front:-90}[p.head]||0);
  x3.headYaw=Math.max(-90,Math.min(90,wrapD(yaw))); x3.neckFlex=prof?0:Math.max(-75,Math.min(75,Math.round(p.nod||0)));
  Object.assign(x3,o.x3||{});
  const r={x3};
  if(o.joints){ r.joints={}; JOINTS.forEach(([k])=>r.joints[k]=wrapD(k in o.joints?o.joints[k]:(p.joints[k]||0))); }
  return r;
}
/* someone on the phone (kind 'call' or 'video', the phone_call / phone_video presets): whatever pose data is in, the
   right arm goes back to holding the phone (its 2D angles, the phone and its grip, and its 3D joints and turns), and on a
   video call the head bends to look at the screen; the left arm keeps the pose's gesture. Returns data. */
const PHONE_ARM=['shoulderR','elbowR','wristR'], PHONE_X3=['shoulderRSwing','armRRoll','wristRSwing','wristRRoll','itemRRot'];
function holdPhone(data,kind){
  const p=POSES.find(x=>x.id===(kind==='video'?'phone_video':'phone_call')); if(!p||!data) return data;
  data.joints=data.joints||{}; for(const k of PHONE_ARM) data.joints[k]=p.joints[k]||0;
  data.held=Object.assign({},data.held,{right:'phone'}); data.heldRightGrip=p.extra.heldRightGrip;
  const t=pose3dOf(p), j3=Object.assign({},data.joints3d||{}), x3=Object.assign({},data.pose3d||{});
  for(const k of PHONE_ARM){ delete j3[k]; if(t.joints3d[k]) j3[k]=t.joints3d[k]; }
  for(const k of PHONE_X3){ delete x3[k]; if(t.pose3d[k]) x3[k]=t.pose3d[k]; }
  if(kind==='video'){ const prof=Math.abs(data.torsoOrientation||0)>=45; if(!prof){ const v=POSE_3D.phone_video.x3.neckFlex-(data.headNod||0); if(v) x3.neckFlex=v; else delete x3.neckFlex; } }
  if(Object.keys(j3).length) data.joints3d=j3; else delete data.joints3d;
  if(Object.keys(x3).length) data.pose3d=x3; else delete data.pose3d;
  return data;
}
/* the 3D settings of preset p (a POSES or EMOTION_POSES entry): { joints3d, pose3d } as applyPose stores them, or null */
function pose3dOf(p){
  const o=POSE_3D[p.id]; if(!o) return null;
  const prof=Math.abs(p.turn||0)>=45, wrapD=v=>((v+180)%360+360)%360-180, j3={}, x3={};
  for(const k in o.joints||{}){ const v=wrapD(o.joints[k]-(p.joints[k]||0)); if(v) j3[k]=v; }
  /* what the 2D head facing and nod already turn in 3D (house-character-three.js turns them the same way) */
  const t=p.turn||0, yaw2d=!prof?({left:-90,right:90}[p.head]||0):t<0?({right:180,front:90}[p.head]||0):({left:180,front:-90}[p.head]||0);
  const had={headYaw:yaw2d, neckFlex:prof?0:(p.nod||0)};
  for(const k in o.x3||{}){ const v=wrapD(o.x3[k]-(had[k]||0)); if(v) x3[k]=v; }
  return {joints3d:j3, pose3d:x3};
}
const EMOTION_POSES=EMOTIONS.flatMap(([group,list])=>list.map(([id,label,brows,eyes,mouth])=>
  ({id:'em_'+id,label,group,head:EMO_BODY[id].head||'front',joints:EMO_BODY[id].joints,held:EMO_BODY[id].held,extra:EMO_BODY[id].extra,nod:EMO_NOD[id]||0,face:{eyebrows:brows,eyes,mouth}})));
function headwearSVG(id,side,col,rear,nod){
  const out=headwearRaw(id,side,col,rear,nod=side||rear?0:Number(nod)||0);
  if(!nod||!out) return out;
  /* a front nod: hats and headbands ride on the front of the crown and dip or lift with it; bands from ear to
     ear (bow, headphones, headset) go with the ears; the ski mask is the head itself (only its eye hole moves) */
  const dy=['bow','headphones','headset'].includes(id)?-nod*0.12:id==='skimask'||id==='motohelmet'?0:crownDy(nod,45,40);
  if(!dy) return out;
  if(id==='headband'||dy===-nod*0.12) return `<g transform="translate(0 ${n2(dy)})">${out}</g>`;
  /* a hat keeps its crown where it is and its brim dips (more of the top shows) or lifts (less of it) */
  const top=-45, brim={sunhat:-21,fedora:-19}[id]||-17, sy=1+dy/(brim-top);
  let body=out, strap='';
  if(id==='bikehelmet'){   /* the chin strap stays round the chin (the head's outline does not move) */
    const m=out.match(/<path d="M-29\.6[^>]*\/><rect[^>]*\/>/);
    if(m){ body=out.replace(m[0],''); strap=m[0]; }
  }
  return strap+`<g transform="translate(0 ${top}) scale(1 ${sy.toFixed(3)}) translate(0 ${-top})">${body}</g>`;
}
function headwearRaw(id,side,col,rear,nod){
  let h=HEADWEAR[id]; if(!h) return ''; h={...h,col:col||h.col};
  const dk=edge(h.col), A=`fill="${h.col}" stroke="${dk}"`, B=`fill="${shade(h.col,-0.18)}" stroke="${dk}"`;
  const t=side?'<g transform="translate(2 0)">':'<g>';
  switch(id){
    case 'beanie': return t+`<path d="M-32,-14C-34,-54 34,-54 32,-14Z" ${A}/><rect x="-33.5" y="-23" width="67" height="11" rx="4" ${B}/></g>`;
    case 'cap': return t+`<path d="M-31,-17C-33,-53 33,-53 31,-17Z" ${A}/>`+(rear?`<path d="M-7,-17Q0,-27 7,-17" fill="none" stroke="${dk}"/>`:side?'':`<path d="M-27,-18Q0,-6 27,-18Q0,-25 -27,-18Z" ${B}/>`)+'</g>'
      +(side?`<path d="M-28,-24L-48,-19Q-56,-16 -50,-14L-27,-16Z" ${B}/>`:'');
    case 'sunhat': return t+`<ellipse cx="0" cy="-21" rx="54" ry="7.5" ${A}/><path d="M-27,-21C-29,-53 29,-53 27,-21Z" ${A}/><path d="M-27,-22.5Q0,-16 27,-22.5L27.4,-28Q0,-21.5 -27.4,-28Z" fill="#8a5a3b" stroke="none"/></g>`;
    case 'hardhat': return t+`<path d="M-32,-16C-34,-56 34,-56 32,-16Z" ${A}/><path d="M-4,-45Q0,-47.5 4,-45V-17H-4Z" ${B}/><path d="M-37,-17H37Q38,-11 32,-11H-32Q-38,-11 -37,-17Z" ${A}/></g>`;
    case 'bikehelmet': { const sl='fill="#222" fill-opacity=".55" stroke="none"', strapc=`fill="none" stroke="#333" stroke-width="1.6"`;
      return side
        ?t+`<path d="M-2,-16L-12,34M18,-14L-10,34" ${strapc}/><path d="M-35,-17C-37,-50 16,-60 40,-24Q42,-16 34,-15Q0,-22 -35,-17Z" ${A}/><path d="M-22,-30Q-6,-46 16,-44L20,-38Q0,-40 -18,-26ZM-10,-22Q8,-32 26,-30L28,-24Q10,-26 -6,-19Z" ${sl}/></g>`
        :t+`<path d="M-29.6,-14C-30.4,16 -17,36.6 0,36.6C17,36.6 30.4,16 29.6,-14" ${strapc}/><rect x="-3" y="34.6" width="6" height="4" rx="1" fill="#333" stroke="none"/><path d="M-33,-14C-35,-58 35,-58 33,-14Q0,-24 -33,-14Z" ${A}/><path d="M-3,-44H3L4,-22H-4ZM-17,-39L-11,-42L-9,-22L-15,-21ZM17,-39L11,-42L9,-22L15,-21ZM-27,-27L-23,-32L-20,-20L-25,-18ZM27,-27L23,-32L20,-20L25,-18Z" ${sl}/></g>`; }
    case 'fedora': return t+`<ellipse cx="0" cy="-19" rx="45" ry="6.5" ${A}/><path d="M-27,-20C-29,-42 -22,-52 -9,-50Q0,-45.5 9,-50C22,-52 29,-42 27,-20Z" ${A}/><path d="M-27,-21Q0,-15.5 27,-21L27.6,-27.5Q0,-22 -27.6,-27.5Z" fill="${shade(h.col,-0.55)}" stroke="none"/></g>`;
    case 'bow': case 'headphones': case 'headset': {
      /* a band over the crown from ear to ear, just in front of the ears; in profile it is a vertical strip */
      const w=id==='bow'?4.5:5.5, o=31.5, q=o-w;
      const band=side?`<path d="M-4,-39.5H${n2(-4+w+1)}Q${n2(-3+w+1)},-20 ${n2(-4+w+1)},-4H-4Q-3,-20 -4,-39.5Z" ${A}/>`
        :`<path d="M${-o},-1C${-o-1},-31 -18,-40.5 0,-40.5C18,-40.5 ${o+1},-31 ${o},-1L${q},-1C${q+0.5},-27 15,${n2(-40.5+w)} 0,${n2(-40.5+w)}C-15,${n2(-40.5+w)} ${-q-0.5},-27 ${-q},-1Z" ${A}/>`;
      if(id==='bow'){ const bx=side?-1:14, by=side?-41:-38;
        return t+band+`<g transform="translate(${bx} ${by})"><path d="M0,0L-13,-8Q-15,0 -13,8Z" ${A}/><path d="M0,0L13,-8Q15,0 13,8Z" ${A}/><circle r="3.6" ${B}/></g></g>`; }
      const cups=side?`<ellipse cx="4" cy="2" rx="9.5" ry="11.5" ${A}/><ellipse cx="4" cy="2" rx="5.5" ry="7.5" ${B}/>`
        :[-1,1].map(k=>`<rect x="${k>0?28.5:-36.5}" y="-9" width="8" height="22" rx="3.5" ${A}/>`).join('');
      const mic=id!=='headset'||rear?'':side?`<path d="M0,10Q-10,24 -25,21" fill="none" stroke="${h.col}" stroke-width="2.2" stroke-linecap="round"/><ellipse cx="-27" cy="21" rx="3.6" ry="2.8" ${B}/>`
        :`<path d="M-32,11Q-30,25 -14,24" fill="none" stroke="${h.col}" stroke-width="2.2" stroke-linecap="round"/><ellipse cx="-12" cy="24" rx="3.6" ry="2.8" ${B}/>`;
      return t+band+cups+mic+'</g>'; }
    case 'skimask': {   /* a balaclava: covers the whole head, ears and neck, with one opening for the eyes */
      const knit=`<path d="${side?'M-24,-30Q4,-40 26,-28M-26,22Q2,30 24,20':'M-26,-30Q0,-40 26,-30M-28,24Q0,32 28,24'}" fill="none" stroke="${dk}" stroke-opacity=".45" stroke-width="1.4"/>`;
      const m=side
        ?`<path fill-rule="evenodd" d="M-31,-6C-32,-34 -16,-41 2,-41C22,-41 36,-26 34,4C33,20 30,30 24,38L24,46H-10L-9,38C-22,36 -32,26 -33,10L-38,6L-31,-6ZM-33,-10H-4Q-2,-2 -4,6H-34Q-36,-2 -33,-10Z" ${A}/>`
        :`<path fill-rule="evenodd" d="M-36,2C-36,-30 -20,-41 0,-41C20,-41 36,-30 36,2C36,20 31,31 22,37L21,46H-21L-22,37C-31,31 -36,20 -36,2Z${rear?'':nod?`M-23,${n2(-10+nod*0.3)}H23Q27,${n2(-2+nod*0.3)} 23,${n2(7+nod*0.3)}H-23Q-27,${n2(-2+nod*0.3)} -23,${n2(-10+nod*0.3)}Z`:'M-23,-10H23Q27,-2 23,7H-23Q-27,-2 -23,-10Z'}" ${A}/>`;   /* from behind: no eye opening */
      return t+m+knit+'</g>'; }
    case 'headband': return t+`<path d="M-30.5,-19Q0,-30 30.5,-19L30.5,-13Q0,-24 -30.5,-13Z" ${A}/></g>`;
    case 'motohelmet': {   /* a full-face helmet: a round shell over the whole head down to under the chin, a chin bar, and a tinted
                              visor over a window from the brows to under the nose */
      const vis='fill="#1d2a3a" fill-opacity=".38" stroke="#111" stroke-width="1.6"', rim=`fill="none" stroke="${shade(h.col,-0.45)}" stroke-width="2.2"`;
      if(rear) return t+`<path d="M-40,10C-42,-40 -22,-56 0,-56C22,-56 42,-40 40,10C39,30 30,44 20,48H-20C-30,44 -39,30 -40,10Z" ${A}/><path d="M-36,30Q0,40 36,30" ${rim}/></g>`;
      if(side){ const win='M-44,-15Q-30,-19 -14,-16Q-12,-4 -14,9Q-30,11 -45,8Q-46,-3 -44,-15Z';
        return t+`<path fill-rule="evenodd" d="M-42,8C-44,-42 -10,-58 14,-54C36,-50 44,-26 42,6C41,26 34,42 22,48H-14C-30,44 -40,30 -42,8Z${win}" ${A}/><path d="${win}" ${vis}/>`
          +`<path d="M-38,30Q-14,38 14,40" ${rim}/><path d="M-36,18H-24M-36,23H-24" stroke="${shade(h.col,-0.55)}" stroke-width="1.6"/></g>`; }
      const win='M-25,-16Q0,-22 25,-16Q28,-3 24,10Q0,15 -24,10Q-28,-3 -25,-16Z';
      return t+`<path fill-rule="evenodd" d="M-40,10C-42,-40 -22,-56 0,-56C22,-56 42,-40 40,10C39,30 30,44 20,48H-20C-30,44 -39,30 -40,10Z${win}" ${A}/><path d="${win}" ${vis}/>`
        +`<path d="M-26,-19Q0,-26 26,-19" ${rim}/><path d="M-8,26H8M-8,31H8M-8,36H8" stroke="${shade(h.col,-0.55)}" stroke-width="1.8" stroke-linecap="round"/></g>`; }
  }
  return '';
}

/* ── face shapes, eyes, noses and ears: inherited features, separate from the expression ──────────────
   Front-view head outlines (head-centre coordinates; the oval is the original head). chin = lowest point. */
const FACE_SHAPES=[['oval','Oval'],['round','Round'],['square','Square'],['rectangle','Rectangle'],['oblong','Oblong'],['heart','Heart'],['diamond','Diamond'],['triangle','Triangle (pear)']];
const FACE_GEO={
  oval:{d:'M-29,-4C-29,-30 -17,-36 0,-36C17,-36 29,-30 29,-4C29,16 16,35 0,35C-16,35 -29,16 -29,-4Z',chin:35},
  round:{d:'M-30,-4C-30,-31 -17,-36 0,-36C17,-36 30,-31 30,-4C30,19 18,33 0,33C-18,33 -30,19 -30,-4Z',chin:33},
  square:{d:'M-29.5,-4C-29.5,-30 -17,-36 0,-36C17,-36 29.5,-30 29.5,-4C29.5,15 26,28 16.5,32.5Q8.5,35 0,35Q-8.5,35 -16.5,32.5C-26,28 -29.5,15 -29.5,-4Z',chin:35},
  rectangle:{d:'M-28,-4C-28,-30 -16.5,-36 0,-36C16.5,-36 28,-30 28,-4C28,17 25,30 16,35Q8.5,38 0,38Q-8.5,38 -16,35C-25,30 -28,17 -28,-4Z',chin:38},
  oblong:{d:'M-27.5,-4C-27.5,-30 -16.5,-36 0,-36C16.5,-36 27.5,-30 27.5,-4C27.5,18 15,38 0,38C-15,38 -27.5,18 -27.5,-4Z',chin:38},
  heart:{d:'M-30,-6C-30,-31 -17,-36 0,-36C17,-36 30,-31 30,-6C30,12 17,28.5 6,33.3Q0,35.6 -6,33.3C-17,28.5 -30,12 -30,-6Z',chin:35},
  diamond:{d:'M-25,-12C-24,-31 -14,-36 0,-36C14,-36 24,-31 25,-12Q30,-4 29,3C27,19 13,34 0,35C-13,34 -27,19 -29,3Q-30,-4 -25,-12Z',chin:35},
  triangle:{d:'M-26,-4C-26,-30 -15,-36 0,-36C15,-36 26,-30 26,-4C27.5,15 25.5,28 16,33Q8.5,35 0,35Q-8.5,35 -16,33C-25.5,28 -27.5,15 -26,-4Z',chin:35}};
/* eye shapes: sx, sy scale the white of the eye; tilt lifts (+) or drops (−) the outer corner; dx moves both eyes
   apart (+) or together (−); hood, mono, deep and bulge add a lid fold, a flat lid, a brow-bone shadow or a lower lid */
const EYE_TYPES=[['almond','Almond'],['round','Round'],['hooded','Hooded'],['deepset','Deep-set'],['upturned','Upturned'],['downturned','Downturned'],['monolid','Monolid'],['protruding','Protruding'],['closeset','Close-set'],['wideset','Wide-set']];
const EYE_GEO={almond:{},round:{sx:0.92,sy:1.15},hooded:{hood:1},deepset:{sy:0.9,deep:1},upturned:{tilt:9},downturned:{tilt:-9},
  monolid:{sy:0.85,mono:1},protruding:{sx:1.05,sy:1.2,bulge:1},closeset:{dx:-1.8},wideset:{dx:1.33}};
/* noses: front = the line(s) drawn on the face; side = the profile from the brow (−28,−6) to under the nose (−28.5,12) */
const NOSE_TYPES=[['greek','Greek (straight)'],['roman','Roman (aquiline)'],['hawk','Hawk (hooked)'],['nubian','Nubian'],['lowbridge','Low bridge (flat, wide)'],['button','Button'],['turnedup','Turned-up (celestial)'],['bulbous','Bulbous'],['crooked','Crooked']];
const NOSE_GEO={
  greek:{front:'M-1,2L-3.5,9.5Q0,11.5 3,9.5',side:'L-35.5,8Q-36,11 -31,11.5L-28.5,12'},
  roman:{front:'M-0.5,0Q-2.5,5 -3.5,10Q0,12.2 3,10',side:'Q-32.5,-3 -35.5,8Q-36,11 -31,11.5L-28.5,12'},
  hawk:{front:'M-0.5,-1Q-2.5,5 -2.5,10.8Q0,12.8 2.5,10.8',side:'C-30,-4 -33,-2 -35,3C-36.5,7 -36.3,10 -33.5,11.8L-28.5,12'},
  nubian:{front:'M-1,2L-2.5,8M-5.5,9.2Q-4,12 0,11Q4,12 5.5,9.2',side:'L-34,8Q-35.5,11.5 -30.5,12L-28.5,12'},
  lowbridge:{front:'M-5.2,8.8Q-3,11.6 0,10.6Q3,11.6 5.2,8.8',side:'Q-29.5,0 -32.5,7Q-34,11 -30,11.5L-28.5,12'},
  button:{front:'M-2.8,8.4Q0,11.4 2.8,8.4',side:'L-30,2Q-33.5,6 -33,9Q-32,11.5 -29.5,11.5L-28.5,12'},
  turnedup:{front:'M-1,3L-3,8.4Q0,10.4 3,8.4',nostrils:1,side:'Q-31,2 -34.5,6.5Q-35,9.5 -31,11L-28.5,12'},
  bulbous:{front:'M-1,2L-2.6,6.5M-4.4,8.4Q-5,12.4 0,12.4Q5,12.4 4.4,8.4',side:'L-34,6Q-36.8,7 -36,10.4Q-34.6,12.4 -31,11.6L-28.5,12'},
  crooked:{front:'M0.5,1Q-2.5,5 -1,8.4L-3,9.8Q0,11.8 3,9.6',side:'L-35.5,8Q-36,11 -31,11.5L-28.5,12'}};
/* ears: drawn centred on (x, y) */
const EAR_TYPES=[['oval','Oval'],['round','Round'],['rectangular','Rectangular'],['triangular','Triangular']];
function earSVG(type,x,y,a){
  if(type==='round') return `<ellipse cx="${x}" cy="${y}" rx="5.5" ry="6.3" ${a}/>`;
  if(type==='rectangular') return `<rect x="${x-4.6}" y="${y-7.5}" width="9.2" height="15" rx="3.4" ${a}/>`;
  if(type==='triangular') return `<path d="M${x-5},${y-6.5}Q${x},${y-10} ${x+5},${y-6.5}Q${x+4.2},${y+1.5} ${x},${y+7}Q${x-4.2},${y+1.5} ${x-5},${y-6.5}Z" ${a}/>`;
  return `<ellipse cx="${x}" cy="${y}" rx="5" ry="7.5" ${a}/>`;
}
function headSVG(d,C){
  const side=d.head!=='front', eye=EYES[d.eyeColor-1], rear=!!d.back&&!side;   /* rear: the back of the head */
  const h=hair(d.hairStyle,side?'side':rear?'back':'front',C.hair,(d.headwear&&!['headband','bow','headphones','headset'].includes(d.headwear))||d.upperGarment==='hoodieup',d.headNod), fh=rear?'':facial(d.facialHair,side?'side':'front',C.hair,(FACE_GEO[d.faceShape]||FACE_GEO.oval).d);
  const S=`fill="${C.skin}" stroke="${C.skinS}"`, lash=shade(C.skin,-0.62);
  const iris=(x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${eye.hex}" stroke="${shade(eye.hex,-0.35)}" stroke-width=".7"/>`
    +(eye.fleck?`<circle cx="${x}" cy="${y}" r="${n2(r*0.62)}" fill="#b58a3c" stroke="none"/>`:'')
    +`<circle cx="${x}" cy="${y}" r="${n2(r*0.44)}" fill="#111" stroke="none"/><circle cx="${x+1}" cy="${y-1.1}" r=".7" fill="#fff" stroke="none"/>`;
  /* make-up: mascara darkens and thickens the lash line, blush is a translucent patch on each cheek, lipstick recolours the mouth */
  const mk=a=>d.accessories.includes(a), MASC=mk('mascara')?(d.mascaraColor||MASCARA_COL):null;
  const blushAt=x=>mk('blush')?`<ellipse cx="${x}" cy="9.5" rx="6.2" ry="4" fill="${d.blushColor||BLUSH_COL}" fill-opacity=".36" stroke="none"/>`:'';
  const ln=dd=>`<path d="${dd}" fill="none" stroke="${MASC||lash}" stroke-width="${MASC?2.5:1.8}" stroke-linecap="round"/>`;
  /* one eye. x = centre, o = which way its outer corner points (+1 / -1), ix = iris centre */
  const eyeAt=(x,o,kind,ix)=>{
    if(kind==='happy') return ln(`M${x-5},-0.5Q${x},-6.5 ${x+5},-0.5`);
    if(kind==='closed') return ln(`M${x-5},-2.5Q${x},1.5 ${x+5},-2.5`);
    const wide=kind==='wide', r=n2((wide?5.6:5)*(EG.sx||1)), ery=n2((wide?5.6:4.2)*(EG.sy||1));
    let e=`<ellipse cx="${x}" cy="-2" rx="${r}" ry="${ery}" fill="#fff" stroke="${C.skinS}" stroke-width=".8"/>`+iris(ix,-2,wide?2.7:Math.min(3.2,ery-0.6));
    if(MASC&&(kind==='open'||wide)){ const ry=ery;   /* lash line along the upper lid, with a flick at the outer corner */
      e+=`<path d="M${n2(x-r)},-2.6A${r},${ry} 0 0 1 ${n2(x+r)},-2.6M${n2(x+o*r)},-2.8l${n2(o*2.8)},-2.4" fill="none" stroke="${MASC}" stroke-width="1.9" stroke-linecap="round"/>`; }
    /* an eyelid: skin down to (or up to) a line from the outer corner (yo) to the inner corner (yi) */
    const lid=(yo,yi,top)=>{const xo=n2(x+o*6.2), xi=n2(x-o*6.2), ye=top?-8.2:4.2;
      return `<path d="M${xo},${yo}L${xo},${ye}L${xi},${ye}L${xi},${yi}Z" fill="${C.skin}" stroke="none"/>`+ln(`M${xo},${yo}L${xi},${yi}`);};
    if(kind==='narrow') e+=lid(-3.6,-3.6,true)+lid(0.4,0.4,false);
    if(kind==='sad') e+=lid(-1.2,-5.4,true);
    if(kind==='angry') e+=lid(-5.6,-2.2,true);
    if(kind==='open'||wide){   /* the eye shape's own lids */
      const a=n2(x-r-0.6), b=n2(x+r+0.6), top=n2(-2-ery);
      if(EG.hood) e+=`<path d="M${a},-2.2Q${x},${n2(top+2.6)} ${b},-2.2V${n2(top-1.5)}H${a}Z" fill="${C.skin}" stroke="none"/>`+ln(`M${n2(x-r)},-2.6Q${x},${n2(top+2.3)} ${n2(x+r)},-2.6`)
        +`<path d="M${n2(x-r+0.5)},${n2(top+0.2)}Q${x},${n2(top-1.6)} ${n2(x+r+0.3)},${n2(top+0.8)}" fill="none" stroke="${C.skinS}" stroke-width=".8"/>`;
      if(EG.mono) e+=`<path d="M${a},${n2(-2-ery*0.45)}Q${x},${n2(-2-ery*0.75)} ${b},${n2(-2-ery*0.35)}V${n2(top-1.5)}H${a}Z" fill="${C.skin}" stroke="none"/>`+ln(`M${n2(x-r)},${n2(-2-ery*0.4)}Q${x},${n2(-2-ery*0.72)} ${n2(x+r)},${n2(-2-ery*0.3)}`);
      if(EG.deep) e+=`<path d="M${n2(x-r-1)},${n2(top-0.6)}Q${x},${n2(top-4)} ${n2(x+r+1)},${n2(top-0.6)}" fill="none" stroke="${C.skinS}" stroke-width="1.2" stroke-opacity=".75"/>`;
      if(EG.bulge) e+=`<path d="M${n2(x-r+0.4)},${n2(-2+ery*0.55)}Q${x},${n2(-2+ery+2.4)} ${n2(x+r-0.4)},${n2(-2+ery*0.55)}" fill="none" stroke="${C.skinS}" stroke-width=".8" stroke-opacity=".8"/>`;
    }
    return EG.tilt?`<g transform="rotate(${-o*EG.tilt} ${x} -2)">${e}</g>`:e;
  };
  const browAt=(x,o,kind,hw)=>{const B={neutral:[-10.5,-10.5,-13.5],raised:[-13.5,-13,-17],sad:[-9.5,-14,-13],angry:[-13.5,-8.5,-12.5],flat:[-9.8,-9.8,-10]}[kind];
    return `<path d="M${n2(x+o*hw)},${B[0]}Q${x},${B[2]} ${n2(x-o*hw)},${B[1]}" fill="none" stroke="${C.brow}" stroke-width="2.3" stroke-linecap="round"/>`;};
  const nod=d.headNod||0;
  /* the mouth sits a little lower on a long face and higher on a round one, wider under a broad jaw and narrower over a
     pointed chin: [width, drop] per face shape */
  const MG={round:[1.03,-1],square:[1.07,0],rectangle:[1.04,1.8],oblong:[0.97,1.8],heart:[0.9,0],diamond:[0.92,0.5],triangle:[1.08,0]}[d.faceShape]||[1,0];
  const mouthAt=()=>MG[0]===1&&!MG[1]?mouth:`<g transform="translate(0 ${n2(21+MG[1])}) scale(${MG[0]} 1) translate(0 -21)">${mouth}</g>`;
  const FG=FACE_GEO[d.faceShape]||FACE_GEO.oval, EG=EYE_GEO[d.eyeType]||{}, NG=NOSE_GEO[d.noseType]||NOSE_GEO.greek, ET=d.earType;
  const ex=n2(11.5+(EG.dx||0));
  /* facial hair follows the jaw: stretched to a longer or shorter chin, and kept inside a narrower one */
  const fy=FG.chin/35, fcid=FG===FACE_GEO.oval?null:'hcface'+(++UID);
  const fhF=fh&&!side&&fcid&&d.facialHair==='chops'?`<clipPath id="${fcid}"><path d="${FG.d}" transform="scale(1.07 1.04)"/></clipPath><g clip-path="url(#${fcid})">${fh}</g>`:fh;   /* jaw beards are fitted; sideburns are trimmed to the cheek */
  const bk=d.eyebrows, ek=d.eyes, mouth=mouthSVG(d.mouth,mk('lipstick')?(d.lipstickColor||LIPSTICK_COL):C.lip);
  let s='';
 if(rear){   /* the back of the head: ears and skull, no face */
    s+=earSVG(ET,-29.5,1,S)+earSVG(ET,29.5,1,S)
     + `<path d="${FG.d}" ${S}/>`;
  } else if(!side){
    /* a nod from the front: the face slides down (chin down) or up within the head, the eyes and brows most,
       the mouth least, and squeezes a little; the ears go the other way */
    const g=(k,body)=>nod?`<g transform="translate(0 ${n2(nod*k)})">${body}</g>`:body;
    s+=g(-0.12,earSVG(ET,-29.5,1,S)+earSVG(ET,29.5,1,S))
     + `<path d="${FG.d}" ${S}/>`
     + g(0.24,blushAt(-17)+blushAt(17)) + g(0.18,fhF)
     + g(0.3,eyeAt(-ex,-1,ek==='wink'?'open':ek,-ex)+eyeAt(ex,1,ek==='wink'?'happy':ek,ex)
       + browAt(-ex,-1,bk==='skeptical'?'raised':bk,5.5)+browAt(ex,1,bk==='skeptical'?'flat':bk,5.5))
     + g(0.25,`<path d="${NG.front}" fill="none" stroke="${C.skinS}" stroke-width="1.5" stroke-linecap="round"/>`
       +(NG.nostrils?`<ellipse cx="-1.7" cy="8.9" rx="1.1" ry=".7" fill="${C.skinS}" stroke="none"/><ellipse cx="1.7" cy="8.9" rx="1.1" ry=".7" fill="${C.skinS}" stroke="none"/>`:''))
     + g(0.18,mouthAt(0));
  } else {
    const cy=FG.chin;   /* in profile only the chin's height changes with the face shape */
    s+=`<path d="M-28,-6${NG.side}C-29,${n2(24*cy/35)} -22,${cy} -8,${cy}C10,${cy} 22,${n2(28*cy/35)} 27,10C31,-2 30,-36 0,-36C-17,-36 -29,-30 -28,-6Z" ${S}/>`
     + blushAt(-14) + (fh&&cy!==35?`<g transform="scale(1 ${n2(cy/35)})">${fh}</g>`:fh)
     + eyeAt(-15,1,ek==='wink'?'open':ek,-16.2)
     + browAt(-15.5,1,bk==='skeptical'?'raised':bk,6.5)
     + `<g transform="translate(-22.3 ${MG[1]}) scale(.55 1)">${mouth}</g>`
     + earSVG(ET,7,1,S)+`<path d="M8,-2Q5,1 8,4" fill="none" stroke="${C.skinS}"/>`;
  }
  const star=(x,y,a)=>`<path transform="translate(${x} ${y})" d="M0,${-a}Q${n2(a*0.13)},${n2(-a*0.13)} ${a},0Q${n2(a*0.13)},${n2(a*0.13)} 0,${a}Q${n2(-a*0.13)},${n2(a*0.13)} ${-a},0Q${n2(-a*0.13)},${n2(-a*0.13)} 0,${-a}Z" fill="#fffbe0" stroke="#e2b23a" stroke-width=".8"/>`;
  const earY=!side&&!rear?n2(-nod*0.12):0;
  const ear=d.accessories.includes('studs')?(side?[7]:[-30.5,30.5]).map(x=>`<g transform="translate(0 ${earY})"><path d="M${x},8V11" stroke="#9c7716" stroke-width="1.2" fill="none"/><circle cx="${x}" cy="13.5" r="3.6" fill="#e2b23a" stroke="#9c7716" stroke-width="1"/>`+star(x+(x<0?-5:5),8.5,5.5)+'</g>').join(''):'';
  /* hood up: a shell behind the head and a rim round the face, in the hoodie's colour */
  let hood=null;
  if(d.upperGarment==='hoodieup'){ const hc=d.upperColor||UPPER.hoodieup.col, a=`fill="${hc}" stroke="${edge(hc)}"`;
    hood=side?{back:`<path d="M-14,-42C14,-50 42,-30 40,8Q38,40 22,56H-10L-8,40Z" ${a}/>`,
               front:`<path d="M-16,-41C12,-49 41,-30 39,8Q37,40 21,56H-11Q-6,48 -9,40Q-1,22 -1,0Q-2,-26 -16,-41Z" ${a}/>`}
             :{back:`<path d="M-38,22C-43,-32 -24,-49 0,-49C24,-49 43,-32 38,22Q34,44 22,56H-22Q-34,44 -38,22Z" ${a}/>`,
               front:`<path fill-rule="evenodd" d="M-37,22C-42,-31 -23,-48 0,-48C23,-48 42,-31 37,22Q21,43 0,45Q-21,43 -37,22ZM-26,-2C-26,-25 -14,-33 0,-33C14,-33 26,-25 26,-2C26,15 14,31 0,31C-14,31 -26,15 -26,-2Z" ${a}/>`}; }
  /* drop earrings: pinned at the earlobe, drawn unrotated so they always hang */
  const drops=d.accessories.includes('drops')?(side?[7]:[-30.5,30.5]).map(x=>({x,y:8+earY,svg:`<path d="M0,0V9" stroke="#9c7716" stroke-width="1.3" fill="none"/><path d="M0,8Q-5,16 0,20.5Q5,16 0,8Z" fill="#e2b23a" stroke="#9c7716" stroke-width="1"/>`+star(x<0?-6.5:6.5,11,5.5)})):[];
  const masked=(HEADWEAR[d.headwear]||{}).mask;
  if(rear&&hood) hood={back:'',front:hood.back};   /* hood up, from behind: the hood's shell covers the whole head */
  const glasses=rear?(EYEWEAR[d.eyewear]?(()=>{const fc=d.eyewearColor||EYEWEAR[d.eyewear].frame; return `<path d="M-34.5,-4.5L-28.5,-3.5M34.5,-4.5L28.5,-3.5" fill="none" stroke="${fc}" stroke-width="2.4" stroke-linecap="round"/>`;})():''):eyewearSVG(d.eyewear,side,d.eyewearColor);   /* from behind only the temple arms show, over the ears */
  return {back:h.back, hang:h.hang, drops:masked?[]:drops,
          hoodBack:hood&&hood.back, top:headwearSVG(d.headwear,side,d.headwearColor,rear,d.headNod)+(hood?hood.front:'')+(masked?glasses:ear),   /* headwear sits above all hair, earrings above that */
          front:s+h.front+(masked?'':(!side&&!rear&&nod?`<g transform="translate(0 ${n2(nod*0.3)})">${glasses}</g>`:glasses))};   /* over a ski mask, glasses are drawn on top of it */
}
/* ── clothes. off = how far the fitted parts sit outside the body (px).
      arm / fore / thigh / shin = fraction of that segment covered (1 = all).
      tails / skirt = loose panel length as a fraction of the thigh.        ── */
const UPPER = {
  tshirt:{label:'T-shirt',noun:'T-shirt',col:'#CC0000',off:1.5,hem:13,arm:0.5,neck:'crew'},
  polo:{label:'Polo shirt',noun:'polo shirt',col:'#00CC66',off:1.5,hem:13,arm:0.5,neck:'collar',placket:0.22},
  shirt:{label:'Shirt',noun:'shirt',col:'#FFFFFF',off:1.5,hem:3,arm:1,fore:0.95,neck:'collar',placket:1},
  tank:{label:'Tank top',noun:'tank top',col:'#FFCC00',off:1,hem:12,arm:0,neck:'scoop'},
  coat:{label:'Coat',noun:'coat',col:'#0066CC',off:4,hem:5,arm:1,fore:0.97,neck:'lapel',tails:0.42,flare:3},
  blouse:{label:'Blouse',noun:'blouse',col:'#CCCCFF',off:1.5,hem:3,arm:1,fore:0.9,neck:'vneck'},
  sportstop:{label:'Sports top',noun:'sports top',col:'#FF66CC',off:0.8,hem:6,arm:0,neck:'scoop'},
  bikinitop:{label:'Bikini top',noun:'bikini top',col:'#FF66CC',off:0.4,hem:3,arm:0,swim:true,bikini:true},
  swimsuit:{label:'Swimsuit (one-piece)',noun:'swimsuit',col:'#0066CC',off:0.6,hem:3,arm:0,neck:'scoop',swim:true,onepiece:true},
  croptop:{label:'Crop top',noun:'crop top',col:'#FFCC00',off:1.5,hem:3,arm:0.5,neck:'crew',crop:true},
  croptank:{label:'Crop top (sleeveless)',noun:'crop top',col:'#FF66CC',off:1.2,hem:3,arm:0,neck:'scoop',crop:true},
  dress:{label:'Dress',noun:'dress',col:'#00CCCC',off:1.2,hem:5,arm:0,neck:'scoop',tails:0.8,flare:12},
  hoodie:{label:'Hoodie (hood down)',noun:'hoodie',col:'#666666',off:3,hem:14,arm:1,fore:0.97,neck:'hood'},
  hoodieup:{label:'Hoodie (hood up)',noun:'hoodie',col:'#666666',off:3,hem:14,arm:1,fore:0.97,neck:'hood',hoodUp:true},
  gown:{label:'Gown',noun:'gown',col:'#660066',off:1.2,hem:5,arm:0,neck:'vneck',tails:1.85,flare:14},
  vest:{label:'Shirt and vest',noun:'vest',col:'#666666',off:2,hem:6,arm:1,fore:0.95,neck:'vest',vest:1},
  jacket:{label:'Formal jacket (closed)',noun:'jacket',col:'#000066',off:3.5,hem:5,arm:1,fore:0.97,neck:'suit',tails:0.24,flare:2},
  jacketopen:{label:'Formal jacket (open)',noun:'jacket',col:'#000066',off:3.5,hem:5,arm:1,fore:0.97,neck:'suitopen',tails:0.24,flare:2}
};
const LOWER = {
  jeans:{label:'Jeans',noun:'jeans',pl:1,col:'#000066',off:2.2,thigh:1,shin:0.96},
  trousers:{label:'Trousers',crease:true,noun:'trousers',pl:1,col:'#666666',off:2.5,thigh:1,shin:0.97},
  chinos:{label:'Chinos',noun:'chinos',pl:1,col:'#CCCC66',off:2.5,thigh:1,shin:0.94},
  shorts:{label:'Shorts',noun:'shorts',pl:1,col:'#000000',off:3,thigh:0.7},
  cargopants:{label:'Cargo pants',noun:'cargo pants',pl:1,col:'#666600',off:3.2,thigh:1,shin:0.96,cargo:true},
  trackpants:{label:'Track pants',noun:'track pants',pl:1,col:'#000066',off:3,thigh:1,shin:0.95,stripe:true},
  bellbottoms:{label:'Bell-bottoms',noun:'bell-bottoms',pl:1,col:'#0066CC',off:2.2,thigh:1,shin:0.98,bell:9},
  bikinibottom:{label:'Bikini bottoms',noun:'bikini bottoms',pl:1,col:'#FF66CC',off:0.5,thigh:0,swim:true},
  swimbriefs:{label:'Swim briefs',noun:'swim briefs',pl:1,col:'#000066',off:0.5,thigh:0,swim:true},
  swimshorts:{label:'Swim shorts',noun:'swim shorts',pl:1,col:'#00CCCC',off:2.5,thigh:0.5,swim:true},
  pleatedskirt:{label:'Pleated skirt',noun:'pleated skirt',col:'#FFFFFF',off:1.5,thigh:0,skirt:0.46,flare:11,pleats:1},
  leggings:{label:'Leggings',noun:'leggings',pl:1,col:'#000000',off:0.6,thigh:1,shin:0.9},
  skirt:{label:'Skirt',noun:'skirt',col:'#660066',off:1.5,thigh:0,skirt:0.88,flare:0}
};
const FOOT = {
  socks:{label:'Socks',col:'#FFFFFF',off:0.8,kind:'sock'},
  sneakers:{label:'Sneakers',col:'#FFFFFF',off:2,kind:'closed',accent:'#d0453b'},
  shoes:{label:'Dress shoes',col:'#000000',off:1.5,kind:'closed'},
  boots:{label:'Boots',col:'#663300',off:2.2,kind:'closed',shaft:0.3},
  hikingboots:{label:'Hiking boots',col:'#CC6600',off:2.8,kind:'closed',shaft:0.2,platform:3,accent:'#663300'},
  sandals:{label:'Sandals',col:'#CC6600',off:0,kind:'sandal'},
  platforms:{label:'Platform shoes',col:'#660066',off:2,kind:'closed',platform:7},
  heels:{label:'Heels',col:'#CC0000',off:1.2,kind:'pump'}
};
const SOCK_COL='#FFFFFF', TIE_COL='#CC0000', SCARF_COL='#CC0000', GLOVE_COL='#663300', PACK_COL='#CC6600', MASCARA_COL='#000000', BLUSH_COL='#FF6666', LIPSTICK_COL='#CC0000';
/* 64 web-safe colours: every mix of the levels 00, 66, CC and FF */
const PALETTE=[]; for(const r of ['00','66','CC','FF']) for(const g of ['00','66','CC','FF']) for(const b of ['00','66','CC','FF']) PALETTE.push('#'+r+g+b);
/* a learner-level colour word for any hex */
function colourName(hex){
  const n=parseInt(hex.slice(1),16), r=(n>>16)/255, g=((n>>8)&255)/255, b=(n&255)/255;
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), l=(mx+mn)/2, dl=mx-mn;
  if(dl<0.1) return l<0.15?'black':l>0.9?'white':l>0.6?'light grey':'grey';
  let h=mx===r?((g-b)/dl)%6:mx===g?(b-r)/dl+2:(r-g)/dl+4; h=(h*60+360)%360;
  let base;
  if(h<15||h>=345) base=l>0.65?'pink':'red';
  else if(h<45){ if(l<0.45) return l<0.18?'dark brown':'brown'; base='orange'; }
  else if(h<70){ if(l<0.35) return 'olive'; base='yellow'; }
  else if(h<165) base='green'; else if(h<195) base='turquoise'; else if(h<255) base='blue';
  else if(h<290) base='purple'; else base=l<0.35?'purple':'pink';
  return (l<0.3?'dark ':l>0.72&&base!=='pink'?'light ':'')+base;
}
/* fabric patterns: base colour + a secondary colour, as SVG pattern fills */
const PATTERNS=[['plain','Plain'],['vstripes','Vertical stripes'],['hstripes','Horizontal stripes'],['checkered','Checkered'],['polka','Polka dots'],['floral','Floral'],['sidestripe','Side stripe']];
const PAT_WORD={vstripes:'striped',hstripes:'striped',checkered:'checkered',polka:'polka-dot',floral:'floral'};
const colour2Default=c=>colourName(c)==='white'?'#0066CC':'#FFFFFF';
let UID=0;
function patDef(id,type,a,b){
  const P=(w,h,body)=>`<pattern id="${id}" patternUnits="userSpaceOnUse" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${a}"/>${body}</pattern>`;
  switch(type){
    case 'vstripes': return P(9,9,`<rect width="4.5" height="9" fill="${b}"/>`);
    case 'hstripes': return P(9,9,`<rect width="9" height="4.5" fill="${b}"/>`);
    case 'checkered': return P(12,12,`<rect width="6" height="6" fill="${b}"/><rect x="6" y="6" width="6" height="6" fill="${b}"/>`);
    case 'polka': return P(12,12,`<circle cx="3" cy="3" r="2.1" fill="${b}"/><circle cx="9" cy="9" r="2.1" fill="${b}"/>`);
    case 'floral': { const fl=(x,y)=>[0,72,144,216,288].map(t=>{const r=t*Math.PI/180; return `<circle cx="${n2(x+2.6*Math.cos(r))}" cy="${n2(y+2.6*Math.sin(r))}" r="1.9" fill="${b}"/>`;}).join('')+`<circle cx="${x}" cy="${y}" r="1.5" fill="${shade(b,-0.4)}"/>`;
      return P(20,20,fl(5,5)+fl(15,15)); }
  }
  return '';
}
const hexOK=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toUpperCase():null;
/* outline for a fabric colour: darker, or lighter when the fabric is nearly black */
/* RGB complement — used for the shirt under a formal jacket */
const complement=hex=>'#'+((0xFFFFFF^parseInt(hex.slice(1),16))|0x1000000).toString(16).slice(1).toUpperCase();
function edge(col){const n=parseInt(col.slice(1),16); return ((n>>16)*0.3+((n>>8)&255)*0.59+(n&255)*0.11)<45?shade(col,0.32):shade(col,-0.38);}
/* Outline rule: wherever a piece overlaps a neighbour of the same colour, that
   stretch of its outline is drawn faint (SEAM) so the two read as one shape. */
const SEAM=' stroke-opacity=".2"';
/* capsule as fill + outline pieces; faint: 't' = top cap, 'b' = bottom cap */
/* a solid ring hidden under a joint: it supplies the outline on the outside of a
   bend, where the faint cap of the piece on top would otherwise leave a gap */
const under=(x,y,r,stroke)=>`<circle cx="${n2(x)}" cy="${n2(y)}" r="${n2(r-0.65)}" fill="none" stroke="${stroke}" stroke-width="2.6"/>`;   /* outer edge flush with a normal outline */
function limb(r1,r2,len,fill,stroke,faint){
  const a=n2(r1), b=n2(r2), L=n2(len), o=`fill="none" stroke="${stroke}"`;
  return `<path d="${capsule(r1,r2,len)}" fill="${fill}" stroke="none"/><path d="M${a},0L${b},${L}M${-b},${L}L${-a},0" ${o}/>`
    +`<path d="M${-a},0A${a},${a} 0 0 1 ${a},0" ${o}${faint.includes('t')?SEAM:''}/><path d="M${b},${L}A${b},${b} 0 0 1 ${-b},${L}" ${o}${faint.includes('b')?SEAM:''}/>`;
}
/* sleeve / shorts leg: rounded top, flat cuff */
function cuffed(r1,r2,len,frac,fill,stroke,faintTop){
  const L=n2(len*frac), rm=n2(r1+(r2-r1)*frac+0.5), a=n2(r1+0.5), o=`fill="none" stroke="${stroke}"`;
  return `<path d="${sleeve(r1,r2,len,frac)}" fill="${fill}" stroke="none"/><path d="M${a},0L${rm},${L}L${-rm},${L}L${-a},0" ${o}/><path d="M${-a},0A${a},${a} 0 0 1 ${a},0" ${o}${faintTop?SEAM:''}/>`;
}

const OUTFITS = {
  male:[
    {id:'casual',label:'Casual',upperGarment:'tshirt',lowerGarment:'jeans',footwear:'sneakers'},
    {id:'office',label:'Office',upperGarment:'shirt',lowerGarment:'trousers',footwear:'shoes',tie:true},
    {id:'sport',label:'Sport',upperGarment:'tank',lowerGarment:'shorts',footwear:'sneakers'},
    {id:'winter',label:'Winter',upperGarment:'coat',lowerGarment:'trousers',footwear:'boots'},
    {id:'summer',label:'Summer',upperGarment:'polo',lowerGarment:'chinos',footwear:'sandals'},
    {id:'formal',label:'Formal',upperGarment:'jacket',lowerGarment:'trousers',footwear:'shoes',tie:true},
    {id:'smart',label:'Smart casual',upperGarment:'jacketopen',lowerGarment:'jeans',footwear:'sneakers'},
    {id:'waistcoat',label:'Shirt and vest',upperGarment:'vest',lowerGarment:'trousers',footwear:'shoes',tie:true},
    {id:'work',label:'Work',upperGarment:'tshirt',lowerGarment:'jeans',footwear:'boots'},
    {id:'beach',label:'Beach',upperGarment:'tank',lowerGarment:'shorts',footwear:'sandals'},
    {id:'retro',label:'Retro',upperGarment:'shirt',lowerGarment:'bellbottoms',footwear:'platforms'},
    {id:'weekend',label:'Weekend',upperGarment:'polo',lowerGarment:'shorts',footwear:'sneakers'},
    {id:'tracksuit',label:'Tracksuit',upperGarment:'hoodie',lowerGarment:'trackpants',footwear:'sneakers'},
    {id:'hooded',label:'Hood up',upperGarment:'hoodieup',lowerGarment:'jeans',footwear:'sneakers'},
    {id:'swim',label:'Swimwear',upperGarment:null,lowerGarment:'swimshorts',footwear:null}],
  female:[
    {id:'casual',label:'Casual',upperGarment:'tshirt',lowerGarment:'jeans',footwear:'sneakers'},
    {id:'office',label:'Office',upperGarment:'blouse',lowerGarment:'skirt',footwear:'heels',makeup:true},
    {id:'sport',label:'Sport',upperGarment:'sportstop',lowerGarment:'leggings',footwear:'sneakers'},
    {id:'winter',label:'Winter',upperGarment:'coat',lowerGarment:'jeans',footwear:'boots'},
    {id:'summer',label:'Summer',upperGarment:'dress',lowerGarment:null,footwear:'sandals',makeup:true},
    {id:'formal',label:'Formal',upperGarment:'gown',lowerGarment:null,footwear:'heels',makeup:true},
    {id:'smart',label:'Smart casual',upperGarment:'jacketopen',lowerGarment:'jeans',footwear:'boots',makeup:true},
    {id:'business',label:'Business',upperGarment:'jacket',lowerGarment:'skirt',footwear:'heels',makeup:true},
    {id:'waistcoat',label:'Shirt and vest',upperGarment:'vest',lowerGarment:'trousers',footwear:'shoes',makeup:true},
    {id:'beach',label:'Beach',upperGarment:'sportstop',lowerGarment:'shorts',footwear:'sandals'},
    {id:'retro',label:'Retro',upperGarment:'blouse',lowerGarment:'bellbottoms',footwear:'platforms',makeup:true},
    {id:'weekend',label:'Weekend',upperGarment:'tshirt',lowerGarment:'skirt',footwear:'sneakers'},
    {id:'tracksuit',label:'Tracksuit',upperGarment:'hoodie',lowerGarment:'trackpants',footwear:'sneakers'},
    {id:'hooded',label:'Hood up',upperGarment:'hoodieup',lowerGarment:'jeans',footwear:'sneakers'},
    {id:'swim',label:'Swimsuit',upperGarment:'swimsuit',lowerGarment:null,footwear:null},
    {id:'bikini',label:'Bikini',upperGarment:'bikinitop',lowerGarment:'bikinibottom',footwear:null}]
};

/* ── the rig ───────────────────────────────────────────────────────────── */
function build(d){
  const kid=d.height===0, hk=kid?0:d.height-1, wk=d.weight-1, j=d.joints;
  /* a child: limbs and trunk 0.72 of an adult's, the head only a little smaller (0.9), everything narrower (0.8);
     no grown-up shaping (bust, waist, hips) for either body type */
  const K=kid?0.8:1;
  const H=kid?0.72:[0.86,0.93,1,1.07,1.14][hk], HS=kid?0.9:[0.96,0.98,1,1.02,1.04][hk], W=[0.82,0.91,1,1.14,1.3][wk]*(d.bodyType==='female'&&!kid?0.93:1)*K;
  /* pseudo-rotation: trunk narrows toward its depth, attachments slide to the centre line */
  const ct=Math.cos(d.torsoOrientation*Math.PI/180), cp=Math.cos(d.pelvisOrientation*Math.PI/180);
  const sX=[0.55,0.58,0.62,0.72,0.82][wk]; const kx=sX+(1-sX)*Math.abs(ct), kp=sX+(1-sX)*Math.abs(cp);   /* width factors: chest, pelvis */
  const fem=d.bodyType==='female'&&!kid;   /* narrower shoulders and waist, wider hips, a bust */
  const sw0=[33,36,38,41,45][wk]*(fem?0.87:1)*K, hw0=[25,28,31,37,45][wk]*(fem?1.1:1)*K*(kid?0.95:1);
  const cw=n2([27,30,32,37,43][wk]*kx*(fem?0.92:1)*K),
        sw=n2(sw0*kx*Math.abs(ct)+cw*0.8*(1-Math.abs(ct))),   /* in profile the shoulder corners tuck inside the chest */
        ww=n2([21,25,28,36,46][wk]*(kx+kp)/2*(fem?0.82:1)*K*(kid?1.05:1)), hw=n2(hw0*kp);
  const nw=n2([8,8.5,9,10,11][wk]*(kid?0.85:1)*HS*({round:1.05,square:1.08,rectangle:1.04,oblong:0.95,heart:0.9,diamond:0.93,triangle:1.1}[d.faceShape]||1)),   /* the neck follows the jaw: wider under a square or pear face, slimmer under a heart or diamond */ hx0=hw0*0.5, hx=hx0*cp, shx=(sw0-1)*ct;
  const nearLeg=d.pelvisOrientation<-30?1:d.pelvisOrientation>30?-1:0;
  const near=d.torsoOrientation<-30?1:d.torsoOrientation>30?-1:0;   /* which side faces the viewer */
  /* back view: the figure is built as from the front and mirrored at the end (an orthographic view from behind is the
     mirror image of the front one); only the depth order flips, and front-only details give way to back ones */
  const BK=!!d.back, zNear=BK?-near:near, zNearLeg=BK?-nearLeg:nearLeg;
  const WA=30*H, CH=84*H, UA=60*H, FA=54*H, TH=86*H, SH=82*H, FT=27.5*(kid?0.8:1);   /* feet: 22 × 1.25 */
  const skin=SKIN[d.skin-1].hex, hairHex=(HAIR.find(x=>x.id===d.hairColor)||HAIR[0]).hex;
  const C={skin, skinS:shade(skin,-0.28), lip:shade(skin,-0.42), hair:hairHex, brow:shade(hairHex,-0.25),
           suit:'#5d6b7a', suitS:'#414b56', trim:'#8a97a5'};
  const S=`fill="${C.skin}" stroke="${C.skinS}"`, U=`fill="${C.suit}" stroke="${C.suitS}"`;
  const parts=[], pts=[], piv={}, canes=[];
  const add=(z,m,svg,joint)=>parts.push({z,m,svg,joint});
  const mark=(m,x,y,r)=>{const p=Mx.pt(m,x,y);pts.push([p[0],p[1],r]);};

  const mRoot=Mx.tr([1,0,0,1,0,0],0,0,j.root);
  piv.root={p:[0,0],parent:0,up:true};
  /* pelvis swings from the waist, carrying the legs */
  const mP=Mx.mul(Mx.tr(mRoot,0,-WA,j.pelvis),[1,0,0,1,0,WA]);
  piv.pelvis={p:Mx.pt(mRoot,0,-WA),parent:j.root};
  const dye=(g,c)=>g&&{...g,col:c||g.col}, sp0=Math.sin(d.pelvisOrientation*Math.PI/180);
  const defs=[];
  const paint=(g,pat,c2)=>{ if(!g) return g; g.fill=g.col;
    /* side stripe: a band down the outside of sleeves and legs in the second colour (track pants always have one) */
    g.stripeCol=pat==='sidestripe'||(g.stripe&&(!pat||pat==='plain'))?(c2||colour2Default(g.col)):null;
    if(pat&&pat!=='plain'&&pat!=='sidestripe'){const id='hcp'+(++UID); defs.push(patDef(id,pat,g.col,c2||colour2Default(g.col))); g.fill=`url(#${id})`;}
    return g; };
  const UG0=paint(dye(UPPER[d.upperGarment],d.upperColor),d.upperPattern,d.upperColor2), LG0=paint(dye(LOWER[d.lowerGarment],d.lowerColor),d.lowerPattern,d.lowerColor2), FW=dye(FOOT[d.footwear],d.footwearColor);
  /* swimwear replaces the undersuit: bare skin shows instead. A bikini top brings its bottoms, and a woman in swim shorts gets a top. */
  const swim=!!((UG0&&UG0.swim)||(LG0&&LG0.swim));
  const UG=swim&&!UG0&&d.bodyType==='female'?{...UPPER.bikinitop,col:LG0.col,fill:LG0.fill}:UG0;
  const LG=swim&&!LG0&&UG0&&UG0.bikini?{...LOWER.bikinibottom,col:UG0.col,fill:UG0.fill}:LG0;
  const crop=!!(UG&&UG.crop);   /* a crop top bares the midriff, so the torso under it is skin, not undersuit */
  const skinTorso=crop||(swim&&(!UG||!!UG.bikini));
  /* socks: worn alone as footwear, and assumed under sneakers, shoes and boots (not sandals or heels) */
  const SG=UG&&UG.vest?{...UG,col:complement(UG.col),fill:complement(UG.col)}:UG;   /* sleeves: the shirt under a vest */
  const SK=FW?(FW.kind==='sock'?{col:FW.col}:FW.kind==='closed'?{col:d.sockColor||SOCK_COL}:null):null;
  const acc={}; d.accessories.forEach(a=>acc[a]=1);
  const GOLD='#e2b23a', GOLDS='#9c7716';
  const spark=(x,y,a)=>`<path transform="translate(${n2(x)} ${n2(y)})" d="M0,${-a}Q${n2(a*0.13)},${n2(-a*0.13)} ${a},0Q${n2(a*0.13)},${n2(a*0.13)} 0,${a}Q${n2(-a*0.13)},${n2(a*0.13)} ${-a},0Q${n2(-a*0.13)},${n2(-a*0.13)} 0,${-a}Z" fill="#fffbe0" stroke="${GOLD}" stroke-width=".8"/>`;
  const G=g=>`fill="${g.fill||g.col}" stroke="${edge(g.col)}"`;
  const st=Math.sin(d.torsoOrientation*Math.PI/180);
  /* Fitted garment parts are the body shape grown by the garment's offset (o). */
  const pelD=o=>`M${n2(-ww-o)},${n2(-WA-2)}L${n2(ww+o)},${n2(-WA-2)}Q${n2(hw+2+o)},${n2(-WA*0.4)} ${n2(hw+o)},3Q${n2(hw+o)},${18+o} 0,${16+o}Q${n2(-hw-o)},${18+o} ${n2(-hw-o)},3Q${n2(-hw-2-o)},${n2(-WA*0.4)} ${n2(-ww-o)},${n2(-WA-2)}Z`;
  const pel=(o,fill,stroke,faintTop)=>{const q=`fill="none" stroke="${stroke}"`, t=n2(-WA-2), m=n2(-WA*0.4);
    return `<path d="${pelD(o)}" fill="${fill}" stroke="none"/><path d="M${n2(ww+o)},${t}Q${n2(hw+2+o)},${m} ${n2(hw+o)},3M${n2(-ww-o)},${t}Q${n2(-hw-2-o)},${m} ${n2(-hw-o)},3" ${q}/>`
      +`<path d="M${n2(-ww-o)},${t}H${n2(ww+o)}" ${q}${faintTop?SEAM:''}/><path d="M${n2(hw+o)},3Q${n2(hw+o)},${18+o} 0,${16+o}Q${n2(-hw-o)},${18+o} ${n2(-hw-o)},3" ${q}${SEAM}/>`;};
  add(30,mP,(swim?pel(0,C.skin,C.skinS,skinTorso):pel(0,C.suit,C.suitS,!UG))+(LG?pel(LG.off,LG.fill,edge(LG.col),false):'')+(UG&&(UG.tails||UG.onepiece)?pel(UG.off,UG.fill,edge(UG.col),true):''),'pelvis');
  /* dress trousers: two short pleats each side of the fly, and a pressed crease down the front of each leg (drawn with the legs) */
  const creaseCol=g=>{ const v=parseInt(g.col.slice(1),16), lum=((v>>16)*0.3+((v>>8)&255)*0.59+(v&255)*0.11)/255; return lum<0.3?shade(g.col,0.45):shade(g.col,-0.4); };
  if(LG&&LG.crease&&!BK){ const k=Math.abs(cp), q=Math.sin(d.pelvisOrientation*Math.PI/180)*ww*0.35, pl=x=>`M${n2(x*k+q)},${n2(-WA+1)}L${n2(x*0.92*k+q)},${n2(-WA+15)}`;
    add(30.2,mP,`<path d="${[-0.62,-0.4,0.4,0.62].map(t=>pl(t*ww)).join('')}" fill="none" stroke="${creaseCol(LG)}" stroke-width="1.1" stroke-linecap="round"/>`,'pelvis'); }
  if(LG&&LG.stripeCol&&LG.thigh>0){ const X=(a,b)=>`M${n2(a)},${n2(-WA-1)}L${n2(b)},4`, k=Math.abs(cp), lo=LG.off;
    add(30.2,mP,`<path d="${X((ww+lo-3.2)*k,(hw+lo-3.2)*k)}${X(-(ww+lo-3.2)*k,-(hw+lo-3.2)*k)}" fill="none" stroke="${LG.stripeCol}" stroke-width="3"/>`,'pelvis'); }
  if(BK&&LG&&LG.pl&&!LG.swim&&LG.thigh>0){   /* from behind: the seat seam, and patch pockets on jeans and casual trousers */
    const k=Math.abs(cp), q=-sp0*ww*0.35, dk=edge(LG.col), y0=n2(-WA*0.62);
    let b=`<path d="M${n2(q)},${n2(-WA+2)}V15" fill="none" stroke="${dk}"/>`;
    if(['jeans','chinos','cargopants','shorts','bellbottoms','trousers'].includes(d.lowerGarment))
      b+=[-1,1].map(i=>{const x=q+i*ww*0.5*k, w=7.5*Math.max(k,0.4); return `<path d="M${n2(x-w)},${y0}H${n2(x+w)}V${n2(y0+15)}L${n2(x)},${n2(y0+19)}L${n2(x-w)},${n2(y0+15)}Z" fill="none" stroke="${dk}"/>`;}).join('');
    add(30.2,mP,b,'pelvis'); }
  mark(mP,0,0,hw+2); mark(mP,0,6,12);

  /* chest */
  const mChest=Mx.tr(mRoot,0,-WA,j.torso);
  piv.torso={p:Mx.pt(mRoot,0,-WA),parent:j.root,up:true};
  const c=n2(CH);
  const chestSVG=(o,hem,fill,stroke,faintHem,bare)=>{
    const lft=`M${-nw-2},${n2(-c-4-o)}L${n2(-sw+4)},${n2(-c-o)}Q${n2(-sw-4-o)},${n2(-c+1-o)} ${n2(-sw-3-o)},${n2(-c+12)}L${n2(-cw-o)},${n2(-c+34)}Q${n2(-(ww+o)*1.06)},${n2(-c*0.35)} ${n2(-ww-o)},${hem}`;
    const rgt=`${n2(ww+o)},${hem}Q${n2((ww+o)*1.06)},${n2(-c*0.35)} ${n2(cw+o)},${n2(-c+34)}L${n2(sw+3+o)},${n2(-c+12)}Q${n2(sw+4+o)},${n2(-c+1-o)} ${n2(sw-4)},${n2(-c-o)}L${nw+2},${n2(-c-4-o)}`;
    const q=`fill="none" stroke="${stroke}"`;
    return `<path d="${lft}L${rgt}Z" fill="${fill}" stroke="none"/><path d="${lft}M${rgt}${bare?'':`L${-nw-2},${n2(-c-4-o)}`}" ${q}/><path d="M${n2(-ww-o)},${hem}H${n2(ww+o)}" ${q}${faintHem?SEAM:''}/>`;};
  /* navel: centred from the front, sliding to the facing edge in profile — distance by the average of the torso and pelvis cosines */
  const sp=Math.sin(d.pelvisOrientation*Math.PI/180), navX=((st+sp)<0?-1:1)*(ww-2)*(1-(Math.abs(ct)+Math.abs(cp))/2);
  /* Chest-front details (necklines, plackets, pockets, straps, bust arcs) share one transform as the torso turns:
     they narrow, and they lean toward the facing side — not at all at the collar, more the lower they are.
     So a neckline always stays round the neck, while a placket or pocket drifts to the front. */
  const co0=UG?UG.off:0, dKs=Math.max(Math.abs(ct),0.2), dSh=st*(cw+co0)*0.45/(c*0.75), dTop=-c-4-co0;
  /* the narrowing is anchored on the facing side of the neck: turning left keeps a neckline's left corner on the
     neck's left edge and pulls the right corner in, and the other way round */
  const dE=(st<0?-1:1)*(nw+3)*(1-dKs);
  const detailT=`matrix(${n2(dKs)} 0 ${n2(dSh)} 1 ${n2(dE-dSh*dTop)} 0)`, detailX=(x,y)=>dKs*x+dSh*(y-dTop)+dE;
  const co=UG?UG.off:0, cCol=UG?UG.fill:C.suit, cStr=UG?edge(UG.col):C.suitS;
  let chest=UG&&!UG.bikini&&!crop?chestSVG(co,UG.hem,UG.fill,edge(UG.col),!!(UG.tails||UG.onepiece))
    :(swim||crop)?chestSVG(0,3,C.skin,C.skinS,swim,true)+(BK?'':`<path d="M${n2(navX-1.6)},${n2(-c*0.14)}q1.6,2.2 3.2,0" fill="none" stroke="${C.skinS}" stroke-linecap="round"/>`)
      +(crop?`<path d="M${-nw-2},${n2(-c-4-co)}L${n2(-sw+4)},${n2(-c-co)}Q${n2(-sw-4-co)},${n2(-c+1-co)} ${n2(-sw-3-co)},${n2(-c+12)}L${n2(-cw-co)},${n2(-c+34)}L${n2(-cw-co+1.8)},${n2(-c+56)}H${n2(cw+co-1.8)}L${n2(cw+co)},${n2(-c+34)}L${n2(sw+3+co)},${n2(-c+12)}Q${n2(sw+4+co)},${n2(-c+1-co)} ${n2(sw-4)},${n2(-c-co)}L${nw+2},${n2(-c-4-co)}Z" ${G(UG)}/>`
       :UG?`<path d="M${n2(-cw+0.6)},${n2(-c+41)}H${n2(cw-0.6)}" fill="none" stroke="${edge(UG.col)}" stroke-width="5"/><path d="M${n2(-cw+0.6)},${n2(-c+41)}H${n2(cw-0.6)}" fill="none" stroke="${UG.col}" stroke-width="3.2"/>`:'')
    :chestSVG(0,3,C.suit,C.suitS,!LG)+`<path d="M${-nw-2},${n2(-c-3)}L${nw+2},${n2(-c-3)}" stroke="${C.trim}" stroke-width="2.6" fill="none"/>`;
  if(fem&&Math.abs(st)>0.35){
    /* bust contour: a silhouette bump on the facing side, anchored on the torso's own edge */
    const dir=st<0?-1:1, hem=UG?UG.hem:3, p=13*W*Math.abs(st);
    const edge=y=>{                                   /* torso edge x at height y (one side) */
      if(y<=-c+34) return sw+3+co+(cw-sw-3)*(y+c-12)/22;
      const y0=-c+34,y1=-c*0.35; let a=0,b=1;
      for(let n=0;n<20;n++){const t=(a+b)/2,v=(1-t)*(1-t)*y0+2*t*(1-t)*y1+t*t*hem; if(v<y) a=t; else b=t;}
      const t=(a+b)/2; return (1-t)*(1-t)*(cw+co)+2*t*(1-t)*(ww+co)*1.06+t*t*(ww+co);
    };
    const ya=-c+20, yb=crop?-c+55:UG&&UG.bikini?-c+48:-c+56,   /* a crop top or bikini ends at its hem */
          xa=dir*(edge(ya)-0.6), xb=dir*(edge(yb)-0.6), xi=dir*(cw+co)*0.25;
    const curve=`M${n2(xa)},${n2(ya)}Q${n2(dir*(cw+co+p*1.7))},${n2((ya+yb)/2-1)} ${n2(xb)},${n2(yb)}`;
    if(UG&&UG.bikini){ const sd=`M${n2(xa)},${n2(ya)}L${dir*(nw+1)},${n2(-c-3)}`; chest+=`<path d="${sd}" fill="none" stroke="${cStr}" stroke-width="3.6"/><path d="${sd}" fill="none" stroke="${UG.col}" stroke-width="2"/>`; }
    chest+=UG&&UG.bikini?`<path d="${curve}Q${n2(dir*(cw+co)*0.1)},${n2((ya+yb)/2)} ${n2(xa)},${n2(ya)}Z" fill="${cCol}" stroke="${cStr}"/>`   /* a closed cup */
      :`<path d="${curve}L${n2(xi)},${n2(yb)}L${n2(xi)},${n2(ya)}Z" fill="${cCol}" stroke="none"/><path d="${curve}" fill="none" stroke="${cStr}" stroke-linecap="round"/>`;
  }
  {
    const g=UG||{off:0}, dk=UG?edge(g.col):C.suitS, top=-c-4-g.off; let s='';
    if(BK){   /* from behind: a plain back neckline or collar band, a centre seam on jackets, the hood lying on the back, a bikini's back strap */
      const nk=g.neck;
      if(['collar','lapel','suit','suitopen','vest'].includes(nk)) s+=`<path d="M${-nw-4},${n2(top-1)}H${nw+4}L${nw+3},${n2(top+6)}Q0,${n2(top+9)} ${-nw-3},${n2(top+6)}Z" ${G(g)}/>`;
      else if(UG&&!UG.bikini&&nk!=='hood') s+=`<path d="M${-nw-2},${n2(top+1)}Q0,${n2(top+5)} ${nw+2},${n2(top+1)}" fill="none" stroke="${dk}" stroke-width="${nk==='crew'?2.4:1.3}"/>`;
      if(['lapel','suit','suitopen'].includes(nk)) s+=`<path d="M0,${n2(top+8)}V${g.hem}" stroke="${dk}" fill="none"/>`;
      if(nk==='hood'&&!g.hoodUp) s+=`<path d="M${-nw-11},${n2(top-3)}Q${-nw-15},${n2(top+24)} 0,${n2(top+34)}Q${nw+15},${n2(top+24)} ${nw+11},${n2(top-3)}Q0,${n2(top+4)} ${-nw-11},${n2(top-3)}Z" ${G(g)}/><path d="M${-nw-6},${n2(top+2)}Q0,${n2(top+24)} ${nw+6},${n2(top+2)}" fill="none" stroke="${dk}"/>`;
      if(UG&&UG.bikini){ const yb=n2(-c+44), band=`M${n2(-cw-co+1)},${yb}H${n2(cw+co-1)}`, ties=`M${-nw-1},${n2(-c-3)}L-2,${n2(-c+8)}M${nw+1},${n2(-c-3)}L2,${n2(-c+8)}`;
        s+=`<path d="${band}" fill="none" stroke="${dk}" stroke-width="6"/><path d="${band}" fill="none" stroke="${UG.col}" stroke-width="4.2"/><path d="${ties}" fill="none" stroke="${dk}" stroke-width="3.2"/><path d="${ties}" fill="none" stroke="${UG.col}" stroke-width="1.8"/>`; }
    } else {
    if(g.neck==='crew') s+=`<path d="M${-nw-2},${n2(top-1)}V${n2(top+1)}Q0,${n2(top+9)} ${nw+2},${n2(top+1)}V${n2(top-1)}Z" fill="${C.skin}" stroke="none"/><path d="M${-nw-2},${n2(top+1)}Q0,${n2(top+9)} ${nw+2},${n2(top+1)}" fill="none" stroke="${dk}" stroke-width="2.4"/>`;   /* skin shows inside the round neck */
    const opening=(dd,fill)=>`<path d="${dd}Z" fill="${fill}" stroke="none"/><path d="${dd}" fill="none" stroke="${dk}"/>`;   /* filled, outlined along its lower edge only: no seam across the neck */
    if(g.neck==='scoop') s+=opening(`M${-nw-5},${n2(top-1)}Q0,${n2(top+26)} ${nw+5},${n2(top-1)}`,C.skin);
    if(g.neck==='vneck') s+=opening(`M${-nw-3},${n2(top-1)}L0,${n2(top+24)}L${nw+3},${n2(top-1)}`,C.skin);
    if(g.neck==='lapel') s+=opening(`M${-nw-3},${n2(top-1)}L0,${n2(top+34)}L${nw+3},${n2(top-1)}`,'#ece8df')+`<path d="M0,${n2(top+34)}V${g.hem}" stroke="${dk}" fill="none"/>`
      +[0.4,0.16].map(k=>`<circle cx="5" cy="${n2(-c*k)}" r="1.9" fill="${dk}" stroke="none"/>`).join('');
    if(g.neck==='suit'||g.neck==='vest'){
      /* closed jacket: shirt shows in a V; the tie is drawn inside the V in the chest's own frame, so the jacket holds it */
      const a=nw+3, D=c*0.42, y0=n2(top-1);
      s+=opening(`M${-a},${y0}L0,${n2(top+D)}L${a},${y0}`,complement(g.col));
      if(acc.tie){
        const tc=d.tieColor||TIE_COL, k=0.04, yi=(a-2.2+k*8)/(k+a/D), xi=n2(a*(1-yi/D));   /* where the blade meets the V edge */
        s+=`<path d="M-3.4,${n2(top+2)}L3.4,${n2(top+2)}L2.2,${n2(top+8)}L${xi},${n2(top+yi)}L0,${n2(top+D)}L${-xi},${n2(top+yi)}L-2.2,${n2(top+8)}Z" fill="${tc}" stroke="${edge(tc)}"/><path d="M-2.2,${n2(top+8)}H2.2" fill="none" stroke="${edge(tc)}"/>`;
      }
      s+=(g.neck==='vest'?[]:[-1,1]).map(k=>`<path d="M${k*a},${y0}L0,${n2(top+D)}L${k*(a+9)},${n2(top+D*0.42)}Z" ${G(g)}/>`).join('')
        +`<path d="M0,${n2(top+D)}V${g.hem}" stroke="${dk}" fill="none"/>`+[10,24].map(y=>`<circle cx="4.5" cy="${n2(top+D+y)}" r="1.9" fill="${dk}" stroke="none"/>`).join('');
    }
    if(g.neck==='suitopen'){
      const a=nw+3, w1=n2((cw+co)*0.4), y0=n2(top-1), hh=g.hem-y0;
      s+=`<path d="M${-a},${y0}L${-w1},${g.hem}L${w1},${g.hem}L${a},${y0}Z" fill="${complement(g.col)}" stroke="none"/><path d="M${-a},${y0}L${-w1},${g.hem}M${w1},${g.hem}L${a},${y0}" fill="none" stroke="${dk}"/><path d="M0,${n2(top+8)}V${g.hem}" stroke="#b9b9b9" fill="none"/>`
        +[-1,1].map(k=>`<path d="M${k*a},${y0}L${n2(k*(a+(w1-a)*0.5))},${n2(y0+hh*0.5)}L${k*(a+11)},${n2(y0+hh*0.22)}Z" ${G(g)}/>`).join('');
    }
    if(g.neck==='hood'){   /* hoodie front: pouch pocket, drawstrings, and the folded hood round the neck when it is down */
      const py=n2(-c*0.36);
      if(Math.abs(ct)>0.3) s+=`<path d="M-13,${py}H13L18,${n2(g.hem-5)}H-18Z" fill="none" stroke="${dk}"/>`   /* pocket, collar and strings are on the front: not drawn in profile */
        +(g.hoodUp?`<path d="M${-nw-8},${n2(top-2)}Q0,${n2(top+13)} ${nw+8},${n2(top-2)}" fill="none" stroke="${dk}"/>`:`<path d="M${-nw-10},${n2(top-3)}Q0,${n2(top+19)} ${nw+10},${n2(top-3)}L${nw+3},${n2(top-5)}Q0,${n2(top+9)} ${-nw-3},${n2(top-5)}Z" ${G(g)}/>`)
        +`<path d="M-4,${n2(top+9)}V${n2(top+27)}M4,${n2(top+9)}V${n2(top+24)}" fill="none" stroke="#f1f0ec" stroke-width="1.8" stroke-linecap="round"/>`;
    }
    if(g.placket) s+=`<path d="M0,${n2(top+4)}V${n2(top+4+(g.hem-top-4)*g.placket)}" stroke="${dk}" fill="none"/>`;
    if(g.neck==='collar') s+=`<path d="M${-nw-1},${n2(top-1)}L0,${n2(top+9)}L${nw+1},${n2(top-1)}Z" fill="${C.skin}" stroke="none"/>`+[-1,1].map(k=>`<path d="M${k*(nw+3)},${n2(top-1)}L0,${n2(top+6)}L${k*(nw-1)},${n2(top+14)}Z" ${G(g)}/>`).join('');
    if(fem&&Math.abs(ct)>0.3){   /* front view of the bust: two arcs, as deep (0.85 × 13·W) as the profile bump sticks out */
      const bx=n2((cw+co)*0.47), h=n2(Math.min(15,(cw+co)*0.44)), y0=n2(-c+38), dp=n2(13*W*1.7), a=x=>`M${n2(x-h)},${y0}Q${n2(x)},${n2(y0+dp)} ${n2(x+h)},${y0}`;
      const xs=Math.abs(st)>0.35?[(st<0?1:-1)*bx]:[-bx,bx];   /* turned: one arc here + the silhouette bump = two, never three */
      if(UG&&UG.bikini){   /* bikini: straps run from the collar to the tip of each cup; the cup's lower edge is the bust arc */
        const strap=x=>`M${n2(x*0.82)},${n2(y0-17)}L${(x<0?-1:1)*(nw+3)},${n2(-c-3)}`;
        s+=xs.map(x=>`<path d="${strap(x)}" fill="none" stroke="${edge(UG.col)}" stroke-width="3.6"/><path d="${strap(x)}" fill="none" stroke="${UG.col}" stroke-width="2"/><path d="${a(x)}L${n2(x*0.82)},${n2(y0-17)}Z" ${G(UG)}/>`).join('');
      }
      s+=`<path d="${xs.map(a).join('')}" fill="none" stroke="${cStr}" stroke-opacity="${n2(Math.abs(ct))}" stroke-linecap="round"/>`;
    }
    }
    /* see detailT above */
    if(s) chest+=`<g transform="${detailT}">${s}</g>`;
  }
  add(40,mChest,chest,'torso');
  if(UG&&UG.hoodUp) add(36,mChest,`<path d="M${n2(-nw-8)},${n2(-c-1-co)}Q${n2(-nw-7)},${n2(-c-16-co)} ${n2(-nw-4)},${n2(-c-30-co)}H${n2(nw+4)}Q${n2(nw+7)},${n2(-c-16-co)} ${n2(nw+8)},${n2(-c-1-co)}Z" ${G(UG)}/>`,'torso');   /* hood up: the hood's neck, covering the skin between collar and chin from every side */
  if(UG&&UG.neck==='hood'&&!UG.hoodUp) add(34.5,mChest,`<ellipse cx="0" cy="${n2(-c-7-co)}" rx="${n2(nw+12)}" ry="10" ${G(UG)}/>`,'torso');   /* the hood lying behind the neck */
  if(acc.backpack){
    /* pack sits behind the torso and slides to the back as the torso turns; straps cross the chest; the loose ends hang */
    const pc=d.packColor||PACK_COL, pe=edge(pc), e=cw+co, pw=n2(e*0.95*(0.45+0.55*Math.abs(ct))), px=n2(-st*(e+pw-3)), yt=n2(-c+4), yb=n2(-c*0.1);
    add(BK?41.6:28.5,mChest,`<path d="M${px-pw},${yt+8}Q${px-pw},${yt-8} ${px},${yt-10}Q${px+pw},${yt-8} ${px+pw},${yt+8}V${yb-6}Q${px+pw},${yb} ${px+pw-6},${yb}H${px-pw+6}Q${px-pw},${yb} ${px-pw},${yb-6}Z" fill="${pc}" stroke="${pe}"/><path d="M${n2(px-pw*0.6)},${n2(yb-26)}H${n2(px+pw*0.6)}V${n2(yb-8)}H${n2(px-pw*0.6)}Z" fill="${shade(pc,-0.15)}" stroke="${pe}"/>`,'torso');
    const ys=n2(-c*0.5);
    if(!BK) add(41.2,mChest,`<g transform="${detailT}">`+[-1,1].map(k=>{const dd=`M${n2(k*sw*0.6)},${n2(-c-co-1)}Q${n2(k*e*0.95)},${n2(-c+18)} ${n2(k*e*0.82)},${ys}`;
      return `<path d="${dd}" fill="none" stroke="${pe}" stroke-width="6.4"/><path d="${dd}" fill="none" stroke="${pc}" stroke-width="4.4"/>`;}).join('')+'</g>','torso');
    if(!BK) for(const k of [-1,1]){ const p=Mx.pt(mChest,detailX(k*e*0.82,-c*0.5),-c*0.5);
      add(41.3,[1,0,0,1,p[0],p[1]],`<path d="M0,0V16" fill="none" stroke="${pe}" stroke-width="3.8"/><path d="M0,0V16" fill="none" stroke="${pc}" stroke-width="2.2"/>`,'torso'); }
  }
  if(acc.fannypack){
    const pc=d.packColor||PACK_COL, pe=edge(pc), o=Math.max(LG?LG.off:0,UG&&UG.tails?UG.off:0)+0.8, sp=Math.sin(d.pelvisOrientation*Math.PI/180);
    const y=n2(-WA+9), bw=n2((ww+hw)/2+o+1), pw=n2(13*(0.55+0.45*Math.abs(cp))), px=n2(sp*(bw-4));
    add(41.4,mP,`<path d="M${-bw},${y-2.5}H${bw}V${y+2.5}H${-bw}Z" fill="${pc}" stroke="${pe}"/>`+(BK&&Math.abs(sp)<0.7?'':`<rect x="${n2(px-pw)}" y="${y-5}" width="${n2(pw*2)}" height="15" rx="6" fill="${pc}" stroke="${pe}"/><path d="M${n2(px-pw+3.5)},${y+1}H${n2(px+pw-3.5)}" fill="none" stroke="${pe}"/>`),'pelvis');
  }
  if(acc.necklace&&!BK){   /* its own layer, above every garment and the tie */
    const top=-c-4-co;
    add(41.5,mChest,`<g transform="${detailT}"><path d="M${-nw-1},${n2(top+1)}Q0,${n2(top+24)} ${nw+1},${n2(top+1)}" fill="none" stroke="${GOLDS}" stroke-width="3.2"/><path d="M${-nw-1},${n2(top+1)}Q0,${n2(top+24)} ${nw+1},${n2(top+1)}" fill="none" stroke="${GOLD}" stroke-width="1.9"/><circle cx="0" cy="${n2(top+13)}" r="3.6" fill="${GOLD}" stroke="${GOLDS}" stroke-width="1"/>${spark(6.5,top+8,5)}</g>`,'torso');
  }
  if(acc.tie&&!BK&&!(UG&&(UG.neck==='suit'||UG.neck==='vest'))){
    /* necktie: pinned at the collar but drawn in an unrotated frame, so it always hangs straight down */
    const tc=d.tieColor||TIE_COL, p=Mx.pt(mChest,detailX(0,-c-co+1),-c-co+1), k=n2(Math.max(Math.abs(ct),0.45)), L=n2(c*1.05);   /* 0.6 × 1.75 */
    add(41,[1,0,0,1,p[0],p[1]],`<g transform="scale(${k} 1)"><path d="M-3.4,0L3.4,0L2.2,6L5.2,${n2(L-9)}L0,${L}L-5.2,${n2(L-9)}L-2.2,6Z" fill="${tc}" stroke="${edge(tc)}"/><path d="M-2.2,6H2.2" fill="none" stroke="${edge(tc)}"/></g>`,'torso');
    mark([1,0,0,1,p[0],p[1]],0,L,4);
  }
  if(acc.scarf&&!BK){   /* a knitted scarf in three colours a third of the colour wheel apart: wrapped round the neck, one end hanging down the chest */
    const sc=scarfColours(d.scarfColor||SCARF_COL), p=Mx.pt(mChest,detailX(0,-c-co+1),-c-co+1), k=n2(Math.max(Math.abs(ct),0.45)), L=n2(c*0.95), W=13;
    let bands=''; for(let y=4,i=0;y<L-6;y+=7,i++) bands+=`<rect x="0" y="${y}" width="${W}" height="7" fill="${sc[i%3]}" stroke="none"/>`;
    add(41.9,[1,0,0,1,p[0],p[1]],`<g transform="scale(${k} 1) translate(${n2(nw*0.35)} 0) rotate(-4)">${bands}<rect x="0" y="0" width="${W}" height="${L-6}" fill="none" stroke="${edge(sc[0])}"/><path d="${Array.from({length:5},(_,i)=>`M${1.5+i*2.5},${L-6}v6`).join('')}" stroke="${sc[0]}" stroke-width="1.6" fill="none"/></g>`,'torso');
  }
  /* waist ball: sits under both pieces and fills the wedge when they bend apart */
  add(29,mChest,`<circle cx="0" cy="0" r="${n2(ww+co+0.5)}" ${skinTorso?S:UG?G(UG):U}/>`,'torso'); mark(mChest,0,0,ww);
  mark(mChest,-sw,-CH+8,10); mark(mChest,sw,-CH+8,10); mark(mChest,0,-CH*0.4,ww);

  /* neck + head */
  const nodTurn=0;   /* a nod only applies facing front; in profile the head tilt does the same job */   /* in profile a nod turns the head (chin down = toward the chest) */
  const mNeck=Mx.tr(mChest,0,-CH-2,j.neck*0.5), mSkull=Mx.tr(mNeck,0,-16,j.neck*0.5+nodTurn);   /* half the tilt at the base of the neck, half under the skull */
  piv.neck={p:Mx.pt(mChest,0,-CH-2),parent:j.root+j.torso,up:true};
  add(35,mNeck,`<circle cx="0" cy="4" r="${n2(nw+2)}" fill="${C.skin}" stroke="none"/><path d="M${-nw-1},-22Q${n2(-nw+2)},-9 ${n2(-nw-4)},5L${n2(nw+4)},5Q${n2(nw-2)},-9 ${nw+1},-22Z" fill="${C.skin}" stroke="none"/><path d="M${-nw-1},-22Q${n2(-nw+2)},-9 ${n2(-nw-4)},5M${n2(nw+4)},5Q${n2(nw-2)},-9 ${nw+1},-22" fill="none" stroke="${C.skinS}"/><circle cx="0" cy="-16" r="${n2(nw+1)}" fill="${C.skin}" stroke="none"/>`,'neck');   /* flared neck with round patches at the collar and under the skull */
  if(acc.choker) add(35.5,mNeck,`<path d="M${n2(-nw-0.4)},-9Q0,-6.5 ${n2(nw+0.4)},-9V-5Q0,-2.5 ${n2(-nw-0.4)},-5Z" fill="#1b1b1b" stroke="#000" stroke-width=".8"/>`+(BK?'':`<circle cx="0" cy="-3.6" r="2.2" fill="${GOLD}" stroke="${GOLDS}" stroke-width=".8"/>`),'neck');   /* a band round the neck with a small pendant */
  if(acc.scarf){ const sc=scarfColours(d.scarfColor||SCARF_COL);   /* the scarf's wrap, round the base of the neck */
    add(42.2,mNeck,`<path d="M${n2(-nw-7)},-10Q0,-4 ${n2(nw+7)},-10L${n2(nw+8)},7Q0,14 ${n2(-nw-8)},7Z" fill="${sc[0]}" stroke="${edge(sc[0])}"/><path d="M${n2(-nw-7.5)},-4Q0,2 ${n2(nw+7.5)},-4V0Q0,6 ${n2(-nw-7.5)},0Z" fill="${sc[1]}" stroke="none"/><path d="M${n2(-nw-8)},2Q0,8 ${n2(nw+8)},2V5Q0,11 ${n2(-nw-8)},5Z" fill="${sc[2]}" stroke="none"/>`,'neck');
  }
  const flip=d.head==='right'?-1:1;
  const mHead=Mx.mul(mSkull,[HS*flip,0,0,HS,0,-50*HS+16]);
  const hd=headSVG(d,C);
  if(d.upperGarment==='hoodieup'||(HEADWEAR[d.headwear]||{}).mask){ hd.back=''; hd.hang=[]; }   /* under a raised hood, no hair hangs out: nothing behind the head, no loose lengths */
  if(hd.back) add(0,mHead,hd.back,'neck');
  if(hd.hoodBack) add(0.7,mHead,hd.hoodBack,'neck');
  add(50,mHead,hd.front,'neck');
  /* bob, long hair and ponytail: each piece is pinned at its own point on the head but drawn unrotated, so it stays attached and falls straight down */
  const hz=BK&&d.head==='front'?25:0;   /* back view: hanging hair (and what sits on it) goes over the arms */
  for(const g of hd.hang){ const p=Mx.pt(mHead,g.x,g.y); add(g.front==='mid'?45:g.front?50.5+hz:0.5,[HS*flip,0,0,HS,p[0],p[1]],g.svg,'neck'); }


  if(hd.top) add(50.7+hz,mHead,hd.top,'neck');
  for(const g of hd.drops){ const p=Mx.pt(mHead,g.x,g.y); add(50.8+hz,[HS*flip,0,0,HS,p[0],p[1]],g.svg,'neck'); }
  mark(mHead,0,0,d.hairStyle==='afro'?52:40); if(d.headwear) mark(mHead,0,-8,d.headwear==='sunhat'?56:d.headwear==='motohelmet'?52:45);

  /* arms */
  for(const [side,L] of [[-1,'R'],[1,'L']]){
    /* arm order. A guitar, bass, violin or mandolin sits just above the forearm that holds it; that arm is
       drawn first, so the other arm and hand (and a bow) come out in front of the instrument */
    const strung=h=>{const t=ITEMS[d.held[h]]; return !!(t&&t.behindArms);};
    const low=near?0:strung('left')&&!strung('right')?1:strung('right')&&!strung('left')?-1:0;
    const z=zNear&&side!==zNear?10:zNear?70:low?(side===low?60:70):(side===(d.flipped!==BK?-1:1)?70:60);   /* front view: left arm on top, or the right one in a mirrored pose */
    const base=j.root+j.torso, s=j['shoulder'+L], e=j['elbow'+L], w=j['wrist'+L];
    const sx=side*shx, sy=-CH+12;
    const m1=Mx.tr(mChest,sx,sy,s), m2=Mx.tr(m1,0,UA,e), m3=Mx.tr(m2,0,FA,w);
    piv['shoulder'+L]={p:Mx.pt(mChest,sx,sy),parent:base};
    piv['elbow'+L]={p:Mx.pt(m1,0,UA),parent:base+s};
    piv['wrist'+L]={p:Mx.pt(m2,0,FA),parent:base+s+e};
    const r1=11*W,r2=9*W,r3=7*W;
    const ao=UG?Math.min(UG.off,3):0;
    if(z>40) add(39,mChest,under(sx,sy,r1+(UG?(UG.arm>=1?ao:UG.arm>0?ao+0.5:0):0.5),UG?(UG.arm>0?edge(UG.col):C.skinS):swim?C.skinS:C.suitS));
    const full=UG&&UG.arm>=1;
    add(z+1,m1,under(0,UA,r2+(full?ao:0),full?edge(UG.col):C.skinS)+limb(r1,r2,UA,C.skin,C.skinS,'t')+(UG
      ?(UG.arm>=1?limb(r1+ao,r2+ao,UA,SG.fill,edge(SG.col),'t'):UG.arm>0?cuffed(r1+ao,r2+ao,UA,UG.arm,SG.fill,edge(SG.col),true):'')
      :swim?'':cuffed(r1,r2,UA,0.55,C.suit,C.suitS,true)+`<path d="M${n2(-r1+(r1-r2)*0.55-0.5)},${n2(UA*0.55)}H${n2(r1-(r1-r2)*0.55+0.5)}" stroke="${C.trim}" stroke-width="2.2" fill="none"/>`),'shoulder'+L);
    if(acc['elbowpad'+L]) add(z+2.5,m1,`<rect x="${n2(-r2-3.2)}" y="${n2(UA-13)}" width="${n2(r2*2+6.4)}" height="26" rx="8" fill="#3a3f45" stroke="#16181b"/><ellipse cx="0" cy="${n2(UA)}" rx="${n2(r2*0.7)}" ry="7.5" fill="#6b7279" stroke="#16181b" stroke-width=".8"/>`,'elbow'+L);   /* over the elbow, above both arm segments */
    if(UG&&UG.stripeCol&&UG.arm>0){ const k=Math.abs(ct), sl=(ra,rb,len,f)=>`<path d="M${n2(side*(ra+ao-3.2)*k)},2L${n2(side*(ra+(rb-ra)*f+ao-3.2)*k)},${n2(len*f-1)}" fill="none" stroke="${UG.stripeCol}" stroke-width="3" stroke-linecap="round"/>`;
      add(z+1.2,m1,sl(r1,r2,UA,Math.min(UG.arm,1)),'shoulder'+L); if(UG.fore) add(z+2.2,m2,sl(r2,r3,FA,UG.fore),'elbow'+L); }
    add(z+2,m2,limb(r2,r3,FA,C.skin,C.skinS,'t')+(UG&&UG.fore?cuffed(r2+ao,r3+ao,FA,UG.fore,SG.fill,edge(SG.col),true):'')
      +(acc['watch'+L]?`<rect x="${n2(-r3-1.2)}" y="${n2(FA-10)}" width="${n2(r3*2+2.4)}" height="6" rx="1.5" fill="#2b2b2b" stroke="#111" stroke-width=".8"/><circle cx="0" cy="${n2(FA-7)}" r="4.3" fill="#f4f4f2" stroke="#6d7278" stroke-width="1.2"/><path d="M0,${n2(FA-9.5)}V${n2(FA-7)}H1.8" fill="none" stroke="#333" stroke-width=".8"/>`:'')
      +(acc['bracelet'+L]?`<path d="M${n2(-r3-1)},${n2(FA-6)}H${n2(r3+1)}" stroke="${GOLD}" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M${n2(-r3-1)},${n2(FA-6)}H${n2(r3+1)}" stroke="${GOLDS}" stroke-width=".6" stroke-dasharray="1.5 2" fill="none"/>`+spark(side*(r3+5.5),FA-10,4.5):''),'elbow'+L);
    const hs=Math.min(W,1.12);
    const palm=(a,b)=>{const x=n2(a*Math.sqrt(1-16/(b*b)));   /* the arc lying over the wrist is a seam */
      return `<ellipse cx="0" cy="9" rx="${a}" ry="${b}" fill="${C.skin}" stroke="none"/><path d="M${-x},5A${a},${b} 0 1 0 ${x},5" fill="none" stroke="${C.skinS}"/><path d="M${-x},5A${a},${b} 0 0 1 ${x},5" fill="none" stroke="${C.skinS}"${SEAM}/>`;};
    /* thumb edge: turned torso → the far arm flips; front torso → whichever edge of the hand faces the body */
    let ts=side;
    if(near){ if(side!==near) ts=-side; }
    else { const hp=Mx.pt(m3,0,7), bc=Mx.pt(mChest,0,-CH*0.5); ts=(m3[0]*(bc[0]-hp[0])+m3[1]*(bc[1]-hp[1]))>=0?-1:1; }   /* the arm behind the body shows its thumb on the other edge */
    if(d['thumbFlip'+L]) ts=-ts;   /* manual override: put the thumb on the other edge of this hand */
    const GL=acc['gloves'+L]?{col:d.gloveColor||GLOVE_COL}:null;
    /* Alternative hand shapes. Frame: wrist at the origin, fingers toward +y, thumb on the -ts edge.
       rest  = relaxed, fingers together and slightly curled · open = palm shown, fingers spread, thumb out · point = fist with the index finger out */
    const hIt=ITEMS[d.held[side>0?'left':'right']], shape=hIt?(hIt.hand&&hIt.hand!=='closed'?hIt.hand:null):'rest';   /* empty hand → resting; holding something, or 'closed' → fist */
    const handShape=kind=>{ const A=GL?G(GL):S, k=hs, t=-ts;
      const fin=(x,y,len,ang,w)=>`<rect x="${n2(-w/2)}" y="0" width="${n2(w)}" height="${n2(len*k)}" rx="${n2(w/2)}" transform="translate(${n2(x*k)} ${n2(y*k)}) rotate(${ang})" ${A}/>`;
      /* palm: filled, with its outline faint where fingers or wrist join it and solid only on its free edges
         (both sides, or — for a fist — the whole knuckle side), so no seam shows between palm and fingers */
      const eC=GL?edge(GL.col):C.skinS, fC=GL?GL.col:C.skin;
      const pal=(a,b,solid)=>{ if(GL){a+=0.8;b+=0.8;} const xs=y=>n2(a*Math.sqrt(Math.max(0,1-Math.pow((y-9)/b,2))));
        return `<ellipse cx="0" cy="9" rx="${n2(a)}" ry="${n2(b)}" fill="${fC}" stroke="${eC}"${SEAM}/>`
          +(solid==='sides'?`<path d="M${-xs(4.5)},4.5A${n2(a)},${n2(b)} 0 0 0 ${-xs(12.5)},12.5M${xs(4.5)},4.5A${n2(a)},${n2(b)} 0 0 1 ${xs(12.5)},12.5" fill="none" stroke="${eC}"/>`
            :`<path d="M0,${n2(9-b)}A${n2(a)},${n2(b)} 0 0 ${solid>0?1:0} 0,${n2(9+b)}" fill="none" stroke="${eC}"/>`)
          +(GL?`<rect x="${n2(-r3-2)}" y="-5" width="${n2(r3*2+4)}" height="8" rx="2.5" ${G(GL)}/>`:''); };
      /* a ring sits on the ring finger: third from the thumb */
      const ring=(x,y)=>acc['ring'+L]&&!GL?`<path d="M${n2(x*k-2.6)},${n2(y*k)}H${n2(x*k+2.6)}" stroke="${GOLDS}" stroke-width="3.8" stroke-linecap="round" fill="none"/><path d="M${n2(x*k-2.6)},${n2(y*k)}H${n2(x*k+2.6)}" stroke="${GOLD}" stroke-width="2.4" stroke-linecap="round" fill="none"/><path transform="translate(${n2(x*k)} ${n2(y*k)})" d="M0,-3.6Q0.5,-0.5 3.6,0Q0.5,0.5 0,3.6Q-0.5,0.5 -3.6,0Q-0.5,-0.5 0,-3.6Z" fill="#fffbe0" stroke="${GOLD}" stroke-width=".6"/>`:'';
      if(kind==='open') return fin(t*5.2,6,12,t*-62,4.2)+fin(t*5,13,14.5,t*-17,3.9)+fin(t*1.8,14.5,16.5,t*-6,3.9)+fin(-t*1.7,14.5,15.5,t*6,3.9)+fin(-t*4.8,13,12,t*18,3.6)+pal(7.8*k,8.6*k,'sides')+ring(-t*2.1,20);
      if(kind==='pointback')   /* the same pointing fist seen from behind: smooth back of the hand, the thumb mostly hidden */
        return `<ellipse cx="${n2(t*6.4*k)}" cy="${n2(9.5*k)}" rx="${n2(2.6*k)}" ry="${n2(5.6*k)}" transform="rotate(${t*-10} ${n2(t*6.4*k)} ${n2(9.5*k)})" ${A}/>`
          +fin(t*3.4,10,18.5,0,4.1)+pal(7.6*k,8.2*k,-t)
          +ring(-t*3.4,10.2);
      if(kind==='point') return fin(t*3.4,10,18.5,0,4.1)+pal(7.6*k,8.2*k,-t)
        +`<path d="M${n2(-t*0.2*k)},${n2(14.5*k)}q${n2(-t*2.2*k)},${n2(2.6*k)} ${n2(-t*4.6*k)},0M${n2(-t*0.6*k)},${n2(10.6*k)}q${n2(-t*2.6*k)},${n2(2.4*k)} ${n2(-t*5.2*k)},0" fill="none" stroke="${GL?edge(GL.col):C.skinS}" stroke-width=".9" stroke-linecap="round"/>`
        +`<ellipse cx="${n2(t*4.6*k)}" cy="${n2(10*k)}" rx="${n2(3.1*k)}" ry="${n2(5.4*k)}" transform="rotate(${t*-58} ${n2(t*4.6*k)} ${n2(10*k)})" ${A}/>`+ring(-t*3.2,12.6);
      /* rest: the four fingers together as one soft shape, a little curled toward the thumb side, with the thumb lying alongside */
      return `<ellipse cx="${n2(t*6.8*k)}" cy="${n2(10.5*k)}" rx="${n2(3*k)}" ry="${n2(7.2*k)}" transform="rotate(${t*-12} ${n2(t*6.8*k)} ${n2(10.5*k)})" ${A}/>`
        +`<path d="M${n2(-6.6*k)},${n2(11*k)}V${n2(19*k)}Q${n2(-6.6*k)},${n2(25.6*k)} ${n2(t*0.8*k)},${n2(25.6*k)}Q${n2(6.6*k)},${n2(25.6*k)} ${n2(6.6*k)},${n2(19*k)}V${n2(11*k)}Z" ${A}/>`
        +`<path d="M${n2(-3.3*k)},${n2(17*k)}V${n2(24.4*k)}M0,${n2(17*k)}V${n2(25*k)}M${n2(3.3*k)},${n2(17*k)}V${n2(24.4*k)}" fill="none" stroke="${GL?edge(GL.col):C.skinS}" stroke-width=".9" stroke-linecap="round"/>`
        +pal(7.4*k,8.4*k,'sides')+ring(-t*1.65,19.5); };
    add(z+4,m3,shape?handShape(shape):GL?`<ellipse cx="${n2(-ts*6.2*hs)}" cy="7" rx="3.6" ry="6.5" transform="rotate(${ts*24} ${n2(-ts*6.2*hs)} 7)" ${G(GL)}/><ellipse cx="0" cy="9" rx="${n2(7.6*hs+0.8)}" ry="${n2(10.2*hs+0.8)}" ${G(GL)}/><rect x="${n2(-r3-2)}" y="-5" width="${n2(r3*2+4)}" height="8" rx="2.5" ${G(GL)}/>`
      :`<ellipse cx="${n2(-ts*6.2*hs)}" cy="7" rx="3.3" ry="6.2" transform="rotate(${ts*24} ${n2(-ts*6.2*hs)} 7)" ${S}/>${palm(n2(7.6*hs),n2(10.2*hs))}`
      +(acc['ring'+L]&&!GL?`<path d="M${n2(-ts*-0.4-2.6)},14.5H${n2(-ts*-0.4+2.6)}" stroke="${GOLDS}" stroke-width="3.8" stroke-linecap="round" fill="none"/><path d="M${n2(-ts*-0.4-2.6)},14.5H${n2(-ts*-0.4+2.6)}" stroke="${GOLD}" stroke-width="2.4" stroke-linecap="round" fill="none"/>`
        +`<path transform="translate(${n2(-ts*-0.4)} 14.5)" d="M0,-3.6Q0.5,-0.5 3.6,0Q0.5,0.5 0,3.6Q-0.5,0.5 -3.6,0Q-0.5,-0.5 0,-3.6Z" fill="#fffbe0" stroke="${GOLD}" stroke-width=".6"/>`:''),'wrist'+L);
    mark(m1,0,0,r1); mark(m2,0,0,r2); mark(m3,0,0,r3); mark(m3,0,12,9); if(shape) mark(m3,0,24,6);
    const it=ITEMS[d.held[side>0?'left':'right']], ic=it&&(d[side>0?'heldLeftColor':'heldRightColor']||it.col);
    const gsel=d[side>0?'heldLeftGrip':'heldRightGrip'], grip=it?(gsel===null||gsel===undefined?(it.grip||0):gsel):0;
    if(it&&!it.hand){
      const g=Mx.pt(m3,0,10);
      add(z+3, it.upright?[1,0,0,1,g[0],g[1]]:Mx.tr(m3,0,10,-side*grip), it.cane?'':it.handed&&side<0?`<g transform="scale(-1 1)">${it.draw(1,ic,d)}</g>`:it.draw(side,ic,d), 'wrist'+L);
      if(it.cane) canes.push({part:parts[parts.length-1],gy:g[1],side,c:ic,it,mh:Mx.mul(m3,[1,0,0,1,0,10])});
    }
  }

  /* legs — not drawn at all inside a car */
  const noLegs=d.prop==='car', addL=noLegs?()=>{}:add, markL=noLegs?()=>{}:mark;
  for(const [side,L] of [[-1,'R'],[1,'L']]){
    const z=side===(zNearLeg||(BK?-1:1))?24:20, base=j.root+j.pelvis;
    const h=j['hip'+L], k=j['knee'+L], a=j['ankle'+L];
    /* high heels tip the foot 20° toe-down, so at a flat-foot ankle angle the heel tip and the toe both reach the floor */
    const pitch=FW&&FW.kind==='pump'?(wrapDeg(base+h+k+a)>=0?20:-20):0;
    const m1=Mx.tr(mP,side*hx,2,h), m2=Mx.tr(m1,0,TH,k), m3=Mx.tr(m2,0,SH,a-pitch);
    piv['hip'+L]={p:Mx.pt(mP,side*hx,2),parent:base};
    piv['knee'+L]={p:Mx.pt(m1,0,TH),parent:base+h};
    piv['ankle'+L]={p:Mx.pt(m2,0,SH),parent:base+h+k};
    const r1=Math.min(15*W,hx0+2+(W>1?4:0)), r2=11.5*W, r3=8*W, fs=Math.min(W,1.12);
    const lo=LG?LG.off:0, fa=7*fs, fb=6.8*fs   /* slim toes */;
    /* lower section of a capsule from y0 to its end (boot shafts, pumps) */
    const lower=(ra,rb,len,y0,o)=>{const r0=ra+(rb-ra)*y0/len+o; return `M${n2(-r0)},${n2(y0)}L${n2(r0)},${n2(y0)}L${n2(rb+o)},${n2(len)}A${n2(rb+o)},${n2(rb+o)} 0 0 1 ${n2(-rb-o)},${n2(len)}Z`;};
    const lowS=(ra,rb,len,y0,o,g)=>{const r0=n2(ra+(rb-ra)*y0/len+o), rb2=n2(rb+o), q=`fill="none" stroke="${edge(g.col)}"`;
      return `<path d="${lower(ra,rb,len,y0,o)}" fill="${g.fill||g.col}" stroke="none"/><path d="M${rb2},${n2(len)}L${r0},${n2(y0)}L${-r0},${n2(y0)}L${-rb2},${n2(len)}" ${q}/><path d="M${rb2},${n2(len)}A${rb2},${rb2} 0 0 1 ${-rb2},${n2(len)}" ${q}${SEAM}/>`;};
    let shoe='';
    if(FW){
      const dk=edge(FW.col);
      /* sg = which side of the foot is the sole, from the way the foot points */
      const wf=wrapDeg(base+h+k+a), sg=wf>=0?1:-1, P=FW.platform||0;
      if(P){ shoe=`<path d="M${sg*2},-7L${n2(sg*(fa+FW.off+P))},-7L${n2(sg*(fb+FW.off+P))},${n2(FT+fb)}L${sg*2},${n2(FT+fb+FW.off)}Z" fill="${shade(FW.col,-0.4)}" stroke="${edge(FW.col)}"/>`; markL(m3,sg*(fb+FW.off+P),FT*0.5,2); }
      if(FW.kind==='pump'){   /* spike heel, swung 30° toward the toe so heel tip and toe can rest on the floor together */
        const px=sg*fa*0.6, py=2, an=sg*Math.PI/6, dx=sg*(0.4*fa+12), dy=-0.5;
        shoe=`<path transform="rotate(${sg*30} ${n2(px)} ${py})" d="M${n2(sg*fa*0.4)},-4L${n2(sg*(fa+12))},-0.5L${n2(sg*(fa+12))},3L${n2(sg*fa*0.8)},9Z" ${G(FW)}/>`;
        markL(m3,px+dx*Math.cos(an)-dy*Math.sin(an),py+dx*Math.sin(an)+dy*Math.cos(an),1.5); }
      if(FW.kind==='closed') shoe+=`<path d="${capsule(fa+FW.off,fb+FW.off,FT)}" ${G(FW)}/>`
        +(FW.accent?`<path d="M${n2(-fb-FW.off)},${n2(FT*0.8)}H${n2(fb+FW.off)}" stroke="${FW.accent}" stroke-width="2.4" fill="none"/>`:'');
      if(FW.kind==='pump') shoe+=`<path d="${lower(fa,fb,FT,9,FW.off)}" ${G(FW)}/>`;
      if(FW.kind==='sandal') shoe=`<path d="M${n2(-fa-1.5)},5H${n2(fa+1.5)}M${n2(-fb-0.5)},${FT-4}H${n2(fb+0.5)}" stroke="${FW.col}" stroke-width="3.4" stroke-linecap="round" fill="none"/>`;
    }
    addL(z+1,m3,under(0,0,r3+(FW&&FW.kind!=='sandal'?FW.off:SK?0.8:0),FW&&FW.kind!=='sandal'?edge(FW.col):SK?edge(SK.col):C.skinS)+`<path d="${capsule(fa,fb,FT)}" ${S}/>`+(SK?`<path d="${capsule(fa+0.8,fb+0.8,FT)}" ${G(SK)}/>`:'')+shoe,'ankle'+L);
    addL(z+2,m2,under(0,0,r2+(LG&&LG.thigh>=1?lo:0),LG&&LG.thigh>=1?edge(LG.col):C.skinS)+limb(r2*0.96,r3,SH,C.skin,C.skinS,'b')
      +(SK?lowS(r2*0.96,r3,SH,Math.max(SH*0.74,LG&&LG.shin?SH*LG.shin:0),0.8,SK):'')   /* never over a trouser leg */
      +(LG&&LG.shin?(LG.bell?(()=>{const a=n2(r2*0.96+lo+0.5), rk=n2((r2*0.96+r3)/2+lo), rb=n2(r3+lo+LG.bell), yk=n2(SH*0.42), yb=n2(SH*LG.shin);   /* flared leg */
          return `<path d="M${-a},0A${a},${a} 0 0 1 ${a},0L${rk},${yk}L${rb},${yb}L${-rb},${yb}L${-rk},${yk}Z" ${G(LG)}/>`;})()
        :`<path d="${sleeve(r2*0.96+lo,r3+lo,SH,LG.shin)}" ${G(LG)}/>`):'')
      /* heel ball: the rounded ankle end takes the shoe's colour */
      +(FW&&FW.kind!=='sandal'&&FW.kind!=='sock'&&!FW.shaft?lowS(r2*0.96,r3,SH,SH,FW.off,FW):'')
      +(FW&&FW.shaft?lowS(r2*0.96,r3,SH,SH*(1-FW.shaft),FW.off,FW):''),'knee'+L);
    addL(z+3,m1,limb(r1,r2,TH,C.skin,C.skinS,'b')+(LG
      ?(LG.thigh>=1?limb(r1+lo,r2+lo,TH,LG.fill,edge(LG.col),'b'):LG.thigh>0?`<path d="${sleeve(r1+lo,r2+lo,TH,LG.thigh)}" ${G(LG)}/>`:'')
      :swim?'':`<path d="${sleeve(r1,r2,TH,0.6)}" ${U}/><path d="M${n2(-r1+(r1-r2)*0.6-0.5)},${n2(TH*0.6)}H${n2(r1-(r1-r2)*0.6+0.5)}" stroke="${C.trim}" stroke-width="2.2" fill="none"/>`),'hip'+L);
    if(acc['kneepad'+L]) addL(z+3.5,m1,`<rect x="${n2(-r2-3.5)}" y="${n2(TH-15)}" width="${n2(r2*2+7)}" height="30" rx="9" fill="#3a3f45" stroke="#16181b"/><ellipse cx="0" cy="${n2(TH)}" rx="${n2(r2*0.7)}" ry="8.5" fill="#6b7279" stroke="#16181b" stroke-width=".8"/>`,'knee'+L);
    if(LG&&LG.cargo){ const k=Math.abs(cp), w=n2(11*Math.max(k,0.55)), px=n2(side*(r1*0.5+lo)*k-w/2), py=n2(TH*0.46), dk=edge(LG.col);   /* a patch pocket on the outside of each thigh */
      addL(z+3.3,m1,`<rect x="${px}" y="${py}" width="${w}" height="24" rx="1.5" fill="${LG.fill}" stroke="${dk}"/><path d="M${px},${n2(py+7)}h${w}" fill="none" stroke="${dk}"/>`,'hip'+L); }
    if(LG&&LG.crease){ const q=Math.sin(d.pelvisOrientation*Math.PI/180), cr=(ra,rb,len,f,y0)=>`<path d="M${n2(q*(ra+lo-2.5))},${y0}L${n2(q*(ra+(rb-ra)*f+lo-2.5))},${n2(len*f-1)}" fill="none" stroke="${creaseCol(LG)}" stroke-width="1.1" stroke-linecap="round"/>`;
      addL(z+3.2,m1,cr(r1,r2,TH,1,10),'hip'+L); if(LG.shin) addL(z+2.2,m2,cr(r2*0.96,r3,SH,LG.shin,2),'knee'+L); }
    if(LG&&LG.stripeCol&&LG.thigh>0){ const k=Math.abs(cp), sl=(ra,rb,len,f)=>`<path d="M${n2(side*(ra+lo-3.2)*k)},2L${n2(side*(ra+(rb-ra)*f+lo-3.2)*k)},${n2(len*f-1)}" fill="none" stroke="${LG.stripeCol}" stroke-width="3" stroke-linecap="round"/>`;
      addL(z+3.2,m1,sl(r1,r2,TH,Math.min(LG.thigh,1)),'hip'+L); if(LG.shin) addL(z+2.2,m2,sl(r2*0.96,r3,SH,LG.shin),'knee'+L); }
    markL(m1,0,0,r1); markL(m2,0,0,r2); markL(m3,0,0,r3); markL(m3,0,FT,6.8*fs);
  }

  /* loose parts — skirts, coat tails, dress skirts: one panel hung from the hips
     that follows the legs' average direction and widens as they spread */
  const panel=(g,lenF,flare,z,open)=>{
    const tr1=Math.min(15*W,hx0+2+(W>1?4:0)), tr2=11.5*W, o=g.off, tw=n2(hw+o), fc=g.fill||g.col, ec=edge(g.col);
    const diff=((j.hipL-j.hipR+540)%360)-180, mean=j.hipR+diff/2, sp=Math.min(Math.abs(diff)/2,65)*Math.PI/180;
    /* a panel longer than the thigh is made in two pieces, hinged at the knees */
    const long=lenF>1, f1=Math.min(lenF,1), len=n2(TH*f1), fl1=long?flare/lenF:flare;
    const bw=n2(Math.max(Math.abs(hx)+len*Math.tan(sp)+tr1+(tr2-tr1)*f1+o+fl1, tw*0.92+fl1));
    const m=Mx.tr(mP,0,2,mean), top=`M${-tw},0Q${-tw},-10 0,-10Q${tw},-10 ${tw},0`, hem=y=>`Q0,${n2(y+5)} `;
    add(z,m,`<path d="${top}L${bw},${len}${long?'':hem(len)}${long?'L':''}${-bw},${len}Z" fill="${fc}" stroke="none"/>`
      +(long?`<path d="M${tw},0L${bw},${len}M${-bw},${len}L${-tw},0" fill="none" stroke="${ec}"/>`
            :`<path d="M${tw},0L${bw},${len}${hem(len)}${-bw},${len}L${-tw},0" fill="none" stroke="${ec}"/>`)
      +(g.pleats&&!long?`<path d="${[-3,-2,-1,0,1,2,3].map(i=>`M${n2(tw*i/4)},-4L${n2(bw*i/4)},${n2(len+(1-Math.abs(i)/4)*3)}`).join('')}" fill="none" stroke="${ec}" stroke-width=".9"/>`:'')   /* pleats fan out from the waist */
      +`<path d="${top}" fill="none" stroke="${ec}"${SEAM}/>`
      +(open?`<path d="M${n2(st*tw*0.45)},-8V${n2(len+2)}" stroke="${ec}" fill="none"/>`:''),'pelvis');
    mark(m,-bw,len,3); mark(m,bw,len,3);
    if(long){
      /* below the knee: follows the average direction of the shins, so the skirt bends when the character sits */
      const sL=j.hipL+j.kneeL, sR=j.hipR+j.kneeR, d2=((sL-sR+540)%360)-180, mean2=sR+d2/2, sp2=Math.min(Math.abs(d2)/2,65)*Math.PI/180;
      const len2=n2(TH*(lenF-1)), m2=Mx.tr(m,0,len,mean2-mean), bw2=n2(bw+len2*Math.tan(sp2)*0.6+(flare-fl1));
      add(z-0.2,m2,`<circle cx="0" cy="0" r="${bw}" fill="${fc}" stroke="${ec}"/>`,'pelvis');   /* round piece at the knees fills the outside of the bend */
      add(z-0.1,m2,`<path d="M${-bw},0L${bw},0L${bw2},${len2}${hem(len2)}${-bw2},${len2}Z" fill="${fc}" stroke="none"/><path d="M${bw},0L${bw2},${len2}${hem(len2)}${-bw2},${len2}L${-bw},0" fill="none" stroke="${ec}"/>`,'pelvis');
      mark(m2,-bw2,len2,3); mark(m2,bw2,len2,3);
    }
  };

  if(!noLegs&&LG&&LG.skirt) panel(LG,LG.skirt,LG.flare||0,31);
  if(!noLegs&&UG&&UG.tails) panel(UG,UG.tails,UG.flare||0,32,UG.neck==='lapel'||UG.neck==='suit'||UG.neck==='suitopen');

  if(PROPS[d.prop]){
    let g0=-1e9; for(const [,py,r] of pts) g0=Math.max(g0,py+r);
    const hip=Mx.pt(mP,0,0), po=d.pelvisOrientation;
    const list=propSVG(d.prop,d.propColor||PROPS[d.prop].col,{x:hip[0],y:hip[1],g:g0,side:Math.abs(po)>=45,dir:po>0?1:po<0?-1:(d.head==='right'?1:-1),hw,flip:d.flipped});
    const over=BK&&Math.abs(po)<45&&['chair','beachchair','stool'].includes(d.prop);   /* back view: the seat and its backrest are between the viewer and the sitter */
    for(const p of list){ parts.push({z:over?95:p.z,m:[1,0,0,1,0,0],svg:p.svg});
      if(p.bottom!==undefined) pts.push([hip[0],p.bottom-1,1]);                       /* bicycle and car wheels become the floor */
      if(p.span){ pts.push([hip[0]-p.span,g0-10,1]); pts.push([hip[0]+p.span,g0-10,1]); } }   /* keep wide props inside a cropped drawing */
  }
  if(canes.length){
    /* a cane reaches from the hand to the floor, up to half the character's height.
       If the hand is higher than that, the cane leaves the floor and simply follows the hand. */
    let gy=-1e9; for(const [,y,r] of pts) gy=Math.max(gy,y+r);
    const maxLen=(TH+SH+FT*0.8+WA+CH+2+86*HS)/2;
    for(const cn of canes){ const need=gy-cn.gy;
      if(need<=maxLen&&need>=maxLen*0.35) cn.part.svg=cn.it.draw(cn.side,cn.c,need);   /* also let go of the floor when the hand is too low for a sensible cane */
      else { cn.part.m=cn.it.across?Mx.tr(cn.mh,0,0,cn.mh[1]>=0?-90:90):cn.mh;   /* across: the pole crosses the fist, base toward the floor */
             cn.part.svg=cn.it.draw(cn.side,cn.c,maxLen); } }
  }
  parts.sort((a,b)=>a.z-b.z);
  let inner=parts.map(p=>`<g transform="matrix(${p.m.map(n2).join(' ')})"${p.joint?` data-joint="${p.joint}"`:''}>${p.svg}</g>`).join('');
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const [x,y,r] of pts){x0=Math.min(x0,x-r);y0=Math.min(y0,y-r);x1=Math.max(x1,x+r);y1=Math.max(y1,y+r);}
  if(BK){ for(const k in piv) piv[k]={...piv[k],p:[-piv[k].p[0],piv[k].p[1]],mirror:true}; [x0,x1]=[-x1,-x0]; }   /* back view: mirror the finished front build */
  return {inner:BK?`<g transform="scale(-1 1)">${inner}</g>`:inner,piv,box:[x0,y0,x1,y1],defs:defs.length?`<defs>${defs.join('')}</defs>`:''};
}

const STAGE={w:600,h:590,cx:300,ground:550};

function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}

/* ── pictures printed in newspapers and magazines ────────────────────────────────────────────────
   Each is a real render of a character: two formal close-ups and two musicians (poses from the poser).
   Which one a reader holds depends on their name, so the same person always holds the same issue. */
const PRESS=[
  {close:true,bg:'#d9e4ee',data:{bodyType:'male',skin:3,hairStyle:'sidepart',hairColor:'3-0',upperGarment:'jacket',upperColor:'#000066',lowerGarment:'trousers',footwear:'shoes',accessories:['tie'],tieColor:'#CC0000',mouth:'smile'}},
  {close:true,bg:'#f2dde6',data:{bodyType:'female',skin:4,hairStyle:'bun',hairColor:'1-0',upperGarment:'gown',upperColor:'#660066',accessories:['necklace','drops','lipstick','mascara'],footwear:'heels',mouth:'smile'}},
  {close:false,bg:'#e9e0d0',data:{"schema":"house-character/1","bodyType":"female","skin":3,"eyeColor":12,"hairColor":"4-0","hairStyle":"long","facialHair":"none","eyebrows":"raised","eyes":"open","mouth":"rest","height":3,"weight":3,"upperGarment":"gown","lowerGarment":null,"footwear":"heels","headwear":null,"eyewear":null,"accessories":["necklace","choker","drops"],"prop":null,"propColor":null,"upperColor":null,"lowerColor":null,"footwearColor":null,"headwearColor":null,"eyewearColor":null,"sockColor":null,"tieColor":null,"gloveColor":null,"packColor":null,"heldLeftGrip":-45,"heldRightGrip":45,"thumbFlipL":false,"thumbFlipR":true,"heldLeftColor":null,"heldRightColor":null,"upperPattern":"plain","upperColor2":null,"lowerPattern":"plain","lowerColor2":null,"head":"front","torsoOrientation":-20,"pelvisOrientation":0,"held":{"left":"violinbow","right":"violin"},"joints":{"root":0,"pelvis":3,"torso":2,"neck":-7,"shoulderL":14,"elbowL":96,"wristL":22,"shoulderR":49,"elbowR":105,"wristR":65,"hipL":-3,"kneeL":-1,"ankleL":-76,"hipR":-1,"kneeR":-4,"ankleR":75}}},
  {close:false,bg:'#2b2b2b',data:{"schema":"house-character/1","bodyType":"male","skin":3,"eyeColor":12,"hairColor":"4-0","hairStyle":"pompadour","facialHair":"none","eyebrows":"angry","eyes":"open","mouth":"grin","height":3,"weight":3,"upperGarment":"tshirt","lowerGarment":"cargopants","footwear":"sneakers","headwear":"headband","eyewear":null,"accessories":[],"prop":null,"propColor":"#FF0000","upperColor":"#000000","lowerColor":"#FFCC66","footwearColor":null,"headwearColor":"#CC0000","eyewearColor":"#666666","sockColor":null,"tieColor":"#66CCCC","gloveColor":null,"packColor":null,"heldLeftGrip":90,"heldRightGrip":-45,"thumbFlipL":true,"thumbFlipR":false,"heldLeftColor":null,"heldRightColor":null,"upperPattern":"plain","upperColor2":null,"lowerPattern":"plain","lowerColor2":null,"head":"front","torsoOrientation":-30,"pelvisOrientation":-5,"held":{"left":"electricguitar","right":null},"joints":{"root":0,"pelvis":4,"torso":-17,"neck":23,"shoulderL":-3,"elbowL":-93,"wristL":-95,"shoulderR":31,"elbowR":-114,"wristR":17,"hipL":-15,"kneeL":22,"ankleL":-83,"hipR":9,"kneeR":-21,"ankleR":78}}}];
const PRESS_CACHE={};
function pressPhoto(d,salt,x,y,w,h,mono){
  let hsh=salt>>>0; for(const ch of String(d&&d.name||'')) hsh=(hsh*31+ch.charCodeAt(0))>>>0;
  const i=hsh%PRESS.length, P=PRESS[i];
  if(!PRESS_CACHE[i]){ const b=build(normalize(P.data)), [x0,y0,x1,y1]=b.box, nk=b.piv&&b.piv.neck&&b.piv.neck.p, cx=nk?nk[0]:(x0+x1)/2;
    PRESS_CACHE[i]={vb:P.close?[cx-60,y0-4,120,126]:[x0-12,y0-12,x1-x0+24,y1-y0+24],body:b.defs+`<g stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">${b.inner}</g>`}; }
  const C=PRESS_CACHE[i], fid='hcmono'+(++UID);
  return (mono?`<filter id="${fid}"><feColorMatrix type="saturate" values="0"/></filter>`:'')
    +`<g${mono?` filter="url(#${fid})"`:''}><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${P.bg}"/><svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${C.vb.map(n2).join(' ')}" preserveAspectRatio="${P.close?'xMidYMin slice':'xMidYMid meet'}">${C.body}</svg></g>`;
}

function render(data,opts){
  opts=opts||{}; const d=normalize(data), b=build(d);
  const wrap=`stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"`;
  const title=`<title>${esc(d.name)}</title>`;
  if(opts.fit){
    const pad=8,[x0,y0,x1,y1]=b.box;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n2(x0-pad)} ${n2(y0-pad)} ${n2(x1-x0+pad*2)} ${n2(y1-y0+pad*2)}" role="img">${title}${b.defs}<g ${wrap}>${b.inner}</g></svg>`;
  }
  const ty=STAGE.ground-b.box[3];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${STAGE.w} ${STAGE.h}" role="img">${title}${b.defs}`
    +(opts.ground?`<path d="M40,${STAGE.ground}H${STAGE.w-40}" stroke="currentColor" stroke-opacity=".45" stroke-width="2" stroke-linecap="round" fill="none"/>`:'')
    +`<g transform="translate(${STAGE.cx} ${n2(ty)})" ${wrap}>${b.inner}</g></svg>`;
}

function pivots(data){
  const d=normalize(data), b=build(d), ty=STAGE.ground-b.box[3], out={};
  for(const k in b.piv) out[k]={x:b.piv[k].p[0]+STAGE.cx,y:b.piv[k].p[1]+ty,parent:b.piv[k].parent,up:!!b.piv[k].up,mirror:!!b.piv[k].mirror};
  return out;
}

/* ── easings ──────────────────────────────────────────────────────────────
/* The easings of easings.net (github.com/ai/easings.net), each written once in its "in" form
   (slow at the start). The "out" form is the same curve turned round: 1 − f(1 − s). */
const C1 = 1.70158, C3 = C1 + 1, C4 = 2 * Math.PI / 3;
function bounceOut(x){
  const n = 7.5625, d = 2.75;
  if(x < 1/d) return n*x*x;
  if(x < 2/d) return n*(x -= 1.5/d)*x + 0.75;
  if(x < 2.5/d) return n*(x -= 2.25/d)*x + 0.9375;
  return n*(x -= 2.625/d)*x + 0.984375;
}
const EASES = [
  ['linear',      'Linear',      x => x],
  ['sine',        'Sinusoidal',  x => 1 - Math.cos(x * Math.PI / 2)],
  ['quad',        'Quadratic',   x => x*x],
  ['cubic',       'Cubic',       x => x*x*x],
  ['quart',       'Quartic',     x => x*x*x*x],
  ['quint',       'Quintic',     x => x*x*x*x*x],
  ['expo',        'Exponential', x => x === 0 ? 0 : Math.pow(2, 10*x - 10)],
  ['circ',        'Circular',    x => 1 - Math.sqrt(1 - x*x)],
  ['back',        'Back',        x => C3*x*x*x - C1*x*x],
  ['elastic',     'Elastic',     x => x === 0 ? 0 : x === 1 ? 1 : -Math.pow(2, 10*x - 10) * Math.sin((x*10 - 10.75) * C4)],
  ['bounce',      'Bounce',      x => 1 - bounceOut(1 - x)]];
const EASE_IN = Object.fromEntries(EASES.map(e => [e[0], e[2]]));
const easeId = v => EASE_IN[v] ? v : 'linear';
/* one stretch A → B: A's "ease out" shapes the departure, B's "ease in" the arrival.
     only the departure eased → the easing's In curve (slow start)
     only the arrival eased   → its Out curve (slow end)
     both                     → In for the first half, Out for the second (easings.net's InOut when they match) */
function ease(s, out, inn){   /* s from 0 to 1 → eased 0 to 1 */
  const a = EASE_IN[easeId(out)], b = EASE_IN[easeId(inn)];
  const A = out && out !== 'linear', B = inn && inn !== 'linear';
  if(!A && !B) return s;
  if(A && !B) return a(s);
  if(!A) return 1 - b(1 - s);
  return s < 0.5 ? a(2*s) / 2 : 1 - b(2 - 2*s) / 2;
}

/* ── joint interpolation ── */
const wrap180=v=>((v+180)%360+360)%360-180;
/* Which way a joint turns from a to b. Angles are kept between −180° and 180°, with 0 the resting
   position (arm hanging, limb straight), and the short way round is not always the natural one: taking it
   for each joint separately can send a shoulder over the head while the elbow folds back through the
   upper arm, and the whole arm spins round. So:
     elbows, knees, wrists and ankles never pass ±180° (that would fold the limb back on itself): they
       always turn through their resting position;
     shoulders and hips go the short way across ±180° (the arm straight up, the leg straight out) only for a
       small move, up to 90°; a bigger one goes round through the resting position, as a person would;
     the body tilt (root) takes the short way, so a fall or a spin stays what it was;
     the rest (torso, pelvis, neck) never get near ±180°, so either way is the same. */
function jointDelta(j, a, b){   /* → how many degrees joint j turns going from angle a to angle b */
  a = wrap180(a); b = wrap180(b);   /* a may come from the middle of a move */
  const raw = b - a, short = wrap180(raw);
  if(j === 'root') return short;
  if(/^(elbow|knee|wrist|ankle)/.test(j) || Math.abs(raw) <= 180) return raw;
  return Math.abs(short) <= 90 ? short : raw;   /* shoulders and hips */
}

/* ── data ──────────────────────────────────────────────────────────────── */
const COLOUR_KEYS=['mascaraColor','blushColor','lipstickColor','propColor','packColor','heldLeftColor','heldRightColor','eyewearColor','gloveColor','upperColor2','lowerColor2','upperColor','lowerColor','footwearColor','headwearColor','sockColor','tieColor','scarfColor'];
function wrapDeg(v){v=Math.round(Number(v)||0);v=((v+180)%360+360)%360-180;return v===-180?180:v;}
function defaults(){
  const joints={}; JOINTS.forEach(([k])=>joints[k]=STAND[k]||0);
  return {schema:SCHEMA,name:'Sam',bodyType:'male',skin:3,eyeColor:12,hairColor:'4-0',hairStyle:'short',facialHair:'none',eyebrows:'neutral',eyes:'open',mouth:'smile',
    height:3,weight:3,upperGarment:null,lowerGarment:null,footwear:null,headwear:null,eyewear:null,accessories:[],prop:null,propColor:null,
    upperColor:null,lowerColor:null,footwearColor:null,headwearColor:null,eyewearColor:null,sockColor:null,tieColor:null,scarfColor:null,gloveColor:null,packColor:null,mascaraColor:null,blushColor:null,lipstickColor:null,heldLeftGrip:null,heldRightGrip:null,thumbFlipL:false,thumbFlipR:false,flipped:false,back:false,heldLeftColor:null,heldRightColor:null,
    upperPattern:'plain',upperColor2:null,lowerPattern:'plain',lowerColor2:null,
    faceShape:'oval',eyeType:'almond',noseType:'greek',earType:'oval',
    head:'front',torsoOrientation:0,pelvisOrientation:0,headNod:0,held:{left:null,right:null},joints};
}
function normalize(src){
  const d=defaults(); if(!src||typeof src!=='object') return d;
  const int=(v,lo,hi,def)=>{v=Math.round(Number(v));return v>=lo&&v<=hi?v:def;};
  const pick=(v,list,def)=>list.includes(v)?v:def;
  if(typeof src.name==='string') d.name=src.name.slice(0,40);
  d.bodyType=pick(src.bodyType,['male','female'],'male');
  d.skin=int(src.skin,1,6,d.skin); d.eyeColor=int(src.eyeColor,1,16,d.eyeColor);
  d.hairColor=pick(String(src.hairColor),HAIR.map(h=>h.id),d.hairColor);
  d.hairStyle=pick(src.hairStyle,HAIR_STYLES.map(h=>h[0]),d.hairStyle);
  d.facialHair=pick(src.facialHair,FACIAL.map(h=>h[0]),d.facialHair);
  d.eyebrows=pick(src.eyebrows,BROWS.map(h=>h[0]),'neutral'); d.eyes=pick(src.eyes,EYE_SHAPES.map(h=>h[0]),'open'); d.mouth=pick(src.mouth,MOUTHS.map(h=>h[0]),'smile');
  d.faceShape=pick(src.faceShape,FACE_SHAPES.map(h=>h[0]),'oval'); d.eyeType=pick(src.eyeType,EYE_TYPES.map(h=>h[0]),'almond');
  d.noseType=pick(src.noseType,NOSE_TYPES.map(h=>h[0]),'greek'); d.earType=pick(src.earType,EAR_TYPES.map(h=>h[0]),'oval');
  d.height=int(src.height,0,5,3); d.weight=int(src.weight,1,5,3);
  if(d.height===0) d.facialHair='none';   /* a child: no adult body features (no beard; the bust and adult shaping are left out when drawn) */
  d.upperGarment=UPPER[src.upperGarment]?src.upperGarment:null;
  d.lowerGarment=LOWER[src.lowerGarment]?src.lowerGarment:null;
  d.footwear=FOOT[src.footwear]?src.footwear:null;
  d.prop=src.prop==='bicycle'?'bmx':PROPS[src.prop]?src.prop:null;   /* 'bicycle' was the BMX */
  d.headwear=HEADWEAR[src.headwear]?src.headwear:null; d.eyewear=EYEWEAR[src.eyewear]?src.eyewear:null;
  if(src.headwear==='skimaskglasses'){ d.headwear='skimask'; if(!d.eyewear) d.eyewear='cycling'; }   /* the old combined ski mask with glasses */
  { /* older files: one-sided or unsplit accessory names */
    const OLD={watch:['watchL'],bracelet:['braceletR'],ring:['ringL'],gloves:['glovesL','glovesR'],earrings:['studs'],shoulderpadL:['elbowpadL'],shoulderpadR:['elbowpadR']};
    const got=Array.isArray(src.accessories)?[].concat(...src.accessories.map(a=>OLD[a]||[a])):[];
    d.accessories=Object.keys(ACCESSORIES).filter(a=>got.includes(a)); }
  for(const k of COLOUR_KEYS) d[k]=hexOK(src[k]);
  d.thumbFlipL=src.thumbFlipL===true; d.thumbFlipR=src.thumbFlipR===true; d.flipped=src.flipped===true; d.back=src.back===true;
  for(const k of ['heldLeftGrip','heldRightGrip']){ const v=src[k]; d[k]=v===null||v===undefined||v===''||isNaN(Number(v))?null:Math.max(-180,Math.min(180,Math.round(Number(v)/45)*45)); }
  if(Array.isArray(src.accessories)&&src.accessories.includes('socks')&&!d.footwear){ d.footwear='socks'; d.footwearColor=hexOK(src.sockColor); }   /* older files: socks were an accessory */
  for(const k of ['upperPattern','lowerPattern']) d[k]=pick(src[k],PATTERNS.map(p=>p[0]),'plain');
  d.head=pick(src.head,HEADS,'front');
  d.torsoOrientation=Math.max(-90,Math.min(90,Math.round(Number(src.torsoOrientation)||0)));
  d.headNod=Math.max(-30,Math.min(30,Math.round((Number(src.headNod)||0)*10)/10));
  d.pelvisOrientation=src.pelvisOrientation===undefined?d.torsoOrientation:Math.max(-90,Math.min(90,Math.round(Number(src.pelvisOrientation)||0)));
  /* constraints: pelvis within 90° of the torso; the head never faces against the torso */
  d.pelvisOrientation=Math.max(d.torsoOrientation-90,Math.min(d.torsoOrientation+90,d.pelvisOrientation));
  if((d.torsoOrientation>0&&d.head==='left')||(d.torsoOrientation<0&&d.head==='right')) d.head='front';
  const h=src.held||{};
  const itemId=v=>v==='drumsticks'?'drumstick':v==='ball'?'basketball':v;   /* older files */
  d.held={left:ITEMS[itemId(h.left)]?itemId(h.left):null,right:ITEMS[itemId(h.right)]?itemId(h.right):null};
  const sj=src.joints||{}; JOINTS.forEach(([k])=>{ if(k in sj) d.joints[k]=wrapDeg(sj[k]); });
  return d;
}
function applyPose(data,id){
  const p=POSES.find(x=>x.id===id)||EMOTION_POSES.find(x=>x.id===id); if(!p) return data;
  JOINTS.forEach(([k])=>data.joints[k]=p.joints[k]||0);
  data.head=p.head; data.torsoOrientation=data.pelvisOrientation=p.turn||0; data.headNod=p.nod||0; if(p.held) data.held={...data.held,...p.held};
  if(p.face) Object.assign(data,p.face);
  if(p.extra) for(const k in p.extra) if(k!=='joints'&&k!=='x3') data[k]=p.extra[k];   /* e.g. thumbs on the other side of the hand (joints and x3: the 3D editors' own, see pose3dFull) */
  /* the 3D version (POSE_3D): on top of the 2D pose, for the 3D renderers; a preset without one clears them */
  const t=pose3dOf(p); delete data.joints3d; delete data.pose3d;
  if(t&&Object.keys(t.joints3d).length) data.joints3d=t.joints3d;
  if(t&&Object.keys(t.pose3d).length) data.pose3d=t.pose3d;
  return data;
}
function mirror(data){
  const j=data.joints, o={};
  JOINTS.forEach(([k])=>{const m=k.endsWith('L')?k.slice(0,-1)+'R':k.endsWith('R')?k.slice(0,-1)+'L':k;o[k]=wrapDeg(-j[m]);});
  data.joints=o; data.torsoOrientation=-data.torsoOrientation||0; data.pelvisOrientation=-data.pelvisOrientation||0; data.head=data.head==='left'?'right':data.head==='right'?'left':'front';
  data.held={left:data.held.right,right:data.held.left};
  [data.heldLeftGrip,data.heldRightGrip]=[data.heldRightGrip,data.heldLeftGrip]; [data.thumbFlipL,data.thumbFlipR]=[data.thumbFlipR,data.thumbFlipL]; [data.heldLeftColor,data.heldRightColor]=[data.heldRightColor,data.heldLeftColor];
  /* everything else with a side swaps too: watches, bracelets, rings, gloves, pads; and the pose remembers it is a mirror image */
  data.accessories=(data.accessories||[]).map(a=>/[a-z]L$/.test(a)&&ACCESSORIES[a.slice(0,-1)+'R']?a.slice(0,-1)+'R':/[a-z]R$/.test(a)&&ACCESSORIES[a.slice(0,-1)+'L']?a.slice(0,-1)+'L':a);
  data.flipped=!data.flipped;
  if(data.joints3d){ const o={}; for(const k in data.joints3d){ const m=k.endsWith('L')?k.slice(0,-1)+'R':k.endsWith('R')?k.slice(0,-1)+'L':k; o[m]=wrapDeg(-data.joints3d[k]); } data.joints3d=o; }
  if(data.pose3d) data.pose3d=mirror3d(data.pose3d);
  return data;
}
/* the 3D extras of a mirrored pose (as house-character-view3d.js's mirrorX3): left and right swap; rolls and turns
   about an up axis change direction */
function mirror3d(x){
  const o={}, sw=k=>/L(Swing|Roll|Flex|Turn|Rot)$/.test(k)?k.replace(/L(Swing|Roll|Flex|Turn|Rot)$/,'R$1'):/R(Swing|Roll|Flex|Turn|Rot)$/.test(k)?k.replace(/R(Swing|Roll|Flex|Turn|Rot)$/,'L$1'):k;
  for(const k in x||{}){ if(!x[k]) continue; const m=sw(k);
    if(m!==k) o[m]=/Roll$/.test(k)?-x[k]:x[k]; else o[k]=['turn','torsoTwist','pelvisTwist','headYaw','headTilt'].includes(k)?-x[k]:x[k]; }
  return o;
}
function describe(data){
  const d=normalize(data), n=d.name||'This person', groups=[];
  const put=(verb,phrase)=>{const g=groups[groups.length-1]; if(g&&g[0]===verb) g[1].push(phrase); else groups.push([verb,[phrase]]);};
  const L=(ITEMS[d.held.left]||{}).hand?null:ITEMS[d.held.left], R=(ITEMS[d.held.right]||{}).hand?null:ITEMS[d.held.right];   /* a hand shape is not something held */
  const wear=(g,c,pat,c2)=>{
    let nm=colourName(c||g.col);
    if(pat&&pat!=='plain'&&pat!=='sidestripe'){ const n2nd=colourName(c2||colour2Default(c||g.col)); nm=(pat==='floral'||n2nd===nm?nm:`${nm} and ${n2nd}`)+' '+PAT_WORD[pat]; }
    return g.pl?`${nm} ${g.noun}`:`${/^[aeiou]/.test(nm)?'an':'a'} ${nm} ${g.noun}`;};
  if(UPPER[d.upperGarment]) put('wearing',wear(UPPER[d.upperGarment],d.upperColor,d.upperPattern,d.upperColor2));
  if(LOWER[d.lowerGarment]) put('wearing',wear(LOWER[d.lowerGarment],d.lowerColor,d.lowerPattern,d.lowerColor2));
  if(d.footwear==='socks') put('wearing',`${colourName(d.footwearColor||FOOT.socks.col)} socks`);
  if(HEADWEAR[d.headwear]) put('wearing',wear(HEADWEAR[d.headwear],d.headwearColor));
  if(EYEWEAR[d.eyewear]) put('wearing',EYEWEAR[d.eyewear].phrase);
  { const has=a=>d.accessories.includes(a), pair=(id,one,two)=>{const n=has(id+'L')+has(id+'R'); if(n) put('wearing',n===2?two:one);};
    pair('watch','a watch','two watches'); pair('bracelet','a bracelet','two bracelets');
    if(has('lipstick')) put('wearing','lipstick'); if(has('mascara')) put('wearing','mascara'); if(has('blush')) put('wearing','blush');
    if(has('necklace')) put('wearing','a necklace'); if(has('choker')) put('wearing','a choker');
    if(has('backpack')) put('wearing','a backpack'); if(has('fannypack')) put('wearing','a fanny pack');
    if(has('studs')) put('wearing','stud earrings'); if(has('drops')) put('wearing','drop earrings');
    pair('ring','a ring','two rings');
    pair('elbowpad','an elbow pad','elbow pads'); pair('kneepad','a knee pad','knee pads');
    if(has('tie')) put('wearing',`a ${colourName(d.tieColor||TIE_COL)} tie`);
    if(has('scarf')){ const sc=[...new Set(scarfColours(d.scarfColor||SCARF_COL).map(colourName))]; put('wearing',`a ${sc.length>1?sc.slice(0,-1).join(', ')+' and '+sc[sc.length-1]:sc[0]} scarf`); }
    const g=colourName(d.gloveColor||GLOVE_COL); pair('gloves',`${/^[aeiou]/.test(g)?'an':'a'} ${g} glove`,`${g} gloves`); }
  /* a hand item is named with its colour only when one was picked */
  const hold=(it,c)=>{ if(!c||!it.noun) return it.phrase; const nm=colourName(c); return `${/^[aeiou]/.test(nm)?'an':'a'} ${nm} ${it.noun}`; };
  if(L&&R&&d.held.left===d.held.right) put(L.verb,L.pairPhrase||`two ${L.plural||L.noun+'s'}`);
  else { if(R) put(R.verb,hold(R,d.heldRightColor)); if(L) put(L.verb,hold(L,d.heldLeftColor)); }
  if(!groups.length) return '';
  const list=a=>a.length>1?a.slice(0,-1).join(', ')+' and '+a[a.length-1]:a[0];
  const g=groups.map(([v,p])=>v+' '+list(p));
  return `${n} is ${g.length>1?g.slice(0,-1).join(', ')+(groups[0][1].length>1?', and ':' and ')+g[g.length-1]:g[0]}.`;
}

/* ── speech: text → a lip-sync mouth track ───────────────────────────────────
     HouseCharacter.speech(text, opts) → {keys:[{frame, mouth}], frames, seconds, words:[{word, start, end}]}
       opts.fps        frames per second (24)
       opts.wpm        speaking speed, estimated words per minute (150)
       opts.restMouth  mouth used in pauses and at the end ('rest'; pass e.g. 'smile' to rest on an expression)
       opts.lang       'en' (default) or 'es'; HouseCharacter.speech.LANGS lists them as [id, name]
     Frames count from 0: the caller adds its own start frame. The first key is on frame 0 and the
     last one, on `frames`, closes the mouth again. words gives each word's frames (start, end) and where it is in
     the text (from, to: character indices), for captions and for revealing the text as it is said.
     HouseCharacter.speech.visemes(word, lang) → the mouth ids for one word, for checking the rules.

   Spanish is spelt almost as it sounds, so it needs only letter rules: silent h, u after q and in
   gue / gui, ch, ll, rr and ñ; b and v are both lip closures (M · B · P); u before a vowel is W · Q
   (bueno, agua); i is drawn with the spread E mouth; y alone or after a vowel is a vowel too.

   No pronunciation dictionary: each word is read from its spelling with letter rules and a short list
   of common irregular words. The ten talking mouths hide most mistakes (cat, cake and car all open to
   A · I; most consonants are the C · D · G… catch-all), so the rules mainly have to get lip closures,
   lip-bites and silent letters right.

   Believability, applied after timing:
     · M · B · P and F · V are never dropped; when they are too short they borrow frames from a neighbour.
     · Shapes too short to read are dropped, the catch-all first, then L, then vowels.
     · Every shape holds at least ~60 ms (2 frames at 24 fps), so the mouth never flickers.
     · Each change comes ~40 ms (one frame) before its sound, which reads as tighter sync.
     · Pauses under 250 ms hold the last shape; longer ones go back to the rest mouth.
     · The last vowel before a comma or full stop is drawn out a little, as people do.            ── */
const speech=(()=>{
  /* internal codes → the engine's mouth ids */
  const MOUTH={R:'rest',M:'mbp',A:'ai',E:'e',O:'o',U:'u',C:'cdg',F:'fv',L:'l',W:'wq'};
  /* relative length of each shape; a typical word comes to about REF units */
  const WEIGHT={A:1.6,E:1.5,O:1.7,U:1.5,C:0.9,M:1.1,F:1.1,L:1.0,W:1.0}, REF=4.4;
  const VOW='AEOU';
  /* common words whose spelling misleads the rules */
  const EXC={the:'CA',a:'A',an:'AC',and:'AC',of:'AF',to:'CU',too:'CU',two:'CU',do:'CU',does:'CAC',done:'CAC',
    who:'U',whom:'UM',whose:'UC',you:'CU',your:'COC',yours:'COC',"you're":'COC',are:'AC',were:'WC',was:'WAC',
    what:'WAC',want:'WOC',one:'WAC',once:'WAC',said:'CEC',says:'CEC',have:'AF',has:'AC',had:'AC',give:'CEF',
    live:'LEF',love:'LAF',come:'CAM',some:'CAM',gone:'COC',none:'CAC',been:'MEC',eye:'A',eyes:'AC',i:'A',
    "i'm":'AM',"i'll":'AL',"i'd":'AC',"i've":'AF',could:'CUC',would:'WUC',should:'CUC',through:'CU',
    though:'CO',thought:'COC',enough:'ECAF',laugh:'LAF',tough:'CAF',rough:'CAF',cough:'COF',because:'MECAC',
    people:'MEML',friend:'FCEC',friends:'FCEC',again:'ACEC',any:'ECE',many:'MECE',eight:'AEC',there:'CEC',
    their:'CEC',"they're":'CEC',they:'CAE',where:'WEC',here:'EC',very:'FECE',every:'EFCE',only:'OCLE',
    other:'ACC',mother:'MACC',brother:'MCACC',another:'ACACC',son:'CAC',money:'MACE',honest:'OCEC',hour:'AWC',
    our:'AWC',four:'FOC',pour:'MOC',course:'COC',island:'ALAC',know:'CO',knew:'CU',women:'WEMEC',woman:'WUMAC',
    busy:'MECE',build:'MELC',buy:'MA',guy:'CA',comb:'COM',listen:'LECEC',often:'OFEC',castle:'CACL',
    answer:'ACC',sure:'CUC',sugar:'CUCAC',ocean:'OCAC',wednesday:'WECCAE',colour:'CALAC',color:'CALAC',
    mr:'MECCAC',mrs:'MECEC',ms:'MEC',dr:'COCCAC',ok:'OCAE',okay:'OCAE',hello:'ELO',yes:'CEC',no:'CO',
    go:'CO',so:'CO',oh:'O',please:'MLEC',water:'WOCC',world:'WCLC',work:'WCC',word:'WCC',walk:'WOC',
    talk:'COC',half:'AF',calf:'CAF',break:'MCAEC',great:'CCAEC',head:'EC',bread:'MCEC',dead:'CEC',
    door:'COC',floor:'FLOC',blood:'MLAC',flood:'FLAC',key:'CE',iron:'AC',business:'MECEC',minute:'MECEC',
    machine:'MCEC',police:'MLEC',pizza:'MECA',idea:'ACEA',over:'OFC',nothing:'CACEC',something:'CAMCEC',
    month:'MAC',front:'FCAC',won:'WAC',above:'AMAF',move:'MUF',prove:'MCUF',lose:'LUC',shoe:'CU',
    pie:'MA',die:'CA',lie:'LA',tie:'CA',my:'MA',by:'MA',why:'WA',fly:'FLA',cry:'CCA',try:'CCA',dry:'CCA',
    sky:'CCA',shy:'CA',eyebrow:'AMCOW',bye:'MA',goodbye:'CUCMA',orange:'OCEC',vegetable:'FECCAML',
    science:'CAEC',quiet:'CWAEC',juice:'CUC',fruit:'FCUC',school:'CCUL',chef:'CEF',chocolate:'COCLEC',
    favourite:'FAEFCEC',favorite:'FAEFCEC',interesting:'ECCECEC',family:'FAMELE',different:'CEFCEC',
    beautiful:'MUCEFUL',breakfast:'MCEFCEC',restaurant:'CECCOC',clothes:'CLOC',"where's":'WEC',"there's":'CEC',
   "what's":'WAC',"it's":'EC',"that's":'CAC',"let's":'LEC',"don't":'COC',"won't":'WOC',"can't":'CAC',
    "isn't":'ECEC',"doesn't":'CACEC',"didn't":'CECEC',"wasn't":'WACEC',"aren't":'ACC'};
  const ONES=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve',
    'thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
  const TENS=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
  function numWords(n){
    if(n<20) return ONES[n];
    if(n<100) return TENS[Math.floor(n/10)]+(n%10?' '+ONES[n%10]:'');
    if(n<1000) return ONES[Math.floor(n/100)]+' hundred'+(n%100?' and '+numWords(n%100):'');
    if(n<1e6) return numWords(Math.floor(n/1000))+' thousand'+(n%1000?(n%1000<100?' and ':' ')+numWords(n%1000):'');   /* 2010 → two thousand and ten */
    return String(n).split('').map(d=>ONES[+d]).join(' ');
  }
  /* years are read in pairs: 1972 → nineteen seventy-two, 1905 → nineteen oh five, 1900 → nineteen hundred,
     2000 → two thousand, 2007 → two thousand and seven, 2024 → twenty twenty-four; 476 → four hundred and seventy-six */
  function yearWords(n){
    if(n<1000||n>9999) return numWords(n);
    const hi=Math.floor(n/100), lo=n%100;
    if(n%1000<10&&(hi%10===0)) return n%1000===0?numWords(n):numWords(n-n%1000)+' and '+ONES[n%1000];   /* 1000, 2000, 2007 */
    return numWords(hi)+' '+(lo===0?'hundred':lo<10?'oh '+ONES[lo]:numWords(lo));
  }
  /* a decade: 1990s → nineteen nineties, 80s → eighties, 1900s → nineteen hundreds */
  function decadeWords(n){
    const w=(n>=1000?yearWords(n):numWords(n)).split(' '), last=w.pop();
    return [...w, last.endsWith('y')?last.slice(0,-1)+'ies':last+'s'].join(' ');
  }
  const MONTH='january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec';
  /* Is the number at src[from..to) a year? The words around it decide:
       before: in, since, until, by, from, before, after, during, born (in), the year, back in, early/mid/late,
               a month (“May 2001”, “12 May 2001”, “May 12, 2001”), a season or month followed by of (“summer of 1969”)
       after:  AD, BC, CE, BCE, or a range to another year (“1990–1995”, “from 1914 to 1918”)
       not:    money ($1999), or a count of something (“in 2000 years”, “1500 people”)
     Only four-digit numbers from 1000 to 2199 count, unless an era (AD, BC…) is named. */
  const UNIT=/^\s*(people|persons|dollars|euros|pounds|pesos|yen|cents|meters|metres|km|kilometers|kilometres|miles|feet|students|children|times|words|calories|years|days|hours|minutes|seconds|kilos|kg|grams|liters|litres|items|copies|points|steps|%|percent)\b/i;
  function isYear(src,from,to,n){
    const before=src.slice(Math.max(0,from-40),from).toLowerCase(), after=src.slice(to,to+40);
    if(/[$€£¥]\s*$/.test(before)) return false;
    if(/^\s*(ad|bc|bce|ce|a\.d\.|b\.c\.)\b/i.test(after)) return true;
    if(n<1000||n>2199) return false;
    if(UNIT.test(after)) return false;
    if(new RegExp('\\b('+MONTH+')\\.?\\s+(\\d{1,2}(st|nd|rd|th)?,?\\s+)?$').test(before)) return true;      /* May 2001 · May 12, 2001 */
    if(new RegExp('\\b\\d{1,2}(st|nd|rd|th)?\\s+(of\\s+)?('+MONTH+')\\.?,?\\s+$').test(before)) return true;  /* 12 May 2001 · 12th of May, 2001 */
    if(new RegExp('\\b('+MONTH+'|spring|summer|autumn|fall|winter|the year|the end|the start|the beginning|the middle)\\s+of\\s+$').test(before)) return true;
    if(/\b(in|since|until|till|til|by|from|before|after|during|born|circa|c\.|ca\.|around|back in|year|early|mid|late|the year|class of|vintage|built in|founded in|opened in|between)\s+$/.test(before)) return true;
    if(/\b(in|since|from|between)\s+\d{4}\s*(-|–|—|to|and|until)\s*$/.test(before)) return true;                    /* the second year of a range */
    if(/^\s*(-|–|—|to|and|until)\s*\d{4}\b/.test(after)&&/\b(in|since|from|between|during)\s+$/.test(before)) return true;
    return false;
  }
  const isV=ch=>'aeiou'.includes(ch);
  const CONS={b:'M',m:'M',p:'M',f:'F',v:'F',l:'L',w:'W',h:'',r:'C',x:'C',c:'C',d:'C',g:'C',j:'C',k:'C',n:'C',q:'C',s:'C',t:'C',z:'C'};
  /* longest spelling first; a function gets (word, index) and returns the codes */
  const RULES=[
    ['ough','O'],['augh','O'],['eigh','AE'],['tion','CEC'],['sion','CEC'],['ture','CC'],
    ['igh','A'],['tch','C'],['dge','C'],['squ','CCW'],['ear','EC'],['eer','EC'],['air','AC'],['oor','OC'],['our','AWC'],
    ['th','C'],['sh','C'],['ch','C'],['ng','C'],['ck','C'],['ph','F'],['wh','W'],['qu','CW'],
    ['gh',(w,i)=>i===0?'C':''],
    ['oo','U'],['ee','E'],['ea','E'],['ie','E'],['ei','E'],['ey','E'],['ai','AE'],['ay','AE'],['oa','O'],['oe','O'],
    ['oi','OE'],['oy','OE'],['ou','AW'],['ow','OW'],['au','O'],['aw','O'],['ue','U'],['ew','U'],['ui','U'],
    ['ar','AC'],['or','OC'],
    ['er',(w,i)=>i+2>=w.length||!isV(w[i+2])?'C':null],['ir',(w,i)=>i+2>=w.length||!isV(w[i+2])?'C':null],
    ['ur',(w,i)=>i+2>=w.length||!isV(w[i+2])?'C':null]];
  function visemes(raw){
    const exc=k=>EXC[k]?EXC[k].split('').filter((c,i,a)=>c!==a[i-1]):null;
    let w=String(raw||'').toLowerCase().replace(/[’‘`]/g,"'");
    if(exc(w)) return exc(w);
    w=w.replace(/'/g,''); if(exc(w)) return exc(w);
    w=w.replace(/[^a-z]/g,''); if(!w) return [];
    if(exc(w)) return exc(w);
    /* silent letters at the edges of the word */
    w=w.replace(/^(kn|gn|pn)/,'n').replace(/^wr/,'r').replace(/^ps/,'s').replace(/(mb|mn)$/,'m').replace(/([aeiou])gn$/,'$1n');
    /* endings: -ed and -es only make a syllable after certain sounds */
    if(/ed$/.test(w)&&w.length>3&&!/[td]ed$/.test(w)) w=w.slice(0,-2)+'d';
    else if(/es$/.test(w)&&w.length>3&&!/(s|x|z|ch|sh|c|g)es$/.test(w)) w=w.slice(0,-1);
    /* magic e: a final silent e after one consonant makes the vowel before it long */
    let magic=-1;
    if(/[^aeiou]le$/.test(w)&&w.length>3) w=w.slice(0,-1);   /* apple, little: the e is silent, the l is the syllable */
    else {
    const me=w.match(/^(.*[aeiouy])([^aeiouy]{1,2})e(s?)$/);
    if(me&&w.length>3){ magic=me[1].length-1; w=me[1]+me[2]+me[3]; } }
    const out=[], vowelCount=(w.match(/[aeiouy]/g)||[]).length;
    for(let i=0;i<w.length;){
      let hit=null;
      for(const [pat,res] of RULES){
        if(!w.startsWith(pat,i)) continue;
        const r=typeof res==='function'?res(w,i):res;
        if(r===null) continue;
        hit=[pat.length,r]; break;
      }
      if(hit){ out.push(...hit[1].split('')); i+=hit[0]; continue; }
      const ch=w[i], nx=w.slice(i+1);
      if(ch==='a') out.push('A');
      else if(ch==='e') out.push('E');
      else if(ch==='o') out.push('O');
      else if(ch==='i') out.push(i===magic||/^(nd|ld)/.test(nx)||i===w.length-1?'A':'E');   /* bite, find, child, hi → A · I; sit → E */
      else if(ch==='u') out.push(i===magic||i===w.length-1||(/[pbf]/.test(w[i-1]||'')&&/^(ll|sh|t$)/.test(nx))?'U':'A');   /* use, put, full → U; cup → A */
      else if(ch==='y'){
        if(i===0||(i>0&&isV(w[i-1])&&i<w.length-1)) out.push('C');                        /* yes, beyond */
        else if(i===w.length-1) out.push(vowelCount===1?'A':'E');                            /* my → A; happy → E */
        else out.push(i===magic?'A':'E');                                                    /* type → A; gym → E */
      }
      else if(CONS[ch]) out.push(CONS[ch]);
      i++;
    }
    return out.filter((c,i)=>c&&c!==out[i-1]);
  }

  /* ── Spanish ── */
  const ES_U=['cero','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez','once','doce','trece','catorce','quince',
    'dieciséis','diecisiete','dieciocho','diecinueve','veinte','veintiuno','veintidós','veintitrés','veinticuatro','veinticinco',
    'veintiséis','veintisiete','veintiocho','veintinueve'];
  const ES_T=['','','','treinta','cuarenta','cincuenta','sesenta','setenta','ochenta','noventa'];
  const ES_H=['','ciento','doscientos','trescientos','cuatrocientos','quinientos','seiscientos','setecientos','ochocientos','novecientos'];
  function numES(n){
    if(n<30) return ES_U[n];
    if(n<100) return ES_T[Math.floor(n/10)]+(n%10?' y '+ES_U[n%10]:'');
    if(n===100) return 'cien';
    if(n<1000) return ES_H[Math.floor(n/100)]+(n%100?' '+numES(n%100):'');
    if(n<1e6){ const k=Math.floor(n/1000); return (k===1?'':numES(k)+' ')+'mil'+(n%1000?' '+numES(n%1000):''); }
    return String(n).split('').map(d=>ES_U[+d]).join(' ');
  }
  const ES_CONS={b:'M',v:'M',m:'M',p:'M',f:'F',l:'L',w:'W'};
  function visemesES(raw){
    const w=String(raw||'').toLowerCase().replace(/[’'`]/g,'')
      .replace(/[áàâä]/g,'a').replace(/[éèêë]/g,'e').replace(/[íìîï]/g,'i').replace(/[óòôö]/g,'o').replace(/[úùû]/g,'u')
      .replace(/[^a-zñü]/g,'');
    const out=[], vow=ch=>!!ch&&'aeiouü'.includes(ch);
    for(let i=0;i<w.length;){
      const ch=w[i], nx=w[i+1], nn=w[i+2];
      if((ch==='c'&&nx==='h')||(ch==='l'&&nx==='l')||(ch==='r'&&nx==='r')||(ch==='q'&&nx==='u')||(ch==='g'&&nx==='u'&&(nn==='e'||nn==='i'))){ out.push('C'); i+=2; continue; }
      if(ch==='g'&&nx==='ü'){ out.push('C','W'); i+=2; continue; }
      if(ch==='h'){ i++; continue; }                                         /* hola, ahora: silent */
      if(ch==='a') out.push('A');
      else if(ch==='e'||ch==='i') out.push('E');                             /* sí, mi: spread lips */
      else if(ch==='o') out.push('O');
      else if(ch==='u') out.push(vow(nx)?'W':'U');                           /* bueno, agua → W · Q */
      else if(ch==='ü') out.push('W');
      else if(ch==='y') out.push(w.length===1||!vow(nx)?'E':'C');           /* y, hoy, muy → vowel; yo, ayer → consonant */
      else out.push(ES_CONS[ch]||'C');
      i++;
    }
    return out.filter((c,i)=>c!==out[i-1]);
  }
  /* letter names for spelling (C-A-T-E), straight as mouth shapes. English: zee for Z, double-you for W.
     Spanish: ve for V, doble ve for W, ye for Y; every letter on its own (C-H is ce, hache: no ch or ll). */
  const LETTER_EN={a:'AE',b:'ME',c:'CE',d:'CE',e:'E',f:'EF',g:'CE',h:'AEC',i:'AE',j:'CAE',k:'CAE',l:'EL',m:'EM',n:'EC',o:'OU',
    p:'ME',q:'CU',r:'AC',s:'EC',t:'CE',u:'EU',v:'FE',w:'CAMLEU',x:'ECC',y:'WAE',z:'CE'};
  const LETTER_ES={a:'A',b:'ME',c:'CE',d:'CE',e:'E',f:'EFE',g:'CE',h:'ACE',i:'E',j:'COCA',k:'CA',l:'ELE',m:'EME',n:'ECE',ñ:'ECE',o:'O',
    p:'ME',q:'CU',r:'ECE',s:'ECE',t:'CE',u:'U',v:'ME',w:'COMLEME',x:'ECEC',y:'CE',z:'CECA'};
  const letterCodes=map=>ch=>{ const k=String(ch).toLowerCase().normalize('NFD').replace(/[́̈]/g,'').normalize('NFC'); const c=map[k]||map[k[0]]; return c?c.split(''):null; };
  const LANG={
    en:{visemes, letter:letterCodes(LETTER_EN), letterCue:/\b(with an?|the letter|letter|a capital|capital|a small|double|spelled|spelt|spell)\s+$/i, num:numWords, year:yearWords, decade:decadeWords, isYear, and:' and ', percent:' percent ', ref:REF},
    es:{visemes:visemesES, letter:letterCodes(LETTER_ES), letterCue:/\b(con (una? )?|la letra|letra|doble|se escribe|se deletrea)\s*$/i, num:numES, and:' y ', percent:' por ciento ', ref:5.0}   /* Spanish words are longer: about 5 units each */
  };
  function speechTrack(text,opts){
    opts=opts||{};
    const fps=Math.max(1,Math.min(60,Math.round(Number(opts.fps)||24)));
    const wpm=Math.max(40,Math.min(400,Number(opts.wpm)||150));
    const restMouth=opts.restMouth||'rest', spw=60/wpm, L=LANG[opts.lang]||LANG.en;
    const HOLD=Math.max(2,Math.round(0.06*fps)), LEAD=Math.max(1,Math.round(0.04*fps)), REST_AFTER=0.25;
    /* words and pauses, in seconds */
    /* tokens keep where they came from in the text (from, to), so a caller can reveal the text in step with the
       mouth; a number, & or % becomes several spoken words that all point back at it */
    const src=String(text||''), tokens=[];
    for(const m of src.matchAll(/(?<![\p{L}\-])\p{L}(?:-\p{L})+(?![\p{L}\-])|\d+(?:['’]?s\b)?|&|%|[\p{L}’'`]+|[.!?]+|[,;:]|—|–|…|\n+/gu)){   /* ¿ and ¡ make no pause */
      const tk=m[0], from=m.index, to=m.index+tk.length;
      /* spelling: single letters joined by hyphens (C-A-T-E), each said by its name with a short gap between;
         a lone letter is spelled too after “with a”, “the letter”, “double” … (“It's Cate with a C”) */
      const spelt=L.letter&&(/^\p{L}(-\p{L})+$/u.test(tk)||(/^\p{L}$/u.test(tk)&&L.letterCue&&L.letterCue.test(src.slice(Math.max(0,from-20),from))));
      if(spelt){
        tk.split('-').forEach((ch,i)=>{ const at=from+i*2, codes=L.letter(ch);
          if(i) tokens.push({tk:'-',from:at-1,to:at,gap:0.12});
          tokens.push({tk:ch.toUpperCase(),from:at,to:at+1,codes:codes||undefined,spelled:true}); });
        continue;
      }
      /* numbers: a decade (the 1990s), a year (in 1972), or a plain number */
      const dec=tk.match(/^(\d+)['’]?s$/), num=dec?Number(dec[1]):/^\d+$/.test(tk)?Number(tk):null;
      const said=num!==null?(dec&&L.decade&&num%10===0?L.decade(num):dec?L.num(num)+' s':L.isYear&&L.isYear(src,from,to,num)?L.year(num):L.num(num))
        :tk==='&'?L.and:tk==='%'?L.percent:null;
      if(said!==null) for(const w of said.trim().split(/\s+/)) tokens.push({tk:w,from,to});
      else tokens.push({tk,from,to});
    }
    const segs=[], words=[];
    let t=0;
    const pauseOf=tk=>/^[.!?]|…|\.\.\.|\n/.test(tk)?0.5:/[—–]/.test(tk)?0.35:0.2;
    tokens.forEach(({tk,from,to,codes,spelled,gap},ti)=>{
      if(/\p{L}/u.test(tk)){
        const v=codes||L.visemes(tk); if(!v.length) return;
        const k=spw/L.ref;
        const next=tokens[ti+1], phraseEnd=next&&!/\p{L}/u.test(next.tk);
        let lastV=-1; v.forEach((c,i)=>{ if(VOW.includes(c)) lastV=i; });
        const t0=t;
        /* a spelled letter is said slowly and clearly, as a word of its own */
        v.forEach((c,i)=>{ const d=WEIGHT[c]*k*(spelled?1.7:1)*(phraseEnd&&i===lastV?1.4:1); segs.push({c,s:t,e:t+d}); t+=d; });
        words.push(spelled?{word:tk,s:t0,e:t,from,to,spelled:true}:{word:tk,s:t0,e:t,from,to});
        return;
      }
      if(!segs.length) return;   /* nothing said yet: no pause to show */
      const d=gap||pauseOf(tk), last=segs[segs.length-1];
      if(last.c==='R'){ last.e+=d; t+=d; return; }
      if(d<REST_AFTER){ last.e+=d; t+=d; }                      /* a short pause holds the last shape */
      else { segs.push({c:'R',s:t,e:t+d}); t+=d; }
    });
    while(segs.length&&segs[segs.length-1].c==='R') t=segs.pop().s;   /* trailing pause: the closing key does it */
    if(!segs.length) return {keys:[],frames:0,seconds:0,words:[]};
    /* to whole frames */
    let S=segs.map(g=>({c:g.c,len:0,b:Math.round(g.s*fps)}));
    const end=Math.max(1,Math.round(t*fps));
    S.forEach((g,i)=>{ g.len=(i+1<S.length?S[i+1].b:end)-g.b; });
    const merge=()=>{ S=S.filter(g=>g.len>0); for(let i=1;i<S.length;i++) if(S[i].c===S[i-1].c){ S[i-1].len+=S[i].len; S.splice(i--,1); } };
    merge();
    /* too short to read: drop, least important first, and give the frames to a neighbour */
    const RANK={C:0,L:1,E:2,A:3,U:3,O:3,W:4,R:5};
    for(;;){
      let best=-1;
      S.forEach((g,i)=>{ if(g.len>=HOLD||g.c==='M'||g.c==='F'||S.length<2) return;
        if(best<0||RANK[g.c]<RANK[S[best].c]||(RANK[g.c]===RANK[S[best].c]&&g.len<S[best].len)) best=i; });
      if(best<0) break;
      const g=S[best], nb=best>0?S[best-1]:S[best+1];
      nb.len+=g.len; g.len=0; merge();
    }
    /* closures and lip-bites stay: lengthen them from the roomier neighbour */
    S.forEach((g,i)=>{
      if((g.c!=='M'&&g.c!=='F')||g.len>=HOLD) return;
      for(const j of [i-1,i+1].filter(j=>S[j]).sort((a,b)=>S[b].len-S[a].len)){
        const take=Math.min(HOLD-g.len,S[j].len-HOLD); if(take<=0) continue;
        S[j].len-=take; g.len+=take;
      }
    });
    merge();
    /* frames again, then each change one frame early (never squeezing a shape below the hold) */
    let f=0; S.forEach(g=>{ g.b=f; f+=g.len; });
    const total=f, keys=[];
    S.forEach((g,i)=>{
      const fr=i===0?0:Math.max(keys[keys.length-1].frame+HOLD,g.b-LEAD);
      const mouth=g.c==='R'?restMouth:MOUTH[g.c];
      if(keys.length&&keys[keys.length-1].mouth===mouth) return;
      keys.push({frame:fr,mouth});
    });
    const close=Math.max(keys[keys.length-1].frame+HOLD,total-LEAD);
    if(keys[keys.length-1].mouth!==restMouth) keys.push({frame:close,mouth:restMouth});
    const frames=keys[keys.length-1].frame;
    return {keys,frames,seconds:frames/fps,words:words.map(x=>Object.assign({word:x.word,start:Math.round(x.s*fps),end:Math.round(x.e*fps),from:x.from,to:x.to},x.spelled?{spelled:true}:{}))};
  }
  speechTrack.visemes=(w,lang)=>(LANG[lang]||LANG.en).visemes(w).map(c=>MOUTH[c]);
  speechTrack.LANGS=[['en','English'],['es','Español']];
  return speechTrack;
})();

/* ── prosody: eyebrows, head nods and tilts, and blinks that follow a line's stress and tune ───────────
     HouseCharacter.prosody(text, speechResult, opts) → {events, sentences}
       speechResult  what HouseCharacter.speech returned for the same text (its words' timing)
       opts.fps (24) · opts.lang 'en'|'es' · opts.energy (1: ×1.5 shouting, ×0.5 whispering)
       opts.think    thoughts: no head movement, only brows and blinks
       opts.view     'front' (a tilt is a head cock) or 'side' (tilts are left out: a nod does it)
       opts.stress   [[from, to], …] text positions marked {stress}: the main stress of their phrase
     events: [{frame, dur, kind:'nod'|'tilt'|'brows'|'blink', shape:'beat'|'hold', value}]
     HouseCharacter.prosodyAt(events, frame) → {nod, tilt, brows, blink}: what to add at that frame
       nod   degrees to add to headNod (chin down +)   tilt  degrees to add to the neck (a head cock)
       brows an eyebrow shape to show instead of neutral ones, or null   blink  true while the eyes close

   The text is read, not heard. It is split into phrases at punctuation, and each sentence gets a tune:
     statement (.)          falls: a nod on the main stress
     wh-question (Where…?)  falls: a slight frown on the wh-word, a nod on the main stress
     yes/no question (Are…?) rises: brows up and a head cock from the main stress to the end, chin a little up
     choice (coffee or tea?) rises on each option (brows up, a small cock), falls on the last
     tag (…, isn't it?)     a statement, then a nod on the tag
     exclamation (!)        brows up and the head back on the main stress
     a comma inside a sentence: a small cock held over the pause (the voice stays up)
   Stress: function words (articles, pronouns, auxiliaries, prepositions, conjunctions) are unstressed,
   other words get a small nod. The main stress of a phrase is its last stressed word; a preposition left at
   the end of a question takes it ("Where are you FROM?"); negatives are always stressed.
   Movements start ~0.1 s before the word (faces lead the voice), at most about two nods a second, never the
   same tilt twice running, and a seeded wobble of ±20% so a line always moves the same way.            ── */
const prosody=(()=>{
  const set=t=>new Set(t.trim().split(/\s+/));
  const FN={
    en:set(`a an the some any this that these those my your his her its our their me you him us them i he she it we they
      mine yours hers ours theirs myself yourself am is are was were be been being do does did have has had will would shall
      should can could may might must i'm you're he's she's it's we're they're i've you've we've they've i'll you'll he'll
      she'll we'll they'll i'd you'd he'd she'd we'd they'd that's there's what's let's to of in on at by for from with about as
      into onto over under up down out off than then and or but so if because when while though although nor yet there here`),
    es:set(`el la los las un una unos unas lo le les me te se nos os mi mis tu tus su sus nuestro nuestra nuestros nuestras
      yo tú él ella usted nosotros nosotras ellos ellas ustedes de del a al en con por para sin sobre entre hasta desde hacia
      y e o u ni pero que si como es son soy eres somos está están estoy estás estamos fue era ha he has han hemos hay
      muy este esta estos estas ese esa esos esas`)};
  const WH={en:set('what which who whom whose where when why how'),
    es:set('qué quién quiénes cuál cuáles cómo dónde adónde cuándo cuánto cuánta cuántos cuántas')};
  const AUX={en:set(`am is are was were do does did have has had will would shall should can could may might must
      isn't aren't wasn't weren't don't doesn't didn't haven't hasn't hadn't won't wouldn't shouldn't can't couldn't mustn't`),
    es:set('')};
  const NEG={en:set('not no never nothing nobody none'), es:set('no nunca nada nadie ninguno ninguna tampoco')};
  const PREP={en:set('to of in on at by for from with about into over under up out off'), es:set('')};
  const LEAD_IN={en:set('oh so and but well um okay ok now hey'), es:set('y pero bueno entonces oye pues ah oh')};
  const OR={en:'or', es:'o'};

  function make(text, sp, opts){
    opts=opts||{};
    const fps=Math.max(1,Number(opts.fps)||24), L=opts.lang==='es'?'es':'en', E=Math.max(0,Number(opts.energy)||1);
    const think=!!opts.think, side=opts.view==='side', stressed=opts.stress||[];
    const W=(sp&&sp.words||[]).filter(w=>w.end>w.start||w.end>=w.start);
    if(!W.length||E===0) return {events:[],sentences:[]};
    const low=w=>w.word.toLowerCase().replace(/[’`]/g,"'");
    /* a seeded wobble: the same line always moves the same way */
    let seed=7; for(const ch of String(text)) seed=(seed*31+ch.charCodeAt(0))>>>0;
    const rnd=()=>{ seed=(seed*1664525+1013904223)>>>0; return seed/4294967296; };
    const wob=v=>v*(0.8+0.4*rnd());
    const sec=t=>Math.round(t*fps);

    /* phrases and sentences, from the punctuation between words */
    const sentences=[]; let ph={words:[],end:''}, se={phrases:[],end:''};
    W.forEach((w,i)=>{
      if(i&&W[i-1].from===w.from&&W[i-1].to===w.to){ ph.words.push(i); return; }   /* one number read as several words */
      ph.words.push(i);
      const gap=String(text).slice(w.to, i+1<W.length?W[i+1].from:undefined);
      const stop=gap.match(/[.?!…]/), pause=gap.match(/[,;:—–]/);
      if(stop||pause||i===W.length-1){
        const q=gap.match(/[?!]/);
        ph.end=stop?(q?q[0]:'.'):pause?',':''; se.phrases.push(ph); ph={words:[],end:''};
        if(stop||i===W.length-1){ se.end=stop?(q?q[0]:'.'):''; sentences.push(se); se={phrases:[],end:''}; }
      }
    });
    const content=i=>{ if(W[i].spelled) return false;   /* spelled letters (C-A-T-E) get no nods of their own */
      const t=low(W[i]); return !FN[L].has(t)||NEG[L].has(t)||/n't$/.test(t); };
    const inStress=i=>stressed.some(([a,b])=>W[i].from<b&&W[i].to>a);
    for(const S of sentences){
      const all=S.phrases.flatMap(p=>p.words);
      let k=0; while(k<all.length-1&&LEAD_IN[L].has(low(W[all[k]]))) k++;
      const first=low(W[all[k]]), hasOr=all.some(i=>low(W[i])===OR[L]);
      const lastP=S.phrases[S.phrases.length-1];
      if(S.end==='?'){
        const second=all[k+1]!==undefined?low(W[all[k+1]]):'';
        if(WH[L].has(first)||((L==='es'?/^(de|a|por|para|con|en|desde|hasta)$/:/^(to|from|with|for|of|at|in|by|about)$/).test(first)&&WH[L].has(second))){
          S.type='wh'; if(!WH[L].has(first)) k++; }
        else if(hasOr) S.type='choice';
        else if(S.phrases.length>1&&lastP.words.length<=3&&AUX[L].has(low(W[lastP.words[0]]))) S.type='tag';
        else S.type='yn';
      } else S.type=S.end==='!'?'excl':'statement';
      S.wh=S.type==='wh'?all[k]:null;
      for(const P of S.phrases){
        const c=P.words.filter(content);
        let nuc=c.length?c[c.length-1]:P.words[P.words.length-1];
        const lastW=P.words[P.words.length-1];
        if((S.type==='wh'||S.type==='yn')&&PREP[L].has(low(W[lastW]))) nuc=lastW;   /* "Where are you from?" */
        const st=P.words.filter(inStress); if(st.length) nuc=st[st.length-1];      /* contrastive {stress} */
        P.nuc=nuc; P.accents=c.filter(i=>i!==nuc);
      }
    }

    /* events */
    const ev=[], lead=sec(0.1), at=i=>Math.max(0,W[i].start-lead), endOf=i=>W[i].end;
    const beat=(i,v,d,prio)=>{ if(!think) ev.push({frame:at(i),dur:Math.max(3,sec(d)),kind:'nod',shape:'beat',value:wob(v)*E,prio}); };
    const hold=(kind,from,to,v)=>{ if(think&&kind!=='brows') return; if(side&&kind==='tilt') return;
      if(to>from) ev.push({frame:from,dur:to-from,kind,shape:'hold',value:kind==='brows'?v:wob(v)*E}); };
    const flash=(i,shape,d)=>ev.push({frame:at(i),dur:Math.max(3,sec(d)),kind:'brows',shape:'hold',value:shape});
    let tiltDir=rnd()<0.5?1:-1;
    const cock=v=>{ tiltDir=-tiltDir; return v*tiltDir; };
    sentences.forEach(S=>{
      const lastP=S.phrases[S.phrases.length-1], endF=W[lastP.words[lastP.words.length-1]].end;
      for(const P of S.phrases){
        P.accents.forEach((i,n)=>beat(i,3.5,0.32,n===0?2:1));
        const isLast=P===lastP, nuc=P.nuc;
        if(!isLast){   /* a comma: the voice stays up over the pause */
          const nextP=S.phrases[S.phrases.indexOf(P)+1];
          if(S.type==='choice'&&P.words.some(i=>low(W[i])===OR[L])) continue;
          beat(nuc,4.5,0.34,3);
          hold('tilt',at(nuc),W[nextP.words[0]].start,cock(3));
          continue;
        }
        if(S.type==='statement') beat(nuc,6,0.4,3);
        else if(S.type==='wh'){ if(S.wh!==null&&S.wh!==nuc) flash(S.wh,'flat',0.35); beat(nuc,6,0.4,3); }
        else if(S.type==='yn'){ const a=at(nuc), b=endF+sec(0.35);
          hold('brows',a,b,'raised'); hold('tilt',a,b,cock(6)); hold('nod',a,b,-3); }
        else if(S.type==='excl'){ flash(nuc,'raised',0.6); beat(nuc,-6,0.45,3); }
        else if(S.type==='tag'){ beat(P.words[0],5,0.4,3); }
        if(S.type==='choice'){   /* options split by "or": up on each, down on the last */
          const all=S.phrases.flatMap(p=>p.words), opts2=[[]];
          for(const i of all){ if(low(W[i])===OR[L]) opts2.push([]); else opts2[opts2.length-1].push(i); }
          opts2.forEach((o,n)=>{ if(!o.length) return; const c=o.filter(content), m=c.length?c[c.length-1]:o[o.length-1];
            if(n<opts2.length-1){ const a=at(m), b=W[o[o.length-1]].end+sec(0.25); hold('brows',a,b,'raised'); hold('tilt',a,b,cock(4)); }
            else beat(m,6,0.4,3); });
        }
      }
      if(S.type==='tag'){ const main=S.phrases[S.phrases.length-2]; if(main) beat(main.nuc,5,0.36,3); }
      ev.push({frame:endF+sec(0.05),dur:3,kind:'blink',shape:'hold',value:true});   /* a blink as each sentence ends */
    });
    /* no more than about two nods a second: keep the strongest */
    const nods=ev.filter(e=>e.kind==='nod'&&e.shape==='beat').sort((a,b)=>b.prio-a.prio||Math.abs(b.value)-Math.abs(a.value));
    const kept=[], gap=sec(0.45);
    for(const e of nods) if(kept.every(k=>Math.abs(k.frame-e.frame)>=gap)) kept.push(e);
    let out=ev.filter(e=>!(e.kind==='nod'&&e.shape==='beat')||kept.includes(e));
    /* a blink every few seconds in long stretches */
    const blinks=out.filter(e=>e.kind==='blink').map(e=>e.frame).sort((a,b)=>a-b);
    let lastB=0; for(const w of W){ if(w.start-lastB>sec(3.5)){ const nb=blinks.find(b=>b>lastB&&b<=w.start); if(nb===undefined){ out.push({frame:w.start,dur:3,kind:'blink',shape:'hold',value:true}); lastB=w.start; } else lastB=nb; } }
    out=out.map(({prio,...e})=>e).sort((a,b)=>a.frame-b.frame);
    return {events:out, sentences:sentences.map(S=>({type:S.type, end:S.end, phrases:S.phrases.map(P=>({words:P.words.map(i=>W[i].word), main:W[P.nuc].word, end:P.end}))}))};
  }
  const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
  function at(events, f){
    const o={nod:0, tilt:0, brows:null, blink:false}; let bStart=-1;
    for(const e of events||[]){
      if(f<e.frame||f>e.frame+e.dur) continue;
      if(e.kind==='blink'){ o.blink=true; continue; }
      if(e.kind==='brows'){ if(e.frame>=bStart){ o.brows=e.value; bStart=e.frame; } continue; }
      let amp;
      if(e.shape==='beat') amp=Math.sin(Math.PI*(f-e.frame)/e.dur);
      else { const r=Math.min(6,e.dur/2); amp=smooth(Math.min((f-e.frame)/r,(e.frame+e.dur-f)/r)); }
      o[e.kind]+=e.value*amp;
    }
    o.nod=Math.round(o.nod*2)/2; o.tilt=Math.round(o.tilt*2)/2;
    return o;
  }
  make.at=at;
  return make;
})();

return {scarfColours,SCHEMA,SKIN,EYES,HAIR,HAIR_STYLES,FACIAL,HEIGHTS,HEIGHT_OPTIONS,WEIGHTS,HEADS,JOINTS,POSES,ITEMS,UPPER,LOWER,FOOT,OUTFITS,HEADWEAR,EYEWEAR,ACCESSORIES,BROWS,EYE_SHAPES,MOUTHS,EMOTIONS,NEUTRAL_FACE,EMOTION_POSES,FACE_SHAPES,EYE_TYPES,NOSE_TYPES,EAR_TYPES,GLOVE_COL,PACK_COL,SCARF_COL,MASCARA_COL,BLUSH_COL,LIPSTICK_COL,PROPS,GRIPS,ITEM_CATS,PALETTE,PATTERNS,colour2Default,SOCK_COL,TIE_COL,colourName,STAGE,
        defaults,normalize,render,pivots,applyPose,mirror,POSE_3D,pose3dOf,pose3dFull,holdPhone,describe,speech,prosody,prosodyAt:prosody.at,EASES,ease,easeId,jointDelta};
})();
window.HouseCharacter = HouseCharacter;
