import { readFile } from "node:fs/promises";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { registerMentionSelectionCases } from "#e2e/helpers/mention-selection-cases";

// E2E_MENTION_SELECTION: Only edit drafts; no prompt is sent, no synthetic provider response is required.
describe("mention selection and canonical clipboard", () => {
  before(async () => {
    await prepareV4ConversationE2E();
    await assertNoProviderRequests();
  });
  afterEach(async () => {
    await assertNoProviderRequests();
  });
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });
  registerMentionSelectionCases();
});

async function assertNoProviderRequests() {
  const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
  if (!capturePath)
    throw new Error("Provider capture path is required for the no-request assertion");
  // Lack of forensic documentation cannot be treated as a zero request, otherwise fixture isolation may fail.
  const capture = JSON.parse(await readFile(capturePath, "utf8"));
  expect(capture.records).toEqual([]);
}
