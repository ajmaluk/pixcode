// ============================================================
// Native interactive intent routing
// ============================================================

/**
 * Quiz, practice-test, and flashcard requests must produce native interactive directives, not
 * plain text. The catalog description alone is not a reliable router for smaller models, so the
 * CLI headless path and the desktop app-server turn admission load the Visualize skill for the
 * same intent. Keep the pattern and the turn wrapper here so both surfaces cannot drift apart.
 */
const NATIVE_INTERACTIVE_INTENT =
  /\b(?:quiz(?:\s+me)?|quizzes|practice tests?|mock exams?|flashcards?|flash cards?)\b/iu;

/**
 * Desktop-only default routing for concept explanations and explicit visual requests. This is
 * separate from the native quiz/flashcard classifier: terminal prompts must not be forced to
 * create dynamic visualization files. A topic term plus an explanatory/visual verb is required,
 * so "explain this function" and ordinary coding fixes stay on the normal chat path.
 */
const EXPLICIT_VISUAL_INTENT =
  /\b(?:visuali[sz]e|visuali[sz]ation|interactive explanation|simulate|simulation|diagram)\b/iu;
const EXPLANATORY_REQUEST =
  /\b(?:explain|explanation|teach|learn|understand|how (?:does|do|is|are)|what (?:is|are)|walk (?:me )?through|show (?:me )?how|in detail)\b/iu;
const STRUCTURE_OR_ALGORITHM_TOPIC =
  /\b(?:arrays?|linked lists?|doubly linked lists?|stacks?|queues?|deques?|hash tables?|hash maps?|binary trees?|binary search trees?|bst|heaps?|priority queues?|graphs?|tries?|sorting|quicksort|mergesort|heapsort|binary search|recursion|recursive|dynamic programming|memoization|big[- ]o|time complexity|space complexity|memory layout|data structures?|algorithms?)\b/iu;
const CODE_DEBUG_CONTEXT =
  /\b(?:bug|error|exception|stack trace|fix|failing|crash|regression|compile|compiler error)\b/iu;

export function isNativeInteractiveIntent(prompt: string): boolean {
  return NATIVE_INTERACTIVE_INTENT.test(prompt);
}

export function isVisualExplanationIntent(prompt: string): boolean {
  if (EXPLICIT_VISUAL_INTENT.test(prompt)) return true;
  if (CODE_DEBUG_CONTEXT.test(prompt)) return false;
  return EXPLANATORY_REQUEST.test(prompt) && STRUCTURE_OR_ALGORITHM_TOPIC.test(prompt);
}

/** Marker consumed by the turn loop to attach a missing ::visualize reference from the written artifact. */
export const VISUAL_REFERENCE_REQUIRED_MARKER =
  "This turn must create an interactive inline visual and then reference it.";

/** Build the user turn that forces one explicit Skill load before the model answers. */
export function buildSkillTurnPrompt(
  skillName: string,
  task: string,
  options: { requireVisualizationReference?: boolean } = {},
): string {
  const trimmedTask = task.trim();
  const taskBlock =
    trimmedTask.length > 0
      ? `User request:\n${trimmedTask}`
      : "No additional user request was provided. Load the skill and respond according to its instructions.";
  const referenceRequirement = options.requireVisualizationReference
    ? [
        VISUAL_REFERENCE_REQUIRED_MARKER,
        "Keep the visual compact: one HTML fragment, about 150 lines or fewer.",
        "Write the fragment once and do not iterate on styles or re-check the file.",
        'End the final response with one literal line: ::visualize{"path":"<absolute path of the file you just wrote>"}',
        "Do not answer with prose only, and do not omit the reference line.",
        "",
      ]
    : [];

  return [
    `Use the skill named \`${skillName}\` for this turn.`,
    `First call the \`Skill\` tool with name \`${skillName}\` before doing the task.`,
    "After the skill content is loaded, follow its instructions and continue.",
    ...referenceRequirement,
    taskBlock,
  ].join("\n");
}
