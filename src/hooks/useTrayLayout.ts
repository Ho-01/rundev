import { useEffect, useRef, useState } from "react";
import { getTrayPanels, legacyPanels, setTrayPanels, transitionTrayLayout, type TrayFrame, type TrayPanels } from "../services/trayPanels";
// Monotonic across a webview reload as well as rapid clicks in one mount.
let nextRequest = Date.now() * 1024;

/** Native layout is the sole geometry writer; no independent height/panel effects. */
export type TrayOverlay = { height: number; instant: boolean };
export function useTrayLayout(height: number, drawer: boolean, active: boolean, enabled: boolean, overlay?: TrayOverlay) {
  const overlayHeight = overlay?.height ?? 0;
  const instantOverlay = overlay?.instant ?? false;
  const [panels, update] = useState<TrayPanels>(legacyPanels);
  const rootRef = useRef<HTMLElement>(null);
  const [canvasWidth, setCanvasWidth] = useState(812);
  const motionFrame = useRef<TrayFrame>({ left: 0, right: 0, height: 480, request: 0 });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frame, setFrame] = useState<TrayFrame>({ left: 0, right: 0, height: 520, request: 0 });
  const [shown, setShown] = useState({ left: panels.left, right: panels.right, drawer, pinned: panels.summaryPinned });
  const revision = useRef(0);
  const request = useRef(0);
  const writes = useRef(Promise.resolve());
  const previousActive = useRef(false);
  const initialized = useRef(false);
  useEffect(() => {
    let disposed = false;
    const initialRevision = revision.current;
    void (async () => {
      const saved = await getTrayPanels();
      if (disposed) return;
      if (initialRevision === revision.current) update(saved);
      setReady(true);
    })().catch(() => { if (!disposed) { setError("패널 설정을 불러오지 못했어요."); setReady(true); } });
    return () => { disposed = true; };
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
    const animate = initialized.current && !reopened && !instantOverlay && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    initialized.current = true;
    const id = ++nextRequest;
    request.current = id;
    const target = { left: drawer ? 320 : panels.left ? 172 : 0, right: panels.right ? 172 : panels.summaryPinned ? 52 : 0, height: Math.max(overlayHeight, drawer || panels.left || panels.right ? 480 : Math.max(panels.summaryPinned ? 320 : 128, height)), request: id };
    setShown(old => ({ left: panels.left || old.left, right: panels.right || old.right, drawer: drawer || (!panels.left && old.drawer), pinned: panels.summaryPinned || old.pinned }));
    // Let React mount the fixed-width contents before the first native frame.
    let disposed = false;
    const timer = window.setTimeout(() => {
      if (disposed) return;
      void transitionTrayLayout(target, animate, {
        root: rootRef.current, start: motionFrame.current,
        isCurrent: () => !disposed && request.current === id,
        onFrame: value => { motionFrame.current = value; },
        onCanvas: canvas => setCanvasWidth(320 + canvas.left + canvas.right)
      }).then(actual => {
        if (disposed || request.current !== id) return;
        motionFrame.current = actual ?? target;
        setFrame(actual ?? target);
        setShown({ left: panels.left, right: panels.right, drawer, pinned: panels.summaryPinned });
      }).catch(() => { if (!disposed) setError("트레이 크기를 변경하지 못했어요."); });
    }, 0);
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [panels, height, drawer, active, ready, enabled, overlayHeight, instantOverlay]);
  return { panels, change, frame, shown, error, rootRef, canvasWidth };
}
