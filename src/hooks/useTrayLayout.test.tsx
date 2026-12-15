import { act, renderHook, waitFor } from "@testing-library/react";
import { useTrayLayout } from "./useTrayLayout";
import * as service from "../services/trayPanels";

describe("tray layout", () => {
  it("reserves dialog height independently of the small home and side panels", async () => {
    localStorage.clear();
    const view = renderHook(({overlay}) => useTrayLayout(176,false,true,true,overlay ? {height:480,instant:true} : undefined), {initialProps:{overlay:false}});
    await waitFor(() => expect(view.result.current.frame.height).toBe(176));
    view.rerender({overlay:true});
    await waitFor(() => expect(view.result.current.frame.height).toBe(480));
    expect(view.result.current.panels).toMatchObject({left:false,right:false});
    view.rerender({overlay:false});
    await waitFor(() => expect(view.result.current.frame.height).toBe(176));
  });
  it("animates only the height needed by a menu and restores home height on close", async () => {
    localStorage.clear();
    const transition = vi.spyOn(service, "transitionTrayLayout");
    const view = renderHook(({menu}) => useTrayLayout(176,false,true,true,menu ? {height:268,instant:false} : undefined), {initialProps:{menu:false}});
    await waitFor(() => expect(view.result.current.frame.height).toBe(176));
    view.rerender({menu:true});
    await waitFor(() => expect(transition).toHaveBeenLastCalledWith(expect.objectContaining({height:268}),true,expect.any(Object)));
    await waitFor(() => expect(view.result.current.frame.height).toBe(268));
    view.rerender({menu:false});
    await waitFor(() => expect(transition).toHaveBeenLastCalledWith(expect.objectContaining({height:176}),true,expect.any(Object)));
    await waitFor(() => expect(view.result.current.frame.height).toBe(176));
    view.unmount();
  });
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });
  it("keeps both panels open across hiding, reopening and remounting", async () => {
    const transition = vi.spyOn(service, "transitionTrayLayout");
    const view = renderHook(({ active }) => useTrayLayout(176, false, active, true), { initialProps: { active: true } });
    await waitFor(() => expect(transition).toHaveBeenCalled());
    act(() => view.result.current.change({ left: true, right: true, summaryPinned: false }));
    await waitFor(() => expect(view.result.current.frame).toMatchObject({ left: 172, right: 172, height: 480 }));
    view.rerender({ active: false });
    view.rerender({ active: true });
    await waitFor(() => expect(transition).toHaveBeenLastCalledWith(expect.objectContaining({ left: 172, right: 172, height: 480 }), false, expect.any(Object)));
    await waitFor(() => expect(localStorage.getItem("rundev.tray-panels.preview.v1")).toContain('"left":true'));
    view.unmount();
    const reopened = renderHook(() => useTrayLayout(176, false, true, true));
    await waitFor(() => expect(reopened.result.current.frame).toMatchObject({ left: 172, right: 172, height: 480 }));
  });
  it("ignores a late old transition completion after rapid clicks", async () => {
    const finish: Array<() => void> = [];
    vi.spyOn(service, "transitionTrayLayout").mockImplementation(target => new Promise(resolve => finish.push(() => resolve(target))));
    const view = renderHook(() => useTrayLayout(176, false, true, true));
    await waitFor(() => expect(finish).toHaveLength(1));
    act(() => finish[0]());
    act(() => view.result.current.change({ left: true, right: false, summaryPinned: false }));
    await waitFor(() => expect(finish).toHaveLength(2));
    act(() => view.result.current.change({ left: false, right: true, summaryPinned: false }));
    await waitFor(() => expect(finish).toHaveLength(3));
    act(() => finish[2]());
    await waitFor(() => expect(view.result.current.frame).toMatchObject({ left: 0, right: 172 }));
    act(() => finish[1]());
    await waitFor(() => expect(view.result.current.frame).toMatchObject({ left: 0, right: 172 }));
  });
});
