/**
 * Localize Flexa Restaurant food-safety quiz by stable question/choice ids.
 * Server grades by id — never change ids. Prompt/label text is display-only.
 */

export type FoodSafetyQuizQ = {
  id: string;
  prompt: string;
  choices: { id: string; label: string }[];
};

const QUIZ_IDS = ["q1", "q2", "q3", "q4", "q5", "q6"] as const;
const CHOICE_IDS = ["a", "b", "c", "d"] as const;

/** English fallbacks matching API FOOD_SAFETY_QUESTIONS (ids must stay aligned). */
export const FOOD_SAFETY_QUIZ_FALLBACK: FoodSafetyQuizQ[] = [
  {
    id: "q1",
    prompt: "When should you wash your hands while preparing food?",
    choices: [
      { id: "a", label: "Only at the start of the day" },
      { id: "b", label: "Before handling food, after raw meat, and after using the restroom" },
      { id: "c", label: "Only if hands look dirty" },
      { id: "d", label: "Never — gloves replace handwashing" },
    ],
  },
  {
    id: "q2",
    prompt: "How should raw meat and ready-to-eat food be handled?",
    choices: [
      { id: "a", label: "Use the same cutting board to save time" },
      { id: "b", label: "Keep them separated to prevent cross-contamination" },
      { id: "c", label: "Rinse raw meat in the sink next to salads" },
      { id: "d", label: "Store raw meat above cooked food in the fridge" },
    ],
  },
  {
    id: "q3",
    prompt: "What should you do with expired or spoiled ingredients?",
    choices: [
      { id: "a", label: "Cook them longer to make them safe" },
      { id: "b", label: "Mix them into sauces" },
      { id: "c", label: "Discard them and never serve them" },
      { id: "d", label: "Sell them at a discount" },
    ],
  },
  {
    id: "q4",
    prompt: "Why must allergens and ingredients be disclosed?",
    choices: [
      { id: "a", label: "They are optional marketing details" },
      { id: "b", label: "Customers with allergies need accurate information to stay safe" },
      { id: "c", label: "Only restaurants with more than 10 seats must disclose" },
      { id: "d", label: "Only if a customer asks twice" },
    ],
  },
  {
    id: "q5",
    prompt: "Which situation may result in restaurant suspension?",
    choices: [
      { id: "a", label: "Updating opening hours" },
      { id: "b", label: "Serious hygiene or food safety complaints under investigation" },
      { id: "c", label: "Temporarily closing for vacation" },
      { id: "d", label: "Changing a dish photo" },
    ],
  },
  {
    id: "q6",
    prompt: "Who delivers Flexa Restaurant food orders?",
    choices: [
      { id: "a", label: "Flexa Driver always delivers restaurant food" },
      {
        id: "b",
        label:
          "The business delivers or the customer picks up — Flexa Driver never transports restaurant food",
      },
      { id: "c", label: "Any marketplace courier can accept the job" },
      { id: "d", label: "Only Super Admin drivers" },
    ],
  },
];

function keyPrompt(qid: string) {
  return `restaurant_fs_${qid}_prompt`;
}
function keyChoice(qid: string, cid: string) {
  return `restaurant_fs_${qid}_${cid}`;
}

export function localizeFoodSafetyQuiz(
  questions: FoodSafetyQuizQ[],
  t: (key: string, fallback?: string) => string,
): FoodSafetyQuizQ[] {
  const source = questions?.length ? questions : FOOD_SAFETY_QUIZ_FALLBACK;
  return source.map((q) => {
    const known = (QUIZ_IDS as readonly string[]).includes(q.id);
    const promptFb =
      FOOD_SAFETY_QUIZ_FALLBACK.find((x) => x.id === q.id)?.prompt || q.prompt;
    return {
      id: q.id,
      prompt: known ? t(keyPrompt(q.id), promptFb) || promptFb : q.prompt,
      choices: q.choices.map((c) => {
        const knownC = (CHOICE_IDS as readonly string[]).includes(c.id);
        const labelFb =
          FOOD_SAFETY_QUIZ_FALLBACK.find((x) => x.id === q.id)?.choices.find(
            (y) => y.id === c.id,
          )?.label || c.label;
        return {
          id: c.id,
          label:
            known && knownC
              ? t(keyChoice(q.id, c.id), labelFb) || labelFb
              : c.label,
        };
      }),
    };
  });
}
