import type { InteractiveQuiz } from "@pixcode/shared/gen-ui";

export type QuizSelections = Record<number, readonly string[]>;

export interface QuizScore {
  score: number;
  total: number;
  results: boolean[];
}

export function isQuizAnswerCorrect(
  selected: readonly string[],
  correct: readonly string[],
): boolean {
  if (selected.length !== correct.length) return false;
  const selectedSet = new Set(selected);
  return correct.every((answer) => selectedSet.has(answer));
}

export function answeredQuestionCount(quiz: InteractiveQuiz, selections: QuizSelections): number {
  return quiz.questions.filter((_question, index) => (selections[index]?.length ?? 0) > 0).length;
}

export function scoreQuiz(quiz: InteractiveQuiz, selections: QuizSelections): QuizScore {
  const results = quiz.questions.map((question, index) =>
    isQuizAnswerCorrect(selections[index] ?? [], question.answers),
  );
  return {
    score: results.filter(Boolean).length,
    total: quiz.questions.length,
    results,
  };
}
