import { flyingClip } from "../domain/runnerAnimation";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { Maximize2, X } from "lucide-react";
import type { DragDropEvent } from "@tauri-apps/api/webview";
import { desktopRunnerFrames } from "../assets/runners/desktop";
import { feedingRunnerFrames } from "../assets/runners/feeding";
import { grabbedRunnerFrames } from "../assets/runners/grabbed";
import { roamingRunnerFrames } from "../assets/runners/roaming";
import { flyingRunnerFrames } from "../assets/runners/flying";
import type { RunnerId, RunnerSkinId } from "../types/activity";
import {
  type CharacterThrowState,
  beginCharacterGoal,
  beginCharacterDrag,
  getCharacterThrowState,
  subscribeCharacterThrow,
  beginCharacterFileDrop,
  endCharacterDrag,
  endCharacterFileDrop,
  finishCharacterResize,
  getCharacterWindowState,
  getCharacterRunner,
  requestCharacterWhip,
  resizeCharacterWindow,
  setCharacterWindowVisible,
  showCharacterContextMenu,
  subscribeCharacterMotion,
  subscribeCharacterFileDrop,
  subscribeCharacterDragEnd,
  subscribeCharacterWindowState,
  subscribeRunnerSelection,
  subscribeTypingPulse,
  trashDroppedFiles
} from "../services/characterWindow";

import { heldClip, idleClip, runnerFeedClip, runnerMotion, runnerWalkClip, typingClip } from "../domain/runnerAnimation";
import "./characterEffects.css";

const DRAG_THRESHOLD = 7;
const DRAG_DELAY_MS = 140;
const CHARACTER_SIZE_MIN = 36;
const CHARACTER_SIZE_MAX = 128;
const DEFAULT_CHARACTER_SIZE = 48;





type FeedPhase = "idle" | "ready" | "processing" | "consuming" | "finishing";
export function CharacterWindow() {
  const [runnerId, setRunnerId] = useState<RunnerId>("coding-cat");
  const [skinId, setSkinId] = useState<RunnerSkinId>("default");
  const [frame, setFrame] = useState(0);
  const [typingMotion, setTypingMotion] = useState(0);
  const [followPointer, setFollowPointer] = useState(false);
  const [roaming, setRoaming] = useState(false);
  const [moving, setMoving] = useState(false);
  const [flying, setFlying] = useState(false);
  const [charging, setCharging] = useState(false);
  const spinning = flying || charging;
  const [flyingFrame, setFlyingFrame] = useState(0);
  const spriteRef = useRef<HTMLImageElement>(null);
  const spinRef = useRef<Animation | null>(null);
  const spinRateRef = useRef(1);
  const [hoveringCharacter, setHoveringCharacter] = useState(false);
  const [direction, setDirection] = useState(1);
  const [roamingFrame, setRoamingFrame] = useState(0);
  const [whipPulse, setWhipPulse] = useState<0 | 1 | 2>(0);
  const [dragVisualActive, setDragVisualActive] = useState(false);
  const [resizingCharacter, setResizingCharacter] = useState(false);
  const [grabbedFrame, setGrabbedFrame] = useState(0);
  const [characterSize, setCharacterSize] = useState(DEFAULT_CHARACTER_SIZE);
  const [feedPhase, setFeedPhase] = useState<FeedPhase>("idle");
  const [feedFrame, setFeedFrame] = useState(0);
  const lastTypingAt = useRef(Number.NEGATIVE_INFINITY);
  const typingEnergy = useRef(0);
  const rescheduleAnimation = useRef<() => void>(() => {});
  const dragTimer = useRef<number | null>(null);
  const dragOrigin = useRef({ x: 0, y: 0 });
  const grabAnchor = useRef({ x: 0.5, y: 0.5 });
  const dragStarted = useRef(false);
  const dragPausePromise = useRef<Promise<void> | null>(null);
  const dragPauseActive = useRef(false);
  const dragPauseReleaseRequested = useRef(false);
  const dragPauseSafetyTimer = useRef<number | null>(null);
  const characterSizeRef = useRef(DEFAULT_CHARACTER_SIZE);
  const resizeGesture = useRef<{ pointerId: number; startX: number; startY: number; startSize: number } | null>(null);
  const resizePending = useRef<number | null>(null);
  const resizeFlushPromise = useRef<Promise<void> | null>(null);
  const whipTimer = useRef<number | null>(null);
  const feedPhaseRef = useRef<FeedPhase>("idle");
  const feedBeginPromise = useRef<Promise<void> | null>(null);
  const feedFinishTimer = useRef<number | null>(null);
  const [windowVisible, setWindowVisible] = useState(false);
  const frames = desktopRunnerFrames(runnerId, skinId);
  const feedingFrames = feedingRunnerFrames(runnerId, skinId);
  const grabbedFrames = grabbedRunnerFrames(runnerId, skinId);
  const roamingFrames = roamingRunnerFrames(runnerId, skinId);
  const flyingFrames = flyingRunnerFrames(runnerId, skinId);
  const profile = runnerMotion(runnerId, skinId);
  const feedClip = runnerFeedClip(runnerId, skinId);
  const grabbedClip = profile.grabbed ?? heldClip;
  const walkClip = runnerWalkClip(runnerId, skinId, roamingFrames.length);

  useEffect(() => {
    // Decode the whole selected set before a walk/drop first needs its next pose.
    const images = [...frames, ...roamingFrames, ...feedingFrames, ...grabbedFrames, ...flyingFrames].map(src => {
      const image = new Image();
      image.src = src;
      void image.decode().catch(() => {});
      return image;
    });
    return () => { images.length = 0; };
  }, [runnerId, skinId]);

  useEffect(() => {
    let disposed = false;
    let unlisten = () => {};
    const apply = (state: CharacterThrowState) => {
      if (disposed) return;
      setFlying(state.flying);
      setCharging(state.charging);
      spinRateRef.current = state.spinRate;
      const animation = spinRef.current;
      if (animation && (state.flying || state.charging)) {
        if (typeof animation.updatePlaybackRate === "function") animation.updatePlaybackRate(state.spinRate);
        else animation.playbackRate = state.spinRate;
      }
      if (state.flying) setHoveringCharacter(false);
    };
    void subscribeCharacterThrow(apply).then(dispose => {
      if (disposed) { dispose(); return; }
      unlisten = dispose;
      return getCharacterThrowState().then(apply);
    });
    return () => { disposed = true; unlisten(); };
  }, []);

  // Keep the same compositor animation across charging -> flying, preserving
  // its angle while Rust updates the playback rate without React per-frame work.
  useLayoutEffect(() => {
    if (!spinning || !windowVisible || feedPhase !== "idle") return;
    const image = spriteRef.current;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const animation = !reduced && image?.animate ? image.animate([{ transform:"rotate(0deg)" }, { transform:"rotate(360deg)" }], { duration:700, iterations:Infinity }) : null;
    if (animation) {
      animation.id = "rundev-character-spin";
      // A negative rate at time zero immediately finishes a Web Animation.
      // Start at a whole-cycle offset so either direction has ample runway,
      // while the visible starting angle and subsequent reversals stay intact.
      animation.currentTime = 700 * 1_000_000;
      animation.playbackRate = spinRateRef.current;
    }
    spinRef.current = animation;
    return () => { animation?.cancel(); spinRef.current = null; };
  }, [spinning, windowVisible, feedPhase, runnerId, skinId]);

  useEffect(() => {
    setFlyingFrame(flyingClip.frames[0]);
    if (!flying || !windowVisible || feedPhase !== "idle") return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let index = 0;
    let timer: number | undefined;
    const next = () => { timer = window.setTimeout(() => { index = (index + 1) % flyingClip.frames.length; setFlyingFrame(flyingClip.frames[index]); next(); }, flyingClip.durations[index]); };
    if (!reduced) next();
    return () => { if (timer !== undefined) window.clearTimeout(timer); };
  }, [flying, windowVisible, feedPhase, runnerId, skinId]);

  useEffect(() => {
    setRoamingFrame(0);
    if (!windowVisible || feedPhase !== "idle" || (!roaming && !followPointer) || !moving || profile.floating || roamingFrames.length < 2) return;
    let step = 0;
    let timer = 0;
    const advance = () => {
      timer = window.setTimeout(() => {
        step = (step + 1) % walkClip.frames.length;
        setRoamingFrame(walkClip.frames[step]);
        advance();
      }, walkClip.durations[step]);
    };
    advance();
    return () => window.clearTimeout(timer);
  }, [feedPhase, moving, roaming, followPointer, profile.walkMs, roamingFrames.length, runnerId, skinId, windowVisible]);

  useEffect(() => {
    setGrabbedFrame(0);
    if (!windowVisible || feedPhase !== "idle" || (!dragVisualActive && !charging) || grabbedFrames.length < 2) return;
    let step = 0;
    let timer = 0;
    const advance = () => {
      timer = window.setTimeout(() => {
        step = (step + 1) % grabbedClip.frames.length;
        setGrabbedFrame(grabbedClip.frames[step]);
        advance();
      }, grabbedClip.durations[step]);
    };
    advance();
    return () => window.clearTimeout(timer);
  }, [dragVisualActive, charging, feedPhase, grabbedFrames.length, runnerId, skinId, windowVisible]);

  useEffect(() => {
    void getCharacterRunner().then((selection) => {
      setRunnerId(selection.runnerId);
      setSkinId(selection.skinId);
    });
    let unlisten = () => {};
    void subscribeRunnerSelection((selection) => {
      setRunnerId(selection.runnerId);
      setSkinId(selection.skinId);
    }).then((next) => {
      unlisten = next;
    });
    return () => unlisten();
  }, []);

  useEffect(() => {
    let unlistenState = () => {};
    let unlistenMotion = () => {};
    let active = true;

    function applyState({ followPointer: follows, roaming: isRoaming, moving: isMoving, direction: nextDirection, visible, size }: {
      followPointer: boolean;
      roaming: boolean;
      moving: boolean;
      direction: number;
      visible: boolean;
      size: number;
    }) {
      setFollowPointer(follows);
      setRoaming(isRoaming);
      setMoving(isMoving);
      setDirection(nextDirection);
      setWindowVisible(visible);
      if (isMoving || !visible) setHoveringCharacter(false);
      if (Number.isFinite(size)) {
        const nextSize = Math.min(CHARACTER_SIZE_MAX, Math.max(CHARACTER_SIZE_MIN, size));
        characterSizeRef.current = nextSize;
        setCharacterSize(nextSize);
      }
    }

    void Promise.all([
      subscribeCharacterWindowState(applyState),
      subscribeCharacterMotion(({ moving: isMoving, direction: nextDirection }) => {
        setMoving(isMoving);
        setDirection(nextDirection);
        if (isMoving) setHoveringCharacter(false);
      })
    ]).then(([nextState, nextMotion]) => {
      if (!active) {
        nextState();
        nextMotion();
        return;
      }
      unlistenState = nextState;
      unlistenMotion = nextMotion;
      return getCharacterWindowState().then(applyState);
    });

    return () => {
      active = false;
      unlistenState();
      unlistenMotion();
    };
  }, []);

  useEffect(() => {
    let timer = 0;
    let idleStep = 0;
    let typingStep = 0;
    const idle = idleClip(runnerId, skinId);
    setFrame(0);

    function schedule() {
      if (!windowVisible || moving || dragVisualActive || feedPhase !== "idle") return;
      const now = performance.now();
      const sinceTyping = now - lastTypingAt.current;
      const typing = sinceTyping < 420;
      const delay = typing ? 120 - typingEnergy.current * 30 : idle.durations[idleStep];
      timer = window.setTimeout(() => {
        const nextNow = performance.now();
        const nextSinceTyping = nextNow - lastTypingAt.current;
        const nextTyping = nextSinceTyping < 420;
        if (nextTyping) {
          if (nextSinceTyping > 90) {
            typingEnergy.current = Math.max(0.35, typingEnergy.current - delay / 900);
          }
        } else {
          typingEnergy.current = Math.max(0, typingEnergy.current - delay / 260);
        }
        if (nextTyping) {
          typingStep = (typingStep + 1) % typingClip.frames.length;
          setFrame(typingClip.frames[typingStep]);
        }
        else {
          idleStep = (idleStep + 1) % idle.frames.length;
          setFrame(idle.frames[idleStep]);
        }
        setTypingMotion(nextTyping ? (typingStep + 1) % 4 : 0);
        schedule();
      }, delay);
    }

    rescheduleAnimation.current = () => {
      window.clearTimeout(timer);
      schedule();
    };
    schedule();
    return () => {
      window.clearTimeout(timer);
      rescheduleAnimation.current = () => {};
    };
  }, [dragVisualActive, feedPhase, frames.length, moving, runnerId, skinId, windowVisible]);

  useEffect(() => {
    let unlisten = () => {};
    void subscribeTypingPulse(() => {
      const now = performance.now();
      const startingSession = now - lastTypingAt.current >= 420;
      lastTypingAt.current = now;
      typingEnergy.current = Math.min(
        1,
        Math.max(startingSession ? 0.55 : typingEnergy.current, typingEnergy.current + 0.16)
      );
      if (startingSession && !moving && feedPhase === "idle") {
        setFrame(typingClip.frames[0]);
        setTypingMotion(1);
      }
      rescheduleAnimation.current();
    }).then((next) => {
      unlisten = next;
    });
    return () => unlisten();
  }, [feedPhase, frames.length, moving]);

  function setFeedState(next: FeedPhase) {
    feedPhaseRef.current = next;
    setFeedPhase(next);
    if (next === "idle" || next === "ready" || next === "processing") setFeedFrame(0);
  }

  function clearFeedFinishTimer() {
    if (feedFinishTimer.current !== null) {
      window.clearTimeout(feedFinishTimer.current);
      feedFinishTimer.current = null;
    }
  }

  function startFileDropHover() {
    if (feedPhaseRef.current !== "idle" || feedBeginPromise.current !== null) return;
    setHoveringCharacter(false);
    setFeedState("ready");
    const pending = beginCharacterFileDrop();
    feedBeginPromise.current = pending;
    void pending.catch(() => {
      if (feedPhaseRef.current === "ready") setFeedState("idle");
      feedBeginPromise.current = null;
    });
  }

  function finishFileDrop() {
    clearFeedFinishTimer();
    const pending = feedBeginPromise.current ?? Promise.resolve();
    feedBeginPromise.current = null;
    setFeedState("finishing");
    void pending
      .then(() => endCharacterFileDrop())
      .catch(() => {})
      .finally(() => setFeedState("idle"));
  }

  function playConsumeAnimation() {
    let sequenceIndex = 1;
    setFeedState("consuming");
    setFeedFrame(feedClip.frames[sequenceIndex]);

    function advance() {
      sequenceIndex += 1;
      if (sequenceIndex >= feedClip.frames.length - 1) {
        setFeedFrame(feedClip.frames[feedClip.frames.length - 1]);
        feedFinishTimer.current = window.setTimeout(finishFileDrop, feedClip.durations[feedClip.durations.length - 1]);
        return;
      }
      setFeedFrame(feedClip.frames[sequenceIndex]);
      feedFinishTimer.current = window.setTimeout(advance, feedClip.durations[sequenceIndex]);
    }

    feedFinishTimer.current = window.setTimeout(advance, feedClip.durations[sequenceIndex]);
  }

  function consumeDroppedFiles(paths: string[]) {
    if (feedPhaseRef.current !== "ready" || paths.length === 0) return;
    setFeedState("processing");
    const pending = feedBeginPromise.current ?? Promise.resolve();
    void pending
      .then(() => trashDroppedFiles(paths))
      .then((moved) => {
        if (moved < 1) {
          finishFileDrop();
          return;
        }
        playConsumeAnimation();
      })
      .catch(() => finishFileDrop());
  }

  function handleFileDropEvent(event: DragDropEvent) {
    if (event.type === "enter" || event.type === "over") {
      startFileDropHover();
      return;
    }
    if (event.type === "drop") {
      consumeDroppedFiles(event.paths);
      return;
    }
    if (feedPhaseRef.current === "ready") finishFileDrop();
  }

  useEffect(() => {
    let unlisten = () => {};
    let active = true;
    void subscribeCharacterFileDrop(handleFileDropEvent).then((next) => {
      if (!active) {
        next();
        return;
      }
      unlisten = next;
    });
    return () => {
      active = false;
      unlisten();
      clearFeedFinishTimer();
      const pending = feedBeginPromise.current;
      feedBeginPromise.current = null;
      if (pending) void pending.then(() => endCharacterFileDrop()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    let unlisten = () => {};
    void subscribeCharacterDragEnd(() => {
      clearDragTimer();
      finishWindowDrag();
    }).then((next) => {
      unlisten = next;
    });
    return () => unlisten();
  }, []);

  function clearDragTimer() {
    if (dragTimer.current !== null) {
      window.clearTimeout(dragTimer.current);
      dragTimer.current = null;
    }
  }

  function clearDragPauseSafetyTimer() {
    if (dragPauseSafetyTimer.current !== null) {
      window.clearTimeout(dragPauseSafetyTimer.current);
      dragPauseSafetyTimer.current = null;
    }
  }

  function requestEndRoamingDrag() {
    dragPauseReleaseRequested.current = true;
    const pending = dragPausePromise.current;
    if (!pending) return;
    void pending.then(() => {
      if (!dragPauseReleaseRequested.current) return;
      dragPauseReleaseRequested.current = false;
      dragPauseActive.current = false;
      dragPausePromise.current = null;
      clearDragPauseSafetyTimer();
      return endCharacterDrag();
    }).catch(() => {
      dragPauseReleaseRequested.current = false;
      dragPauseActive.current = false;
      dragPausePromise.current = null;
      clearDragPauseSafetyTimer();
    });
  }

  function finishWindowDrag() {
    dragStarted.current = false;
    setHoveringCharacter(false);
    setDragVisualActive(false);
    requestEndRoamingDrag();
  }

  function startWindowDrag() {
    setHoveringCharacter(false);
    setGrabbedFrame(0);
    setDragVisualActive(true);
    dragPauseReleaseRequested.current = false;
    const pending = beginCharacterDrag(grabAnchor.current);
    dragPausePromise.current = pending;
    void pending
      .then(() => {
        if (!dragStarted.current || dragPauseReleaseRequested.current) {
          dragPauseReleaseRequested.current = false;
          dragPausePromise.current = null;
          return endCharacterDrag();
        }
        if (roaming || followPointer) {
          dragPauseActive.current = true;
          clearDragPauseSafetyTimer();
          dragPauseSafetyTimer.current = window.setTimeout(() => {
            requestEndRoamingDrag();
          }, 15_000);
        }
      })
      .catch(() => {
        setDragVisualActive(false);
        requestEndRoamingDrag();
      });
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || feedPhaseRef.current !== "idle") return;
    void beginCharacterGoal().catch(() => {});
    event.currentTarget.setPointerCapture(event.pointerId);
    dragOrigin.current = { x: event.clientX, y: event.clientY };
    grabAnchor.current = {
      x: event.clientX / Math.max(1, window.innerWidth),
      y: event.clientY / Math.max(1, window.innerHeight)
    };
    dragStarted.current = false;
    clearDragTimer();
    dragTimer.current = window.setTimeout(() => {
      dragTimer.current = null;
      dragStarted.current = true;
      startWindowDrag();
    }, DRAG_DELAY_MS);
  }

  function continueDrag(event: PointerEvent<HTMLDivElement>) {
    if (dragStarted.current || dragTimer.current === null) return;
    const dx = event.clientX - dragOrigin.current.x;
    const dy = event.clientY - dragOrigin.current.y;
    if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    clearDragTimer();
    dragStarted.current = true;
    startWindowDrag();
  }

  function finishPointer(event: PointerEvent<HTMLDivElement>) {
    clearDragTimer();
    finishWindowDrag();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function cancelPointer() {
    clearDragTimer();
    // Capture can be canceled by a native move/resize or DPI change while the
    // physical button is still down. The native release event ends the grab.
    if (!dragStarted.current) finishWindowDrag();
  }

  function handlePointerEnter() {
    if (!moving && feedPhaseRef.current === "idle" && !dragStarted.current) {
      setHoveringCharacter(true);
    }
  }

  function handlePointerLeave() {
    setHoveringCharacter(false);
  }

  function clampCharacterSize(size: number) {
    return Math.min(CHARACTER_SIZE_MAX, Math.max(CHARACTER_SIZE_MIN, size));
  }

  function flushCharacterResize() {
    if (resizeFlushPromise.current) return resizeFlushPromise.current;
    const pending = (async () => {
      while (resizePending.current !== null) {
        const requestedSize = resizePending.current;
        resizePending.current = null;
        try {
          const appliedSize = await resizeCharacterWindow(requestedSize);
          characterSizeRef.current = appliedSize;
          setCharacterSize(appliedSize);
        } catch {
          resizePending.current = null;
          return;
        }
      }
    })();
    resizeFlushPromise.current = pending;
    void pending.finally(() => {
      if (resizeFlushPromise.current !== pending) return;
      resizeFlushPromise.current = null;
      if (resizePending.current !== null) void flushCharacterResize();
    });
    return pending;
  }

  function startCharacterResize(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || feedPhaseRef.current !== "idle" || dragVisualActive) return;
    event.preventDefault();
    event.stopPropagation();
    clearDragTimer();
    setHoveringCharacter(false);
    resizeGesture.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startSize: characterSizeRef.current
    };
    setResizingCharacter(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function continueCharacterResize(event: PointerEvent<HTMLButtonElement>) {
    const gesture = resizeGesture.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const horizontalDistance = gesture.startX - event.clientX;
    const verticalDistance = event.clientY - gesture.startY;
    const nextSize = clampCharacterSize(gesture.startSize + (horizontalDistance + verticalDistance) / 2);
    characterSizeRef.current = nextSize;
    setCharacterSize(nextSize);
    resizePending.current = nextSize;
    void flushCharacterResize();
  }

  function finishCharacterResizeGesture(event: PointerEvent<HTMLButtonElement>) {
    const gesture = resizeGesture.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    resizeGesture.current = null;
    setResizingCharacter(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    resizePending.current = characterSizeRef.current;
    void flushCharacterResize().finally(() => {
      void finishCharacterResize(characterSizeRef.current)
        .then((appliedSize) => {
          characterSizeRef.current = appliedSize;
          setCharacterSize(appliedSize);
        })
        .catch(() => {});
    });
  }

  function handleDoubleClick(event: MouseEvent<HTMLDivElement>) {
    if (feedPhase !== "idle" || roaming || moving) return;
    event.preventDefault();
    clearDragTimer();
    void requestCharacterWhip().then((accepted) => {
      if (!accepted) return;
      setWhipPulse((current) => (current === 1 ? 2 : 1));
      if (whipTimer.current !== null) window.clearTimeout(whipTimer.current);
      whipTimer.current = window.setTimeout(() => setWhipPulse(0), 850);
    }).catch(() => {});
  }

  const draggingCharacter = (dragVisualActive || charging) && feedPhase === "idle";
  const canResizeCharacter = feedPhase === "idle" && !draggingCharacter && !flying;
  const controlsVisible = hoveringCharacter
    && !moving
    && !flying
    && feedPhase === "idle"
    && !draggingCharacter
    && !resizingCharacter;
  const roamingMoving = feedPhase === "idle" && !draggingCharacter && !flying && (roaming || followPointer) && moving;
  const movingDirection = direction < 0 ? -1 : 1;
  const shouldFlipForDirection = movingDirection !== profile.direction;
  const movingClass = roamingMoving && shouldFlipForDirection ? " roaming-direction-flipped" : "";
  const feedClass = feedPhase === "ready"
    ? " file-drop-ready"
    : feedPhase === "processing"
      ? " file-drop-ready"
      : feedPhase === "consuming" || feedPhase === "finishing"
      ? " file-drop-consuming"
      : "";
  const className = `character-window${charging ? " character-charging" : ""}${flying ? " character-flying" : ""}${feedClass}${controlsVisible ? " character-controls-visible" : ""}${draggingCharacter ? " character-dragging" : ""}${resizingCharacter ? " character-resizing" : ""}${typingMotion && !draggingCharacter && !roamingMoving && !flying && feedPhase === "idle" ? ` typing-motion-${typingMotion}` : ""}${followPointer ? " following-pointer" : ""}${roaming ? " roaming-mode" : ""}${roamingMoving ? ` roaming-moving${movingClass}` : ""}${whipPulse && !draggingCharacter && !flying ? ` whip-pulse-${whipPulse}` : ""}`;
  const characterStyle = profile.floating ? {
    "--float-period": `${profile.floating.periodMs}ms`,
    "--float-bob": `${profile.floating.bobPx * characterSize / 48}px`,
    "--float-tilt": `${profile.floating.tiltDeg}deg`
  } as CSSProperties : undefined;
  const image = feedPhase !== "idle"
    ? feedingFrames[feedFrame]
    : flying
      ? flyingFrames[flyingFrame % flyingFrames.length]
    : draggingCharacter
      ? grabbedFrames[grabbedFrame % grabbedFrames.length]
    : roamingMoving
      ? roamingFrames[roamingFrame % roamingFrames.length]
      : frames[frame];

  return (
    <div
      className={`${className}${roamingMoving && profile.floating && !whipPulse ? " floating-moving" : ""}`}
      data-runner={runnerId}
      data-skin={skinId}
      style={characterStyle}
      onPointerDown={startDrag}
      onPointerMove={continueDrag}
      onPointerUp={finishPointer}
      onPointerCancel={cancelPointer}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onDoubleClick={handleDoubleClick}
      onContextMenu={(event) => {
        event.preventDefault();
        void showCharacterContextMenu();
      }}
      title={
        roaming
          ? "모니터를 자유롭게 돌아다니는 중 · 우클릭으로 옵션 열기"
          : followPointer
            ? "마우스 근처에서 노는 중 · 드래그로 이동 · 우클릭으로 옵션 열기"
            : "드래그해서 이동 · 더블클릭으로 채찍질 · 우클릭으로 옵션 열기"
      }
    >
      <img ref={spriteRef} src={image} alt="RunDev 캐릭터" draggable={false} />
      {canResizeCharacter && (
        <button
          className="character-control character-resize-handle"
          type="button"
          aria-label="캐릭터 크기 조절"
          title={`크기 조절 (${Math.round(characterSize)}px)`}
          onPointerDown={startCharacterResize}
          onPointerMove={continueCharacterResize}
          onPointerUp={finishCharacterResizeGesture}
          onPointerCancel={finishCharacterResizeGesture}
        >
          <Maximize2 size={10} strokeWidth={2.4} />
        </button>
      )}
      <button
        className="character-control character-hide-button"
        type="button"
        aria-label="캐릭터 숨기기"
        title="숨기기"
        onPointerDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onClick={() => void setCharacterWindowVisible(false)}
      >
        <X size={9} />
      </button>
    </div>
  );
}
