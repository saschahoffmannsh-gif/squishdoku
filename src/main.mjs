// SquishDoku – App: Menüs (Neon-Nacht-Design), Levelauswahl, Spiel, Sieg.
import {createBoard3D as createSquishBoard} from './board3d.mjs?v=w25';
// Prototype look (tube.html sets window.SD_LOOK='tube'): neon silicone tubes instead of squishes.
const LOOK=window.SD_LOOK||'squish',TUBE=LOOK==='tube';
const createBoard3D=TUBE?(await import('./tube3d.mjs')).createTubeBoard:createSquishBoard;
import {createGameSound} from '../vendor/squish-attack/game/sound.mjs?v=launch-26';
import {createSdHaptics} from './haptics.mjs';
import {createCrumbleSound} from './crumble-sound.mjs?v=w25';
import {createConfetti} from '../vendor/squish-attack/game/confetti.mjs?v=launch-26';
import {I as NI} from './icons.mjs';
import {ICONS,TILE_ICONS} from '../vendor/squish-attack/game/aw-icons.mjs?v=launch-26';
import {createAdRhythm} from './ad-rhythm.mjs?v=w25';
import {createAdUI,AD_ICON_SVG} from './ad-ui.mjs?v=w25';
import {createRulesBar,createTutorial} from './tutorial-ui.mjs?v=w25';
import * as P from './progress.mjs';
const {starsFor,targetMs,fmtTime,HEARTS}=P;

const $=id=>document.getElementById(id);
let DBL_MS=320; let TAP_MS=450;   // w23: double tap (two taps on the same animal within DBL_MS) = find; holding does nothing any more
const STORE=TUBE?'squishdoku-tube-v1':'squishdoku-v1';
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const wait=ms=>new Promise(r=>setTimeout(r,ms));

// ---------- Speicher ----------
// v2 (missions): the separate tutorial is gone. Old saves: old L1–2 dropped, old L3 → L1, old L4–10 → L3–9,
// L11+ unchanged (tools/missions.js). New L2 and L10 just appear unlocked if you were past them.
const mapOldId=id=>id<=2?0:id===3?1:id<=10?id-1:id;
const mapV4=id=>({4:7,5:8,6:4,7:5,8:6})[id]||id;
// v3 (daily / stars+time / settings): adds times:{id:ms}, daily:{done,streak,best,last}, settings:{vibration}.
// Stars from v2 (= hearts left) stay as the best stars of each level; best times start empty.
function migrate(d){
  if(!(d.v>=2)){
    const remap=o=>{const n={};for(const [k,v] of Object.entries(o||{})){const id=mapOldId(+k);if(id)n[id]=Math.max(n[id]||0,v);}return n;};
    const u=+d.unlocked||1;
    d={...d,v:2,stars:remap(d.stars),revealed:remap(d.revealed),unlocked:u<=3?1:u<=10?u-1:u};
  }
  if(d.v<3)d={...d,v:3,times:d.times||{}};
  // v4 (strategy missions 3–6): old L4 → L7, L5 → L8; stars of the dropped old L6–8 go to missions 4–6
  // (same spot in the list), their best times are dropped (different puzzles); L9+ unchanged
  if(d.v<4){
    const mv=o=>{const n={};for(const [k,v] of Object.entries(o||{}))n[mapV4(+k)]=v;return n;};
    const t={};for(const [k,v] of Object.entries(d.times||{})){const o=+k;if(o<6||o>8)t[mapV4(o)]=v;}
    const u=+d.unlocked||1;
    d={...d,v:4,stars:mv(d.stars),revealed:mv(d.revealed),times:t,unlocked:u<=3?u:u<=5?mapV4(u):u<=8?9:u};
  }
  return d;
}
const baseStore=()=>({v:4,unlocked:1,stars:{},times:{},seenRules:false,revealed:{},rulesCollapsed:false,daily:{done:{},streak:0,best:0,last:null},settings:{vibration:true,showTime:true}});
function load(){
  const base=baseStore();
  try{const raw=localStorage.getItem(STORE);if(!raw)return base;const o=JSON.parse(raw),d=migrate(o);
    const m={...base,...d,times:{...d.times},daily:{...base.daily,...d.daily,done:{...d.daily?.done}},settings:{...base.settings,...d.settings}};
    if(d!==o)try{localStorage.setItem(STORE,JSON.stringify(m));}catch{}return m;}catch{return base;}
}
let store=load();
function save(){try{localStorage.setItem(STORE,JSON.stringify(store));}catch{}}
const totalStars=()=>Object.values(store.stars).reduce((a,b)=>a+b,0);

// ---------- Ton & Vibration (Squish Attack) ----------
// sound.mjs toggles through its own button; a hidden proxy keeps our speaker icon
const soundProxy=document.createElement('button');soundProxy.hidden=true;document.body.append(soundProxy);
const sound=createGameSound(soundProxy);
const haptics=createSdHaptics({isEnabled:()=>store.settings?.vibration!==false});
const confetti=createConfetti();
const sfx=(kind,...a)=>{try{sound.play(kind,...a);}catch{}};
// Wiese: das EINZIGE Geräusch ist das sanfte Rieseln beim Ausräumen eines Felds (kein Drück-, Plopp-, Leucht- oder Fehler-Ton);
// Menü-Tipps, Sieg und Sterne behalten ihre Töne. Folgt dem Ton-Schalter; startet mit der ersten Berührung.
const crumble=createCrumbleSound({isOn:()=>{try{return sound.enabled;}catch{return false;}}});
document.addEventListener('pointerdown',()=>crumble.unlock(),{capture:true});
const buzz=k=>{try{haptics.pulse(k);}catch{}};

// ---------- Icons ----------
const SPEAKER='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.5 9h3.8L12.4 4.6c.7-.6 1.6-.1 1.6.8v13.2c0 .9-.9 1.4-1.6.8L7.3 15H3.5c-.6 0-1-.4-1-1v-4c0-.6.4-1 1-1z"/><path d="M17 8.5c1 1 1.6 2.2 1.6 3.5s-.6 2.5-1.6 3.5M19.4 6c1.6 1.6 2.6 3.7 2.6 6s-1 4.4-2.6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const VIBE='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7.2" y="3" width="9.6" height="18" rx="2.4" fill="currentColor"/><rect x="9.4" y="5.6" width="5.2" height="10.4" rx="1" fill="#3d47b4"/><path d="M4.4 8.2c-1.2 1.2-1.2 6.4 0 7.6M19.6 8.2c1.2 1.2 1.2 6.4 0 7.6M2 6.2c-2 2.4-2 9.2 0 11.6M22 6.2c2 2.4 2 9.2 0 11.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
const UNDO='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 4.2 3.6 9.4l5.6 5.2" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.6 9.4h8.6a6.4 6.4 0 0 1 0 12.8H9.6" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg>';
const CLOCK='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8.2" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 8.6V13l3 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.4 2.6h5.2" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
let flameN=0;
const flameIcon=(on=true)=>{const id='sd-flame-'+(++flameN);return `<svg viewBox="0 0 32 40" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${on?'#ffe36b':'#aab0d8'}"/><stop offset=".55" stop-color="${on?'#ff9a24':'#7d84b8'}"/><stop offset="1" stop-color="${on?'#f0461a':'#555c94'}"/></linearGradient></defs><path d="M16 1.5c1.6 6.2 9.8 10.4 12 18.6 2.4 9.2-4 18.4-12 18.4S1.6 31.8 4 22.6c1.2-4.6 4.4-6.8 5.4-11 2.2 2.4 2.8 4.4 2.8 6.6C14.6 13.6 17.4 8.8 16 1.5z" fill="url(#${id})" stroke="#140a10" stroke-width="2.6" stroke-linejoin="round"/><path d="M16 23.4c2.2 3 5.4 4.6 5 8.6-.3 3.2-2.4 4.8-5 4.8s-4.8-1.8-5-4.6c-.2-3.4 3.4-4.8 5-8.8z" fill="${on?'#fff6b8':'#d6d9f0'}" opacity=".9"/></svg>`;};
const HEART=`<svg viewBox="0 0 32 30"><path class="h-ink" d="M16 28.5C6.5 22 1.5 16.5 1.5 10.2 1.5 5.4 5.1 1.8 9.6 1.8c2.8 0 5 1.4 6.4 3.6 1.4-2.2 3.6-3.6 6.4-3.6 4.5 0 8.1 3.6 8.1 8.4 0 6.3-5 11.8-14.5 18.3z" fill="#140a10"/><path class="h-fill" d="M16 25.6C8.2 20 4.3 15.4 4.3 10.4c0-3.2 2.4-5.8 5.4-5.8 2.6 0 4.4 1.7 6.3 4.6 1.9-2.9 3.7-4.6 6.3-4.6 3 0 5.4 2.6 5.4 5.8 0 5-3.9 9.6-11.7 15.2z" fill="#ff3b4e"/><ellipse class="h-shine" cx="9.6" cy="9.4" rx="2.6" ry="1.7" fill="#fff" transform="rotate(-25 9.6 9.4)"/></svg>`;
let starN=0;const STAR_SVG=TILE_ICONS.star;
// every copy needs its own gradient id: Chrome drops url(#id) fills when the first element with that id sits in a hidden screen
const starIcon=()=>{const id='sd-star-'+(++starN);return STAR_SVG.replace(/ti-star/g,id);};

// ---------- Tippen: sofortige Rückmeldung, kein Verrutschen der Seite ----------
// iOS Safari applies :active only when a touchstart listener exists (and then late), so buttons looked
// dead on the first tap. The pressed look now comes from the pointerdown itself and stays at least
// ~90 ms, so even a quick tap is visible; the action still runs on the click.
document.addEventListener('touchstart',()=>{},{passive:true});
let pressedBtn=null,pressedAt=0;
function unpress(){if(!pressedBtn)return;const b=pressedBtn,left=90-(performance.now()-pressedAt);pressedBtn=null;
  if(left>0)setTimeout(()=>b.classList.remove('is-pressed'),left);else b.classList.remove('is-pressed');}
// window capture: runs before the sound module's first-gesture AudioContext setup on the document
addEventListener('pointerdown',e=>{const b=e.target.closest?.('button');if(!b||b.disabled)return;unpress();pressedBtn=b;pressedAt=performance.now();b.classList.add('is-pressed');},{capture:true,passive:true});
for(const t of ['pointerup','pointercancel'])addEventListener(t,unpress,{capture:true,passive:true});
// The page itself never scrolls: only real scroll boxes (level list, long dialogs) may pan.
function scrollBoxOf(el){for(;el&&el!==document.body;el=el.parentElement){const o=getComputedStyle(el).overflowY;if((o==='auto'||o==='scroll')&&el.scrollHeight>el.clientHeight+1)return el;}return null;}
document.addEventListener('touchmove',e=>{if(e.touches.length>1||!scrollBoxOf(e.target))e.preventDefault();},{passive:false});
// iOS (above all as a home-screen app) sometimes leaves the page scrolled or the layout viewport a
// status bar too short after returning to the app / a toolbar change: a dark strip at the bottom and
// touches that no longer match the picture. Snap back and size from the real screen on every change.
const standalone=navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
if(standalone)document.documentElement.classList.add('is-standalone');
let fitKey='';
function fitViewport(){
  let moved=false;
  if(scrollX||scrollY){scrollTo(0,0);moved=true;}
  for(const el of [document.scrollingElement,document.documentElement,document.body])if(el&&(el.scrollTop||el.scrollLeft)){el.scrollTop=0;el.scrollLeft=0;moved=true;}
  if(standalone){
    const portrait=innerHeight>=innerWidth,sw=portrait?Math.min(screen.width,screen.height):Math.max(screen.width,screen.height),sh=portrait?Math.max(screen.width,screen.height):Math.min(screen.width,screen.height);
    // only when the app fills the screen width (not in an iPad split view)
    const h=Math.abs(innerWidth-sw)<2?Math.max(innerHeight,sh):innerHeight;
    document.documentElement.style.setProperty('--app-h',h+'px');
  }
  const key=`${innerWidth}x${innerHeight}:${visualViewport?.height|0}:${document.documentElement.style.getPropertyValue('--app-h')}`;
  if(moved||key!==fitKey){fitKey=key;window.SquishDoku?.board?.refresh?.();}
}
let fitTimer=0;
function fitSoon(){fitViewport();requestAnimationFrame(fitViewport);clearTimeout(fitTimer);fitTimer=setTimeout(fitViewport,350);}
for(const t of ['resize','orientationchange','pageshow'])addEventListener(t,fitSoon);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)fitSoon();});
visualViewport?.addEventListener('resize',fitSoon);visualViewport?.addEventListener('scroll',()=>{if(scrollY)fitSoon();});
addEventListener('scroll',()=>{if(scrollX||scrollY)scrollTo(0,0);},{passive:true});
fitViewport();

// ---------- Level ----------
const levels=await (await fetch('src/levels.json?v=w25')).json();
if(TUBE){store.unlocked=levels.length;} // Vorschau: alle Level offen
const HINTS=[
  '<b>Tippe zweimal</b> schnell auf das richtige Tier – es gräbt ein <b>Loch</b> und verschwindet darin. Seine Reihe, Spalte und Nachbarn rennen hinterher!',
  '<b>Wische</b> über Tiere, die es nicht sein können – oder tipp sie kurz an: Sie <b>stehen auf</b>. Das kostet nichts.',
  'Pro <b>Reihe</b>, <b>Spalte</b> und <b>Farbe</b> sitzt genau ein richtiges Tier.',
  'Richtige Tiere berühren sich nie – auch nicht <b>schräg</b>.',
  'Kein Raten nötig: Alles lässt sich <b>logisch</b> lösen.',
];
// Meilenstein-Tipps für die 50er-Rampe; dazwischen wechseln die Grundregeln
const MILESTONES={
  7:'Jetzt allein! Wie in Mission 3: <b>Einzel-Feld</b> doppeltippen, Farbe ausräumen, Reihen-Trick, letztes Feld.',
  11:'Ab jetzt gibt es <b>kein Einzelfeld</b> mehr: Such eine kleine Farbe, die nur in <b>einer Reihe</b> liegt.',
  15:'Neu: <b>6×6</b>! Liegt eine Farbe nur in einer Spalte, gehört diese Spalte ihr.',
  21:'Prüf auch: Würde ein Feld hier eine Farbe <b>komplett blockieren</b>? Dann kann es nicht das richtige sein.',
  28:'Neu: <b>7×7</b> – und <b>Weiß</b> ist eine eigene Farbe.',
  35:'Knifflig: Teilen sich <b>zwei Farben zwei Reihen</b>, gehören die Reihen nur ihnen.',
  41:'Neu: <b>8×8</b> mit acht Farben. Du schaffst das – Schritt für Schritt!',
  50:'Das letzte Level – zeig, was du gelernt hast!',
};
// Missionen 1–6: je ein Lösungs-Trick (tools/missions.js)
const MISSION_SUB={touch:'Finden, wischen, nicht berühren',claim:'Reihen-Trick: Farben abhaken',recap:'Der ganze Lösungsweg',shared:'Kreuzfeuer: was alle blockieren',pair:'Doppel-Trick: 2 Farben, 2 Reihen',whatif:'Was wäre wenn?'};
const MISSION_WIN={touch:'Mission 1 geschafft – du kennst jetzt alle Regeln!',claim:'Mission 2 geschafft – den Reihen-Trick brauchst du ab jetzt öfter!',recap:'Mission 3 geschafft – so löst du jedes Level!',shared:'Mission 4 geschafft – Kreuzfeuer sitzt!',pair:'Mission 5 geschafft – der Doppel-Trick hilft bei großen Brettern!',whatif:'Alle Missionen geschafft – du kennst jetzt jeden Trick!'};
const DAILY_HINTS=['Tagesrätsel: Heute für alle gleich – schaffst du es <b>ohne Fehler</b>?','Jeden Tag ein neues Rätsel. Halte deine <b>Serie</b> am Leben!','Kein Raten nötig: Alles lässt sich <b>logisch</b> lösen.'];
const hintFor=id=>typeof id!=='number'?DAILY_HINTS[(SquishDaily.dayNum(S?.L?.daily||todayKey()))%DAILY_HINTS.length]:MILESTONES[id]||HINTS[id-1]||(id%2?JOKE_HINTS[(id>>1)%JOKE_HINTS.length]:HINTS[2+(id%3)]);

// ---------- Humor (w23): rotating, short, du-form, family friendly ----------
const pick=a=>a[(Math.random()*a.length)|0];
const PALS=[{k:1,der:'die Maus',Der:'Die Maus'},{k:2,der:'der Hase',Der:'Der Hase'},{k:3,der:'der Bär',Der:'Der Bär'},{k:4,der:'das Schwein',Der:'Das Schwein'},{k:5,der:'der Pinguin',Der:'Der Pinguin'}];
const palImg=(kind,k,cls='')=>`<img class="sd-pal-img ${cls}" src="src/img/pals/${kind}-${k}.webp" alt="" decoding="async" draggable="false">`;
const WINK={'Sehr leicht':'Kinderspiel','Leicht':'Pipifax','Mittel':'Kopfnuss','Mittelschwer':'Hirnschmalz','Knifflig':'Profi-Wiese','Mit Anleitung':'mit Anleitung'};
const winkOf=l=>WINK[l]&&WINK[l]!=='mit Anleitung'?`${l} · <em>${WINK[l]}</em>`:l;
const WIN_TITLES=['Geschafft!','Alle im Loch!','Volltreffer!','Bombe!','Wiesen-Profi!','Zack, gelöst!'];
const WIN_JOKES=['Alle im Loch! Mission erfüllt.','Kein Tier wurde beim Rätseln verletzt.','Die Wiese applaudiert. Leise. Sie ist eine Wiese.','Der Maulwurf ist ein bisschen neidisch.',
  'So viel Hirn auf so wenig Gras!','Das war flauschig gut.','Die Tiere wollen ein Autogramm.','Unten im Bau gibt’s jetzt Kuchen.'];
const LOSE_TITLES=['Oh nein!','Uff!','Hoppla!','Autsch!','Ojemine!'];
const LOSE_JOKES=[p=>`Ups, ${p.der} ist ohnmächtig geworden.`,p=>`${p.Der} braucht kurz ein Nickerchen.`,p=>`${p.Der} sieht jetzt Sternchen.`,
  p=>`${p.Der} ist vor Schreck umgekippt. Ganz schön dramatisch.`,p=>`${p.Der} spielt toter Käfer. Sehr überzeugend.`];
const AD_LABELS=['Psst… Tipp?','Schummel-Tipp','Frag den Hamster','Tipp gegen Werbung','Kleiner Spickzettel'];
const TAGLINES=['Fang alle Wiesenfreunde!','Sudoku, aber flauschig.','Jetzt mit 100 % mehr Hamster.','Kein Raten. Nur Gras und Grips.','Ab ins Loch mit euch!','Logik mit Fell drauf.'];
const JOKE_HINTS=['Stehende Tiere sind raus. Die dürfen sich die Beine vertreten.','Kein Raten nötig – die Tiere schummeln auch nicht.',
  'Richtige Tiere berühren sich <b>nie</b>. Nicht mal zum High-Five.','Pro <b>Reihe</b>, <b>Spalte</b> und <b>Farbe</b> genau ein Tier. Die Wiese ist da streng.',
  'Doppeltipp aufs richtige Tier: Es buddelt – die anderen rennen hinterher. Gruppenzwang!','Ein Doppeltipp aufs falsche Tier kostet ein Herz. Und ein bisschen Würde.'];

// ---------- Sterne & Zeit ----------
// Zielzeit je Größe (Sekunden). 3★ = ohne Herzverlust UND ≤ Zielzeit; 2★ = ohne Herzverlust (egal wie lange)
// ODER höchstens 1 Herz verloren und ≤ 2× Zielzeit; 1★ = sonst gelöst. Missionen mit Anleitung (L1–2): nur Herzen.

// ---------- Tagesrätsel ----------
let todayOverride=null; // tests: SquishDoku.today='2026-11-23'
const todayKey=()=>todayOverride||SquishDaily.dateKey();
const dayLabel=(key,o={weekday:'short',day:'numeric',month:'short'})=>new Intl.DateTimeFormat('de-DE',{...o,timeZone:'UTC'}).format(new Date(SquishDaily.dayNum(key)*864e5));
const dailyPlan=key=>SquishDaily.PLAN[SquishDaily.weekday(key)];
// streak counts consecutive days; it is still alive today if the last solved day was today or yesterday
const curStreak=()=>P.curStreak(store.daily,todayKey(),SquishDaily.addDays);
let dailyTable=null;const dailyCache=new Map();let dailyWorker=null;const dailyWaiters=new Map();
const loadDailyTable=()=>dailyTable??=fetch('src/daily.json').then(r=>r.ok?r.json():{}).catch(()=>({}));
function buildDailyOffThread(key){
  return new Promise((res,rej)=>{
    try{if(!dailyWorker){dailyWorker=new Worker('src/daily-worker.js');dailyWorker.onmessage=e=>{const w=dailyWaiters.get(e.data.key);if(!w)return;dailyWaiters.delete(e.data.key);e.data.puzzle?w.res(e.data.puzzle):w.rej(new Error(e.data.error));};}
      dailyWaiters.set(key,{res,rej});dailyWorker.postMessage(key);}catch(err){rej(err);}
  });
}
async function dailyPuzzle(key){
  if(dailyCache.has(key))return dailyCache.get(key);
  const t=await loadDailyTable();let p=t[key];
  if(!p){try{const c=JSON.parse(localStorage.getItem('squishdoku-daily-cache')||'null');if(c?.key===key)p=c.p;}catch{}}
  if(!p){p=await buildDailyOffThread(key);try{localStorage.setItem('squishdoku-daily-cache',JSON.stringify({key,p:{N:p.N,regions:p.regions,solution:p.solution,colors:p.colors}}));}catch{}}
  const L={id:'daily',daily:key,N:p.N,label:dailyPlan(key).label,regions:p.regions,solution:p.solution,colors:p.colors};
  dailyCache.set(key,L);return L;
}
const recordDaily=(key,stars,ms,hearts)=>P.recordDaily(store.daily,key,{stars,ms,hearts},todayKey(),SquishDaily.addDays);

// ---------- Menüs (Neon-Nacht) ----------
// Start / Levels / Statistik / Regeln are screens inside #home (tab bar below); Einstellungen is a bottom
// sheet. Everything here only reads the store + progress rules and renders; no game logic lives here.
const home=$('home'),screenEl=$('home-screen'),tabsEl=$('tabs');
const BTN_KIND={'aw-green':'is-gold','aw-orange':'is-glass','aw-blue':'is-glass','aw-purple':'is-glass','aw-slate':'is-ghost','aw-red':'is-danger'};
function button({label,icon,color='aw-green',size='',id,action}){
  const b=document.createElement('button');b.type='button';b.className=`nn-btn ${BTN_KIND[color]||'is-glass'}${size==='aw-small'?' is-small':''}`;if(id)b.id=id;
  b.innerHTML=`<span class="nn-btn-ico">${NI[icon]?.()||ICONS[icon]||''}</span><span class="nn-btn-label"></span>`;
  b.querySelector('.nn-btn-label').textContent=label;
  b.addEventListener('click',()=>{tap();action?.(b);});return b;
}
function ribbon(text){const r=document.createElement('h2');r.className='nn-dlg-h';r.textContent=text;return r;}
function tap(){try{sound.unlock?.();}catch{}buzz('tap');sfx('land',2);}
const el=(tag,cls,html)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e;};
function setItems(items){screenEl.replaceChildren(...items);items.forEach((e,i)=>e.style.setProperty('--i',i));}
const nextLevel=()=>Math.min(levels.length,Math.max(1,...levels.filter(l=>store.stars[l.id]).map(l=>l.id+1),1));
const solvedCount=()=>levels.filter(l=>store.stars[l.id]).length;
const dayWord=n=>n===1?'Tag':'Tage';
// numbers for the stats screen and the sheet's chips
function stats(){
  const solved=levels.filter(l=>store.stars[l.id]),times=solved.map(l=>store.times[l.id]).filter(t=>t!=null);
  const D=store.daily,done=Object.values(D.done||{});
  return {stars:totalStars(),maxStars:levels.length*3,solved:solved.length,perfect:solved.filter(l=>store.stars[l.id]===3).length,
    avg:times.length?times.reduce((a,b)=>a+b,0)/times.length:null,best:times.length?Math.min(...times):null,
    streak:curStreak(),bestStreak:D.best||0,daily:Math.max(D.total||0,done.length),dailyPerfect:done.filter(d=>d.stars===3).length,
    bySize:[5,6,7,8].map(N=>{const ls=levels.filter(l=>sizeTab(l)===N),ok=ls.filter(l=>store.stars[l.id]),t=ok.map(l=>store.times[l.id]).filter(x=>x!=null);
      return {N,total:ls.length,solved:ok.length,best:t.length?Math.min(...t):null,avg:t.length?t.reduce((a,b)=>a+b,0)/t.length:null};})};
}
const starsChip=()=>{const t=totalStars(),m=levels.length*3;return `<span class="nn-chip nn-glass" id="home-stars" aria-label="${t} von ${m} Sternen"><i class="nn-chip-star">${NI.star()}</i><b>${t}</b><em>/${m}</em></span>`;};
const streakChip=()=>{const s=curStreak();return `<span class="nn-chip nn-glass is-flame${s?'':' is-out'}" id="home-streak" aria-label="Serie: ${s} ${dayWord(s)}"><i class="nn-chip-flame">${NI.flame()}</i><b>${s}</b>${dayWord(s)}</span>`;};
function showHome(screen='home'){
  closeDialog();closeSheet(true);tut?.stop();
  $('game').hidden=true;home.hidden=false;document.documentElement.classList.add('home-open');
  home.dataset.screen=screen;
  for(const b of tabsEl.children)b.classList.toggle('is-on',b.dataset.tab===screen);
  if(screen==='home')setItems(homeScreen());
  else if(screen==='levels')setItems(levelsScreen());
  else if(screen==='stats')setItems(statsScreen());
  else if(screen==='rules')setItems(rulesScreen());
  screenEl.scrollTop=0;
}
for(const b of tabsEl.children){
  b.querySelector('i').innerHTML={home:NI.play(),levels:NI.grid(),stats:NI.trophy(),settings:NI.gear()}[b.dataset.tab];
  b.addEventListener('click',()=>{tap();const t=b.dataset.tab;if(t==='settings')openSheet();else if(home.dataset.screen!==t)showHome(t);});
}
// --- Start ---
function homeScreen(){
  const top=el('div','nn-top',`${starsChip()}${streakChip()}<span class="nn-gap"></span><button type="button" class="nn-rb nn-glass" id="btn-settings" aria-label="Einstellungen">${NI.gear()}</button>`);
  top.querySelector('#btn-settings').addEventListener('click',()=>{tap();openSheet();});
  const logo=el('div','nn-logo','<h1 aria-hidden="true">SquishDoku</h1><p id="tagline">'+(TAGLINES[+document.documentElement.dataset.tag]||pick(TAGLINES))+'</p>');logo.setAttribute('role','img');logo.setAttribute('aria-label','SquishDoku – Fang alle Wiesenfreunde!');
  // floating meadow island (pre-rendered diorama, src/img/home-island-b.webp) – the menu items live in the scene:
  // mailbox = Tagesrätsel, barn = Levels, signpost = Statistik, windmill = Optionen, garden gate = play
  const stage=el('div','nn-stage is-island',`<div class="nn-stage-in"><img class="is-isle" src="src/img/home-island-b.webp" alt="" decoding="async" draggable="false">
    <div class="is-pet" aria-hidden="true"><img class="is-pet-st" src="src/img/home-hamster.webp" alt="" decoding="async" draggable="false"></div><img class="is-front" src="src/img/home-front.webp" alt="" decoding="async" draggable="false">
    <button type="button" class="is-pethit" tabindex="-1" aria-label="Hamster streicheln" style="--x:32%;--y:32%"></button>
    <div class="hg" aria-hidden="true">
      <div class="hg-mud" style="--x:78%;--y:64%;--w:12%"><b class="hg-puddle"></b><img src="src/img/pals/gag-mud-w.webp" alt="" draggable="false"><i></i><i></i><i></i></div>
      <div class="hg-nap" style="--x:31%;--y:66%;--w:14%"><img src="src/img/pals/gag-nap-w.webp" alt="" draggable="false"><i>z</i><i>z</i><i>Z</i></div>
      <div class="hg-sneak" style="--x:9%;--y:46%;--w:7%"><div class="hg-sn"><img src="src/img/pals/gag-sneak-w.webp" alt="" draggable="false"><span class="hg-env"></span></div><em>!</em></div>
      <div class="hg-slide" style="--x:50%;--y:74%;--w:10%"><div class="hg-sl"><img src="src/img/pals/gag-slide-w.webp" alt="" draggable="false"></div></div>
      <div class="hg-bubble"></div>
    </div>
    <button type="button" class="is-hot" data-hot="daily" style="--x:16%;--y:55%" aria-label="Tagesrätsel"><span class="is-sign">Tagesrätsel</span></button>
    <button type="button" class="is-hot" data-hot="levels" style="--x:81%;--y:43%" aria-label="Levels"><span class="is-sign">Levels</span></button>
    <button type="button" class="is-hot" data-hot="stats" style="--x:55%;--y:33.5%" aria-label="Statistik"><span class="is-sign is-arrow">Statistik</span></button>
    <button type="button" class="is-hot" data-hot="settings" style="--x:72%;--y:12%" aria-label="Optionen"><span class="is-sign">Optionen</span></button>
    <button type="button" class="is-hot is-gate" data-hot="play" style="--x:50%;--y:54.5%" aria-label="Weiterspielen"><span class="is-sign is-go">${NI.play()}</span></button></div>`);
  {const bub=stage.querySelector('.hg-bubble'),ph=stage.querySelector('.is-pethit');let bt=0,bn=0;
    const say=t=>{bub.textContent=t;bub.classList.remove('is-on');void bub.offsetWidth;bub.classList.add('is-on');clearTimeout(bt);bt=setTimeout(()=>bub.classList.remove('is-on'),2600);};
    ph.addEventListener('click',()=>{bn++;say(bn%4===0?`Psst… ${nextLevel()>1?'Level '+nextLevel():'Mission 1'} wartet!`:pick(PET_LINES));
      for(let i=0;i<5;i++){const h=document.createElement('i');h.className='hg-heart';h.textContent='♥';h.style.setProperty('--dx',((i-2)*16+(Math.random()*10-5))+'px');h.style.animationDelay=(i*45)+'ms';
        stage.querySelector('.hg').append(h);setTimeout(()=>h.remove(),1300);}});
    setTimeout(()=>{if(stage.isConnected&&!document.documentElement.classList.contains('bt-on'))say(pick(PET_HELLO));},2400);}
  for(const h of stage.querySelectorAll('.is-hot'))h.addEventListener('click',()=>{const k=h.dataset.hot;
    if(k==='daily')document.getElementById('btn-daily')?.click();else if(k==='play')document.getElementById('btn-play')?.click();
    else{tap();if(k==='settings')openSheet();else showHome(k);}});
  const sc=el('div','nn-home-scroll');sc.append(top,logo,stage,dailyCard());
  import('./home-pet.mjs?v=w25').then(m=>m.mountPet(stage)).catch(()=>{}); // lazy: the live hamster; the painted one stays when it fails
  return [sc,playButton()];
}
function weekRow(today){
  const mon=SquishDaily.addDays(today,-SquishDaily.weekday(today)),names=['Mo','Di','Mi','Do','Fr','Sa','So'];
  return names.map((n,i)=>{const k=SquishDaily.addDays(mon,i),done=!!store.daily.done[k];
    const cls=k===today?'is-today'+(done?' is-done':''):done?'is-on':k>today?'is-future':'is-off';
    return `<span class="${cls}" title="${dayLabel(k,{weekday:'long',day:'numeric',month:'long'})}${done?': gelöst':''}">${k===today?NI.flame('#fff6b8','#ff6a1f','#c2410c','#2a1606'):NI.flame()}${n}</span>`;}).join('');
}
// Tagesrätsel: date, size + difficulty, record, Spielen, week row Mo–So (real solved days)
function dailyCard(){
  const key=todayKey(),plan=dailyPlan(key),res=store.daily.done[key],streak=curStreak(),best=store.daily.best||0;
  const b=el('button','nn-daily nn-glass'+(res?' is-solved':''));b.type='button';b.id='btn-daily';
  const meta=res?`Gelöst in ${fmtTime(res.ms)} <span class="nn-dstars">${[1,2,3].map(i=>`<i class="${i<=res.stars?'on':'off'}">${NI.starFlat()}</i>`).join('')}</span>`
    :`${plan.N}×${plan.N} · ${plan.label}${best?` · Rekord ${best} ${dayWord(best)}`:''}`;
  b.innerHTML=`<span class="nn-k">${NI.cal()}Tagesrätsel</span><span class="nn-daily-h">${dayLabel(key,{weekday:'short',day:'numeric',month:'long'})}</span>
    <span class="nn-meta">${meta}</span><span class="nn-cta${res?' is-done':''}">${res?NI.check():NI.play()}${res?'Gelöst':'Spielen'}</span>
    <span class="nn-week" aria-hidden="true">${weekRow(key)}</span>`;
  b.setAttribute('aria-label',`Tagesrätsel vom ${dayLabel(key,{weekday:'long',day:'numeric',month:'long'})}, ${res?`gelöst in ${fmtTime(res.ms)}, ${res.stars} Sterne`:`${plan.N} mal ${plan.N}, ${plan.label}`}. Serie ${streak} ${dayWord(streak)}, Rekord ${best}.`);
  b.dataset.status=res?'solved':'new';
  b.addEventListener('click',()=>{tap();if(res)showDailyDone(key);else startDaily(key);});
  return b;
}
// big gold primary button above the tab bar: "▶ Level 18 spielen" + size/difficulty
function playButton(){
  const n=nextLevel(),L=levels[n-1],frac=solvedCount()/levels.length;
  const b=el('button','nn-play');b.type='button';b.id='btn-play';
  b.innerHTML=`<span class="nn-play-ico">${NI.play()}</span><span class="nn-play-t"><b>${L.guide?`Mission ${n}`:`Level ${n}`} spielen</b><small>${L.N}×${L.N} · ${winkOf(L.label)}</small></span><span class="nn-play-prog" aria-hidden="true"><i style="width:${(100*frac).toFixed(1)}%"></i></span><img class="nn-play-pal" src="src/img/pals/peek-${1+(n%5)}.webp" alt="" aria-hidden="true" draggable="false">`;
  b.setAttribute('aria-label',`Level ${n} spielen, ${L.N} mal ${L.N}, ${L.label}. ${solvedCount()} von ${levels.length} Leveln gelöst.`);
  b.addEventListener('click',()=>{tap();startLevel(n);});
  return b;
}
// --- Levels: one tab per board size; the 4×4 Mission 1 opens chapter 1 together with the 5×5 levels ---
const sizeTab=l=>Math.max(5,l.N);
const CHAPTERS={5:{n:1,pal:'cheer-1',nick:'Mäusekino'},6:{n:2,pal:'cheer-2',nick:'Hasenhüpfen'},7:{n:3,pal:'cheer-3',nick:'Bärenstark'},8:{n:4,pal:'cheer-4',nick:'Saustark knifflig'}};
function levelsScreen(){
  const cur=nextLevel();
  const hdr=el('div','nn-hdr',`<button type="button" class="nn-rb nn-glass" id="btn-home" aria-label="Zurück zum Start">${NI.back()}</button><h2>Levels</h2>${starsChip()}`);
  hdr.querySelector('#btn-home').addEventListener('click',()=>{tap();showHome('home');});
  // one continuous list: every chapter = chapter card + its tiles; the size chips only jump to a chapter
  const seg=el('div','nn-seg nn-glass');seg.setAttribute('aria-label','Zu Kapitel springen');
  const scroller=el('div','nn-lv-scroll'),chaps=[];
  for(const N of [5,6,7,8]){
    const s=el('button','',`${N}×${N}`);s.type='button';s.dataset.n=N;seg.append(s);
    const ls=levels.filter(l=>sizeTab(l)===N),ok=ls.filter(l=>store.stars[l.id]).length,st=ls.reduce((a,l)=>a+(store.stars[l.id]||0),0),C=CHAPTERS[N];
    const sec=el('section','nn-lv-chap');sec.dataset.n=N;
    const chap=el('div','nn-chap nn-glass'+(ok===ls.length?' is-done':''),`<h3>Kapitel ${C.n} · ${N}×${N}${N===5?' <em>mit Missionen</em>':''}</h3><p>${ok} von ${ls.length} gelöst · ${st} von ${ls.length*3} Sternen</p><div class="nn-bar"><i style="width:${(100*ok/ls.length).toFixed(1)}%"></i></div><span class="nn-chap-nick">${C.nick}</span><img src="src/img/pals/${C.pal}.webp" alt="" decoding="async" loading="lazy" draggable="false">`);
    const g=el('div','nn-lv-grid');g.dataset.n=N;ls.forEach((l,k)=>{const t=levelTile(l,cur);t.style.setProperty('--k',k);g.append(t);});
    sec.append(chap,g);scroller.append(sec);chaps.push(sec);
  }
  scroller.append(el('div','nn-legend sd-lv-progress',`<span><b>${solvedCount()} / ${levels.length}</b> gelöst</span><span><i class="nn-dot"></i>3 Sterne</span><span>Bestzeit unter der Kachel</span>`));
  let shown=0;const mark=N=>{if(N===shown)return;shown=N;for(const s of seg.children)s.classList.toggle('is-on',+s.dataset.n===N);};
  // highlight the chapter you are in (cheap: one read per frame while scrolling)
  let raf=0;scroller.addEventListener('scroll',()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;const y=scroller.scrollTop+scroller.clientHeight*.4;let n=5;for(const c of chaps)if(c.offsetTop<=y)n=+c.dataset.n;
    if(scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-2)n=8;mark(n);});},{passive:true});
  seg.addEventListener('click',e=>{const s=e.target.closest('button');if(!s)return;tap();const c=chaps.find(x=>x.dataset.n===s.dataset.n);mark(+s.dataset.n);
    scroller.scrollTo({top:c.offsetTop-4,behavior:reduceMotion.matches?'auto':'smooth'});});
  mark(sizeTab(levels[cur-1]));
  // open at the level you are on ("Jetzt" visible, roughly centred)
  requestAnimationFrame(()=>{const t=scroller.querySelector('.nn-tile.is-current')||scroller.querySelector(`[data-level="${cur}"]`);
    if(t)scroller.scrollTop=Math.max(0,t.offsetTop-scroller.clientHeight/2+t.offsetHeight/2);});
  return [hdr,seg,scroller];
}
function levelTile(l,cur){
  const locked=l.id>store.unlocked,stars=store.stars[l.id]||0,isCur=l.id===cur&&!stars,bt=store.times[l.id];
  const t=el('button','nn-tile nn-glass'+(locked?' is-locked':'')+(isCur?' is-current':'')+(stars===3?' is-perfect':''));t.type='button';t.dataset.level=l.id;
  t.innerHTML=locked?`<b>${l.id}</b><span class="nn-lock">${NI.lock()}</span>`
    :`<b>${l.id}</b><span class="nn-ts">${[1,2,3].map(i=>`<i class="${i<=stars?'on':''}">${NI.starFlat()}</i>`).join('')}</span><small>${isCur?'Jetzt':bt!=null?fmtTime(bt):l.guide?'Mission':l.N!==sizeTab(l)?`${l.N}×${l.N}`:'–'}</small>`;
  if(l.guide)t.classList.add('is-mission');
  if(isCur)t.insertAdjacentHTML('beforeend',`<span class="nn-hang" aria-hidden="true">${palImg('peek',1)}</span>`);
  t.setAttribute('aria-label',`${l.guide?'Mission':'Level'} ${l.id}, ${l.N} mal ${l.N}${locked?', gesperrt':`, ${stars} Sterne${bt!=null?`, Bestzeit ${fmtTime(bt)}`:''}`}`);
  t.addEventListener('click',()=>{tap();if(locked){t.animate([{transform:'translateX(0)'},{transform:'translateX(-6px)'},{transform:'translateX(5px)'},{transform:'translateX(0)'}],{duration:260});return;}startLevel(l.id);});
  return t;
}
// --- Statistik ---
function statsScreen(){
  const s=stats(),f=ms=>ms==null?'–':fmtTime(ms),C=125.66;
  const hdr=el('div','nn-hdr',`<h2>Statistik</h2>${starsChip()}`);
  const hero=el('div','nn-st-hero nn-glass',`<svg class="nn-ring is-big" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="none" stroke="#ffffff1c" stroke-width="4.5"/><circle class="nn-ring-on" cx="24" cy="24" r="20" fill="none" stroke="#ffcf5a" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="${Math.max(.01,s.stars/s.maxStars*C).toFixed(1)} ${C}" transform="rotate(-90 24 24)"/></svg><span class="nn-st-hero-ico">${NI.star()}</span>
    <div><b>${s.stars}<em> / ${s.maxStars}</em></b><span>Sterne gesammelt</span><small>${s.solved} von ${levels.length} Leveln gelöst · ${s.perfect} perfekt</small></div>`);
  const card=(ico,val,lab,cls='')=>`<div class="nn-st nn-glass ${cls}"><i>${ico}</i><b>${val}</b><span>${lab}</span></div>`;
  const grid=el('div','nn-st-grid',
    card(NI.check(),`${s.solved}<em>/${levels.length}</em>`,'Gelöst','is-green')+card(NI.starFlat(),s.perfect,'Perfekt (3★)','is-gold')+
    card(NI.clock(),f(s.best),'Bestzeit','is-blue')+card(NI.clock(),f(s.avg),'Ø Zeit','is-purple')+
    card(NI.flame(),s.streak,`Serie (${dayWord(s.streak)})`,'is-flame')+card(NI.trophy(),s.bestStreak,'Beste Serie','is-gold')+
    card(NI.cal(),s.daily,'Tagesrätsel gelöst','is-blue')+card(NI.starFlat(),s.dailyPerfect,'Tagesrätsel 3★','is-gold'));
  const sizes=el('div','nn-grp nn-st-sizes',`<div class="nn-st-sizes-h"><span>Größe</span><span>Gelöst</span><span>Ø Zeit</span><span>Best</span></div>`+
    s.bySize.map(r=>`<div class="nn-st-size"><b>${r.N}×${r.N}</b><span>${r.solved}/${r.total}</span><span>${f(r.avg)}</span><span>${f(r.best)}</span></div>`).join(''));
  const wrap=el('div','nn-scroll');wrap.append(hero,grid,sizes);
  return [hdr,wrap];
}
// --- Regeln & Tipps ---
function rulesCard(){
  const c=el('div','nn-rules');
  const rows=[['✦','Alle Tiere <b>sitzen</b>. In jeder <b>Reihe</b>, jeder <b>Spalte</b> und jeder <b>Farbe</b> ist genau <b>ein</b> Tier das richtige.'],
    ['✦','Richtige Tiere berühren sich <b>nie</b> – auch nicht schräg.'],
    ['●','<b>Doppeltipp</b> (2× schnell tippen) aufs richtige Tier: Es gräbt ein <b>Loch</b> und verschwindet darin. Alle Tiere in seiner Reihe, Spalte und rundherum rennen hinterher.'],
    ['≋','<b>Wischen</b> (oder kurz <b>antippen</b>) schließt Tiere aus, die es nicht sein können: Sie <b>stehen auf</b> – kostenlos. Antippen setzt ein stehendes Tier wieder hin.'],
    ['♥','Ein <b>Doppeltipp</b> aufs falsche Tier kostet ein <b>Herz</b> – das richtige wegwischen oder antippen auch. Ohne Herzen: nochmal!']];
  c.innerHTML=rows.map(([i,t])=>`<p><span class="sd-rule-ico">${i}</span><span>${t}</span></p>`).join('');
  return c;
}
function rulesScreen(){
  const hdr=el('div','nn-hdr',`<button type="button" class="nn-rb nn-glass" id="btn-rules-back" aria-label="Zurück zum Start">${NI.back()}</button><h2>So geht’s</h2>`);
  hdr.querySelector('button').addEventListener('click',()=>{tap();showHome('home');});
  const card=el('div','nn-grp nn-pad');card.append(rulesCard());
  const T=P.TARGET_S,tips=el('div','nn-grp nn-pad nn-tips',`<h3>Sterne &amp; Zeit</h3><p><b>3 Sterne:</b> ohne Fehler und unter der Zielzeit (5×5 ${fmtTime(T[5]*1000)}, 6×6 ${fmtTime(T[6]*1000)}, 7×7 ${fmtTime(T[7]*1000)}, 8×8 ${fmtTime(T[8]*1000)}).</p><p><b>Rückgängig</b> nimmt Züge zurück – verlorene Herzen bleiben weg.</p><p><b>Tagesrätsel:</b> Jeden Tag eins, für alle gleich. Löse es täglich für deine Serie.</p>`);
  const ms=el('div','nn-grp nn-missions');
  for(const l of levels.filter(x=>x.guide)){
    const open=l.id<=store.unlocked,r=el('button','nn-row'+(open?'':' is-locked'),`<span class="nn-ic" style="--c:#ffcf5a;--b:#ffcf5a26">${open?NI.play():NI.lock()}</span><span class="nn-row-t">Mission ${l.id} spielen<small>${MISSION_SUB[l.guide]||''}</small></span><small aria-hidden="true">›</small>`);
    r.type='button';r.disabled=!open;r.addEventListener('click',()=>{tap();startLevel(l.id);});ms.append(r);
  }
  const wrap=el('div','nn-scroll');wrap.append(card,tips,ms);
  return [hdr,wrap];
}
const msToMidnight=()=>{const now=new Date(),p=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Berlin',hour:'numeric',minute:'numeric',second:'numeric',hourCycle:'h23'}).formatToParts(now),g=t=>+p.find(x=>x.type===t).value;return (24*3600-(g('hour')*3600+g('minute')*60+g('second')))*1000;};
function fmtLeft(ms){const m=Math.max(1,Math.round(ms/60000)),h=Math.floor(m/60);return h?`${h} Std. ${m%60} Min.`:`${m} Min.`;}
function streakBox(streak,best,grew){
  const d=el('div','sd-streak'+(grew?' is-grew':'')+(streak?'':' is-out'));
  d.innerHTML=`<span class="sd-streak-flame">${flameIcon(streak>0)}</span><span class="sd-streak-text"><span><b>${streak} ${dayWord(streak)}</b> in Folge</span><small>Rekord: ${best} ${dayWord(best)}</small></span>`;
  return d;
}
function showDailyDone(key){
  const res=store.daily.done[key];
  const st=el('div','sd-stars sd-stars-static',[0,1,2].map(i=>`<i class="${i<res.stars?'on':''}">${starIcon()}</i>`).join(''));
  const p=el('p','sd-center',`Heute schon gelöst – in <b>${fmtTime(res.ms)}</b>.<br>Neues Rätsel in ${fmtLeft(msToMidnight())}.`);
  openDialog([ribbon('Tagesrätsel'),st,streakBox(curStreak(),store.daily.best||0,false),p,
    button({label:'Nochmal spielen',icon:'retry',color:'aw-orange',id:'btn-daily-again',action:()=>startDaily(key)}),
    button({label:'Zurück',icon:'back',color:'aw-slate',size:'aw-small',id:'btn-daily-close',action:closeDialog})],'daily');
}
// --- Einstellungen (Bottom-Sheet) ---
const sheetVeil=$('sheet-veil'),sheet=$('sheet');
$('sheet-close').innerHTML=NI.close();
[['sound-toggle','sound'],['vibe-toggle','vibe'],['time-toggle','clock'],['btn-rules','cap'],['btn-share','share'],['btn-wipe','undo']].forEach(([id,ico])=>{$(id).querySelector('.nn-ic').innerHTML=NI[ico]();});
function openSheet(){
  const s=stats();
  $('sheet-stats').innerHTML=`<div><b>${s.stars}</b><span>Sterne</span></div><div><b>${s.streak}</b><span>Serie</span></div><div><b>${s.avg==null?'–':fmtTime(s.avg)}</b><span>Ø Zeit</span></div>`;
  $('vibe-toggle').hidden=!haptics.supported;syncSound();syncVibe();syncTime();
  sheetVeil.hidden=false;sheetVeil.classList.remove('is-closing');tabsEl.querySelector('[data-tab="settings"]').classList.add('is-on');
  requestAnimationFrame(()=>$('sheet-close').focus({preventScroll:true}));
}
function closeSheet(now){
  if(sheetVeil.hidden)return;tabsEl.querySelector('[data-tab="settings"]').classList.remove('is-on');
  if(now||reduceMotion.matches){sheetVeil.hidden=true;return;}
  sheetVeil.classList.add('is-closing');setTimeout(()=>{if(sheetVeil.classList.contains('is-closing')){sheetVeil.hidden=true;sheetVeil.classList.remove('is-closing');}},200);
}
$('sheet-close').addEventListener('click',()=>{tap();closeSheet();});
sheetVeil.addEventListener('pointerdown',e=>{if(e.target===sheetVeil){e.preventDefault();closeSheet();}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!sheetVeil.hidden)closeSheet();});
const soundBtn=$('sound-toggle');
const syncSound=()=>soundBtn.setAttribute('aria-pressed',String(sound.enabled));
soundBtn.addEventListener('click',()=>{soundProxy.click();syncSound();if(sound.enabled)tap();});
syncSound();
// Vibration an/aus (only where the device can vibrate: Android browsers, later the native shell; iOS Safari can't)
const vibeBtn=$('vibe-toggle');vibeBtn.hidden=!haptics.supported;
const syncVibe=()=>{const on=store.settings.vibration!==false;vibeBtn.setAttribute('aria-pressed',String(on));vibeBtn.setAttribute('aria-label',on?'Vibration an':'Vibration aus');};
vibeBtn.addEventListener('click',()=>{try{sound.unlock?.();}catch{}store.settings.vibration=store.settings.vibration===false;save();syncVibe();sfx('land',2);buzz('light');});
syncVibe();
// Zeit anzeigen: hides the HUD timer only (time still counts for stars and best times)
const timeBtn=$('time-toggle');
const syncTime=()=>{const on=store.settings.showTime!==false;timeBtn.setAttribute('aria-pressed',String(on));document.documentElement.classList.toggle('sd-no-timer',!on);};
timeBtn.addEventListener('click',()=>{tap();store.settings.showTime=store.settings.showTime===false;save();syncTime();});
syncTime();
$('btn-rules').addEventListener('click',()=>{tap();showHome('rules');});
const SHARE_URL='https://saschahoffmannsh-gif.github.io/squishdoku/';
let toastTimer=0;
function toast(text){const t=$('toast');t.textContent=text;t.hidden=false;t.classList.remove('is-in');void t.offsetWidth;t.classList.add('is-in');clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true;},2600);}
async function copyText(text){
  try{await navigator.clipboard.writeText(text);return true;}catch{}
  try{const a=el('textarea');a.value=text;a.setAttribute('readonly','');a.style.cssText='position:fixed;opacity:0;top:0;left:0';document.body.append(a);a.select();const ok=document.execCommand('copy');a.remove();return ok;}catch{return false;}
}
$('btn-share').addEventListener('click',async()=>{
  tap();const data={title:'SquishDoku',text:'Spiel mit mir SquishDoku – 2× tippen, buddeln, ab ins Loch! Jeden Tag ein neues Tagesrätsel.',url:SHARE_URL};
  if(navigator.share){try{await navigator.share(data);return;}catch(e){if(e?.name==='AbortError')return;}}
  toast(await copyText(SHARE_URL)?'Link kopiert – schick ihn deinen Freunden!':SHARE_URL);
});
$('btn-wipe').addEventListener('click',()=>{
  tap();closeSheet(true);
  openDialog([ribbon('Zurücksetzen?'),el('p','sd-center','Alle Sterne, Bestzeiten, freigeschalteten Level und deine Tagesrätsel-Serie werden <b>gelöscht</b>. Das lässt sich nicht rückgängig machen.'),
    button({label:'Ja, alles löschen',icon:'retry',color:'aw-red',id:'btn-wipe-yes',action:wipeProgress}),
    button({label:'Abbrechen',icon:'back',color:'aw-slate',size:'aw-small',id:'btn-wipe-no',action:()=>{closeDialog();openSheet();}})],'confirm');
});
function wipeProgress(){
  const keep={...store.settings};for(const k of Object.keys(store))delete store[k];Object.assign(store,baseStore(),{settings:keep});
  save();showHome('home');toast('Fortschritt zurückgesetzt');
}

// ---------- Spiel ----------
const game=$('game'),stage=$('stage'),fx=$('fx');
$('btn-back').innerHTML=NI.back();$('btn-reset').innerHTML=NI.retry();
const undoBtn=$('btn-undo');undoBtn.innerHTML=UNDO;$('timer').querySelector('i').innerHTML=CLOCK;
let board=null,S=null;
let tut=null,rulesBar=null,tipTimer=0;
// Regel-Chip antippen: Mini-Animation + Erklärung kurz unten statt des Tipps
function ruleTip(rule){clearTimeout(tipTimer);if(!S)return;if(!rule){$('hint').innerHTML=hintFor(S.id);return;}
  $('hint').innerHTML=rule.tip;tipTimer=setTimeout(()=>{if(S)$('hint').innerHTML=hintFor(S.id);},3800);}
function ensureBoard(){if(!board){board=createBoard3D($('host'));bindInput();
  if(TUBE)board.onTubeLit=()=>{sfx('magic');setTimeout(()=>sfx('star',3),120);buzz('big');};
  board.onFx=(kind,r,c)=>{if(!S||game.hidden)return;const W=FX_WORDS[kind];if(!W)return;
    comicPow(W[(Math.random()*W.length)|0],r,c,kind);if(kind==='plop'){sfx('bubble');buzz('light');}else if(kind==='bonk'){sfx('squish',.7);}};
  tut=createTutorial({stage,board,getS:()=>S});tut.stop();
  rulesBar=createRulesBar($('rulesbar'),{store,save:()=>save(),onTip:ruleTip});window.addEventListener('resize',()=>requestAnimationFrame(placePlate));}return board;}
function placePlate(){if(!board||game.hidden||!$('plate'))return;const r=board.frameRect(),p=$('plate'),pad=r.width*.012;Object.assign(p.style,{left:`${r.left-pad}px`,top:`${r.top-pad}px`,width:`${r.width+2*pad}px`,height:`${r.height+2*pad}px`});}

// ---------- Werbung (wie Squish Attack: ad-pacing + native-ads; im Browser Dummy) ----------
const adPacing=createAdRhythm(); // Zwischenwerbung nach Level 5, 8, 11, … (src/ad-rhythm.mjs)
const adUI=createAdUI({sound,haptics,onAdStart:()=>{try{sound.pause();crumble.stop();}catch{}},onAdEnd:()=>{try{sound.resume();}catch{}}});
let starting=false;
// Zwischenwerbung nur zwischen zwei Runden: fällig nach Level 5, 8, 11, …, gezeigt beim Start der nächsten Runde.
// Das Tagesrätsel läuft im selben Takt wie ein normales Level (Sieg zählt, Zwischenwerbung nur beim Start).
async function startLevel(id,L=levels[id-1]){
  if(starting||!L)return;
  // In den Missionen mit Anleitung (Level 1–6) wird nie Werbung gezeigt
  if(!L.guide&&adPacing.takeInterstitial()){starting=true;closeDialog();try{await adUI.interstitial();}catch{}finally{starting=false;}}
  beginLevel(id,L);
}
async function startDaily(key=todayKey()){
  if(starting)return;
  let L=dailyCache.get(key);
  if(!L){starting=true;const b=$('btn-daily');b?.classList.add('is-loading');
    try{L=await dailyPuzzle(key);}catch{L=null;}finally{starting=false;b?.classList.remove('is-loading');}
    if(!L)return;}
  return startLevel('daily',L);
}
const restart=()=>{if(!S)return;if(S.L.daily)startDaily(S.L.daily);else startLevel(S.id);};
function setLevelCard(id,L){
  adLabel();
  $('lvl-kind').textContent=L.daily?'TAGESRÄTSEL':'LEVEL';$('lvl-num').textContent=L.daily?'':id;
  $('lvl-name').textContent=L.daily?dayLabel(L.daily):L.label;$('level-card').classList.toggle('is-daily',!!L.daily);
}
function beginLevel(id,L=levels[id-1]){
  home.hidden=true;document.documentElement.classList.remove('home-open');game.hidden=false;closeDialog();
  if(!board&&!beginLevel.deferred){beginLevel.deferred=true;
    // First level of the session: WebGL setup + shader linking take a moment on a phone. Show the
    // game screen first (the tap answers at once), build the table right after that frame is painted.
    setLevelCard(id,L);$('glow-total').textContent=L.N;$('glow-count').textContent=0;$('timer-text').textContent='0:00';
    $('hint').innerHTML=hintFor(id);
    starting=true;new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0))).then(()=>{starting=false;if(!game.hidden)beginLevel(id,L);});
    return;
  }
  ensureBoard();
  S={L,id,N:L.N,state:Array.from({length:L.N},()=>Array(L.N).fill('normal')),hearts:HEARTS,glow:0,done:false,locked:false,hist:[],ms:0,tRun:false};
  board.build(L,g=>L.colors[g]);
  for(const [r,c] of L.prePopped||[]){S.state[r][c]='popped';board.vanish(r,c);} // optional: schon leeres Glas
  S.fixed=new Set((L.prePopped||[]).map(([r,c])=>r*L.N+c));
  setLevelCard(id,L);
  $('glow-total').textContent=L.N;
  $('hint').innerHTML=hintFor(id);clearTimeout(tipTimer);
  rulesBar.setLevel(L);
  renderHearts();renderProgress();renderAdTip();renderTimer(true);renderUndo();
  if(L.guide)tut.start(S);else tut.stop();
  requestAnimationFrame(()=>requestAnimationFrame(placePlate));setTimeout(placePlate,120);
}
function renderHearts(){
  const h=$('hearts');h.replaceChildren();for(let i=0;i<HEARTS;i++){const d=document.createElement('span');d.className='sd-heart'+(i>=S.hearts?' is-lost':'');d.innerHTML=HEART;h.append(d);}
  h.setAttribute('aria-label',`${S.hearts} Herzen`);
}
function renderProgress(){$('glow-count').textContent=S.glow;renderAdTip();}

// ---------- Zeit: läuft nur, solange du wirklich spielst ----------
// pauses while the app is in the background, a dialog/ad is open or the menu is shown
let tLast=performance.now(),tShown=-1;
const timerRuns=()=>!!S&&!S.locked&&!game.hidden&&!document.hidden&&$('veil').hidden&&!adUI.isOpen;
function tick(){
  const now=performance.now(),run=timerRuns();
  if(S&&run&&S.tRun)S.ms+=Math.min(now-tLast,1000);
  if(S)S.tRun=run;tLast=now;renderTimer();
}
function renderTimer(force){if(!S)return;const sec=Math.floor(S.ms/1000);if(sec===tShown&&!force)return;tShown=sec;$('timer-text').textContent=fmtTime(S.ms);}
setInterval(tick,250);
document.addEventListener('visibilitychange',()=>{tick();document.documentElement.classList.toggle('nn-paused',document.hidden);});

// ---------- Rückgängig ----------
// One step = one player action: lighting a squish, switching it off again, a whole swipe (all squishes it
// popped) or tapping a popped squish back. Wrong moves change nothing on the board and are no step:
// a lost heart stays lost (otherwise undo would make mistakes free). Not in the guided missions.
const canUndo=()=>!!S&&!S.locked&&!S.L.guide&&S.hist.length>0;
function renderUndo(){const off=!canUndo();undoBtn.disabled=off;undoBtn.setAttribute('aria-disabled',String(off));}
function pushStep(step){S.hist.push(step);if(S.hist.length>200)S.hist.shift();renderUndo();return step;}
function undo(){
  if(!canUndo()||tut?.blocking)return false;
  const a=S.hist.pop(),st=(r,c)=>S.state[r][c];
  if(a.t==='glow'){if(st(a.r,a.c)==='glow')unfindAt(a.r,a.c);}
  else if(a.t==='unglow'){if(st(a.r,a.c)==='normal')findAt(a.r,a.c);}
  else if(a.t==='pop'){for(const [r,c] of a.cells.slice().reverse())if(st(r,c)==='popped'&&!S.fixed?.has(r*S.N+c)&&board.goneInto(r,c)<0){S.state[r][c]='normal';board.restore(r,c);}}
  else if(a.t==='restore'){if(st(a.r,a.c)==='normal'){S.state[a.r][a.c]='popped';board.pop(a.r,a.c,{power:1.6});if(!TUBE)crumble.play();}}
  renderProgress();renderUndo();sfx('tap');buzz('undo');tut.changed();
  if(!reduceMotion.matches)undoBtn.animate([{transform:'rotate(0)'},{transform:'rotate(-40deg)'},{transform:'rotate(0)'}],{duration:320,easing:'cubic-bezier(.3,1.6,.5,1)'});
  checkSolved();
  return true;
}
undoBtn.addEventListener('click',()=>{try{sound.unlock?.();}catch{}undo();});
// Tipp per Werbung: beliebig oft je Level, jeder Clip enthüllt einen weiteren richtigen Squish,
// bis alle leuchten. Gemerkt wird je Level, wie viele Tipps genutzt wurden.
const adTip=$('btn-adtip');adTip.innerHTML=`<i>${AD_ICON_SVG}</i><span>Tipp per Werbung</span>`;const adLabel=()=>{adTip.querySelector('span').textContent=pick(AD_LABELS);};
function renderAdTip(){if(!S)return;const off=S.locked||S.glow>=S.N||!!S.L.guide;adTip.disabled=off;adTip.setAttribute('aria-disabled',String(off));}
async function useAdTip(){
  if(!S||S.locked||S.glow>=S.N||adUI.isOpen||S.L.guide)return;
  tap();const s0=S,left=S.N-S.glow;
  const ok=await adUI.offerReveal({left});
  if(!ok||S!==s0||S.locked||S.glow>=S.N)return;
  const rows=[];for(let r=0;r<S.N;r++)if(S.state[r][S.L.solution[r]]!=='glow')rows.push(r);
  const r=rows[Math.floor(Math.random()*rows.length)],c=S.L.solution[r];
  if(!S.L.daily){store.revealed[S.id]=(store.revealed[S.id]||0)+1;save();}
  revealAt(r,c);
}
adTip.addEventListener('click',()=>void useAdTip());
function revealAt(r,c){
  if(S.state[r][c]==='popped'&&board.goneInto(r,c)<0)S.state[r][c]='normal',board.restore(r,c);
  const p=board.screenOf(r,c),f=document.createElement('div');f.className='sd-reveal';
  f.style.cssText=`left:${p.x}px;top:${p.y}px;--s:${p.size*2.6}px`;f.innerHTML='<i></i><i></i><b></b>';fx.append(f);setTimeout(()=>f.remove(),1300);
  board.wobble(r,c,1);if(TUBE)sfx('star',3);
  setTimeout(()=>{if(S&&S.state[r][c]!=='glow')glowAt(r,c,false);},260); // a paid hint is no undo step
}
const isSol=(r,c)=>S.L.solution[r]===c;
const regionOf=(r,c)=>S.L.regions[r].charCodeAt(c)-97;

function loseHeart(r,c){
  S.hearts=Math.max(0,S.hearts-1);
  const hearts=[...$('hearts').children];const h=hearts[S.hearts];if(h){h.classList.add('is-lost');}
  $('hearts').setAttribute('aria-label',`${S.hearts} Herzen`);
  const p=board.screenOf(r,c),f=document.createElement('div');f.className='sd-float';f.innerHTML=HEART.replace('#ff3b4e','#ff3b4e');f.style.left=p.x+'px';f.style.top=p.y+'px';fx.append(f);setTimeout(()=>f.remove(),1000);
  if(!reduceMotion.matches){stage.classList.remove('is-shake');void stage.offsetWidth;stage.classList.add('is-shake');}
  buzz('wrong');
  if(S.hearts===0){S.locked=true;renderUndo();loseTO=setTimeout(showLose,900);}
}
function wrongAt(r,c){board.wrong(r,c);if(TUBE){sfx('land',2);sfx('squish');}loseHeart(r,c);if(tut.active)tut.ouch();}
function popAt(r,c,opts){if(S.state[r][c]!=='normal')return false;S.state[r][c]='popped';board.pop(r,c,opts);return true;}
function checkSolved(){if(S.glow===S.N&&!S.done){tick();S.done=true;S.locked=true;renderUndo();setTimeout(win,Math.max(700,(S.digUntil||0)-performance.now()));}} // a find: let the dig, the drop and the run-in play out first
// "Andersrum" (w23): a correct find digs a burrow on its field; every animal in the same row, the same column and the
// 8 neighbouring fields (diagonals too, already standing ones included; NOT the rest of the colour region) stands up,
// runs into the hole and is gone – those fields count as excluded. Other found animals stay; nothing else changes.
function burrowSet(r,c){
  const out=[],N=S.N,seen=new Set();
  const add=(rr,cc)=>{if(rr<0||cc<0||rr>=N||cc>=N||(rr===r&&cc===c))return;const k=rr*N+cc;if(seen.has(k))return;seen.add(k);
    if(S.state[rr][cc]==='glow'||board.goneInto(rr,cc)>=0)return;out.push([rr,cc]);};
  for(let k=0;k<N;k++){add(r,k);add(k,c);}
  for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++)add(r+dr,c+dc);
  return out;
}
function findAt(r,c){
  const ran=burrowSet(r,c),auto=ran.filter(([rr,cc])=>S.state[rr][cc]==='normal');
  for(const [rr,cc] of auto)S.state[rr][cc]='popped';
  S.state[r][c]='glow';S.glow++;S.digUntil=performance.now()+Math.min(6600,5400+60*ran.length);board.glow(r,c,true);board.burrow(r,c,ran);   // w26: dig, dive, feet, PLOPP (2.3 s), then the run-ins (set off at +.35 s, ~28% slower than w25) and their leap: the last one is in by ~5.7 s
  return (S.burrow||={})[r*S.N+c]={ran,auto};
}
function unfindAt(r,c){
  const b=S.burrow?.[r*S.N+c]||{ran:[],auto:[]};delete S.burrow?.[r*S.N+c];
  S.state[r][c]='normal';S.glow--;board.glow(r,c,false);
  board.unburrow(b.ran.filter(([rr,cc])=>board.goneInto(rr,cc)===r*S.N+c));
  for(const [rr,cc] of b.auto)if(S.state[rr][cc]==='popped'&&!S.fixed?.has(rr*S.N+cc)){S.state[rr][cc]='normal';board.restore(rr,cc);}
}
function glowAt(r,c,record=true){
  findAt(r,c);if(record)pushStep({t:'glow',r,c});renderProgress();if(TUBE)sfx('magic');buzz('light');
  checkSolved();
  tut.changed();
}
function unglowAt(r,c){unfindAt(r,c);pushStep({t:'unglow',r,c});renderProgress();if(TUBE)sfx('tap');buzz('tap');tut.changed();}
// w23: a short tap is exactly a one-field swipe (swipeCell): a wrong animal stands up for free, the correct one is never excluded

function restoreAt(r,c){if(S.fixed?.has(r*S.N+c))return;S.state[r][c]='normal';pushStep({t:'restore',r,c});tut.changed();board.restore(r,c);if(TUBE)sfx('tap');buzz('tap');}

// Wischen über einen Squish
function swipeCell(r,c,stroke){
  const st=S.state[r][c];
  if(st!=='normal')return;
  if(isSol(r,c)){if(!stroke.wrong.has(r*S.N+c)){stroke.wrong.add(r*S.N+c);wrongAt(r,c);}return;}
  // wobble -> swell -> pop (the pop sound and buzz land on the actual burst)
  if(S.state[r][c]!=='normal')return;S.state[r][c]='popped';tut.changed();
  (stroke.step||=pushStep({t:'pop',cells:[]})).cells.push([r,c]); // the whole swipe is one undo step
  if(TUBE)sfx('squish');buzz('tap');
  board.popSequence(r,c,{onPop:()=>{if(TUBE)sfx('land');else crumble.play();buzz('pop');}});
}
// w23 (Sascha: "anstatt gedrückt halten 2 mal tippen"): a single tap acts at once (a wrong animal stands up for free, a standing one
// sits back down); a second tap on the same animal within DBL_MS takes the first one back (no undo step, no flicker) and finds it.
// Only a single tap on the RIGHT animal waits DBL_MS before it costs its heart, so the first half of a double tap never hurts.
let lastTap=null,tapPt=null,tapTs=null,charged=null,loseTO=0;
// w23: pair the two taps by their EVENT time (e.timeStamp), not by when the busy main thread got to handle them: under load the
// second tap of a double tap can be handled seconds later, and the pending heart charge of tap 1 must not count then.
const evGap=(a,b)=>a!=null&&b!=null?b-a:null;
function refundCharge(r,c,ts){const C=charged;charged=null;if(!C||C.S!==S||C.r!==r||C.c!==c)return false;
  const d=evGap(C.ts,ts);if(d==null||d<0||d>DBL_MS)return false;
  if(S.hearts<3){S.hearts++;const h=[...$('hearts').children][S.hearts-1];if(h)h.classList.remove('is-lost');$('hearts').setAttribute('aria-label',`${S.hearts} Herzen`);}
  if(S.locked&&!S.done&&S.hearts>0){clearTimeout(loseTO);S.locked=false;renderUndo();}
  return true;}
function commitTap(){const L=lastTap;lastTap=null;if(L){clearTimeout(L.timer);L.commit?.();}}
// w23: the dig camera may move between the two taps of a double tap, so the same screen spot can pick a different cell on tap 2.
// The target is locked to the cell picked on tap 1: tap 2 counts if it picks that cell, or if it lands within ~0.45 cell of tap 1 on screen.
function doubleTap(r,c,x,y,ts){const L=lastTap;
  if((!L||!L.dbl)&&charged){ // tap 1 of a double tap was already charged as a single tap (handled late): take the charge back
    const C=charged,same=C.r===r&&C.c===c,near=x!=null&&C.x!=null&&Math.hypot(x-C.x,y-C.y)<=Math.max(12,(C.size||0)*.45);
    if((same||near)&&refundCharge(C.r,C.c,ts)){holdFire(C.r,C.c);return true;}charged=null;}
  if(!L||!L.dbl||L.S!==S)return false;
  const dg=evGap(L.ts,ts);if(dg!=null?dg>DBL_MS:performance.now()-L.t>DBL_MS)return false;
  const same=L.r===r&&L.c===c,near=x!=null&&L.x!=null&&Math.hypot(x-L.x,y-L.y)<=Math.max(12,(L.size||0)*.45);
  if(!same&&!near)return false;
  const tr=L.r,tc=L.c;lastTap=null;clearTimeout(L.timer);L.undo?.();holdFire(tr,tc);return true;}
function tapAt(r,c,stroke=null,pt=null,ts=null){tapPt=pt;tapTs=ts;
  if(!S||S.locked)return;
  if(doubleTap(r,c,pt?.x,pt?.y,ts))return 'double';
  charged=null;commitTap();
  const st=S.state[r][c],now=performance.now(),S0=S;stroke||={wrong:new Set(),seen:new Set()};
  if(st==='popped'){if(board.goneInto(r,c)<0)restoreAt(r,c);lastTap={ts:tapTs,x:tapPt?.x,y:tapPt?.y,size:tapPt?board.screenOf(r,c).size:0,r,c,t:now,S:S0,dbl:false};return 'restore';}
  if(st==='glow'){lastTap={ts:tapTs,x:tapPt?.x,y:tapPt?.y,size:tapPt?board.screenOf(r,c).size:0,r,c,t:now,S:S0,dbl:true};return 'found';}
  if(st!=='normal')return;
  if(isSol(r,c)){const commit=()=>{if(S===S0&&!S.locked&&S.state[r][c]==='normal')swipeCell(r,c,stroke);};
    lastTap={ts:tapTs,x:tapPt?.x,y:tapPt?.y,size:tapPt?board.screenOf(r,c).size:0,r,c,t:now,S:S0,dbl:true,commit,timer:setTimeout(()=>{if(lastTap?.commit===commit)lastTap=null;const h0=S.hearts;commit();if(S.hearts<h0)charged={x:tapPt?.x,y:tapPt?.y,size:tapPt?board.screenOf(r,c).size:0,r,c,ts:tapTs,S:S0};},DBL_MS)};return 'wait';}
  swipeCell(r,c,stroke);const step=stroke.step;
  lastTap={ts:tapTs,x:tapPt?.x,y:tapPt?.y,size:tapPt?board.screenOf(r,c).size:0,r,c,t:now,S:S0,dbl:true,undo:()=>{if(S!==S0||S.state[r][c]!=='popped')return;
    if(step&&S.hist[S.hist.length-1]===step)S.hist.pop();S.state[r][c]='normal';board.restore(r,c);renderUndo();tut.changed();}};
  return 'stand';
}
function holdFire(r,c){
  const st=S.state[r][c];
  if(st==='glow'){unglowAt(r,c);return;}
  if(st==='popped')return;
  if(isSol(r,c))glowAt(r,c);else wrongAt(r,c);
}

// ---------- Eingabe: Doppeltipp = Finden, Tipp/Wischen = Aufstehen ----------
// Kein Ladering: Rückmeldung beim Tippen gibt nur das Tier selbst (es wird eingedrückt).
const showRing=()=>{},hideRing=()=>{};
function bindInput(){
  const host=$('host');let g=null;
  host.addEventListener('pointerdown',e=>{
    if(!S||S.locked||g||tut?.blocking)return;
    // w26: the dig camera push-in is gone; pick() raycasts through the live camera
    const hit=board.pick(e.clientX,e.clientY);if(!hit)return;
    e.preventDefault();host.setPointerCapture?.(e.pointerId);
    try{sound.unlock?.();}catch{}
    const {r,c}=hit;
    g={id:e.pointerId,r,c,x:e.clientX,y:e.clientY,t:e.timeStamp,mode:'pending',last:{r,c},lx:e.clientX,ly:e.clientY,stroke:{wrong:new Set(),seen:new Set([r*S.N+c])}};
    // the second tap of a double tap fires on touch-down already (no waiting for the finger to lift)
    if(doubleTap(r,c,e.clientX,e.clientY,e.timeStamp)){g.mode='double';return;}
    if(S.state[r][c]!=='popped'){board.press(r,c);showRing(r,c);if(TUBE)sfx('squish');}
  });
  host.addEventListener('pointermove',e=>{
    if(!g||e.pointerId!==g.id||!S)return;
    const moved=Math.hypot(e.clientX-g.x,e.clientY-g.y);
    if(g.mode==='pending'){
      const hit=board.pick(e.clientX,e.clientY);
      const left=hit&&(hit.r!==g.r||hit.c!==g.c)&&moved>6; // the pressed squish shrinks under the finger
      if(moved>14||left){
        hideRing(false);board.release(g.r,g.c);commitTap();
        g.mode='swipe';if(!S.locked)swipeCell(g.r,g.c,g.stroke);
      }else{const w=board.worldOf(e.clientX,e.clientY),w0=board.worldOf(g.x,g.y);if(w&&w0)board.drag(g.r,g.c,w.x-w0.x,w.z-w0.z);}
    }
    if(g.mode==='swipe'&&!S.locked){
      // Strecke abtasten, damit schnelle Wischer keine Squishs überspringen
      const steps=Math.max(1,Math.ceil(Math.hypot(e.clientX-g.lx,e.clientY-g.ly)/8));
      for(let i=1;i<=steps&&!S.locked;i++){
        const x=g.lx+(e.clientX-g.lx)*i/steps,y=g.ly+(e.clientY-g.ly)*i/steps,hit=board.pick(x,y);
        if(!hit)continue;const key=hit.r*S.N+hit.c;
        if(!g.stroke.seen.has(key)){
          g.stroke.seen.add(key);
          const w=board.worldOf(x,y),w0=board.worldOf(g.lx,g.ly);
          if(w&&w0)board.brush(hit.r,hit.c,(w.x-w0.x)*.6,(w.z-w0.z)*.6);
          swipeCell(hit.r,hit.c,g.stroke);
        }
      }
    }
    g.lx=e.clientX;g.ly=e.clientY;
  });
  const end=e=>{
    if(!g||e.pointerId!==g.id)return;
    if(g.mode==='pending'&&S&&!S.locked){
      hideRing(false);board.release(g.r,g.c);
      const dt=e.timeStamp-g.t;
      if(e.type==='pointerup'&&dt<TAP_MS)tapAt(g.r,g.c,g.stroke,{x:g.x,y:g.y},g.t);
    }else if(g.mode==='pending'){hideRing(false);board.release(g.r,g.c);}
    g=null;
  };
  host.addEventListener('pointerup',end);host.addEventListener('pointercancel',end);
  host.addEventListener('contextmenu',e=>e.preventDefault());
}

// comic words over the board (w23): the digger's goodbye "PLOP!" and the dirt clod "BONK!"
const PET_LINES=['Hihi, das kitzelt!','Nochmal! Nochmal!','Ich bin der Chef hier.','Der Bär klaut schon wieder Post…','Pssst, der Hase schläft.','Mehr Kraulen, weniger Grübeln!','Ich hab ein Loch gegraben. Für dich.','Quiiiek!'],PET_HELLO=['Na, Lust auf Buddeln?','Da bist du ja!','Heute schon geknobelt?','Ich hab dich vermisst! Ein bisschen.'];
const FX_WORDS={plop:['PLOPP!','PLOP!','Blubb!','Fump!','Schwupp!'],bonk:['BONK!','Tock!','Autsch!','Dong!','Klonk!']};
function comicPow(word,r,c,kind){const p=board.screenOf(r,c),f=document.createElement('div');f.className='sd-pow is-'+kind;f.textContent=word;
  f.style.left=p.x+'px';f.style.top=Math.max(8,p.y-p.size*(kind==='bonk'?.7:.95))+'px';if(kind==='plop')f.style.left=(p.x+p.size*.32)+'px';f.style.setProperty('--rot',((Math.random()*24-12)|0)+'deg');fx.append(f);setTimeout(()=>f.remove(),kind==='plop'?760:950);}
// ---------- Sieg / Niederlage ----------
async function win(){
  const id=S.id,L=S.L,ms=Math.round(S.ms),stars=starsFor(L,S.hearts,ms),daily=L.daily;
  adPacing.levelWon(daily?null:id,!L.guide); // Werbe-Takt nach Levelnummer: fällig nach Level 5, 8, 11, …; Tagesrätsel macht keine fällig
  let prevBest,dailyRes=null;
  if(daily){prevBest=store.daily.done[daily]?.ms;dailyRes=recordDaily(daily,stars,ms,S.hearts);}
  else{prevBest=P.recordLevel(store,id,stars,ms).prevTime;store.unlocked=Math.max(store.unlocked,Math.min(levels.length,id+1));}
  save();
  const newBest=prevBest!=null&&ms<prevBest;
  sfx('record');buzz('win');if(!TUBE)board?.celebrate?.();
  // Jubel-Welle über die leuchtenden Squishs
  if(TUBE)board.celebrate();
  else for(let r=0;r<S.N;r++){const c=L.solution[r];setTimeout(()=>board.wobble(r,c,.8),r*70);}
  const rect=board.boardRect();confetti.burst(rect,{reduced:reduceMotion.matches});
  const s0=S;await wait(1100);
  if(S!==s0||game.hidden)return; // left the level meanwhile
  const last=!daily&&id===levels.length;
  const items=[ribbon(last?'Alles geschafft!':daily?'Tagesrätsel!':L.guide?'Geschafft!':pick(WIN_TITLES))];
  const st=document.createElement('div');st.className='sd-stars';st.innerHTML=[0,1,2].map(()=>`<i>${starIcon()}</i>`).join('');items.push(st);
  // Zeit + Bestzeit
  const best=daily?store.daily.done[daily].ms:store.times[id];
  const tm=document.createElement('div');tm.className='sd-result'+(newBest?' is-best':'');tm.id='win-time';
  tm.innerHTML=`<span class="sd-res-time"><i>${CLOCK}</i><b>${fmtTime(ms)}</b></span>`+(newBest?'<span class="sd-res-badge">Neue Bestzeit!</span>':prevBest!=null?`<span class="sd-res-best">Bestzeit ${fmtTime(best)}</span>`:'');
  items.push(tm);
  if(daily)items.push(streakBox(curStreak(),store.daily.best||0,dailyRes.grew));
  const p=document.createElement('p');p.className='sd-center';
  p.innerHTML=L.guide?MISSION_WIN[L.guide]:last?`Alle ${levels.length} Level gelöst – du bist ein SquishDoku-Profi!`
    :stars===3?(daily?'Perfekt – ohne Fehler und flott! Morgen wartet das nächste.':`Level ${id}: perfekt – ohne Fehler und flott!`)
    :`${daily?'Gelöst!':`Level ${id} gelöst.`} Für 3 Sterne: ${P.missingFor3(L,S.hearts,ms)}.`;
  items.push(p);
  if(!L.guide)items.push(el('p','sd-joke',pick(WIN_JOKES)));
  if(daily){
    items.push(button({label:'Super!',icon:'play',color:'aw-green',size:'aw-big',id:'btn-daily-ok',action:()=>showHome('home')}));
    items.push(button({label:'Nochmal',icon:'retry',color:'aw-orange',id:'btn-again',action:()=>startDaily(daily)}));
  }else{
    if(!last)items.push(button({label:'Weiter',icon:'play',color:'aw-green',size:'aw-big',id:'btn-next',action:()=>startLevel(id+1)}));
    items.push(button({label:'Nochmal',icon:'retry',color:'aw-orange',id:'btn-again',action:()=>startLevel(id)}));
    items.push(button({label:'Levels',icon:'grid',color:'aw-slate',size:'aw-small',id:'btn-to-levels',action:()=>showHome('levels')}));
  }
  // a few sparks around the stars (CSS only, positions fixed so it looks placed, not random)
  if(stars>0){const sp=document.createElement('div');sp.className='nn-sparks';sp.setAttribute('aria-hidden','true');
    sp.innerHTML=[[8,20,.5],[22,-2,.9],[48,-14,1.2],[74,-2,.7],[90,22,1.4],[34,70,1.7],[64,72,1.1],[96,60,.3]].map(([x,y,d])=>`<i style="--x:${x}%;--y:${y}%;--dl:${d}s"></i>`).join('');st.append(sp);}
  openDialog(items,'win');st.dataset.stars=stars;
  [...st.children].forEach((s,i)=>{if(i<stars)setTimeout(()=>{s.classList.add('on');sfx('star',i+1);buzz(i===2?'win':'light');},380+i*280);});
}
function showLose(){
  const who=pick(PALS);
  openDialog([ribbon(pick(LOSE_TITLES)),el('p','sd-joke',pick(LOSE_JOKES)(who)),Object.assign(document.createElement('p'),{textContent:'Keine Herzen mehr. Versuch’s gleich nochmal!'}),
    button({label:'Nochmal',icon:'retry',color:'aw-orange',size:'aw-big',id:'btn-retry',action:restart}),
    S.L.daily?button({label:'Zum Start',icon:'back',color:'aw-slate',size:'aw-small',action:()=>showHome('home')}):button({label:'Levels',icon:'grid',color:'aw-slate',size:'aw-small',action:()=>showHome('levels')})],'lose',who);
}
function showRulesDialog(){
  openDialog([ribbon('So geht’s'),rulesCard(),button({label:'Los geht’s',icon:'play',color:'aw-green',size:'aw-big',id:'btn-rules-ok',action:closeDialog})],'rules');
}
function dialogPal(kind,p){const e=el('div','sd-pal is-'+kind);e.setAttribute('aria-hidden','true');
  if(kind==='win'){const ks=[1,2,3,4,5].sort(()=>Math.random()-.5);e.innerHTML=palImg('cheer',ks[0],'is-a')+palImg('cheer',ks[1],'is-b')+palImg('peek',ks[2],'is-c');}
  else if(kind==='lose')e.innerHTML=palImg('faint',(p||pick(PALS)).k,'is-a')+'<i class="sd-dizzy"><b>✦</b><b>✦</b><b>✦</b></i>';
  else e.innerHTML=palImg(kind==='confirm'?'caught':'peek',kind==='confirm'?4:(p||pick(PALS)).k,'is-a');
  return e;}
function openDialog(items,kind,p){tick();const v=$('veil'),d=$('dialog');d.replaceChildren(dialogPal(kind,p),...items);d.dataset.kind=kind;v.hidden=false;}
function closeDialog(){tick();$('veil').hidden=true;const d=$('dialog');d.replaceChildren();delete d.dataset.kind;}

$('btn-back').addEventListener('click',()=>{tap();tut?.stop();showHome(S?.L?.daily?'home':'levels');});
$('btn-reset').addEventListener('click',()=>{tap();restart();});

// ---------- Test-/Debug-Zugriff ----------
window.SquishDoku={crumble,act:{find:(r,c)=>holdFire(r,c),hold:(r,c)=>holdFire(r,c),dbl:(r,c)=>{tapAt(r,c);return tapAt(r,c);},swipe:(r,c)=>{commitTap();swipeCell(r,c,{wrong:new Set(),seen:new Set()});},tap:(r,c)=>tapAt(r,c),flush:()=>commitTap()},adUI,adPacing,get tutorial(){return tut;},get rulesBar(){return rulesBar;},get state(){return S;},get board(){return board;},levels,startLevel,startDaily,dailyPuzzle,showHome,undo,starsFor,targetMs,haptics,get today(){return todayKey();},set today(v){todayOverride=v;},curStreak,get store(){return store;},get holdMs(){return 0;},set holdMs(v){},get dblMs(){return DBL_MS;},set dblMs(v){DBL_MS=v;},get tapMs(){return TAP_MS;},set tapMs(v){TAP_MS=v;},
  reset(){localStorage.removeItem(STORE);store=load();},reload(){store=load();}};
await window.SDBoot?.css; // Ladebildschirm (index.html): Stylesheets laden nicht render-blockierend – erst danach rendern
const startAt=+new URLSearchParams(location.search).get('level');
if(startAt>=1&&startAt<=levels.length)startLevel(startAt);else showHome('home');
// warm the daily table in the background; refresh the card when the day changed while the app slept
setTimeout(()=>loadDailyTable(),1200);
let shownDay=todayKey();
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;const t=todayKey();if(t!==shownDay){shownDay=t;if(!home.hidden&&home.dataset.screen==='home'&&$('veil').hidden)showHome('home');}});
document.documentElement.dataset.ready='1';
