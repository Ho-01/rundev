import { netDisplacement } from "./CharacterGoalWindow";

it("receives the impact, rebounds and settles with the native net spring timing",()=>{
  expect(netDisplacement(0)).toBe(0);
  expect(netDisplacement(.12)).toBeCloseTo(.56485,3);
  expect(netDisplacement(.4)).toBeLessThan(0);
  expect(Math.abs(netDisplacement(1.4))).toBeLessThan(.003);
});
