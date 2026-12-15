import { useEffect, useRef, useState } from "react";
import { getCharacterGoal, subscribeCharacterGoal, type GoalImpact, type GoalView } from "../services/characterGoal";
import "./characterGoal.css";

const W=240,H=190,L=42,T=42,MW=156,MH=106;
export function netDisplacement(seconds:number) { return Math.exp(-4.5*seconds)*Math.sin(11*seconds); }

function drawGoal(ctx:CanvasRenderingContext2D,impact:GoalImpact|null,age:number,reduced:boolean) {
  ctx.clearRect(0,0,W,H);
  const live=impact && age<1.4;
  const pulse=live ? netDisplacement(reduced ? age<.2?.12:0 : age) : 0;
  const hitU=impact ? (impact.x-L)/MW : .5,hitV=impact ? (impact.y-T)/MH : .5;
  const pin=Math.max(.15,Math.sin(Math.PI*hitU)*Math.sin(Math.PI*hitV));
  const point=(u:number,v:number) => {
    const weight=live ? Math.min(1.25,Math.exp(-((u-hitU)**2*7+(v-hitV)**2*5))*Math.sin(Math.PI*u)*Math.sin(Math.PI*v)/pin) : 0;
    return {x:L+MW*u+12+(impact?.pushX??0)*pulse*weight,y:T+MH*v-14+(impact?.pushY??0)*pulse*weight};
  };
  ctx.save();ctx.fillStyle="#00000028";ctx.beginPath();ctx.ellipse(125,155,93,7,0,0,Math.PI*2);ctx.fill();
  ctx.beginPath();for(const [i,u,v] of [[0,0,0],[1,1,0],[2,1,1],[3,0,1]]){const p=point(u,v);if(i===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);}ctx.closePath();ctx.fillStyle="#d8e6ef0b";ctx.fill();
  ctx.strokeStyle=live?"#e5f0f2a8":"#cbdce078";ctx.lineWidth=.85;
  for(let column=0;column<=12;column++){ctx.beginPath();for(let row=0;row<=24;row++){const p=point(column/12,row/24);if(row===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);}ctx.stroke();}
  for(let row=0;row<=8;row++){ctx.beginPath();for(let column=0;column<=28;column++){const p=point(column/28,row/8);if(column===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);}ctx.stroke();}
  // Side net and rear stays remain attached to the rigid front frame.
  ctx.strokeStyle="#b7cbd16e";ctx.lineWidth=.8;
  for(let i=0;i<=8;i++){const v=i/8;ctx.beginPath();ctx.moveTo(L,T+MH*v);const a=point(0,v);ctx.lineTo(a.x,a.y);ctx.moveTo(L+MW,T+MH*v);const b=point(1,v);ctx.lineTo(b.x,b.y);ctx.stroke();}
  ctx.strokeStyle="#b5c8cc";ctx.lineWidth=2.1;ctx.lineJoin="round";ctx.lineCap="round";
  ctx.beginPath();ctx.moveTo(L,T+MH);ctx.lineTo(L+12,T+MH-14);ctx.lineTo(L+MW+12,T+MH-14);ctx.lineTo(L+MW+12,T-14);ctx.lineTo(L+MW,T);ctx.moveTo(L,T);ctx.lineTo(L+12,T-14);ctx.lineTo(L+MW+12,T-14);ctx.stroke();
  ctx.shadowColor="#0007";ctx.shadowBlur=4;ctx.shadowOffsetY=2;ctx.strokeStyle="#edf3f1";ctx.lineWidth=4.5;
  ctx.beginPath();ctx.moveTo(L,T+MH);ctx.lineTo(L,T);ctx.lineTo(L+MW,T);ctx.lineTo(L+MW,T+MH);ctx.stroke();ctx.shadowBlur=0;ctx.shadowOffsetY=0;
  ctx.strokeStyle="#bcd3cf8c";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,T+MH);ctx.lineTo(L+MW,T+MH);ctx.stroke();
  if(live){ctx.globalAlpha=Math.min(1,age*8)*Math.min(1,(1.4-age)*3);ctx.fillStyle="#f7d98f";ctx.font="600 12px Oxanium, sans-serif";ctx.textAlign="center";ctx.fillText("GOAL!",120,21);}
  ctx.restore();
}

export function GoalNet({impact}:{impact:GoalImpact|null}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const element=canvas.current;if(!element)return;
    const ctx=element.getContext("2d");if(!ctx)return;
    let frame:number|undefined;
    const start=performance.now()-(impact?.elapsedMs??0);
    const reduced=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches??false;
    const render=()=>{
      const rect=element.getBoundingClientRect(),ratio=Math.min(2,window.devicePixelRatio||1);
      const width=Math.max(1,Math.round(rect.width*ratio)),height=Math.max(1,Math.round(rect.height*ratio));
      if(element.width!==width||element.height!==height){element.width=width;element.height=height;}
      ctx.setTransform(width/W,0,0,height/H,0,0);
      const age=(performance.now()-start)/1000;drawGoal(ctx,impact,age,reduced);
      if(impact&&age<1.45)frame=requestAnimationFrame(render);
    };
    render();const observer=new ResizeObserver(()=>{if(frame!==undefined)cancelAnimationFrame(frame);render();});observer.observe(element);
    return()=>{if(frame!==undefined)cancelAnimationFrame(frame);observer.disconnect();};
  },[impact?.id,impact?.pushX,impact?.pushY]);
  return <canvas ref={canvas} className="goal-net" role="img" aria-label={impact?"골인한 캐릭터의 속도와 방향에 반응하는 골 네트":"축구 골대"} />;
}
export function CharacterGoalWindow() {
  const [view,setView]=useState<GoalView>({visible:false,impact:null});
  useEffect(()=>{let active=true;let unlisten=()=>{};const apply=(next:GoalView)=>{if(active)setView(next);};void subscribeCharacterGoal(apply).then(next=>{if(!active){next();return;}unlisten=next;return getCharacterGoal().then(apply);});return()=>{active=false;unlisten();};},[]);
  return view.visible?<GoalNet impact={view.impact}/>:null;
}
export function GoalPreview() {
  const [impact,setImpact]=useState<GoalImpact|null>(null);
  const shoot=(x:number,y:number,speed:number)=>{const n=Math.hypot(x,y);const amount=Math.min(42,Math.max(10,speed*.035));setImpact({id:Date.now(),x:x>0?76:x<0?164:120,y:y>0?68:108,pushX:x/n*amount,pushY:y/n*amount,elapsedMs:0});};
  return <main className="goal-preview"><h1>골 네트 미리보기</h1><p>슛의 속도와 방향에 따라 그물의 늘어나는 방향과 깊이가 달라집니다.</p><div className="goal-preview-stage"><GoalNet impact={impact}/></div><div className="goal-preview-actions"><button onClick={()=>shoot(1,0,260)}>가볍게 →</button><button onClick={()=>shoot(1,.25,1800)}>강하게 ↘</button><button onClick={()=>shoot(-1,-.3,1800)}>반대쪽 ↖</button><button onClick={()=>shoot(0,1,1200)}>위에서 ↓</button></div></main>;
}
