import { workspaceHookMatcherConfigSchema } from "@pixcode/shared/workspace-hook-discovery";
import { describe, expect, it } from "vitest";
import { WORKSPACE_HOOK_SCHEMA_FIELDS } from "../../contracts/src/hooks/index.js";
import {
  hookCommandSchema,
  hookMatcherSchema,
  hookProcessSchema,
  hooksSchema,
} from "../src/config/schema.js";

function schemaKeys(schema: { shape: Record<string, unknown> }): string[] {
  return Object.keys(schema.shape);
}

describe("workspace hook trust phase 0", () => {
  it("Hook matcher that reads users and workspaces according to the same rules", () => {
    const hooks = [{ type: "command", command: "echo test" }];
    for (const schema of [hookMatcherSchema, workspaceHookMatcherConfigSchema]) {
      expect(schema.parse({ hooks, matcher: "" }).matcher).toBeUndefined();
      expect(schema.parse({ hooks, matcher: " Bash " }).matcher).toBe(" Bash ");
      expect(schema.safeParse({ hooks, matcher: null }).success).toBe(false);
    }
  });

  it("The real Hook file schema is consistent with canonical exhaustive lock", () => {
    expect(schemaKeys(hooksSchema)).toEqual(WORKSPACE_HOOK_SCHEMA_FIELDS.root);
    expect(schemaKeys(hookMatcherSchema)).toEqual(WORKSPACE_HOOK_SCHEMA_FIELDS.matcher);
    expect(schemaKeys(hooksSchema.shape.events.unwrap())).toEqual(
      WORKSPACE_HOOK_SCHEMA_FIELDS.events,
    );
    expect(schemaKeys(hookProcessSchema)).toEqual(WORKSPACE_HOOK_SCHEMA_FIELDS.process);
    expect(schemaKeys(hookCommandSchema)).toEqual(WORKSPACE_HOOK_SCHEMA_FIELDS.command);
  });
});
