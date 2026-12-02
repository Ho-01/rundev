import { ArrowLeft, Check, ChevronRight, LockKeyhole, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { runnerPreviewFrame } from "../assets/runners";
import { equipRunnerSkin, getRunnerSkinCollection } from "../services/rundev";
import type { RunnerCharacter, RunnerId, RunnerSelection, RunnerSkinCollection, RunnerSkinId } from "../types/activity";
import "./runnerCollection.css";

type Props = {
  selection: RunnerSelection | null;
  characterWindowVisible: boolean;
  characterFollowsPointer: boolean;
  onClose: () => void;
  onSelectionChanged: () => Promise<void>;
  onToggleCharacterWindow: () => Promise<void>;
  onToggleCharacterFollowing: () => Promise<void>;
};
type Filter = "all" | "owned" | "locked";

function formatDuration(seconds: number) {
  const minutes = Math.ceil(Math.max(0, seconds) / 60);
  const hours = Math.floor(minutes / 60);
  return hours === 0 ? `${minutes}분` : minutes % 60 ? `${hours}시간 ${minutes % 60}분` : `${hours}시간`;
}

export function RunnerCollectionDialog({ selection, characterWindowVisible, characterFollowsPointer, onClose, onSelectionChanged, onToggleCharacterWindow, onToggleCharacterFollowing }: Props) {
  const [collection, setCollection] = useState<RunnerSkinCollection | null>(null);
  const [activeRunnerId, setActiveRunnerId] = useState<RunnerId>(selection?.runnerId ?? "coding-cat");
  const [skinId, setSkinId] = useState<RunnerSkinId>(selection?.skinId ?? "default");
  const [view, setView] = useState<"characters" | "skins">("characters");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState(false);
  const [settingBusy, setSettingBusy] = useState(false);
  const pending = busy || settingBusy;
  const [error, setError] = useState<string | null>(null);
  const actionLock = useRef(false);
  const body = useRef<HTMLDivElement>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void getRunnerSkinCollection().then(value => {
      if (mounted.current) { setCollection(value); setActiveRunnerId(value.selected.runnerId); setSkinId(value.selected.skinId); }
    }).catch(() => {
      if (mounted.current) setError("컬렉션을 불러오지 못했어요. 다시 시도해 주세요.");
    });
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => { body.current?.scrollTo?.(0, 0); }, [view, activeRunnerId, query, filter]);

  const characters = collection?.characters ?? [];
  const character = characters.find(item => item.runnerId === activeRunnerId) ?? characters[0];
  const skin = character?.skins.find(item => item.skinId === skinId) ?? character?.skins.find(item => item.equipped) ?? character?.skins[0];
  const equipped = !!skin && collection?.selected.runnerId === character?.runnerId && collection.selected.skinId === skin.skinId;
  const totalSeconds = collection?.totalDevelopmentSeconds ?? 0;
  const remaining = Math.max(0, (skin?.requiredActiveSeconds ?? 0) - totalSeconds);
  const search = query.trim().toLocaleLowerCase();
  const visibleCharacters = characters.filter(item => item.name.toLocaleLowerCase().includes(search));
  const visibleSkins = character?.skins.filter(item => `${item.name} ${item.description}`.toLocaleLowerCase().includes(search) && (filter === "all" || (filter === "owned" ? item.owned : !item.owned))) ?? [];

  function browse(item: RunnerCharacter) {
    if (pending) return;
    setActiveRunnerId(item.runnerId);
    setSkinId(item.skins.find(candidate => candidate.equipped)?.skinId ?? item.skins[0]?.skinId ?? "default");
    setQuery(""); setFilter("all"); setView("skins"); setError(null);
  }
  function back() { setView("characters"); setQuery(""); setFilter("all"); }
  async function equip() {
    if (actionLock.current || !character || !skin?.owned || equipped) return;
    actionLock.current = true; setBusy(true); setError(null);
    try {
      const applied = await equipRunnerSkin(character.runnerId, skin.skinId);
      if (mounted.current) setCollection(current => current ? {
        ...current, selected: applied,
        characters: current.characters.map(item => item.runnerId === applied.runnerId ? { ...item, skins: item.skins.map(candidate => ({ ...candidate, equipped: candidate.skinId === applied.skinId })) } : item)
      } : current);
      await onSelectionChanged();
      const updated = await getRunnerSkinCollection();
      if (mounted.current) setCollection(updated);
    } catch (equipError) {
      if (mounted.current) setError(equipError instanceof Error ? equipError.message : "장착하지 못했어요. 다시 시도해 주세요.");
    } finally {
      actionLock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function reload() {
    setError(null);
    try { const value = await getRunnerSkinCollection(); if (mounted.current) setCollection(value); }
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
        {view === "skins" && character && <div className="collection-context"><button type="button" disabled={pending} onClick={back}><ArrowLeft size={13} aria-hidden="true" />캐릭터 목록</button><span>{character.name}</span></div>}
        <label className="collection-search"><Search size={13} aria-hidden="true" /><input type="search" aria-label={view === "characters" ? "캐릭터 검색" : "스킨 검색"} placeholder={view === "characters" ? "캐릭터 이름 검색" : "스킨 이름·설명 검색"} value={query} onChange={event => setQuery(event.target.value)} /></label>
        <div className="collection-counts">{view === "characters" ? <><span>캐릭터 {characters.length}명</span><span>스킨 {characters.reduce((sum, item) => sum + item.skins.length, 0)}개</span></> : <>
          <div className="collection-filters" role="group" aria-label="스킨 보유 상태">{([['all', '전체'], ['owned', '보유'], ['locked', '잠김']] as const).map(([id, label]) => <button type="button" key={id} onClick={() => setFilter(id)} aria-pressed={filter === id}>{label}</button>)}</div><span>{character?.skins.filter(item => item.owned).length}/{character?.skins.length} 해금</span>
        </>}</div>
      </div>
      <div className="collection-body" ref={body}>
        {!collection ? <p role="status">{error ? "" : "컬렉션을 불러오는 중…"}</p> : view === "characters" ? <>
          <div className="collection-characters" aria-label="캐릭터 선택">{visibleCharacters.map(item => <button type="button" key={item.runnerId} className={collection.selected.runnerId === item.runnerId ? "equipped" : undefined} disabled={pending} onClick={() => browse(item)} aria-label={item.name} aria-description={`스킨 ${item.skins.filter(candidate => candidate.owned).length}/${item.skins.length} 해금${collection.selected.runnerId === item.runnerId ? " · 장착 중" : ""}`}>
            <img src={runnerPreviewFrame(item.runnerId, item.skins.find(candidate => candidate.equipped)?.skinId)} alt="" aria-hidden="true" loading="lazy" decoding="async" /><strong>{item.name}</strong><span>스킨 {item.skins.filter(candidate => candidate.owned).length}/{item.skins.length}</span>{collection.selected.runnerId === item.runnerId && <i className="collection-equipped-mark" title="장착 중" aria-hidden="true"><Check size={10} /></i>}
          </button>)}</div>
          {visibleCharacters.length === 0 && <p className="collection-empty">검색 결과가 없어요.</p>}
        </> : <div className="collection-skins" aria-label="스킨 선택">{visibleSkins.map(item => {
          const active = collection.selected.runnerId === character?.runnerId && collection.selected.skinId === item.skinId;
          return <button type="button" key={item.skinId} disabled={pending} aria-label={`스킨 미리보기: ${item.name}`} aria-pressed={skin?.skinId === item.skinId} onClick={() => { setSkinId(item.skinId); setError(null); }}>
            <img src={runnerPreviewFrame(character!.runnerId, item.skinId)} alt="" aria-hidden="true" loading="lazy" decoding="async" /><span><strong>{item.name}</strong><small>{active ? "장착 중" : item.owned ? "보유 중" : `누적 집중 ${formatDuration(item.requiredActiveSeconds)}`}</small>{!item.owned && <span className="collection-meter" role="progressbar" aria-label={`${item.name} 해금 진행도`} aria-valuemin={0} aria-valuemax={item.requiredActiveSeconds} aria-valuenow={Math.min(totalSeconds, item.requiredActiveSeconds)}><i style={{ width: `${item.requiredActiveSeconds > 0 ? Math.min(100, totalSeconds / item.requiredActiveSeconds * 100) : 100}%` }} /></span>}</span>
            {!item.owned ? <LockKeyhole size={13} aria-hidden="true" /> : active ? <Check size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
          </button>;
        })}{visibleSkins.length === 0 && <p className="collection-empty">이 조건에 해당하는 스킨이 없어요.</p>}</div>}
      </div>
      {error && <p className="runner-collection-error" role="alert">{error}{!collection && <button type="button" onClick={() => void reload()}>다시 불러오기</button>}</p>}
      {character && skin && <footer className="collection-preview" role="region" aria-label="외형 미리보기" aria-live="polite">
        <div className="collection-preview-row"><img src={runnerPreviewFrame(character.runnerId, skin.skinId)} alt={`${character.name} · ${skin.name} 미리보기`} /><div><strong>{skin.name}</strong><small>{character.name}</small></div><button type="button" className="collection-equip" disabled={pending || !skin.owned || equipped} onClick={() => void equip()}>{busy ? "적용 중…" : !skin.owned ? <><LockKeyhole size={12} aria-hidden="true" />잠김</> : equipped ? <><Check size={12} aria-hidden="true" />장착 중</> : "장착하기"}</button></div>
        {view === "skins" && <p className="collection-description">{skin.description}</p>}
        {!skin.owned && <p className="collection-unlock">누적 집중 {formatDuration(skin.requiredActiveSeconds)}<span>{formatDuration(totalSeconds)} / {formatDuration(skin.requiredActiveSeconds)} · {formatDuration(remaining)} 남음</span></p>}
      </footer>}
      <div className="collection-window-settings">
        <button type="button" className="collection-window-toggle" role="switch" aria-checked={characterWindowVisible} disabled={pending} onClick={() => void changeWindowSetting(onToggleCharacterWindow)}><span>화면에 캐릭터 띄우기</span><i aria-hidden="true"><b /></i></button>
        <button type="button" className="collection-window-toggle" role="switch" aria-checked={characterFollowsPointer} disabled={pending} onClick={() => void changeWindowSetting(onToggleCharacterFollowing)}><span>마우스 따라다니기</span><i aria-hidden="true"><b /></i></button>
      </div>
    </section>
  </div>;
}
