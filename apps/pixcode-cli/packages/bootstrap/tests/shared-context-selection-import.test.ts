import { describe, expect, it, vi } from "vitest";
import type { SessionStorePort } from "@pixcode/contracts";
import { PixCodeProtocolAgentServer } from "../src/pixcode-protocol/server.js";
import { createSessionRecordForV4, closeSession } from "../src/pixcode-protocol/server-operations.js";
import type { PixCodeProtocolAgentServerContext } from "../src/pixcode-protocol/server-types.js";
import { createFakeApp } from "./helpers/fake-pixcode-app.js";

describe("Share context import with currently selected contract", () => {
  it.each(["", "account:pixcode-individual-coding-plan/GLM-5.3"])(
    "import keeps the full context and does not require an executable model: %s",
    async (model) => {
      const commitSharedContextImportBundle = vi.fn<
        NonNullable<SessionStorePort["commitSharedContextImportBundle"]>
      >(async () => {});
      const resume = vi.fn(async () => undefined);
      const server = new PixCodeProtocolAgentServer({
        sessionStore: {
          commitSharedContextImportBundle,
          getSession: async () => null,
        } as unknown as SessionStorePort,
        createPixCodeApp: (options) => createFakeApp(options, { getModel: () => model, resume }),
      });
      const context = (server as unknown as { context: PixCodeProtocolAgentServerContext }).context;
      const sessionId = "shared-context-model-test";
      try {
        await expect(
          createSessionRecordForV4(context, {
            sessionId,
            workspace: { workspacePath: "/fixture", workspaceKey: "/fixture" },
            importedHistory: {
              source: "sharedContext",
              title: "From share: test",
              markdown: "preserve shared context",
              provenance: {
                shareId: "share-test",
                projectionSha256: "a".repeat(64),
                artifactSetSha256: "b".repeat(64),
                markdownSha256: "c".repeat(64),
                formatterVersion: 1,
                installedArtifacts: [],
              },
            },
          }),
        ).resolves.toEqual({ sessionId });
        expect(commitSharedContextImportBundle).toHaveBeenCalledTimes(1);
        const bundle = commitSharedContextImportBundle.mock.calls[0]![0] as unknown as Parameters<
          NonNullable<SessionStorePort["commitSharedContextImportBundle"]>
        >[0];
        expect(bundle.contextMessage.info).not.toHaveProperty("model");
        expect(bundle.contextMessage.info).toMatchObject({
          visibility: "model-only",
          source: "shared_context",
        });
        if (model) {
          expect(bundle.contextMessage.info).toHaveProperty("modelSelection", {
            providerId: "account:pixcode-individual-coding-plan",
            modelId: "GLM-5.3",
          });
        } else {
          expect(bundle.contextMessage.info).not.toHaveProperty("modelSelection");
        }
        expect(bundle.contextMessage.parts[0]).toMatchObject({ text: "preserve shared context" });
        expect(resume).toHaveBeenCalledTimes(1);
      } finally {
        if (context.sessions.has(sessionId)) await closeSession(context, { sessionId });
      }
    },
  );
});
