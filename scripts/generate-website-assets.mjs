import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { chromium } from '@playwright/test';
const out = 'website/public/assets';
const motion = JSON.parse(await fs.readFile('src/content/runner-motion.json','utf8'));
const catalog = [
 ['coding-cat','default','코딩 고양이','Coding Cat'],['coding-shrimp','default','코딩 새우','Coding Shrimp'],
 ['coding-chubby-cat','default','뚱냥이','Chubby Cat'],['coding-vtuber','default','핑크 버튜버','Pink VTuber'],['coding-hacker','default','블루 해커','Blue Hacker'],
 ['coding-vtuber','pool-party','수영장 파티 버튜버','Pool Party VTuber'],['coding-vtuber','santa','산타 버튜버','Santa VTuber'],
 ['coding-chubby-cat','teddy-hoodie','곰돌이 후드','Teddy Hoodie'],['coding-cat','space-cat','우주냥','Space Cat'],
 ['coding-shrimp','crispy-shrimp','바삭새우','Crispy Shrimp'],['coding-hacker','pool-party','수영장 파티 블루 해커','Pool Party Blue Hacker'],
 ['coding-chubby-cat','cheese-cutlet','뚱뚱치즈까스','Cheese Cutlet']
];
await fs.mkdir(`${out}/showcase`,{recursive:true});
const manifest=[];
for(const [runner,skin,ko,en] of catalog){
 const dir=`src/assets/runners/normalized/${runner}${skin==='default'?'':'/'+skin}`;
 const p=motion.runners[`${runner}/${skin}`]??motion.runners[runner];
 const walk=p.walkFiles??['roam.png','roam-02.png','roam-03.png','roam-04.png'];
 const definitions={
  typing:{files:['01.png','02.png','03.png','04.png'],clip:motion.typing},
  walking:{files:walk,clip:p.walking??{frames:walk.map((_,i)=>i),durations:walk.map(()=>p.walkMs)}},
  held:{files:['grabbed.png','grabbed-2.png','grabbed-3.png'],clip:p.grabbed??motion.grabbed},
  flying:{files:['flight.png','flight-2.png','flight-3.png'],clip:motion.flying},
  feeding:{files:p.feedFiles??['feed-ready.png','feed-bite.png','feed-chew.png','feed-swallow.png'],clip:p.feeding??motion.feeding}
 };
 const actions={};
 for(const [action,{files,clip}] of Object.entries(definitions)){
  const frames=await Promise.all(files.map(file=>sharp(`${dir}/${file}`).resize(128,128).png().toBuffer()));
  const file=`showcase/${runner}-${skin}-${action}.png`;
  await sharp({create:{width:128*frames.length,height:128,channels:4,background:'#00000000'}}).composite(frames.map((input,i)=>({input,left:i*128,top:0}))).png().toFile(`${out}/${file}`);
  actions[action]={file,count:frames.length,...clip};
 }
 manifest.push({runner,skin,ko,en,soft:runner==='coding-chubby-cat',actions});
}
await fs.writeFile('website/src/showcase.json',JSON.stringify(manifest,null,2)+'\n');
// Capture only deterministic browser previews; never read the user's database or screen.
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1024,height:640},deviceScaleFactor:2,timezoneId:'Asia/Seoul'});
 const base=process.env.RUNDEV_PREVIEW_URL??'http://127.0.0.1:1420';
 await page.addInitScript(()=>{localStorage.setItem('rundev.accentTheme','rose');});
 async function open(query='?preview=active&runner=coding-chubby-cat&freezeRunner=1'){
  await page.goto(base+'/'+query,{waitUntil:'networkidle'});await page.evaluate(()=>document.fonts.ready);await page.locator('.popover-main').waitFor();await page.waitForTimeout(500);
 }
 async function capture(name,selector){
  const box=await page.locator(selector).boundingBox();if(!box||box.x<0||box.y<0||box.x+box.width>1024||box.y+box.height>640)throw Error(`Clipped ${name}: ${JSON.stringify(box)}`);
  const buffer=await page.screenshot({clip:box,animations:'disabled'});
  const stats=await sharp(buffer).stats();if(stats.channels.slice(0,3).every(c=>c.stdev<1))throw Error(`Empty ${name}`);
  await fs.writeFile(`${out}/${name}.png`,buffer);
 }
 await open();await capture('dashboard-active','.popover-main');
 await open();await page.getByRole('button',{name:'위젯 서랍',exact:true}).click();await page.waitForTimeout(650);
 // Capture the visible drawer and main, excluding hidden system panels.
 const bounds=await page.locator('.widget-drawer').boundingBox();const main=await page.locator('.popover-main').boundingBox();
 await page.screenshot({path:`${out}/widget-drawer.png`,clip:{x:Math.min(bounds.x,main.x),y:Math.min(bounds.y,main.y),width:Math.max(bounds.x+bounds.width,main.x+main.width)-Math.min(bounds.x,main.x),height:Math.max(bounds.height,main.height)},animations:'disabled'});
 await open();await page.getByRole('button',{name:'앱 메뉴',exact:true}).click();await page.getByRole('menuitem',{name:'개발자 컬렉션',exact:true}).click();await page.waitForTimeout(500);await capture('runner-picker','[role="dialog"][aria-labelledby="runner-collection-title"]');
 await open();await page.getByRole('button',{name:'급여 설정',exact:true}).click();await page.waitForTimeout(500);await capture('salary-settings','.salary-dialog');
 await open();await page.locator('#tray-widget-codex summary').click();await page.waitForTimeout(400);const panel=await page.locator('#tray-widget-codex .provider-inline-detail').boundingBox();
 const summary=await page.locator('#tray-widget-codex summary').boundingBox();
 await page.screenshot({path:`${out}/ai-usage.png`,clip:{x:Math.min(panel.x,summary.x),y:Math.min(panel.y,summary.y),width:Math.max(panel.x+panel.width,summary.x+summary.width)-Math.min(panel.x,summary.x),height:Math.max(panel.y+panel.height,summary.y+summary.height)-Math.min(panel.y,summary.y)},animations:'disabled'});
 await page.setViewportSize({width:520,height:540});
 await page.goto(base+'/#notes',{waitUntil:'networkidle'});
 await page.evaluate(()=>localStorage.setItem('rundev.notepad.preview.v1',JSON.stringify({tabs:[{id:'daily',title:'오늘 할 일',markdown:'# 오늘 할 일\n\n- [x] 오전 회의 정리\n- [ ] 화면 구성 검토\n- [ ] 작업 기록 남기기\n\n## 메모\n\n필요한 내용은 **여기에** 남겨 두기.\n\n> 닫았다 열어도 이어서 작성합니다.'},{id:'ideas',title:'아이디어',markdown:'# 다음 아이디어'}],activeTabId:'daily',revision:1,sticky:true,alwaysOnTop:true})));
 await page.reload({waitUntil:'networkidle'});await page.locator('.tiptap').waitFor();await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(300);await page.screenshot({path:`${out}/notes.png`,animations:'disabled'});
 // An actual app-rendered goal net, reused in clearly labelled interaction examples.
 await page.setViewportSize({width:680,height:420});await page.goto(base+'/#goal-preview',{waitUntil:'networkidle'});await page.locator('.goal-net').waitFor();
 const goal=await page.locator('.goal-net').evaluate(c=>c.toDataURL());
 const png=async file=>'data:image/png;base64,'+(await fs.readFile(file)).toString('base64');
 const font=await png('src/assets/runners/normalized/coding-chubby-cat/cheese-cutlet/flight.png');
 const roam=await png('src/assets/runners/normalized/coding-cat/space-cat/roam.png');
 const feed=await png('src/assets/runners/normalized/coding-shrimp/crispy-shrimp/feed-bite.png');
 const scenes=[
 ['throw-goal',`<svg class="trail" viewBox="0 0 680 420"><path d="M130 310 Q210 70 470 190"/></svg><img style="width:160px;left:330px;top:100px;transform:rotate(-24deg)" src="${font}"><img style="width:300px;right:5px;top:65px" src="${goal}"><span class="tag" style="left:95px;bottom:55px">↗</span>`],
 ['roaming',`<div class="sample"><i></i><i></i><i></i><i></i></div><svg class="trail" viewBox="0 0 680 420"><path d="M160 310 Q320 370 490 280"/></svg><img style="width:165px;left:380px;top:182px" src="${roam}"><span class="pointer" style="left:530px;top:220px">↖</span>`],
 ['file-feeding',`<div class="file" style="left:130px;top:155px"><span>▤</span>sample.txt</div><svg class="trail" viewBox="0 0 680 420"><path d="M240 215 Q310 140 405 215"/></svg><img style="width:190px;left:360px;top:130px" src="${feed}"><span class="pointer" style="left:300px;top:190px">↖</span>`]
 ];
 for(const [name,content] of scenes){
 await page.setContent(`<style>*{box-sizing:border-box}body{margin:0;background:#1a1a20;color:#b9b9c5;font:14px sans-serif}.stage{position:relative;width:680px;height:420px;overflow:hidden;background:radial-gradient(ellipse at 55% 80%,#e9a9cf12,transparent 70%)}img{position:absolute;object-fit:contain}.trail{position:absolute;inset:0;width:100%;height:100%;fill:none;stroke:#e9a9cf88;stroke-width:2;stroke-dasharray:5 7}.sample{position:absolute;top:50px;left:55px;width:300px;padding:25px;background:#222229;border:1px solid #ffffff0c;border-radius:8px}.sample i{display:block;width:90%;height:6px;background:#545460;margin:14px 0;border-radius:4px}.sample i:nth-child(even){width:65%}.file{position:absolute;display:grid;justify-items:center;gap:8px;font-size:12px}.file span{font-size:54px;color:#d5ccd2}.pointer{position:absolute;color:#f6e7ef;font-size:40px;filter:drop-shadow(0 2px 2px #000)}.tag{position:absolute;font-size:30px;color:#e9a9cf}</style><div class="stage">${content}</div>`);
 await page.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(i=>i.decode())));await page.screenshot({path:`${out}/${name}.png`});
 }
}finally{await browser.close();}
console.log('Generated 12 appearances, 60 motion sheets, rose UI screenshots and labelled interaction examples.');
