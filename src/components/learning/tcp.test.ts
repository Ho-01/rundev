import { completionId, hex, tcpExercises, tcpQuizPages, tcpSegment } from "./tcp";
import { canStudy, learningFields } from "./catalog";

it("enables only network TCP across the complete catalog", () => {
  expect(learningFields.flatMap(f => f.topics.filter(t => canStudy(f.id, t.name)).map(t => `${f.id}/${t.name}`))).toEqual(["network/TCP"]);
});
it("provides a valid pseudo-header checksum including an intentionally bad data offset", () => {
  for (const bytes of [tcpSegment(), tcpSegment(1000, "HELLO", 4), tcpSegment(1010, "WORLD")]) {
    const packet = [192, 0, 2, 10, 198, 51, 100, 20, 0, 6, 0, bytes.length, ...bytes, 0];
    let sum = 0;
    for (let i = 0; i < packet.length - 1; i += 2) sum += packet[i] * 256 + packet[i + 1];
    while (sum > 0xffff) sum = (sum & 0xffff) + (sum >>> 16);
    expect(sum).toBe(0xffff);
  }
  expect(hex(tcpSegment().slice(20))).toBe("48 45 4C 4C 4F");
  expect(tcpExercises.flatMap(e => e.questions)).toHaveLength(14);
});

it("preserves completion identity when OX groups become individual pages", () => {
  expect(tcpQuizPages).toHaveLength(14);
  expect(tcpQuizPages.every(page => page.questions.length === 1)).toBe(true);
  expect(tcpQuizPages.map(page => completionId(page, 0))).toEqual(tcpExercises.flatMap(e => e.questions.map((_, i) => completionId(e, i))));
});
