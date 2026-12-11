import {fireEvent,render,screen,waitFor} from "@testing-library/react";
import {QuietSpaceSettings} from "./QuietSpaceSettings";
import * as service from "../services/characterWindow";
it("keeps the previous consent on save failure and explains local-only analysis",async()=>{
 vi.spyOn(service,"getQuietSpaceSettings").mockResolvedValue({enabled:false,permitted:true,supported:true});
 const save=vi.spyOn(service,"setQuietSpaceEnabled").mockRejectedValueOnce(new Error("failure")).mockResolvedValueOnce({enabled:true,permitted:true,supported:true});
 render(<QuietSpaceSettings/>);
 fireEvent.click(screen.getByRole("button",{name:"글씨 피해 머물기 설정"}));
 const toggle=await screen.findByRole("switch",{name:"글씨 피해 머물기"});
 await waitFor(()=>expect(toggle).toBeEnabled());fireEvent.click(toggle);
 expect(await screen.findByRole("alert")).toHaveTextContent("설정을 저장하지 못했어요");expect(toggle).toHaveAttribute("aria-checked","false");
 fireEvent.click(toggle);await waitFor(()=>expect(toggle).toHaveAttribute("aria-checked","true"));expect(save).toHaveBeenCalledWith(true);
 expect(screen.getByText(/저장·전송하지 않아요/)).toBeInTheDocument();
});
it("offers an explicit permission retry without pretending capture is permitted",async()=>{
 vi.spyOn(service,"getQuietSpaceSettings").mockResolvedValue({enabled:true,permitted:false,supported:true});
 const save=vi.spyOn(service,"setQuietSpaceEnabled").mockResolvedValue({enabled:true,permitted:false,supported:true});
 render(<QuietSpaceSettings/>);fireEvent.click(screen.getByRole("button",{name:"글씨 피해 머물기 설정"}));fireEvent.click(await screen.findByRole("button",{name:"권한 확인"}));await waitFor(()=>expect(save).toHaveBeenCalledWith(true));expect(screen.getByText(/화면 접근 권한이 필요해요/)).toBeInTheDocument();
});
it("closes on Escape even when focus left the popup",async()=>{
 vi.spyOn(service,"getQuietSpaceSettings").mockResolvedValue({enabled:false,permitted:true,supported:true});
 render(<QuietSpaceSettings/>);const trigger=screen.getByRole("button",{name:"글씨 피해 머물기 설정"});fireEvent.click(trigger);await screen.findByRole("switch",{name:"글씨 피해 머물기"});
 fireEvent.keyDown(document,{key:"Escape"});expect(screen.queryByRole("switch",{name:"글씨 피해 머물기"})).not.toBeInTheDocument();expect(trigger).toHaveAttribute("aria-expanded","false");
});
