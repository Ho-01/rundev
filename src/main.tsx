import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import "./styles.css";
import { initializeAppearance } from "./services/appearance";

void initializeAppearance();

const isTauri = "__TAURI_INTERNALS__" in window;
const currentWindowLabel = isTauri ? getCurrentWindow().label : null;
const isCharacterWindow = currentWindowLabel === "character";
const isSalaryWindow = currentWindowLabel === "character-salary";
const isGoalWindow = currentWindowLabel === "character-goal";
const isGoalPreview = !isTauri && location.hash === "#goal-preview";
const isNotesWindow = currentWindowLabel === "notes" || (!isTauri && location.hash === "#notes");
if (!isTauri) {
  window.addEventListener("hashchange", () => {
    if ((location.hash === "#notes") !== isNotesWindow || (location.hash === "#goal-preview") !== isGoalPreview) location.reload();
  });
}
// Import only the active window's tree. The salary companion does not load the
// dashboard, charts, physics engine or character sprite catalog.
const View = lazy(() => isGoalWindow || isGoalPreview
  ? import("./components/CharacterGoalWindow").then(module => ({ default:isGoalPreview?module.GoalPreview:module.CharacterGoalWindow }))
  : isNotesWindow
  ? import("./components/NotesWindow").then((module) => ({ default: module.NotesWindow }))
  : isSalaryWindow
  ? import("./components/CharacterSalaryWindow").then((module) => ({ default: module.CharacterSalaryWindow }))
  : isCharacterWindow
    ? import("./components/CharacterWindow").then((module) => ({ default: module.CharacterWindow }))
    : import("./App").then((module) => ({ default: module.App })));
if (isCharacterWindow || isSalaryWindow || isGoalWindow) {
  document.documentElement.classList.add("character-body");
  document.body.classList.add("character-body");
}

if (!isCharacterWindow && !isSalaryWindow && !isNotesWindow && !isGoalWindow && !isGoalPreview) document.documentElement.classList.add("tray-canvas");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={null}><View /></Suspense>
  </StrictMode>
);
