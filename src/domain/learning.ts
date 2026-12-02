import bank from "../content/learning/bank.json";

export type LearningField = { id: string; name: string; description: string };
export type LearningQuestion = {
  id: string; field: string; topic: string; title: string; prompt: string;
  answer: number; explanation: string; example: string;
  source: { title: string; url: string };
  termIds: string[];
};
export type LearningTerm = { id: string; field: string; name: string; expanded: string; definition: string; source: { title: string; url: string } };
export const learningFields: readonly LearningField[] = bank.fields;
// Round-robin fields so the larger TCP set does not dominate the first exposure.
const groups = learningFields.map(field => bank.questions.filter(question => question.field === field.id));
export const learningQuestions: readonly LearningQuestion[] = Array.from({ length: Math.max(...groups.map(group => group.length)) }, (_, index) => groups.flatMap(group => group[index] ? [group[index]] : [])).flat();
export const questionById = new Map(learningQuestions.map(question => [question.id, question]));
export const fieldById = new Map(learningFields.map(field => [field.id, field]));
export const learningTerms: readonly LearningTerm[] = bank.terms;
export const termById = new Map(learningTerms.map(term => [term.id, term]));

export function selectNextCatalogQuestion(completed: readonly string[], after: string): string {
  const current = questionById.get(after);
  if (!current) throw new Error("등록되지 않은 학습 문항입니다.");
  const fieldIndex = learningFields.findIndex(field => field.id === current.field);
  const fields = [...learningFields.slice(fieldIndex), ...learningFields.slice(0, fieldIndex)];
  const ordered = fields.flatMap(field => learningQuestions.filter(question => question.field === field.id));
  const unseen = ordered.find(question => question.id !== after && !completed.includes(question.id));
  return unseen?.id ?? ordered[(ordered.findIndex(question => question.id === after) + 1) % ordered.length].id;
}

export function selectDailyQuestions(completed: readonly string[], offset: number, count = 3, previous: readonly string[] = []): string[] {
  const unseen = learningQuestions.filter(question => !completed.includes(question.id));
  const rotated = [...learningQuestions.slice(offset), ...learningQuestions.slice(0, offset)];
  const selected: LearningQuestion[] = [];
  const add = (pool: readonly LearningQuestion[], diverse: boolean) => {
    for (const question of pool) {
      if (selected.length === count) return;
      if (selected.some(item => item.id === question.id || (diverse && item.field === question.field))) continue;
      selected.push(question);
    }
  };
  for (const pool of [unseen.filter(q => !previous.includes(q.id)), rotated.filter(q => !previous.includes(q.id)), unseen, rotated]) {
    add(pool, true); add(pool, false);
  }
  return selected.map(question => question.id);
}
