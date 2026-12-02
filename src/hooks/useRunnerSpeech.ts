import { useCallback, useEffect, useRef, useState } from "react";
import { chooseRunnerSpeech } from "../components/runnerSpeechMessages";

export function useRunnerSpeech(active: boolean) {
  const [speech, setSpeech] = useState(() => chooseRunnerSpeech());
  const wasActive = useRef(active);
  const nextSpeech = useCallback(() => setSpeech(previous => chooseRunnerSpeech(previous)), []);
  useEffect(() => {
    if (active && !wasActive.current) nextSpeech();
    wasActive.current = active;
  }, [active, nextSpeech]);
  return { speech, nextSpeech };
}
