/**
 * The hole section of the facade (docs/dynamic-workflow/authoring.md "Holes: `hole<T>()`"): typed white space.
 *
 * It is a self-contained module only because dts.ts is at the upper limit of max-lines (the prose in the template literal is calculated by lines of code); the contract remains unchanged:
 * This section is spelled into `FACADE_DTS` from dts.ts - **Only enters the complete facade, not the snippet facade** (the fragment is not run,
 * There is nothing to wait for the main agent to complete). tests/facade-dts.test.ts pins splicing results in sha256. segment as a single
 * Start and end with a newline, the same as the rest of the paragraph.
 */

/**
 * White space primitive: `hole<T>(name, prompt?, body?)`. The three overloads correspond to three writing methods - open blank (name + optional
 * prompt), completed blank space (name + function body), both. At runtime it is a Boundary A call
 * (`__host.hole`), the site id is the name key `hole#<hash>` (analysis/hole-id.ts); the function body is evaluated in place in the cell, see execution-engine.md
 * "The vm cell". The compile-time rules are all in 9012 (analysis/hole-sites.ts).
 */
export const FACADE_HOLE_SEGMENT = String.raw`
/**
 * A typed gap: code you write later, once an earlier step's findings are in. When the run
 * reaches an unfilled hole, that branch waits while you write the body (FillWorkflowHole);
 * the rest of the run keeps going. prompt is the message you will receive, so interpolate
 * the values the decision needs. The body runs in the hole's place, sees the bindings
 * declared before it, and returns the hole's value. The filled form passes the body last.
 */
declare function hole<T>(name: string, prompt?: string): Promise<T>;
declare function hole<T>(name: string, body: () => Promise<T>): Promise<T>;
declare function hole<T>(name: string, prompt: string, body: () => Promise<T>): Promise<T>;
`;
