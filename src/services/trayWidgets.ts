import { invoke } from "@tauri-apps/api/core";

export const trayWidgetIds = ["growth", "activity", "keyboard", "codex", "claude", "cursor", "salary"] as const;
export type TrayWidgetId = typeof trayWidgetIds[number];
export type TrayWidgetLayout = { widgets: Array<{ id: TrayWidgetId; enabled: boolean }> };
export const defaultTrayWidgets = (): TrayWidgetLayout => ({ widgets: trayWidgetIds.map(id => ({ id, enabled: true })) });
const key = "rundev.tray-widgets.preview.v1";
export function normalizeTrayWidgets(layout: TrayWidgetLayout): TrayWidgetLayout {
  const seen = new Set<TrayWidgetId>();
  const widgets: TrayWidgetLayout["widgets"] = [];
  for (const widget of layout.widgets) {
    if (!trayWidgetIds.includes(widget.id) || seen.has(widget.id)) continue;
    seen.add(widget.id); widgets.push(widget);
  }
  return { widgets: [...widgets, ...trayWidgetIds.filter(id => !seen.has(id)).map(id => ({ id, enabled: true }))] };
}
export async function getTrayWidgets(): Promise<TrayWidgetLayout> {
  if ("__TAURI_INTERNALS__" in window) return invoke("get_tray_widgets");
  const stored = localStorage.getItem(key);
  return stored ? normalizeTrayWidgets(JSON.parse(stored)) : defaultTrayWidgets();
}
export async function setTrayWidgets(layout: TrayWidgetLayout): Promise<void> {
  if ("__TAURI_INTERNALS__" in window) return invoke("set_tray_widgets", { layout });
  localStorage.setItem(key, JSON.stringify(layout));
}

/** Serializes optimistic changes so a slow old write cannot restore an old order. */
export class TrayWidgetWriter {
  layout: TrayWidgetLayout;
  private saved: string;
  private pending: Promise<void> | null = null;
  constructor(initial: TrayWidgetLayout, private save = setTrayWidgets) { this.layout = initial; this.saved = JSON.stringify(initial); }
  flush(): Promise<void> {
    if (this.pending) return this.pending;
    this.pending = (async () => {
      while (JSON.stringify(this.layout) !== this.saved) {
        const value = this.layout;
        const snapshot = JSON.stringify(value);
        await this.save(value);
        this.saved = snapshot;
      }
    })().finally(() => { this.pending = null; });
    return this.pending;
  }
}
