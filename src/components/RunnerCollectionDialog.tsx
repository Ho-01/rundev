import { ChevronLeft, ChevronRight, LockKeyhole, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { runnerPreviewFrame } from "../assets/runners";
import { equipRunnerSkin, getRunnerSkinCollection } from "../services/rundev";
import type { RunnerCharacter, RunnerId, RunnerSelection, RunnerSkin, RunnerSkinCollection, RunnerSkinId } from "../types/activity";
import "./runnerCollection.css";
import { pointerFoilHandlers } from "./pointerFoil";
import { PointerFollowSettings } from "./PointerFollowSettings";

// Outfit colors belong to the presentation; silver foil remains neutral.
const skinAccents: Record<RunnerId, Partial<Record<RunnerSkinId, string>>> = {
  "coding-cat": { default:"#9aaed4", "space-cat":"#b59bfa" },
  "coding-shrimp": { default:"#f28b61", "crispy-shrimp":"#edbe5c" },
  "coding-chubby-cat": { default:"#d6c7a7", "teddy-hoodie":"#bb936c", "cheese-cutlet":"#e9ad54" },
  "coding-vtuber": { default:"#e69bbf", "pool-party":"#71cfc8", santa:"#ed747f" },
  "coding-hacker": { default:"#80acec", "pool-party":"#eeb19b" },
};

type Props = {
  selection: RunnerSelection | null;
  characterWindowVisible: boolean;
  characterFollowsPointer: boolean;
  onClose: () => void;
  onSelectionChanged: () => Promise<void>;
  onToggleCharacterWindow: () => Promise<void>;
  onToggleCharacterFollowing: () => Promise<void>;
};
function formatDuration(seconds: number) {
  const minutes = Math.ceil(Math.max(0, seconds) / 60);
  const hours = Math.floor(minutes / 60);
  return hours === 0 ? `${minutes}분` : minutes % 60 ? `${hours}시간 ${minutes % 60}분` : `${hours}시간`;
}

export function RunnerCollectionDialog({ selection, characterWindowVisible, characterFollowsPointer, onClose, onSelectionChanged, onToggleCharacterWindow, onToggleCharacterFollowing }: Props) {
  const [collection, setCollection] = useState<RunnerSkinCollection | null>(null);
  const [activeRunnerId, setActiveRunnerId] = useState<RunnerId>(selection?.runnerId ?? "coding-cat");
  const [skinId, setSkinId] = useState<RunnerSkinId>(selection?.skinId ?? "default");
  const [query, setQuery] = useState("");
  const [skinPosition, setSkinPosition] = useState(0);
  const [busy, setBusy] = useState(false);
  const [settingBusy, setSettingBusy] = useState(false);
  const pending = busy || settingBusy;
  const [error, setError] = useState<string | null>(null);
  const actionLock = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void getRunnerSkinCollection().then(value => {
      if (mounted.current) { setCollection(value); setActiveRunnerId(value.selected.runnerId); setSkinId(value.selected.skinId); setSkinPosition(Math.max(0, value.characters.find(item => item.runnerId === value.selected.runnerId)?.skins.findIndex(item => item.skinId === value.selected.skinId) ?? 0)); }
    }).catch(() => {
      if (mounted.current) setError("컬렉션을 불러오지 못했어요. 다시 시도해 주세요.");
    });
    return () => { mounted.current = false; };
  }, []);

  const characters = collection?.characters ?? [];
  const character = characters.find(item => item.runnerId === activeRunnerId) ?? characters[0];
  const skin = character?.skins.find(item => item.skinId === skinId) ?? character?.skins.find(item => item.equipped) ?? character?.skins[0];
  const totalSeconds = collection?.totalDevelopmentSeconds ?? 0;
  const search = query.trim().toLocaleLowerCase();
  const visibleCharacters = characters.filter(item => item.name.toLocaleLowerCase().includes(search));

  function browse(item: RunnerCharacter) {
    if (actionLock.current) return;
    const candidate = item.skins.find(candidate => candidate.equipped && candidate.owned) ?? item.skins.find(candidate => candidate.owned) ?? item.skins[0];
    setActiveRunnerId(item.runnerId);
    setSkinId(candidate?.skinId ?? "default");
    setSkinPosition(Math.max(0, item.skins.indexOf(candidate))); setError(null);
    if (candidate) void equip(item, candidate);
  }
  function chooseSkin(candidate: RunnerSkin) {
    if (actionLock.current || !character) return;
    setSkinId(candidate.skinId); setError(null);
    void equip(character, candidate);
  }
  function rotateSkin(step: number) {
    if (actionLock.current || !character || character.skins.length < 2) return;
    const next = skinPosition + step;
    setSkinPosition(next);
    chooseSkin(character.skins[((next % character.skins.length) + character.skins.length) % character.skins.length]);
  }
  async function equip(item: RunnerCharacter, candidate: RunnerSkin) {
    if (actionLock.current || !candidate.owned || (collection?.selected.runnerId === item.runnerId && collection.selected.skinId === candidate.skinId)) return;
    actionLock.current = true; setBusy(true); setError(null);
    let appliedSuccessfully = false;
    try {
      const applied = await equipRunnerSkin(item.runnerId, candidate.skinId);
      appliedSuccessfully = true;
      if (mounted.current) setCollection(current => current ? {
        ...current, selected: applied,
        characters: current.characters.map(item => item.runnerId === applied.runnerId ? { ...item, skins: item.skins.map(candidate => ({ ...candidate, equipped: candidate.skinId === applied.skinId })) } : item)
      } : current);
      await onSelectionChanged();
      const updated = await getRunnerSkinCollection();
      if (mounted.current) setCollection(updated);
    } catch (equipError) {
      if (mounted.current) setError(appliedSuccessfully ? "외형은 적용됐지만 컬렉션을 새로 불러오지 못했어요." : equipError instanceof Error ? equipError.message : "외형을 적용하지 못했어요. 다시 눌러 주세요.");
    } finally {
      actionLock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function reload() {
    setError(null);
    try { const value = await getRunnerSkinCollection(); if (mounted.current) { setCollection(value); if (!collection) { setActiveRunnerId(value.selected.runnerId); setSkinId(value.selected.skinId); setSkinPosition(Math.max(0, value.characters.find(item => item.runnerId === value.selected.runnerId)?.skins.findIndex(item => item.skinId === value.selected.skinId) ?? 0)); } } }
    catch { if (mounted.current) setError("컬렉션을 불러오지 못했어요. 다시 시도해 주세요."); }
  }
  async function changeWindowSetting(action: () => Promise<void>) {
    if (actionLock.current) return;
    actionLock.current = true; setSettingBusy(true); setError(null);
    try { await action(); }
    catch { if (mounted.current) setError("캐릭터 설정을 바꾸지 못했어요. 다시 시도해 주세요."); }
    finally { actionLock.current = false; if (mounted.current) setSettingBusy(false); }
  }

  return <div className="dialog-backdrop" role="presentation">
    <section className="account-dialog runner-collection-dialog" role="dialog" aria-modal="true" aria-labelledby="runner-collection-title" aria-busy={pending} onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
      <header className="runner-collection-heading"><h2 id="runner-collection-title">개발자 컬렉션</h2><button type="button" onClick={onClose} aria-label="캐릭터 컬렉션 닫기"><X size={15} aria-hidden="true" /></button></header>
      <div className="collection-tools">
        <label className="collection-search"><Search size={13} aria-hidden="true" /><input type="search" aria-label="캐릭터 검색" placeholder="캐릭터 이름 검색" value={query} onChange={event => setQuery(event.target.value)} /></label>
      </div>
      <div className="collection-roster collection-scroll">
        {!collection ? <p role="status">{error ? "" : "컬렉션을 불러오는 중…"}</p> : <>
          <div className="collection-characters" role="group" aria-label="캐릭터 선택">{visibleCharacters.map(item => <button type="button" key={item.runnerId} className={[collection.selected.runnerId === item.runnerId && "equipped", activeRunnerId === item.runnerId && "browsing"].filter(Boolean).join(" ")} disabled={pending} onClick={() => browse(item)} aria-label={item.name} aria-pressed={activeRunnerId === item.runnerId} aria-description={collection.selected.runnerId === item.runnerId ? "현재 사용하는 캐릭터" : undefined}>
            <img src={runnerPreviewFrame(item.runnerId, item.skins.find(candidate => candidate.equipped)?.skinId)} alt="" aria-hidden="true" loading="lazy" decoding="async" /><strong>{item.name}</strong>
          </button>)}</div>
          {visibleCharacters.length === 0 && <p className="collection-empty">검색 결과가 없어요.</p>}
        </>}
      </div>
      {error && <p className="runner-collection-error" role="alert">{error}{!collection && <button type="button" onClick={() => void reload()}>다시 불러오기</button>}</p>}
      {character && skin && <section className="collection-skin-panel" aria-label={`${character.name} 스킨`}>
        <header className="collection-skin-heading"><strong>{character.name}</strong></header>
        <div className="collection-carousel" role="region" aria-label="외형 미리보기" onKeyDown={event => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); rotateSkin(event.key === "ArrowLeft" ? -1 : 1); }
        }}>
          {(character.skins.length > 1 ? [-2, -1, 0, 1, 2] : [0]).map(offset => {
            const position = skinPosition + offset;
            const item = character.skins[((position % character.skins.length) + character.skins.length) % character.skins.length];
            const active = collection?.selected.runnerId === character.runnerId && collection.selected.skinId === item.skinId;
            const centered = offset === 0;
            const remaining = Math.max(0, item.requiredActiveSeconds - totalSeconds);
            return <button type="button" key={`${character.runnerId}-${position}`} className={`collection-carousel-card ${centered ? "foil-surface" : ""} ${centered ? "centered" : "side"} ${Math.abs(offset) > 1 ? "far" : ""} ${active ? "equipped" : ""} ${!item.owned ? "locked" : ""}`} style={{ "--skin-accent": skinAccents[character.runnerId][item.skinId] ?? "#aeb8ca", "--card-offset": offset, transform: `translate(-50%, -50%) translateX(${offset * 58}%) translateZ(${centered ? 0 : -55}px) rotateY(${-offset * 24}deg) scale(${centered ? 1 : .86}) rotateX(var(--foil-rx, 0deg)) rotateY(var(--foil-ry, 0deg))` } as CSSProperties} {...(centered ? pointerFoilHandlers : {})} disabled={pending || !centered} tabIndex={centered ? 0 : -1} aria-hidden={!centered || undefined} aria-label={`스킨 선택: ${item.name}`} aria-pressed={centered} aria-description={!item.owned ? `잠김 · 누적 집중 ${formatDuration(item.requiredActiveSeconds)}` : active ? "현재 사용하는 스킨" : undefined} onClick={() => chooseSkin(item)}>
              <span className={`collection-carousel-content ${!centered ? offset < 0 ? "preview-before" : "preview-after" : ""}`} aria-hidden={!centered || undefined}><span className="foil-art collection-skin-art" style={{ "--foil-mask": `url("${runnerPreviewFrame(character.runnerId, item.skinId)}")` } as CSSProperties}><img src={runnerPreviewFrame(character.runnerId, item.skinId)} alt="" aria-hidden="true" decoding="async" /></span>{centered && <span className="collection-carousel-details"><strong>{item.name}</strong><span className="collection-description" title={item.description}>{item.description}</span>
                {!item.owned && centered && <span className="collection-unlock"><span><LockKeyhole size={10} aria-hidden="true" />누적 집중 {formatDuration(item.requiredActiveSeconds)}</span><small>{formatDuration(totalSeconds)} / {formatDuration(item.requiredActiveSeconds)} · {formatDuration(remaining)} 남음</small><span className="collection-meter" role="progressbar" aria-label={`${item.name} 해금 진행도`} aria-valuemin={0} aria-valuemax={item.requiredActiveSeconds} aria-valuenow={Math.min(totalSeconds, item.requiredActiveSeconds)}><i style={{ width: `${item.requiredActiveSeconds > 0 ? Math.min(100, totalSeconds / item.requiredActiveSeconds * 100) : 100}%` }} /></span></span>}
              </span>}{!centered && !item.owned && <LockKeyhole className="collection-preview-lock" size={10} aria-hidden="true" />}</span>
            </button>;
          })}
          {character.skins.length > 1 && ([-1, 1] as const).map(step => {
            const candidate = character.skins[(((skinPosition + step) % character.skins.length) + character.skins.length) % character.skins.length];
            return <button type="button" key={step} className={`collection-carousel-step ${step < 0 ? "previous" : "next"}`} aria-label={`${step < 0 ? "이전 스킨" : "다음 스킨"}: ${candidate.name}`} disabled={pending} onClick={() => rotateSkin(step)}>{step < 0 ? <ChevronLeft size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}</button>;
          })}
        </div>
      </section>}
      <div className="collection-window-settings">
        <div className="collection-follow-row"><button type="button" className="collection-window-toggle" role="switch" aria-checked={characterWindowVisible} disabled={pending} onClick={() => void changeWindowSetting(onToggleCharacterWindow)}><span>화면에 캐릭터 띄우기</span><i aria-hidden="true"><b /></i></button><QuietSpaceSettings disabled={pending}/></div>
        <div className="collection-follow-row"><button type="button" className="collection-window-toggle" role="switch" aria-checked={characterFollowsPointer} disabled={pending} onClick={() => void changeWindowSetting(onToggleCharacterFollowing)}><span>마우스 따라다니기</span><i aria-hidden="true"><b /></i></button>{characterFollowsPointer&&<PointerFollowSettings disabled={pending}/>}</div>
      </div>
    </section>
  </div>;
}
import { QuietSpaceSettings } from "./QuietSpaceSettings";
