export const MAX_TRAY_WIDGET_HEIGHT = 480;

/** Measure natural content, never the scroll viewport's minimum scrollHeight. */
export function measureTrayWidgetHeight(content: HTMLElement, expanded: boolean, summaryPinned: boolean): number {
  const main = content.parentElement;
  if (!main) return MAX_TRAY_WIDGET_HEIGHT;
  // Keep the cards at the main column width; the scrollbar uses the right padding.
  const width = content.getBoundingClientRect().width;
  if (width > 0) content.style.setProperty("--tray-widget-content-width", `${width}px`);
  const style = getComputedStyle(main);
  let height = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0) + 2;
  for (const child of Array.from(content.children)) {
    const css = getComputedStyle(child);
    if (css.display === "none" || css.position === "absolute" || css.position === "fixed") continue;
    const natural = child.classList.contains("tray-widget-scroll")
      ? child.querySelector(".tray-widget-list")!.getBoundingClientRect().height
      : child.getBoundingClientRect().height;
    height += natural + (parseFloat(css.marginTop) || 0) + (parseFloat(css.marginBottom) || 0);
  }
  const minimum = expanded ? MAX_TRAY_WIDGET_HEIGHT : summaryPinned ? 320 : 128;
  return Math.min(MAX_TRAY_WIDGET_HEIGHT, Math.max(minimum, Math.ceil(height)));
}
