import { netDisplacement } from "./CharacterGoalWindow";

it("lets the visual net recoil settle after impact",()=>{
  expect(netDisplacement(0)).toBe(0);
  expect(netDisplacement(.12)).toBeCloseTo(.56485,3);
  expect(netDisplacement(.4)).toBeLessThan(0);
  expect(Math.abs(netDisplacement(1.4))).toBeLessThan(.003);
});
