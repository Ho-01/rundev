import { useCallback, useEffect, useRef, useState } from "react";
import { defaultTrayWidgets, getTrayWidgets, TrayWidgetWriter, type TrayWidgetLayout } from "../services/trayWidgets";

export function useTrayWidgets() {
  const [layout, setLayout] = useState(defaultTrayWidgets);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const writer = useRef<TrayWidgetWriter | null>(null);
  const alive = useRef(true);
  const generation = useRef(0);
  const load = useCallback(async () => {
    const request = ++generation.current;
    try { const value = await getTrayWidgets(); if (!alive.current || request !== generation.current) return; writer.current = new TrayWidgetWriter(value); setLayout(value); setReady(true); setError(null); }
    catch { if (alive.current && request === generation.current) setError("위젯 설정을 불러오지 못했어요."); }
  }, []);
  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; generation.current++; }; }, [load]);
  const save = useCallback(async () => {
    if (!writer.current) return;
    setSaving(true);
    try { await writer.current.flush(); if (alive.current) setError(null); }
    catch { if (alive.current) setError("위젯 설정을 저장하지 못했어요. 다시 시도해 주세요."); }
    finally { if (alive.current) setSaving(false); }
  }, []);
  const change = useCallback((next: TrayWidgetLayout) => {
    if (!writer.current) return;
    writer.current.layout = next; setLayout(next); void save();
  }, [save]);
  return { layout, ready, error, saving, change, retry: ready ? save : load };
}
