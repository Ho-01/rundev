import {useEffect,useState,useRef} from "react";
import {ScanText,X} from "lucide-react";
import {getQuietSpaceSettings,setQuietSpaceEnabled,type QuietSpaceSettings as Settings} from "../services/characterWindow";

export function QuietSpaceSettings({disabled=false}:{disabled?:boolean}) {
  const [settings,setSettings]=useState<Settings|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [open,setOpen]=useState(false);
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!open)return;
    const close=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false)};
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();setOpen(false);root.current?.querySelector<HTMLButtonElement>("button")?.focus()}};
    document.addEventListener("pointerdown",close);document.addEventListener("keydown",escape,true);
    return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",escape,true)};
  },[open]);
  useEffect(()=>{let active=true;void getQuietSpaceSettings().then(value=>{if(active)setSettings(value)}).catch(()=>{if(active)setError("설정을 불러오지 못했어요.")});return()=>{active=false}},[]);
  async function change(enabled:boolean){if(busy)return;setBusy(true);setError(null);try{setSettings(await setQuietSpaceEnabled(enabled))}catch{setError("설정을 저장하지 못했어요.")}finally{setBusy(false)}}
  return <div className="quiet-space-settings" ref={root} onKeyDown={event=>{if(open&&event.key==="Escape"){event.stopPropagation();setOpen(false)}}}>
    <button type="button" className="pointer-follow-settings-trigger" aria-label="글씨 피해 머물기 설정" title="글씨 피해 머물기" aria-expanded={open} disabled={disabled} onClick={()=>setOpen(value=>!value)}><ScanText size={13} aria-hidden="true"/></button>
    {open&&<section className="pointer-follow-popover quiet-space-popover" aria-label="글씨 피해 머물기 설정">
    <header><strong>글씨 피해 머물기</strong><button type="button" aria-label="글씨 피해 머물기 설정 닫기" onClick={()=>setOpen(false)}><X size={12} aria-hidden="true"/></button></header>
    <button type="button" className="collection-window-toggle" role="switch" aria-checked={settings?.enabled??false} disabled={disabled||busy||!settings||!settings.supported} onClick={()=>void change(!settings?.enabled)}><span>글씨 피해 머물기</span><i aria-hidden="true"><b/></i></button>
    <p className="quiet-space-help">돌아다니기·따라다니기에 적용돼요.</p>
    <p className="quiet-space-help">화면은 기기 안에서만 분석하며 저장·전송하지 않아요.</p>
    {settings&&!settings.supported&&<p className="quiet-space-help">이 기능은 Windows와 macOS 14 이상에서 사용할 수 있어요.</p>}
    {settings?.enabled&&!settings.permitted&&<p className="quiet-space-help">화면 접근 권한이 필요해요. <button type="button" disabled={busy} onClick={()=>void change(true)}>권한 확인</button></p>}
    {error&&<p className="runner-collection-error" role="alert">{error}</p>}
    </section>}
  </div>;
}
