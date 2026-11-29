import { createHash } from "node:crypto";

import {
  conversationShareConfirmRequestSchema,
  type ConversationShareArtifactDescriptor,
  type ConversationShareConfirmRequest,
} from "@pixcode/shared";

type ConversationShareConfirmRequestBase = Omit<ConversationShareConfirmRequest, "integrity"> & {
  artifacts: ConversationShareArtifactDescriptor[];
};

function assertValidUnicode(value: string): void {
  for (let index = 0; index < value.length; index += 1) {
    const codeUnit = value.charCodeAt(index);
    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        throw new TypeError("Conversation share JSON contains invalid Unicode");
      }
      index += 1;
      continue;
    }
    if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
      throw new TypeError("Conversation share JSON contains invalid Unicode");
    }
  }
}

function canonicalizeValue(value: unknown): string {
  if (value === null) return "null";

  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number": {
      if (!Number.isFinite(value)) {
        throw new TypeError("Conversation share JSON numbers must be finite");
      }
      return JSON.stringify(value);
    }
    case "string":
      assertValidUnicode(value);
      return JSON.stringify(value);
    case "object": {
      if (Array.isArray(value)) {
        return `[${value.map((entry) => canonicalizeValue(entry)).join(",")}]`;
      }

      const record = value as Record<string, unknown>;
      const entries = Object.keys(record)
        .sort()
        .map((key) => {
          assertValidUnicode(key);
          const entry = record[key];
          if (entry === undefined) {
            throw new TypeError("Conversation share JSON cannot contain undefined values");
          }
          return `${JSON.stringify(key)}:${canonicalizeValue(entry)}`;
        });
      return `{${entries.join(",")}}`;
    }
    default:
      throw new TypeError(`Conversation share JSON cannot contain ${typeof value}`);
  }
}

export function canonicalizeConversationShareJson(value: unknown): string {
  return canonicalizeValue(value);
}

export function sha256ConversationShareJson(value: unknown): string {
  return createHash("sha256")
    .update(canonicalizeConversationShareJson(value), "utf8")
    .digest("hex");
}

export function buildConversationShareConfirmRequest(
  input: ConversationShareConfirmRequestBase,
): ConversationShareConfirmRequest {
  const artifacts = [...input.artifacts].sort((left, right) =>
    left.artifact_id.localeCompare(right.artifact_id),
  );
  const projectionSha256 = sha256ConversationShareJson(input.projection.rows);
  const artifactSetSha256 = sha256ConversationShareJson(artifacts);
  const { artifacts: _artifacts, ...confirmRequest } = input;

  return conversationShareConfirmRequestSchema.parse({
    ...confirmRequest,
    integrity: {
      ...(input.projection.content_blocks === undefined
        ? {}
        : { content_blocks_sha256: sha256ConversationShareJson(input.projection.content_blocks) }),
      projection_sha256: projectionSha256,
      artifact_set_sha256: artifactSetSha256,
    },
  });
}

/**
 * This field is only available when the server issues a signed URL and does not participate in the artifact set summary.
 *
 * This is a list of "fields appended by the server when reading", not a white list of "fields recognized by the local end" - the two directions are opposite.
 * Choose the former to avoid version skew:
 * - The updated version of the publisher adds fields to the descriptor → it enters the server-side storage and the summary calculated by the server-side.
 *   The old import side also contains it according to the original value, and the hash matches (this is the direction to be preserved);
 * - If it is changed to projection based on the locally known fields, the new field will be cut off and the hash will be inconsistent immediately.
 *
 * The price is: any new fields added by the server in the read response in the future (instead of echoing the uploaded content) must be added to this list simultaneously.
 * Otherwise the summaries will be inconsistent. This is a server-side violation of the revision contract (continuation integrity is defined in
 * descriptor set), and the symptoms are clear, the modification is to add a key here.
 */
const ARTIFACT_URL_KEYS = ["download_url", "download_url_expires_at", "url", "url_expires_at"];

function artifactIdOf(value: unknown): string {
  const id = (value as { artifact_id?: unknown } | null)?.artifact_id;
  return typeof id === "string" ? id : "";
}

function stripArtifactUrls(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const stripped: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  for (const key of ARTIFACT_URL_KEYS) delete stripped[key];
  return stripped;
}

/**
 * Review both summaries with the rows/artifacts sent as-is from the server.
 *
 * The key point is the "original value": what we used here was the zod parsing product, and zod stripped off unknown fields by default, so the publishing end
 * As long as an optional field is added to row, the hash recalculated by the old import end will inevitably be inconsistent, and "shared file verification" will be reported.
 * "Failed" - an alert that looks like it has been tampered with, plus a retry button that never succeeds.
 *
 * After verifying the original bytes, integrity is completely decoupled from schema cognition: schema can be freely additively evolved, and
 * The hash inconsistency reverts back to what it's supposed to mean - that the content has really been altered or corrupted.
 */
export function verifyConversationShareIntegrity(input: {
  rawRows: unknown;
  rawContentBlocks?: unknown;
  rawArtifacts: unknown;
  integrity: {
    projection_sha256: string;
    artifact_set_sha256: string;
    content_blocks_sha256?: string;
  };
}): boolean {
  const artifacts = Array.isArray(input.rawArtifacts)
    ? [...(input.rawArtifacts as unknown[])]
        .sort((left, right) => artifactIdOf(left).localeCompare(artifactIdOf(right)))
        .map(stripArtifactUrls)
    : input.rawArtifacts;
  return (
    (input.rawContentBlocks === undefined
      ? input.integrity.content_blocks_sha256 === undefined
      : sha256ConversationShareJson(input.rawContentBlocks) ===
        input.integrity.content_blocks_sha256) &&
    sha256ConversationShareJson(input.rawRows) === input.integrity.projection_sha256 &&
    sha256ConversationShareJson(artifacts) === input.integrity.artifact_set_sha256
  );
}
