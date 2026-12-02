import { invoke } from "@tauri-apps/api/core";
export type ActivityApp = { identifier: string; name: string; enabled: boolean; builtin: boolean };
export type AppSource = "running" | "installed";
const native = () => "__TAURI_INTERNALS__" in window;
const key = "rundev.activityApps.preview";
const defaults: ActivityApp[] = ["code.exe", "cursor.exe", "windowsterminal.exe", "powershell.exe"].map((identifier, i) => ({ identifier, name: ["VS Code", "Cursor", "Windows Terminal", "PowerShell"][i], enabled: true, builtin: true }));
export async function getActivityApps(): Promise<ActivityApp[]> {
  if (native()) return invoke("get_activity_apps");
  return JSON.parse(localStorage.getItem(key) ?? JSON.stringify(defaults));
}
export async function setActivityApp(app: ActivityApp, enabled: boolean): Promise<ActivityApp[]> {
  if (native()) return invoke("set_activity_app", { identifier: app.identifier, name: app.name, enabled });
  const identifier = app.identifier.trim().toLowerCase();
  if (!identifier || /[\\/:*?\u0000-\u001f]/.test(identifier)) throw new Error("앱 식별자를 확인해 주세요.");
  const rows = (await getActivityApps()).filter(r => r.identifier !== identifier);
  if (enabled || app.builtin) rows.push({ ...app, identifier, enabled });
  localStorage.setItem(key, JSON.stringify(rows));
  return rows;
}
export async function resetActivityApps(): Promise<ActivityApp[]> {
  if (native()) return invoke("reset_activity_apps");
  localStorage.removeItem(key); return getActivityApps();
}
export async function discoverActivityApps(source: AppSource): Promise<ActivityApp[]> {
  if (native()) return invoke("discover_activity_apps", { source });
  return [];
}
