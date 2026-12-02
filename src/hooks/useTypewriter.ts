import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export const SPEECH_CHARACTER_INTERVAL_MS = 36;

export function useTypewriter(text: string) {
  const characters = useMemo(() => Array.from(
    new Intl.Segmenter("ko", { granularity: "grapheme" }).segment(text),
    part => part.segment
  ), [text]);
  const [progress, setProgress] = useState({ text, count: 0 });
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = useCallback(() => {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => {
    stop();
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setProgress({ text, count: characters.length });
      return;
    }
    let count = 0;
    setProgress({ text, count });
    if (characters.length > 0) timer.current = setInterval(() => {
      count += 1;
      setProgress({ text, count });
      if (count >= characters.length) stop();
    }, SPEECH_CHARACTER_INTERVAL_MS);
    return stop;
  }, [text, characters, stop]);
  const count = progress.text === text ? progress.count : 0;
  const finish = useCallback(() => {
    stop();
    setProgress({ text, count: characters.length });
  }, [text, characters, stop]);
  return { displayedText: characters.slice(0, count).join(""), complete: count >= characters.length, finish };
}
