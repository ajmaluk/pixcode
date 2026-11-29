import { createContext } from "react";

/** The menu holds switching intent; the input box only projects whether the current draft is allowed to be submitted, and does not save the second draft. */
export const ComposerSubmissionPendingContext = createContext<((pending: boolean) => void) | null>(
  null,
);
