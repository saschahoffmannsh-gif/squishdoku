// Renders rig-check frames of src/models/<model>.glb (query model=animal-N, default animal-1) via tools/animal-view.html. node tools/animal-strip.js <out.png> <query1> <query2> ...
const { chromium } = require('playwright-core');
const T=+process.env.TILE||256;const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const [out,...qs]=process.argv.slice(2);
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:T*Math.min(qs.length,4),height:T*Math.ceil(qs.length/4)}});
p.on('console',m=>{if(m.type()==='error')console.log('ERR',m.text())});p.on('pageerror',e=>console.log('PAGEERR',e.message));
const shots=[];
for(const q of qs){await p.goto('http://localhost:8792/tools/animal-view.html?w='+T+'&h='+T+'&'+q);await p.waitForFunction(()=>document.documentElement.dataset.ready,null,{timeout:30000});
  if(!shots.length)console.log(JSON.stringify(await p.evaluate(()=>window.info||window.err)));
  shots.push(await p.screenshot({type:'png',clip:{x:0,y:0,width:T,height:T}}));}
await p.setContent('<body style="margin:0;display:flex;flex-wrap:wrap;width:'+T*Math.min(qs.length,4)+'px">'+shots.map(s=>'<img src="data:image/png;base64,'+s.toString('base64')+'">').join('')+'</body>');await sleep(300);
await p.screenshot({path:out,fullPage:true});await b.close();})();
