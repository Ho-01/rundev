import type { RunnerId, RunnerSkinId } from "../../types/activity";
import spaceCat1 from "./ui/coding-cat/space-cat/01.png";
import spaceCat2 from "./ui/coding-cat/space-cat/02.png";
import spaceCat3 from "./ui/coding-cat/space-cat/03.png";
import spaceCat4 from "./ui/coding-cat/space-cat/04.png";
import crispyShrimp1 from "./ui/coding-shrimp/crispy-shrimp/01.png";
import crispyShrimp2 from "./ui/coding-shrimp/crispy-shrimp/02.png";
import crispyShrimp3 from "./ui/coding-shrimp/crispy-shrimp/03.png";
import crispyShrimp4 from "./ui/coding-shrimp/crispy-shrimp/04.png";
import codingCat1 from "./ui/coding-cat/01.png";
import codingCat2 from "./ui/coding-cat/02.png";
import codingCat3 from "./ui/coding-cat/03.png";
import codingCat4 from "./ui/coding-cat/04.png";
import codingShrimp1 from "./ui/coding-shrimp/01.png";
import codingShrimp2 from "./ui/coding-shrimp/02.png";
import codingShrimp3 from "./ui/coding-shrimp/03.png";
import codingShrimp4 from "./ui/coding-shrimp/04.png";
import codingVtuber1 from "./ui/coding-vtuber/01.png";
import codingVtuber2 from "./ui/coding-vtuber/02.png";
import codingVtuber3 from "./ui/coding-vtuber/03.png";
import codingVtuber4 from "./ui/coding-vtuber/04.png";
import poolPartyVtuber1 from "./ui/coding-vtuber/pool-party/01.png";
import poolPartyVtuber2 from "./ui/coding-vtuber/pool-party/02.png";
import poolPartyVtuber3 from "./ui/coding-vtuber/pool-party/03.png";
import poolPartyVtuber4 from "./ui/coding-vtuber/pool-party/04.png";
import santaVtuber1 from "./ui/coding-vtuber/santa/01.png";
import santaVtuber2 from "./ui/coding-vtuber/santa/02.png";
import santaVtuber3 from "./ui/coding-vtuber/santa/03.png";
import santaVtuber4 from "./ui/coding-vtuber/santa/04.png";
import codingChubbyCat1 from "./ui/coding-chubby-cat/01.png";
import codingChubbyCat2 from "./ui/coding-chubby-cat/02.png";
import codingChubbyCat3 from "./ui/coding-chubby-cat/03.png";
import codingChubbyCat4 from "./ui/coding-chubby-cat/04.png";
import cheeseCat1 from "./ui/coding-chubby-cat/cheese-cutlet/01.png";
import cheeseCat2 from "./ui/coding-chubby-cat/cheese-cutlet/02.png";
import cheeseCat3 from "./ui/coding-chubby-cat/cheese-cutlet/03.png";
import cheeseCat4 from "./ui/coding-chubby-cat/cheese-cutlet/04.png";
import teddyCat1 from "./ui/coding-chubby-cat/teddy-hoodie/01.png";
import teddyCat2 from "./ui/coding-chubby-cat/teddy-hoodie/02.png";
import teddyCat3 from "./ui/coding-chubby-cat/teddy-hoodie/03.png";
import teddyCat4 from "./ui/coding-chubby-cat/teddy-hoodie/04.png";

import codingHacker1 from "./ui/coding-hacker/01.png";
import codingHacker2 from "./ui/coding-hacker/02.png";
import codingHacker3 from "./ui/coding-hacker/03.png";
import codingHacker4 from "./ui/coding-hacker/04.png";

import poolHacker1 from "./ui/coding-hacker/pool-party/01.png";
import poolHacker2 from "./ui/coding-hacker/pool-party/02.png";
import poolHacker3 from "./ui/coding-hacker/pool-party/03.png";
import poolHacker4 from "./ui/coding-hacker/pool-party/04.png";

export const runnerFramesById: Record<RunnerId, string[]> = {
  "coding-hacker": [codingHacker1, codingHacker2, codingHacker3, codingHacker4],
  "coding-cat": [codingCat1, codingCat2, codingCat3, codingCat4],
  "coding-shrimp": [
    codingShrimp1,
    codingShrimp2,
    codingShrimp3,
    codingShrimp4
  ],
  "coding-vtuber": [codingVtuber1, codingVtuber2, codingVtuber3, codingVtuber4],
  "coding-chubby-cat": [codingChubbyCat1, codingChubbyCat2, codingChubbyCat3, codingChubbyCat4]
};

export const runnerOptions: { id: RunnerId; name: string; frame: string }[] = [
  { id: "coding-cat", name: "코딩 고양이", frame: codingCat1 },
  { id: "coding-shrimp", name: "코딩 새우", frame: codingShrimp1 },
  { id: "coding-chubby-cat", name: "뚱냥이", frame: codingChubbyCat1 },
  { id: "coding-vtuber", name: "핑크 버튜버", frame: codingVtuber1 },
  { id: "coding-hacker", name: "블루 해커", frame: codingHacker1 },
];

const poolPartyVtuberFrames = [
  poolPartyVtuber1,
  poolPartyVtuber2,
  poolPartyVtuber3,
  poolPartyVtuber4
];

export function runnerFrames(runnerId: RunnerId, skinId: RunnerSkinId = "default") {
  if (runnerId === "coding-hacker" && skinId === "pool-party") return [poolHacker1, poolHacker2, poolHacker3, poolHacker4];
  if (runnerId === "coding-cat" && skinId === "space-cat") return [spaceCat1, spaceCat2, spaceCat3, spaceCat4];
  if (runnerId === "coding-shrimp" && skinId === "crispy-shrimp") return [crispyShrimp1, crispyShrimp2, crispyShrimp3, crispyShrimp4];
  if (runnerId === "coding-chubby-cat" && skinId === "cheese-cutlet") return [cheeseCat1, cheeseCat2, cheeseCat3, cheeseCat4];
  if (runnerId === "coding-chubby-cat" && skinId === "teddy-hoodie") {
    return [teddyCat1, teddyCat2, teddyCat3, teddyCat4];
  }
  if (runnerId === "coding-vtuber" && skinId === "santa") {
    return [santaVtuber1, santaVtuber2, santaVtuber3, santaVtuber4];
  }
  if (runnerId === "coding-vtuber" && skinId === "pool-party") {
    return poolPartyVtuberFrames;
  }
  return runnerFramesById[runnerId];
}

export function runnerPreviewFrame(runnerId: RunnerId, skinId: RunnerSkinId = "default") {
  return runnerFrames(runnerId, skinId)[0];
}
