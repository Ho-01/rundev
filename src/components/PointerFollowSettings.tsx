import { SlidersHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_POINTER_FOLLOW, getPointerFollowPreferences, setPointerFollowPreferences, type PointerFollowPreferences } from "../services/characterWindow";

export function PointerFollowSettings({disabled=false}:{disabled?:boolean}) {
  const [open,setOpen]=useState(false);
  const [preferences,setPreferences]=useState({...DEFAULT_POINTER_FOLLOW});
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>{let active=true;void getPointerFollowPreferences().then(value=>{if(active)setPreferences(value);}).catch(()=>{if(active)setError("설정을 불러오지 못했어요.");}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[]);
  useEffect(()=>{
    if(!open)return;
    const close=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
    document.addEventListener("pointerdown",close);return()=>document.removeEventListener("pointerdown",close);
  },[open]);
  async function save(next:PointerFollowPreferences){
    if(busy)return;setBusy(true);setError(null);
    try{setPreferences(await setPointerFollowPreferences(next));}catch{setError("저장하지 못했어요. 다시 선택해 주세요.");}finally{setBusy(false);}
  }
  return <div className="pointer-follow-settings" ref={root} onKeyDown={event=>{if(open&&event.key==="Escape"){event.stopPropagation();setOpen(false);}}}>
    <button type="button" className="pointer-follow-settings-trigger" disabled={disabled} aria-label="따라다니기 설정" aria-expanded={open} onClick={()=>setOpen(value=>!value)}><SlidersHorizontal size={13} aria-hidden="true"/></button>
    {open&&<section className="pointer-follow-popover" aria-label="따라다니기 설정">
      <header><strong>마우스 근처에서 놀기</strong><button type="button" aria-label="따라다니기 설정 닫기" onClick={()=>setOpen(false)}><X size={12} aria-hidden="true"/></button></header>
      <label>배회 범위<select aria-label="배회 범위" value={preferences.radius} disabled={busy} onChange={event=>void save({...preferences,radius:Number(event.target.value)})}>{[80,120,160,200,240,280,320].map(radius=><option key={radius} value={radius}>{radius}px</option>)}</select></label>
      <label>따라오는 속도<select aria-label="따라오는 속도" value={preferences.speed} disabled={busy} onChange={event=>void save({...preferences,speed:event.target.value as PointerFollowPreferences["speed"]})}><option value="relaxed">여유롭게</option><option value="normal">보통</option><option value="quick">빠르게</option></select></label>
      {error&&<p role="alert">{error}</p>}
    </section>}
  </div>;
}
