import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { getTrayPanels, legacyPanels, setTrayPanels, subscribeTrayPhases, transitionTrayLayout, type TrayFrame, type TrayPanels, type TrayPhase } from "../services/trayPanels";
import { applyTrayFrame, applyTrayPhase } from "./trayLayoutStyle";
// Monotonic across a webview reload as well as rapid clicks in one mount.
let nextRequest = Date.now() * 1024;

/** Native layout is the sole geometry writer; no independent height/panel effects. */
export function useTrayLayout(height: number, drawer: boolean, active: boolean, enabled: boolean) {
  const [panels, update] = useState<TrayPanels>(legacyPanels);
  const rootRef = useRef<HTMLElement>(null);
  const phaseRef = useRef<TrayPhase | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frame, setFrame] = useState<TrayFrame>({ left: 0, right: 0, height: 520, request: 0 });
  const [shown, setShown] = useState({ left: panels.left, right: panels.right, drawer, pinned: panels.summaryPinned });
  const revision = useRef(0);
  const request = useRef(0);
  const completed = useRef(0);
  const writes = useRef(Promise.resolve());
  const previousActive = useRef(false);
  const initialized = useRef(false);
  useLayoutEffect(() => {
    if (phaseRef.current) applyTrayPhase(rootRef.current, phaseRef.current);
    else applyTrayFrame(rootRef.current, frame);
  }, [frame]);
  useEffect(() => {
    let disposed = false;
    let unlisten = () => {};
    const initialRevision = revision.current;
    void (async () => {
      const dispose = await subscribeTrayPhases(phase => {
        if (disposed || phase.end.request !== request.current || phase.end.request === completed.current) return;
        phaseRef.current = phase;
        // Only phase boundaries cross IPC. Resizing is followed by CSS itself.
        applyTrayPhase(rootRef.current, phase);
      });
      if (disposed) { dispose(); return; }
      unlisten = dispose;
      const saved = await getTrayPanels();
      if (disposed) return;
      if (initialRevision === revision.current) update(saved);
      setReady(true);
    })().catch(() => { if (!disposed) { setError("패널 설정을 불러오지 못했어요."); setReady(true); } });
    return () => { disposed = true; unlisten(); };
  }, []);
  const change = (next: TrayPanels) => {
    revision.current++;
    update(next);
    // Serialize writes so an older slow request cannot overwrite the final click.
    writes.current = writes.current.catch(() => {}).then(() => setTrayPanels(next)).then(() => setError(null)).catch(() => setError("패널 상태를 저장하지 못했어요."));
  };
  useEffect(() => {
    if (!ready || !enabled) return;
    const reopened = active && !previousActive.current;
    previousActive.current = active;
    if (!active && initialized.current) return;
    const animate = initialized.current && !reopened && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    initialized.current = true;
    const id = ++nextRequest;
    request.current = id;
    const target = { left: drawer ? 320 : panels.left ? 172 : 0, right: panels.right ? 172 : panels.summaryPinned ? 52 : 0, height: drawer || panels.left || panels.right ? 480 : Math.max(panels.summaryPinned ? 320 : 128, height), request: id };
    setShown(old => ({ left: panels.left || old.left, right: panels.right || old.right, drawer: drawer || (!panels.left && old.drawer), pinned: panels.summaryPinned || old.pinned }));
    // Let React mount the fixed-width contents before the first native frame.
    let disposed = false;
    const timer = window.setTimeout(() => {
      if (disposed) return;
      void transitionTrayLayout(target, animate).then(actual => {
        if (disposed || request.current !== id) return;
        completed.current = id;
        phaseRef.current = null;
        setFrame(actual ?? target);
        setShown({ left: panels.left, right: panels.right, drawer, pinned: panels.summaryPinned });
      }).catch(() => { if (!disposed) setError("트레이 크기를 변경하지 못했어요."); });
    }, 0);
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [panels, height, drawer, active, ready, enabled]);
  return { panels, change, frame, shown, error, rootRef };
}
