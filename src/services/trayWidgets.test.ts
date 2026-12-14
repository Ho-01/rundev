import { describe, expect, it } from "vitest";
import { defaultTrayWidgets, normalizeTrayWidgets, TrayWidgetWriter, type TrayWidgetLayout } from "./trayWidgets";

describe("tray widget persistence", () => {
  it("appends new widgets while retaining order and hidden widgets", () => {
    const result = normalizeTrayWidgets({ widgets: [{ id: "salary", enabled: false }, { id: "salary", enabled: true }] });
    expect(result.widgets[0]).toEqual({ id: "salary", enabled: false });
    expect(result.widgets).toHaveLength(7);
  });
  it("drains rapid toggles and reordering in order during a slow write", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const writes: TrayWidgetLayout[] = [];
    const writer = new TrayWidgetWriter(defaultTrayWidgets(), async layout => { writes.push(layout); if (writes.length === 1) await gate; });
    writer.layout = { widgets: defaultTrayWidgets().widgets.map(widget => ({ ...widget, enabled: false })) };
    const saving = writer.flush();
    writer.layout = { widgets: [...defaultTrayWidgets().widgets].reverse() };
    const last = writer.flush();
    release(); await Promise.all([saving, last]);
    expect(writes).toHaveLength(2);
    expect(writes[0].widgets.every(widget => !widget.enabled)).toBe(true);
    expect(writes[1].widgets[0].id).toBe("salary");
    expect(writes[1].widgets.every(widget => widget.enabled)).toBe(true);
  });
  it("retains a failed change for a retry", async () => {
    let fail = true;
    const writer = new TrayWidgetWriter(defaultTrayWidgets(), async () => { if (fail) throw Error("disk"); });
    writer.layout = { widgets: [...writer.layout.widgets].reverse() };
    await expect(writer.flush()).rejects.toThrow("disk");
    fail = false; await writer.flush();
    expect(writer.layout.widgets[0].id).toBe("salary");
  });
});
