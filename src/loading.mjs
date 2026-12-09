// SquishDoku – Ladebildschirm, Fertig-Ablauf. Der Lader selbst (Fortschritt, Brücke) steht inline in index.html,
// damit er sofort da ist. Hier: Brücke weg, Sonnenaufgang wird Tag, Insel + Logo gleiten exakt auf die Startseite
// (gleiche Bilder), dann ploppen Schilder, Knöpfe und Leisten nacheinander auf – die Szene ist das Startmenü.
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const rectOf=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.width,r.height];};
// Reihenfolge des Aufploppens (Startseite); [Selektor, Drehpunkt]
const POPS=[['#home .nn-top>*','50% 50%'],['#home .is-hot[data-hot="daily"]','50% 100%'],['#home .is-hot[data-hot="levels"]','50% 100%'],
  ['#home .is-hot[data-hot="stats"]','50% 100%'],['#home .is-hot[data-hot="settings"]','50% 100%'],['#home .is-hot[data-hot="play"]','50% 60%'],
  ['#btn-daily','50% 70%'],['#btn-play','50% 60%'],['#tabs','50% 100%']];
const STEP=70,DUR=560;
const SQUASH=[{opacity:0,scale:'.25',easing:'cubic-bezier(.2,.7,.4,1)'},{opacity:1,scale:'1.13 .88',offset:.4,easing:'ease-in-out'},
  {scale:'.94 1.07',offset:.6,easing:'ease-in-out'},{scale:'1.03 .985',offset:.8,easing:'ease-out'},{opacity:1,scale:'1'}];
const canScale=typeof CSS!=='undefined'&&CSS.supports?.('scale','1');

function glide(el,from,to,ms){ // FLIP: Boot-Element genau auf das Start-Element schieben
  const dx=to[0]-from[0],dy=to[1]-from[1],s=to[2]/from[2];
  if(Math.abs(dx)<.5&&Math.abs(dy)<.5&&Math.abs(s-1)<.002)return;
  el.style.transformOrigin='0 0';el.style.transition='transform '+ms+'ms cubic-bezier(.4,0,.2,1)';
  el.style.transform='translate('+dx+'px,'+dy+'px) scale('+s+')';
}
export function popIn(rm){
  const els=[];let i=0;
  for(const [sel,origin] of POPS)for(const e of document.querySelectorAll(sel)){
    const d=rm?0:i++*STEP;
    const a=rm?e.animate([{opacity:0},{opacity:1}],{duration:220,fill:'backwards'})
      :e.animate(canScale?SQUASH:SQUASH.map(({scale,...k})=>k),{duration:DUR,delay:d,fill:'backwards'});
    if(!rm){e.style.transformOrigin=origin;a.finished.then(()=>{e.style.transformOrigin='';},()=>{});}
    els.push(a);
  }
  return Promise.all(els.map(a=>a.finished.catch(()=>{})));
}
export async function finish(B){
  const H=document.documentElement,boot=document.getElementById('boot'),rm=B.rm;
  const home=document.getElementById('home'),onHome=!home.hidden&&home.dataset.screen==='home';
  const realIsle=onHome&&home.querySelector('.is-isle'),realLogo=onHome&&home.querySelector('.nn-logo');
  // die Startseite muss stehen: Bild dekodiert, Einblend-Animationen (nn-in) von Logo/Insel durch
  if(realIsle&&!realIsle.complete)await realIsle.decode?.().catch(()=>{});
  // (liegt noch unter dem Lader: Einblenden sofort beenden, Schaukeln auf Anfang – so stimmt die Messung exakt)
  if(onHome)for(const a of document.getAnimations()){if(a.animationName==='nn-in')a.finish();else if(a.animationName==='is-bob'){a.currentTime=0;}}
  const sign=boot.querySelector('.bt-sign span');if(sign)sign.textContent='Los geht’s!';
  boot.classList.add('is-done');H.dataset.boot='reveal';
  if(realIsle){
    const bi=boot.querySelector('.bt-isle'),bin=boot.querySelector('.bt-isle-in'),bl=boot.querySelector('.bt-logo .nn-logo');
    // Schaukeln anhalten, wo es gerade ist, und weich auf 0 bringen (die Startinsel steht pausiert bei 0)
    const m=getComputedStyle(bin).transform;bin.style.animation='none';bin.style.transform=m==='none'?'none':m;bin.offsetWidth;
    bin.style.transition='transform 420ms cubic-bezier(.4,0,.2,1)';bin.style.transform='none';
    const to=rectOf(realIsle);glide(bi,B.isleR,to,rm?0:460);
    if(bl&&realLogo)glide(bl,rectOf(bl),rectOf(realLogo),rm?0:460);
    try{const all=JSON.parse(localStorage.getItem('sd-boot-rects')||'{}');all[B.key()]={isle:to,logo:rectOf(realLogo)[1]-parseFloat(getComputedStyle(realLogo).marginTop||0)};
      const keys=Object.keys(all);if(keys.length>6)delete all[keys[0]];localStorage.setItem('sd-boot-rects',JSON.stringify(all));}catch{}
  }
  // Sonnenaufgang ist zu Tag geworden: der Rest des Laders (Himmel, Insel, Logo) deckt sich jetzt pixelgenau mit der
  // Startseite – einfach entfernen (keine Vollbild-Überblendung), dann ploppen die Schilder auf.
  await wait(rm?220:780);
  if(!onHome||rm){boot.classList.add('is-gone');await wait(300);}
  boot.remove();H.classList.remove('bt-on','bt-rm','bt-nocss');
  const pops=onHome?popIn(rm):Promise.resolve();
  H.classList.remove('bt-hold');
  await pops;
  H.dataset.boot='done';
  dispatchEvent(new Event('sd-boot-done'));
}
