import type { MouseEvent, PointerEvent, SyntheticEvent } from "react";
import "./pointerFoil.css";

function reset(event: SyntheticEvent<HTMLElement>) {
  const element = event.currentTarget;
  delete element.dataset.foilActive;
  for (const property of ["--foil-rx", "--foil-ry", "--foil-x", "--foil-y"]) element.style.removeProperty(property);
}

function follow(event: PointerEvent<HTMLElement>) {
  if (event.pointerType === "touch" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const element = event.currentTarget;
  const bounds = element.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
  const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
  const tierBadge = element.classList.contains("growth-tier-mark");
  const degrees = tierBadge ? 16 : 4;
  // Stronger near the center, easing smoothly into the same maximum angle.
  const sensitivity = tierBadge ? 3 : 2.4;
  const response = (value: number) => Math.tanh(value * sensitivity) / Math.tanh(sensitivity);
  element.style.setProperty("--foil-rx", `${response(1 - y * 2) * degrees}deg`);
  element.style.setProperty("--foil-ry", `${response(x * 2 - 1) * degrees}deg`);
  element.style.setProperty("--foil-x", `${x * 100}%`);
  element.style.setProperty("--foil-y", `${y * 100}%`);
  element.dataset.foilActive = "true";
}

// Local visual feedback only: no pointer history, persistence or native calls.
export const pointerFoilHandlers = {
  onPointerEnter: follow, onPointerMove: follow,
  onPointerLeave: reset, onPointerCancel: reset, onBlur: reset,
};

export function spinTierBadge(event: MouseEvent<HTMLButtonElement>) {
  event.stopPropagation();
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const layer = event.currentTarget.querySelector<HTMLElement>(".tier-spin-layer");
  if (!layer) return;
  layer.getAnimations().forEach(animation => animation.cancel());
  layer.animate([{ transform:"rotateY(0deg)" }, { transform:"rotateY(720deg)" }], {
    duration:1200, easing:"cubic-bezier(.2,.65,.25,1)",
  });
}
