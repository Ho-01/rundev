import { Accessibility, Boxes, Brain, Braces, Cpu, Database, Fingerprint, GitBranch, GitBranchPlus, Layers, Network, Palette, ShieldCheck, Sigma, Smartphone, Terminal, Workflow, type LucideIcon } from "lucide-react";
import { learningFields, learningQuestions, learningTerms } from "../../domain/learning";

const display: Record<string, { label: string; icon: LucideIcon }> = {
  network: { label: "네트워크", icon: Network }, os: { label: "운영체제", icon: Terminal },
  db: { label: "데이터베이스", icon: Database }, algo: { label: "자료구조", icon: GitBranch },
  arch: { label: "컴퓨터 구조", icon: Cpu }, runtime: { label: "언어·런타임", icon: Braces },
  design: { label: "설계", icon: Boxes }, security: { label: "보안", icon: ShieldCheck },
  practice: { label: "개발·테스트", icon: GitBranchPlus }, math: { label: "수학·통계", icon: Sigma },
  distributed: { label: "동시성·분산", icon: Workflow }, hci: { label: "경험·접근성", icon: Accessibility },
  ai: { label: "AI·데이터", icon: Brain }, ethics: { label: "개인정보·윤리", icon: Fingerprint },
  graphics: { label: "그래픽스", icon: Palette }, platform: { label: "플랫폼·모바일", icon: Smartphone }
};

export const learningFieldCards = learningFields.map(field => ({
  ...field,
  ...(display[field.id] ?? { label: field.name, icon: Layers }),
  questionCount: learningQuestions.filter(question => question.field === field.id).length,
  termCount: learningTerms.filter(term => term.field === field.id).length
}));
export const learningFieldCardById = new Map(learningFieldCards.map(field => [field.id, field]));
