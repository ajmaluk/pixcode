/** Keep the existing function signature; only the boundaries are declared here, the option list or parameter validation is not copied. */
export type CliArgumentsContract = Pick<
  typeof import("../arguments.js"),
  "parseGlobalArgs" | "extractDisallowedToolsArgs" | "isProtocolServerInvocation"
>;
