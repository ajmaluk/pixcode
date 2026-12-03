import { z } from "zod";

/** Native, data-driven quiz messages rendered by the conversation UI (no sandbox page). */
export const INTERACTIVE_QUIZ_MAX_QUESTIONS = 20;
const interactiveQuizOptionIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/u);
const interactiveQuizOptionSchema = z
  .object({
    id: interactiveQuizOptionIdSchema,
    text: z.string().trim().min(1).max(500),
  })
  .strict();
const interactiveQuizQuestionSchema = z
  .object({
    prompt: z.string().trim().min(1).max(1000),
    type: z.enum(["single", "multiple"]),
    options: z.array(interactiveQuizOptionSchema).min(2).max(8),
    answers: z.array(interactiveQuizOptionIdSchema).min(1).max(8),
    explanation: z.string().trim().max(2000).optional(),
  })
  .strict();
const interactiveQuizBaseSchema = z
  .object({
    kind: z.literal("quiz"),
    title: z.string().trim().min(1).max(120).optional(),
    questions: z.array(interactiveQuizQuestionSchema).min(1).max(INTERACTIVE_QUIZ_MAX_QUESTIONS),
  })
  .strict();
/** Wire-format check only; the Renderer owns selection, scoring, review, and retry state. */
export const interactiveQuizSchema = interactiveQuizBaseSchema.superRefine((quiz, ctx) => {
  quiz.questions.forEach((question, questionIndex) => {
    const optionIds = new Set(question.options.map((option) => option.id));
    if (optionIds.size !== question.options.length) {
      ctx.addIssue({
        code: "custom",
        path: ["questions", questionIndex, "options"],
        message: "Quiz option ids must be unique within a question",
      });
    }
    if (new Set(question.answers).size !== question.answers.length) {
      ctx.addIssue({
        code: "custom",
        path: ["questions", questionIndex, "answers"],
        message: "Quiz answers must be unique",
      });
    }
    for (const answer of question.answers) {
      if (!optionIds.has(answer)) {
        ctx.addIssue({
          code: "custom",
          path: ["questions", questionIndex, "answers"],
          message: `Quiz answer ${answer} does not reference an option id`,
        });
      }
    }
    if (question.type === "single" && question.answers.length !== 1) {
      ctx.addIssue({
        code: "custom",
        path: ["questions", questionIndex, "answers"],
        message: "A single-select question must have exactly one answer",
      });
    }
  });
});
export type InteractiveQuiz = z.infer<typeof interactiveQuizSchema>;
