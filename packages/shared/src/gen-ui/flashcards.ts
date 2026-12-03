import { z } from "zod";

/** Native flip-card decks rendered by the conversation UI (no sandbox page). */
export const INTERACTIVE_FLASHCARDS_MAX_CARDS = 50;
const interactiveFlashcardSchema = z
  .object({
    front: z.string().trim().min(1).max(2000),
    back: z.string().trim().min(1).max(2000),
    hint: z.string().trim().max(500).optional(),
  })
  .strict();

export const interactiveFlashcardsSchema = z
  .object({
    kind: z.literal("flashcards"),
    title: z.string().trim().min(1).max(120).optional(),
    cards: z.array(interactiveFlashcardSchema).min(1).max(INTERACTIVE_FLASHCARDS_MAX_CARDS),
  })
  .strict();

export type InteractiveFlashcards = z.infer<typeof interactiveFlashcardsSchema>;
