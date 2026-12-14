import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { defaultTrayWidgets } from "../services/trayWidgets";
import { WidgetDrawer } from "./WidgetDrawer";

function Harness() {
  const [layout, setLayout] = useState(defaultTrayWidgets);
  return <WidgetDrawer layout={layout} saving={false} error={null} onChange={setLayout} onRetry={async () => {}} onClose={() => {}} />;
}
describe("widget drawer controls", () => {
  it("offers only current tray widgets and toggles without deleting a row", () => {
    render(<Harness />);
    expect(screen.getAllByRole("switch")).toHaveLength(7);
    const toggle = screen.getByRole("switch", { name: "키 입력 표시" });
    fireEvent.click(toggle); expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle); expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("switch", { name: /학습|메모|독서/ })).not.toBeInTheDocument();
  });
  it("lets keyboard users reorder both displayed and hidden items", () => {
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByRole("switch", { name: "실시간 급여 표시" }));
    const grip = screen.getByRole("button", { name: "실시간 급여 순서 변경" });
    fireEvent.keyDown(grip, { key: "ArrowUp" });
    const rows = [...container.querySelectorAll("[data-widget-row]")];
    expect(rows[5]).toHaveAttribute("data-widget-row", "salary");
    expect(screen.getByRole("switch", { name: "실시간 급여 표시" })).toHaveAttribute("aria-checked", "false");
  });
});
