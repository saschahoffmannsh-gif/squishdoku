// node tools/sprite-render.js <outdir> name1 "query1" name2 "query2" ...  -> <outdir>/<name>.png (transparent, 512²)
const { chromium } = require('playwright-core');
(async()=>{const [dir,...a]=process.argv.slice(2);const T=+process.env.TILE||512;
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:T,height:T}});p.on('pageerror',e=>console.log('PAGEERR',e.message));
for(let i=0;i<a.length;i+=2){await p.goto(`http://localhost:8792/tools/sprite-render.html?w=${T}&h=${T}&${a[i+1]}`);
  await p.waitForFunction(()=>document.documentElement.dataset.ready,null,{timeout:30000});
  await p.screenshot({path:`${dir}/${a[i]}.png`,omitBackground:true,clip:{x:0,y:0,width:T,height:T}});}
await b.close();})();
