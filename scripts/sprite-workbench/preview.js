const manifest=await fetch('manifest.json').then(r=>r.json());
const $=id=>document.getElementById(id), select=$('variant');
for(const variant of manifest.variants){const option=document.createElement('option');option.value=variant.id;option.textContent=variant.name;select.append(option)}
const actions=[['idle','쉬기','짧은 깜빡임 · 여유 있는 대기'],['typing','타자 치기','작은 상하 움직임과 기울기'],['roaming','이동 →','캐릭터에 맞는 이동 동작'],['left','← 이동','원본 방향을 고려한 좌우 반전'],['grabbed','들고 옮기기','몸 비율 유지 · 작은 팔다리 반응'],['ready','파일 받기','파일 드롭 대기 포즈'],['feeding','파일 먹기','물기 → 씹기 → 삼키기'],['reaction','채찍','이전 흔들림·회전을 약하게 조정'],['flying','던지기','새 웅크린 포즈 · 회전과 감속 반사']];
const base=action=>({typing:'idle',reaction:'idle',left:'roaming',ready:'feeding'}[action]||action);
for(const concept of manifest.skinConcepts??[]){
  const card=document.createElement('article');card.className='skin-concept-card';
  const heading=document.createElement('h3');heading.textContent=concept.runnerName+' · '+concept.name;
  const description=document.createElement('p');description.textContent=concept.description;
  const picture=document.createElement('img');picture.src=concept.image;picture.alt=concept.runnerName+' '+concept.name+' 의상 시안 — 노트북 자세와 전신';picture.loading='lazy';
  const download=document.createElement('a');download.href=concept.image;download.download=concept.skinId+'.png';download.textContent='PNG 보기·저장';
  card.append(heading,description,picture,download);$('skin-concept-grid').append(card);
  if(concept.motionVariant){const motion=document.createElement('button');motion.textContent='전체 동작 보기';motion.className='concept-motion';motion.onclick=()=>{select.value=concept.motionVariant;render();$('name').scrollIntoView({behavior:'smooth',block:'start'})};card.append(motion)}
}
const requestedVariant=new URLSearchParams(location.search).get('variant');
select.value=manifest.variants.some(v=>v.id===requestedVariant)?requestedVariant:manifest.variants.find(v=>v.previewOnly)?.id??'coding-hacker/pool-party';
let cards=[],paused=false,elapsed=0,last=performance.now();
let dragging=false,petAction='idle',petStart=0,offset=[0,0],movement=null,whipSide=1,toss=null,dragSamples=[];
const pet=$('pet'), loaded=new Map();
let spritesReady=false,loadRevision=0,loadController=null;
function requestSource(url){return url}
function img(url){return loaded.get(url)}
function feedClip(){return manifest.motion.runners[select.value].feeding??manifest.motion.feeding}
function loadingControls(ready){
  spritesReady=ready;pet.style.visibility=ready?'visible':'hidden';
  document.querySelectorAll('.sim-controls button,#pause,#step').forEach(button=>button.disabled=!ready);
}
async function prepareSprites(){
  const revision=++loadRevision;loadController?.abort();loadController=new AbortController();const signal=loadController.signal;
  loadingControls(false);$('retry').hidden=true;
  const variant=manifest.variants.find(v=>v.id===select.value),urls=[];
  for(const side of ['original','improved'])for(const [action,clip] of Object.entries(side==='original'?variant.originalActions:variant.actions))
    for(let i=0;i<clip.count;i++)urls.push(`${side}/${variant.id}/${action}/${String(i).padStart(2,'0')}.png`);
  let completed=0,cursor=0;
  const progress=()=>{$('load-status').textContent=`동작 준비 중… ${completed}/${urls.length}`};progress();
  async function worker(){
    while(cursor<urls.length){
      const url=urls[cursor++];if(signal.aborted)throw new DOMException('Aborted','AbortError');
      if(!loaded.has(url)){
        const source=requestSource(url);let objectUrl=source;
        if(!source.startsWith('data:')){const response=await fetch(source,{signal});if(!response.ok)throw new Error(`${response.status}: ${url}`);objectUrl=URL.createObjectURL(await response.blob())}
        try{const image=new Image();image.src=objectUrl;await image.decode();if(signal.aborted){if(objectUrl.startsWith('blob:'))URL.revokeObjectURL(objectUrl);throw new DOMException('Aborted','AbortError')}loaded.set(url,image)}
        catch(error){if(objectUrl.startsWith('blob:'))URL.revokeObjectURL(objectUrl);throw error}
      }
      completed++;if(revision===loadRevision)progress();
    }
  }
  try{
    await Promise.all(Array.from({length:6},worker));if(revision!==loadRevision)return;
    elapsed=0;petStart=0;last=performance.now();loadingControls(true);$('load-status').textContent='동작 준비 완료';
  }catch(error){if(revision!==loadRevision||error.name==='AbortError')return;loadController.abort();$('load-status').textContent='이미지를 불러오지 못했어요. 다시 시도해 주세요.';$('retry').hidden=false;console.error(error)}
}
function frameAt(durations,time){let value=((time%durations.reduce((a,b)=>a+b,0))+durations.reduce((a,b)=>a+b,0))%durations.reduce((a,b)=>a+b,0);for(let i=0;i<durations.length;i++){if(value<durations[i])return i;value-=durations[i]}return 0}
function resume(){paused=false;$('pause').textContent='일시 정지'}
function stopSimulation(){dragging=false;movement=null;toss=null;petAction='idle';petStart=elapsed;$('status').textContent='대기 중'}
function settings(){
  document.querySelectorAll('.stage,#sandbox').forEach(e=>e.className=e.id==='sandbox'?$('background').value:`stage ${$('background').value}`);
  cards.forEach(card=>card.images.forEach(image=>{image.width=+$('size').value;image.height=+$('size').value}));
  const size=+$('size').value;pet.style.width=size+'px';pet.style.height=size+'px';
  const width=$('sandbox').clientWidth,height=$('sandbox').clientHeight;
  const x=Number.parseFloat(pet.style.left),y=Number.parseFloat(pet.style.top);
  pet.style.left=Math.max(0,Math.min(width-size,Number.isFinite(x)?x:(width-size)/2))+'px';
  pet.style.top=Math.max(0,Math.min(height-size,Number.isFinite(y)?y:height-size-24))+'px';
}
function render(){
  stopSimulation();cards=[];elapsed=0;petStart=0;
  $('name').textContent=manifest.variants.find(v=>v.id===select.value).name;$('cards').replaceChildren();
  const trial=manifest.variants.find(v=>v.id===select.value).previewOnly;
  $('changes').textContent=select.value==='coding-hacker/pool-party'?'적용 완료 · 기본 스킨과 같은 8프레임 걷기 박자 · 왼쪽 실제 기본 / 오른쪽 수영장 파티':['coding-cat/space-cat','coding-shrimp/crispy-shrimp'].includes(select.value)?'적용 완료 · 발짓 없는 부유 이동 / 비율 고정 들림 · 컬렉션에서 바로 장착 가능':trial?'전체 동작 검토용 · 왼쪽 기본 / 오른쪽 시안 · 실제 장착 전':select.value==='coding-chubby-cat/cheese-cutlet'?'뚱뚱치즈까스 적용 완료 · 왼쪽 기본 / 오른쪽 치즈냥이 · 컬렉션에서 바로 장착 가능':select.value==='coding-chubby-cat/teddy-hoodie'?'곰돌이 후드 적용 완료 · 왼쪽 기본 / 오른쪽 곰돌이 후드 · 컬렉션에서 바로 장착 가능':select.value==='coding-vtuber/santa'?'산타 스킨 적용 완료 · 왼쪽 기본 스킨 / 오른쪽 산타 스킨 · 컬렉션에서 바로 장착 가능':select.value==='coding-vtuber'?'기본 스킨 걷기의 몸통·다리 비율 유지 / 웅크리며 납작해지는 포즈 수정':select.value==='coding-hacker'?'초기 디자인·음영 유지 / 핑크 버튜버 기준 체형 / 노트북 동작은 상반신만':select.value.endsWith('pool-party')?'선글라스·헤드셋 제거 / 포니테일 / 보드 각도 고정':select.value.startsWith('coding-chubby-cat')?'몸 크기 변화 수정 / 크레용 질감 보존':'먹기 포즈 수정 / 노트북 화면 고정 / 외곽 잡티 정리';
  for(const [action,title,description] of actions){
    const detail=action==='grabbed'&&['coding-hacker','coding-vtuber/santa'].includes(select.value)?'기본 버튜버 비율 · 짧은 팔다리가 함께 반응':description;
    const card=document.createElement('article');card.className='card';
    card.innerHTML=`<h3>${title}</h3><p>${detail}</p><div class="stage"><div class="frame"><img alt="${title} 원본"><small>${select.value==='coding-hacker'?'생성 원화':'원본'}</small></div><div class="frame"><img alt="${title} 수정"><small>수정</small></div></div><div class="downloads"><a download href="rendered/${select.value}/${action}/00.png">PNG</a><a download href="rendered/${select.value}/${action}/animation.gif">GIF</a><a download href="rendered/${select.value}/${action}/sheet.png">시트</a></div>`;
    $('cards').append(card);
    const images=[...card.querySelectorAll('img')];images.forEach(image=>image.classList.toggle('soft',select.value.startsWith('coding-chubby-cat')));cards.push({action,images});
  }
  pet.classList.toggle('soft',select.value.startsWith('coding-chubby-cat'));settings();
  prepareSprites();
}
function state(action,time,before=false){
  const b=base(action),profile=manifest.motion.runners[select.value];
  const variant=manifest.variants.find(v=>v.id===select.value),clip=(before?variant.originalActions:variant.actions)[b];
  let indices=Array.from({length:clip.count},(_,i)=>i),durations=clip.durations,dx=0,dy=0,rotation=0,flip=1,typingStep=0;
  if(action==='idle'&&!before){indices=manifest.motion.idle.frames;durations=manifest.motion.idle.durations.map((ms,i)=>indices[i]===profile.blink?120:ms)}
  if(action==='typing'){
    indices=before?[0,1,2,3]:manifest.motion.typing.frames;durations=before?[90,90,90,90]:manifest.motion.typing.durations;
    typingStep=(frameAt(durations,time)+1)%4;
    if(before){const step=frameAt(durations,time);dy=step%2===0?-2:0;rotation=step===0?-1.5:step===2?1.5:0}
  }
  if(action==='grabbed'){const held=profile.grabbed??manifest.motion.grabbed;indices=before?[0,1,2]:held.frames;durations=before?[300,300,300]:held.durations}
  if(action==='flying'){indices=manifest.motion.flying.frames;durations=manifest.motion.flying.durations;rotation=before?0:time/700*360;}
  if(action==='ready'){indices=[0];durations=[500]}
  if(action==='feeding'){indices=before?manifest.motion.feeding.frames:feedClip().frames;durations=before?[500,200,200,200,200,480]:feedClip().durations}
  if(action==='roaming'||action==='left'){durations=before?clip.durations:Array(clip.count).fill(profile.walkMs);flip=(action==='left'?-1:1)*profile.direction;if(before&&!variant.originalApproved){const phase=time%680/680;dx=phase<.5?-1:1;dy=phase<.5?0:-2}}
  if(!before&&(action==='roaming'||action==='left')&&profile.floating){
    const floating=profile.floating,phase=2*Math.PI*time/floating.periodMs;
    indices=[0];durations=[floating.periodMs];dy=-floating.bobPx*Math.sin(phase)*Number($('size').value)/48;rotation=floating.tiltDeg*Math.sin(phase)*flip;
  }
  if(!before&&(action==='roaming'||action==='left')&&profile.walking){indices=profile.walking.frames;durations=profile.walking.durations}
  if(action==='reaction'){
    indices=[0];durations=[manifest.motion.effects.whip.loopMs];
    if(before){const points=[[0,0,0,0],[.2,2,-1,6],[.36,5,1,10],[.61,-6,-2,-9],[.78,-3,0,-4],[1,0,0,0]],progress=time%1800/820;for(let i=1;i<points.length;i++)if(progress<=points[i][0]){const a=points[i-1],b=points[i],f=(progress-a[0])/(b[0]-a[0]);dx=a[1]+(b[1]-a[1])*f;dy=a[2]+(b[2]-a[2])*f;rotation=a[3]+(b[3]-a[3])*f;break}}
  }
  return{b,index:indices[frameAt(durations,time)],typingStep,displayScale:!before&&action==='grabbed'?profile.heldScale:1,transform:`translate(${dx}px,${dy}px) rotate(${rotation}deg) scaleX(${flip})`};
}
function applyEffect(image,action,time,before=false,simulator=false){
  const pose=state(action,time,before),typing=!before&&action==='typing',whip=!before&&action==='reaction';
  for(let i=1;i<=3;i++)image.classList.toggle('effect-typing-'+i,typing&&pose.typingStep===i);
  image.classList.toggle('effect-whip-loop',whip&&!simulator);
  image.classList.toggle('effect-whip-a',whip&&simulator&&whipSide===1);
  image.classList.toggle('effect-whip-b',whip&&simulator&&whipSide===-1);
  image.style.transform=typing||whip?'':(simulator&&action==='flying'&&toss?`rotate(${toss.angle}deg)`:pose.transform)+` scale(${pose.displayScale})`;
  if(whip)for(const animation of image.getAnimations()){animation.pause();animation.currentTime=simulator?time:time%manifest.motion.effects.whip.loopMs}
  return pose;
}
function startAction(action,label){if(!spritesReady)return;resume();movement=null;toss=null;dragging=false;petAction=action;petStart=elapsed;$('status').textContent=label}
function walk(direction){
  startAction(direction<0?'left':'roaming',direction<0?'왼쪽으로 이동 중':'오른쪽으로 이동 중');
  const size=pet.offsetWidth,width=$('sandbox').clientWidth,from=Number.parseFloat(pet.style.left),to=direction<0?12:Math.max(12,width-size-12);
  pet.style.top=Math.max(0,$('sandbox').clientHeight-pet.offsetHeight-24)+'px';
  const profile=manifest.motion.runners[select.value],count=manifest.variants.find(v=>v.id===select.value).actions.roaming.count;
  const cycleMs=profile.walking?profile.walking.durations.reduce((sum,ms)=>sum+ms,0):count*profile.walkMs;
  const speed=profile.floating?profile.floating.travelPxPerSecond*size/48:profile.walkStridePx?profile.walkStridePx/256*size/(cycleMs/1000):110;
  movement={from,to,start:elapsed,duration:Math.max(300,Math.abs(to-from)/speed*1000)};
}
$('walk-left').onclick=()=>walk(-1);$('walk-right').onclick=()=>walk(1);
$('type-test').onclick=()=>startAction('typing','타자치기 테스트 중');
$('hold-test').onclick=()=>startAction('grabbed','매달림 동작 테스트 중');
$('react').onclick=()=>{whipSide*=-1;startAction('reaction','채찍 동작 테스트 중')};
$('feed').onclick=()=>startAction('feeding','가상 파일 먹는 중 · 실제 파일 삭제 없음');
$('stop').onclick=stopSimulation;
pet.onpointerdown=event=>{if(!spritesReady)return;dragSamples=[[performance.now(),event.clientX,event.clientY]];startAction('grabbed','들고 옮기는 중');dragging=true;offset=[event.offsetX,event.offsetY];pet.setPointerCapture(event.pointerId)};
pet.onpointermove=event=>{if(!dragging)return;dragSamples.push([performance.now(),event.clientX,event.clientY]);dragSamples=dragSamples.filter(p=>performance.now()-p[0]<=120).slice(-12);const bounds=$('sandbox').getBoundingClientRect();pet.style.left=Math.max(0,Math.min(bounds.width-pet.offsetWidth,event.clientX-bounds.left-offset[0]))+'px';pet.style.top=Math.max(0,Math.min(bounds.height-pet.offsetHeight,event.clientY-bounds.top-offset[1]))+'px'};
pet.onpointerup=pet.onpointercancel=event=>{if(!dragging)return;const end=[performance.now(),event.clientX,event.clientY];dragSamples.push(end);const recent=dragSamples.filter(p=>end[0]-p[0]<=80),first=recent[0];const dt=first?(end[0]-first[0])/1000:0;const vx=dt?(end[1]-first[1])/dt:0,vy=dt?(end[2]-first[2])/dt:0;stopSimulation();if(event.type==='pointerup'&&recent.length>=3&&dt>=.024&&Math.hypot(vx,vy)>=780)throwPet(vx,vy);};
function throwPet(vx=1500,vy=-1150){startAction('flying','날아가는 중 · 벽에 닿으면 감속하며 반사');const factor=Math.min(1,2200/Math.hypot(vx,vy));toss={vx:vx*factor,vy:vy*factor,angle:0,spin:vx<0?-1:1};}
$('throw-test').onclick=()=>throwPet();
select.onchange=render;$('size').onchange=()=>{stopSimulation();settings()};$('background').onchange=settings;
$('pause').onclick=()=>{paused=!paused;$('pause').textContent=paused?'재생':'일시 정지'};
$('step').onclick=()=>{paused=true;$('pause').textContent='재생';elapsed+=110};
$('retry').onclick=prepareSprites;
function tick(now){
  if(!spritesReady){last=now;requestAnimationFrame(tick);return}
  const dt=paused?0:Math.min(now-last,100);if(!paused)elapsed+=dt;last=now;
  if(toss){let remain=dt/1000;let x=parseFloat(pet.style.left),y=parseFloat(pet.style.top);const maxX=$('sandbox').clientWidth-pet.offsetWidth,maxY=$('sandbox').clientHeight-pet.offsetHeight;while(remain>0.000001){const step=Math.min(1/120,remain);remain-=step;const decay=Math.exp(-1.25*step);x+=toss.vx*(1-decay)/1.25;y+=toss.vy*(1-decay)/1.25;toss.vx*=decay;toss.vy*=decay;for(const axis of ['x','y']){let p=axis==='x'?x:y;const max=axis==='x'?maxX:maxY,key=axis==='x'?'vx':'vy';if(p<0){p=Math.min(max,-p*.72);toss[key]=Math.abs(toss[key])*.72;toss.spin*=-1;}else if(p>max){p=Math.max(0,max-(p-max)*.72);toss[key]=-Math.abs(toss[key])*.72;toss.spin*=-1;}if(axis==='x')x=p;else y=p;}toss.angle+=360/700*Math.max(.15,Math.min(2.8,Math.hypot(toss.vx,toss.vy)/800))*toss.spin*step*1000;}pet.style.left=x+'px';pet.style.top=y+'px';if(Math.hypot(toss.vx,toss.vy)<45||elapsed-petStart>5000)stopSimulation();}
  for(const card of cards)card.images.forEach((image,index)=>{
    const pose=applyEffect(image,card.action,elapsed,index===0),url=`${index?'improved':'original'}/${select.value}/${pose.b}/${String(pose.index).padStart(2,'0')}.png`,nextSrc=img(url).src;
    if(image.getAttribute('src')!==nextSrc)image.src=nextSrc;
  });
  if(movement){const progress=Math.min(1,(elapsed-movement.start)/movement.duration);pet.style.left=(movement.from+(movement.to-movement.from)*progress)+'px';if(progress>=1)stopSimulation()}
  const age=elapsed-petStart;
  const end=petAction==='typing'?3000:petAction==='reaction'?manifest.motion.effects.whip.durationMs:petAction==='feeding'?feedClip().durations.reduce((a,b)=>a+b,0):Infinity;
  if(age>=end)stopSimulation();
  const pose=applyEffect(pet,petAction,elapsed-petStart,false,true);
  const petUrl=`improved/${select.value}/${pose.b}/${String(pose.index).padStart(2,'0')}.png`,petSrc=img(petUrl).src;if(pet.getAttribute('src')!==petSrc)pet.src=petSrc;
  requestAnimationFrame(tick);
}
render();requestAnimationFrame(tick);
