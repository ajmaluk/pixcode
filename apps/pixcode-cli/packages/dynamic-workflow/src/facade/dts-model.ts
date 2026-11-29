/**
 * Model declaration in the facade actor section (docs/dynamic-workflow/authoring.md "Choosing a model per subagent"):
 * `ModelRef` and `model()`.
 *
 * It is a module of its own just because dts.ts is at the upper limit of max-lines (the same reason as dts-stream.ts); the contract remains unchanged: this text
 * It is inserted into the middle of the actor section by dts.ts (after `Node` and before `AgentPersona`), so only `FACADE_DTS` is entered, not
 * snippet, tests/facade-dts.test.ts pins the splicing results with sha256. The text begins with a statement and ends with a newline, with blank lines before and after
 * Given by the actor segment itself.
 */
export const FACADE_MODEL_DECLARATIONS = String.raw`/** A model declared with model(). */
declare class ModelRef { private constructor(); private readonly modelRef: never }

/**
 * Declare a model subagents may run on: "modelId" or "providerId/modelId", optional "$level".
 * String literal only (checked at launch); choose among ModelRefs at run time.
 */
declare function model(id: string): ModelRef;
`;
