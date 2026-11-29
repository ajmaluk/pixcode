import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

interface WireMessage {
  role: string;
  content: unknown;
}
export type Presentation =
  | "user_steer"
  | "coordinator_input"
  | "coordinator_steer"
  | "subagent_reply_steer"
  | "subagent_reply"
  | "task_notification"
  | "task_notification_steer";

export function wireText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((block) => {
      if (block?.type === "text") return String(block.text ?? "");
      // Reminders following tool result under the Anthropic protocol are merged into tool_result.content.
      if (block?.type === "tool_result") return wireText(block.content);
      return "";
    })
    .join("\n");
}

/** Verification of real network loads; golden samples independent of production formatter. */
export async function assertIncomingMessage(
  request: unknown,
  input: {
    presentation: Presentation;
    marker: string;
    role: "user" | "system";
    body?: string;
    evidenceLabel?: string;
    /**
     * When there is no user/tool ​​anchor under MCS (for example, after a text-only reply), the entire set of MCS text in the same run is downgraded to
     * A user reminder is only included once; the expected text is a complete paragraph.
     */
    mcsFallback?: boolean;
  },
) {
  const fixture = await readPresentationFixture();
  await saveWireEvidence(
    request,
    `${input.evidenceLabel ?? "default"}-${input.presentation}-${input.marker}`,
  );
  const messages = (request as { messages: WireMessage[] }).messages;
  assertWireIntegrity(request);
  // The template is fixed to take the standard sample and does not infer from the wire: the CLI can still pass the inference if it selects the wrong template.
  // The title of the same turn (fixture.inHumanTurn) is only used for mid-stream notifications that follow the real user message and do not have assistant/tool ​​result in the middle.
  // Covered by CLI single test; existing E2E interim notifications are delivered after assistant or tool result.
  const template = fixture.expected[input.presentation];
  const prefix = template.split("{body}")[0]!;
  const index = messages.findIndex(
    (message) =>
      wireText(message.content).includes(prefix) &&
      wireText(message.content).includes(input.marker),
  );
  expect(index).toBeGreaterThanOrEqual(0);
  const message = messages[index]!;
  const text = wireText(message.content);
  const body =
    input.body ??
    (input.presentation.startsWith("subagent")
      ? text.match(/<subagent-message>[\s\S]*?<\/subagent-message>/u)?.[0]
      : text.match(/<task-notification>[\s\S]*?<\/task-notification>/gu)?.join("\n\n"));
  expect(body).toBeDefined();
  const midTurn = input.presentation.endsWith("_steer");
  const wrapped =
    input.role === "user" &&
    (input.presentation.endsWith("_steer") || input.presentation === "task_notification");
  // Validate provider expressions independently; the body extracted from the wire may be escaped and the entity cannot be re-encoded.
  // Each new batch of notifications has a text block, each with a title and a pair of labels; a single notification only has one paragraph.
  const wireBodies = (
    input.presentation === "task_notification" && input.body === undefined
      ? text.match(/<task-notification>[\s\S]*?<\/task-notification>/gu)!
      : [body!]
  ).map((part) => (wrapped ? part.replace(/<(\/?system-reminder\b)/gi, "&lt;$1") : part));
  const expectedParts = wireBodies.map((part) => template.replace("{body}", part));
  for (const expected of expectedParts) {
    expect(
      messages.reduce(
        (count, item) => count + wireText(item.content).split(expected).length - 1,
        0,
      ),
    ).toBe(1);
    expect(text).toContain(expected);
  }
  expect(message.role).toBe(input.role);
  // In the whole batch, except for the last block, there is a "\n" at the end of each block.
  const expectedBlocks = wrapped
    ? expectedParts.map(
        (part, index) =>
          `<system-reminder>\n${part}\n</system-reminder>${index < expectedParts.length - 1 ? "\n" : ""}`,
      )
    : [expectedParts.join("\n")];
  const expectedBlock = expectedBlocks.join("");
  if (input.presentation !== "coordinator_input") {
    const blocks =
      typeof message.content === "string"
        ? [message.content]
        : Array.isArray(message.content)
          ? message.content.filter((block) => block.type === "text").map((block) => block.text)
          : [];
    const toolResults = Array.isArray(message.content)
      ? message.content.filter((block) => block.type === "tool_result")
      : [];
    if (input.role === "system") {
      // The system text of the same section of user run under MCS is merged into one piece, separated by blank lines (subsequent announcements may be merged);
      // It is expected that the text must be a complete paragraph, and no other copy can be included before or after it.
      const merged = blocks.find((block) => block.includes(expectedBlock));
      expect(merged).toBeDefined();
      expect(`\n\n${merged}\n\n`).toContain(`\n\n${expectedBlock}\n\n`);
    } else if (input.mcsFallback) {
      // A demoted block has only a pair of outer tags, and the text is expected to be a complete paragraph separated by blank lines within the tags.
      const inner = expectedParts.join("\n\n");
      const fallback = blocks.find((block) => block.includes(inner));
      expect(fallback?.startsWith("<system-reminder>\n")).toBe(true);
      expect(fallback?.endsWith("\n</system-reminder>")).toBe(true);
      const body = fallback!.slice("<system-reminder>\n".length, -"\n</system-reminder>".length);
      expect(`\n\n${body}\n\n`).toContain(`\n\n${inner}\n\n`);
      expect(fallback!.match(/<\/?system-reminder\b/gi)).toHaveLength(2);
    } else if (wrapped && midTurn && toolResults.length > 0) {
      // Intermediate messages are merged into the last tool_result.content immediately after tool result, separated from other sections by blank lines.
      expect(blocks).not.toContain(expectedBlock);
      const folded = wireText(toolResults.at(-1)!.content);
      expect(`\n\n${folded}\n\n`).toContain(`\n\n${expectedBlock}\n\n`);
    } else {
      // Accurately compare complete block sequences to prevent additional control copy from being sandwiched before and after the correct template.
      const start = blocks.indexOf(expectedBlocks[0]!);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(blocks.slice(start, start + expectedBlocks.length)).toEqual(expectedBlocks);
    }
    // The blocks incorporated into the tool result have been compared verbatim above, here only the independent text blocks are examined: each block has only one pair of tags.
    if (wrapped && !(midTurn && toolResults.length > 0) && !input.mcsFallback) {
      const actualBlock = blocks.find(
        (block) => block.includes(prefix) && block.includes(input.marker),
      );
      expect(actualBlock?.match(/<\/?system-reminder\b/gi)).toHaveLength(2);
    }
  }

  // Only text blocks are counted, and the load with the same name in the tool input parameters is not counted as the second input.
  for (const wireBody of wireBodies) {
    expect(
      messages.reduce(
        (count, item) => count + wireText(item.content).split(wireBody).length - 1,
        0,
      ),
    ).toBe(1);
  }
  if (input.role === "system") expect(text).not.toContain(`<system-reminder>\n${prefix}`);
  // wireText uses "\n" to connect each text block; the downgraded block has been verified piece by piece above.
  else if (wrapped && !input.mcsFallback) expect(text).toContain(expectedBlocks.join("\n"));
  else if (!wrapped) expect(text).not.toContain(`<system-reminder>\n${expectedParts[0]}`);
  return { index, messages };
}

async function readPresentationFixture() {
  return JSON.parse(
    await readFile(
      new URL(
        "../../../../../apps/pixcode-cli/packages/core/tests/fixtures/runtime-input-presentation.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as { expected: Record<Presentation, string> };
}

async function saveWireEvidence(request: unknown, label: string): Promise<void> {
  const artifactDir = process.env.PIXCODE_E2E_ARTIFACT_DIR;
  if (!artifactDir) return;
  const directory = join(artifactDir, "incoming-message-wire");
  await mkdir(directory, { recursive: true });
  const name = `${label.replace(/[^a-zA-Z0-9_-]/gu, "_").slice(0, 160)}.json`;
  // Only the actual provider JSON body is saved; no network credentials or headers are persisted.
  await writeFile(join(directory, name), `${JSON.stringify(request, null, 2)}\n`, "utf8");
}

/**
 * After preemption, normal user input is sent immediately during operation: an independent text block, which only appears once in the entire request.
 * There are no human half-way prompts and no tool_result is merged.
 */
export async function assertPlainUserInput(
  request: unknown,
  input: { body: string; evidenceLabel: string },
) {
  await saveWireEvidence(request, `${input.evidenceLabel}-plain-user`);
  const messages = (request as { messages: WireMessage[] }).messages;
  assertWireIntegrity(request);
  const index = messages.findIndex((message) => textBlocksOf(message.content).includes(input.body));
  expect(index).toBeGreaterThanOrEqual(0);
  expect(messages[index]!.role).toBe("user");
  expect(
    messages.reduce(
      (count, item) => count + wireText(item.content).split(input.body).length - 1,
      0,
    ),
  ).toBe(1);
  const steerPrefix = (await readPresentationFixture()).expected.user_steer.split("{body}")[0]!;
  expect(JSON.stringify(request)).not.toContain(JSON.stringify(steerPrefix).slice(1, -1));
  return { index, messages };
}

/**
 * The subsequent request is only appended to the end of the previous request: the previous messages are the same one by one, and the block of the last message in the previous time is
 * It is the prefix of the next co-located message. The cache breakpoint (cache_control) moves with the request and does not participate in comparison.
 */
export function assertAppendOnly(previousRequest: unknown, nextRequest: unknown): void {
  const strip = (value: unknown) =>
    JSON.parse(JSON.stringify(value, (key, item) => (key === "cache_control" ? undefined : item)));
  const previous = strip(
    (previousRequest as { messages: WireMessage[] }).messages,
  ) as WireMessage[];
  const next = strip((nextRequest as { messages: WireMessage[] }).messages) as WireMessage[];
  expect(next.length).toBeGreaterThanOrEqual(previous.length);
  expect(next.slice(0, previous.length - 1)).toEqual(previous.slice(0, -1));
  const last = previous.at(-1)!;
  const blocksOf = (content: unknown) =>
    typeof content === "string" ? [{ type: "text", text: content }] : (content as unknown[]);
  const lastBlocks = blocksOf(last.content);
  expect(next[previous.length - 1]!.role).toBe(last.role);
  expect(blocksOf(next[previous.length - 1]!.content).slice(0, lastBlocks.length)).toEqual(
    lastBlocks,
  );
}

function textBlocksOf(content: unknown): string[] {
  if (typeof content === "string") return [content];
  if (!Array.isArray(content)) return [];
  return content.filter((block) => block?.type === "text").map((block) => String(block.text));
}

/** System in-flight messages cannot split the result batches of parallel tools, nor leak internal source fields. */
export function assertWireIntegrity(request: unknown): void {
  const messages = (request as { messages: WireMessage[] }).messages;
  expect(JSON.stringify(request)).not.toMatch(
    /"(?:inputPresentation|steerContext|sourceEntries)"\s*:/u,
  );
  const pending = new Set<string>();
  for (const message of messages) {
    const blocks = Array.isArray(message.content) ? message.content : [];
    const results = blocks.filter((block) => block.type === "tool_result");
    if (pending.size > 0) {
      expect(message.role).toBe("user");
      expect(results.map((block) => block.tool_use_id).sort()).toEqual([...pending].sort());
      pending.clear();
    } else {
      expect(results).toHaveLength(0);
    }
    for (const block of blocks) {
      if (block.type === "tool_use") pending.add(block.id);
    }
    expect(wireText(message.content).length > 0 || blocks.length > 0).toBe(true);
  }
  expect([...pending]).toHaveLength(0);
}

/** Existing background life cycle use cases share full-text assertions; role branches are also fixed and verified by a dual-capability timing matrix. */
export async function assertTaskNotificationContents(
  request: unknown,
  evidenceLabel: string,
): Promise<void> {
  const messages = (request as { messages: WireMessage[] }).messages;
  for (const [index, message] of messages.entries()) {
    const text = wireText(message.content);
    const bodies = text.match(/<task-notification>[\s\S]*?<\/task-notification>/gu);
    if (!bodies?.length) continue;
    expect(["user", "system"]).toContain(message.role);
    const body = bodies.join("\n\n");
    const marker = bodies[0]!.match(/<task-id>([^<]+)<\/task-id>/u)?.[1];
    expect(marker).toBeTruthy();
    // The user's midway downgrade and the new round of notifications now use the same packaging, and the consumption timing can no longer be inferred based on the label.
    // Only the full text is verified here; the actual timing and roles are still fixed separately by the BG25/BG36 dual-capability use case.
    // Only midway notifications can be merged into tool_result.content (new rounds of notifications are input, not folded).
    const blocks = Array.isArray(message.content) ? message.content : [];
    const folded = blocks.some(
      (block) => block?.type === "tool_result" && wireText(block.content).includes(bodies[0]!),
    );
    const mid = message.role === "system" || folded;
    await assertIncomingMessage(request, {
      presentation: mid ? "task_notification_steer" : "task_notification",
      marker: marker!,
      // Reason for repair: Each new round of notifications has a title and a pair of tags, and the spliced ​​body will be treated as a verification section.
      // False alarm fails when there are more than 2 notifications in one message. The new round does not pass the body, but passes it to the branch split by strips.
      body: mid ? body : undefined,
      role: message.role as "system" | "user",
      evidenceLabel: `${evidenceLabel}-${index}`,
    });
  }
}
