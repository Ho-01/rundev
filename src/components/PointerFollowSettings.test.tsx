import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PointerFollowSettings } from "./PointerFollowSettings";
import * as service from "../services/characterWindow";

beforeEach(()=>localStorage.clear());
it("persists range and speed, restores them and handles Escape locally",async()=>{
  const parent=vi.fn();const view=render(<div onKeyDown={parent}><PointerFollowSettings/></div>);
  fireEvent.click(screen.getByRole("button",{name:"따라다니기 설정"}));
  const radius=screen.getByRole("combobox",{name:"배회 범위"});
  await waitFor(()=>expect(radius).toBeEnabled());
  fireEvent.change(radius,{target:{value:"240"}});
  await waitFor(()=>expect(radius).toHaveValue("240"));
  fireEvent.change(screen.getByRole("combobox",{name:"따라오는 속도"}),{target:{value:"quick"}});
  await waitFor(()=>expect(screen.getByRole("combobox",{name:"따라오는 속도"})).toHaveValue("quick"));
  fireEvent.keyDown(radius,{key:"Escape"});
  expect(parent).not.toHaveBeenCalled();expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  view.unmount();render(<PointerFollowSettings/>);
  fireEvent.click(screen.getByRole("button",{name:"따라다니기 설정"}));
  await waitFor(()=>expect(screen.getByRole("combobox",{name:"배회 범위"})).toHaveValue("240"));
  expect(screen.getByRole("combobox",{name:"따라오는 속도"})).toHaveValue("quick");
});
it("keeps the saved value on failure and allows retry",async()=>{
  const save=vi.spyOn(service,"setPointerFollowPreferences").mockRejectedValueOnce(new Error("save failed"));
  render(<PointerFollowSettings/>);fireEvent.click(screen.getByRole("button",{name:"따라다니기 설정"}));
  const radius=screen.getByRole("combobox",{name:"배회 범위"});await waitFor(()=>expect(radius).toBeEnabled());
  fireEvent.change(radius,{target:{value:"240"}});await screen.findByRole("alert");expect(radius).toHaveValue("160");
  fireEvent.change(radius,{target:{value:"240"}});await waitFor(()=>expect(radius).toHaveValue("240"));expect(save).toHaveBeenCalledTimes(2);
});
