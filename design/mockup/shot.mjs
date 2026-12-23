import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--allow-file-access-from-files']});
const d=process.argv[2];
for(const n of [1,2,3]){const p=await b.newPage();await p.setViewport({width:864,height:900,deviceScaleFactor:2});await p.goto(`file:///${d}/${n}.html`);await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:`${d}/${n}.png`});}
b.process()?.kill();process.exit(0);
