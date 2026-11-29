/** Edition policy boundary; request state and async orchestration remain owned by callers. */
export const requestSecurityEditionModule = {
  id: "request-security-edition",
  requires: ["shared"],
  provides: ["request-security-edition"],
  publicEntrypoints: ["index.ts", "policy.ts", "verification-policy.ts", "contract.ts"],
} as const;
