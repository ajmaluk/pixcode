// ============================================================
// Zod -> provider-neutral JSON Schema for tool contracts
// ============================================================

import { z } from "zod";
import type { JsonSchema } from "../model/index.js";

export const TOOL_JSON_SCHEMA_VERSION = "https://json-schema.org/draft/2020-12/schema";

// Temporary tag on anyOf / allOf branch, value is undefined. zod will merge the branch with only type into `type: [...]`,
// With this key, the branch is no longer "only type" and retains the shape of `anyOf: [{type}, {type: "null"}]`;
// At the end of zod generation, JSON serialization is performed, and the keys with undefined values ​​disappear.
const KEEP_BRANCH_KEY = "x-pixcode-keep-branch";

type ZodNode = z.core.$ZodType;
type JsonNode = Record<string, unknown>;

/**
 * Convert the tool's zod schema into the JSON Schema sent to the model, see the rules
 * docs/design/v2/tool/00-tool-change-chain.md "Tool JSON Schema Generation". All tool schemas in contracts go here.
 * The runtime verification and provider-visible parameters come from the same zod definition. Types that cannot be expressed by JSON Schema are set by zod by default.
 * `unrepresentable: "throw"` reports an error directly.
 * Reason for repair: It used to report an error when using `"any"` to add a custom type list. The list missed types such as undefined, and they would silently become `{}`.
 */
export function toToolJsonSchema(schema: ZodNode): JsonSchema {
  return z.toJSONSchema(schema, {
    override: ({ zodSchema, jsonSchema }) => normalizeNode(zodSchema, jsonSchema as JsonNode),
  }) as JsonSchema;
}

function normalizeNode(schema: ZodNode, node: JsonNode): void {
  if (schema._zod.def.type === "union" && node.oneOf !== undefined) {
    node.anyOf = node.oneOf;
    delete node.oneOf;
  }
  markBranches(node.anyOf);
  markBranches(node.allOf);
  moveMetadataFirst(schema, node);
}

function markBranches(branches: unknown): void {
  if (!Array.isArray(branches)) return;
  for (const branch of branches) {
    if (branch && typeof branch === "object") (branch as JsonNode)[KEEP_BRANCH_KEY] = undefined;
  }
}

// Metadata keys such as description are sorted first, and the remaining keys maintain the output order of zod.
function moveMetadataFirst(schema: ZodNode, node: JsonNode): void {
  const metadata = z.globalRegistry.get(schema);
  if (!metadata) return;
  for (const key of Object.keys(node)) {
    if (Object.hasOwn(metadata, key)) continue;
    const value = node[key];
    delete node[key];
    node[key] = value;
  }
}
