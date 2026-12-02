import { byId as legacy } from "./legacy-questions.js";
import { patterns } from "./question-patterns.js";

export const reward = { amount: 38, discount: 6, boost: 155 };
const settings = ["水車の村", "白樺の村", "丘の村", "川辺の村"];

export function renderPattern(level, index, variant) {
  const [field, pattern, person, create] = patterns[level - 1][index];
  const [story, prompt, candidates, cue] = create(variant);
  const shift = (variant + index * 3 + level) % candidates.length;
  const cases = candidates.slice(shift).concat(candidates.slice(0, shift));
  const answer = cases.findIndex(([, valid]) => valid);
  const [correct, , reason] = cases[answer];
  return {
    id: `r2-${level}-${index + 1}-${variant + 1}`,
    difficulty: level,
    field,
    pattern,
    person,
    body: `もし、${settings[variant]}で次のようなことがあったとします。\n${story}`,
    prompt,
    options: cases.map(([text]) => text),
    answer,
    hint1: cue,
    hint2: `候補を一つずつ、文章の条件と照らし合わせましょう。${cue}`,
    explanation: `「${correct}」です。${reason}`,
    reward: { ...reward, resource: (index + variant) % 4 },
    condition: { hypothetical: true, stage: 1 },
    cases,
  };
}

export const questions = patterns.flatMap((row, level) =>
  row.flatMap((_, index) =>
    Array.from({ length: 4 }, (_, variant) =>
      renderPattern(level + 1, index, variant),
    ),
  ),
);
export const byId = {
  ...legacy,
  ...Object.fromEntries(questions.map((q) => [q.id, q])),
};
