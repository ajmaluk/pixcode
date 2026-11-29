// E2E extension fixture (docs/plugins/extension-host.md §18.1 H2): Pure JS, no build required.
// composer.status entry draft Click to execute start-draft: Open a new draft with pre-filled text via ctx.workbench.startDraft.
// The same path as the GitLab panel "Review with PixCode". The current workspace is used for odd-numbered clicks, and the workspace of the command scope is explicitly passed for even-numbered clicks.
// After the first click, if you try two more illegal input parameters (overlong, blank), invalid-input will be reported in the extension process.
// The log only records the click sequence number, length and result, not the text itself.
const DRAFT_TEXT =
  "E2E_START_DRAFT review https://gitlab.example.com/group/project/-/merge_requests/7";
const TEXT_LIMIT = 4000;

export function activate(ctx) {
  let clicks = 0;
  ctx.slots.update("draft", { text: "E2E draft", tooltip: "E2E_START_DRAFT" });
  ctx.commands.register("start-draft", async (call) => {
    clicks += 1;
    const click = clicks;
    const workspace = call.scope.kind === "app" ? undefined : call.scope.workspace;
    const explicit = click % 2 === 0 && workspace !== undefined;
    // Do not use the "#N" suffix: # is the conversation mention trigger of the input box, and the mention panel will be opened when the cursor is parked behind it.
    const text = `${DRAFT_TEXT} (click ${click})`;
    try {
      await ctx.workbench.startDraft(explicit ? { text, workspace } : { text });
      ctx.log.info(
        `E2E_START_DRAFT ok click=${click} workspace=${explicit ? "explicit" : "current"} chars=${text.length}`,
      );
    } catch (error) {
      ctx.log.info(`E2E_START_DRAFT failed click=${click} code=${error?.code ?? "unknown"}`);
    }
    if (click !== 1) return;
    for (const [name, bad] of [
      ["too-long", "x".repeat(TEXT_LIMIT + 1)],
      ["blank", "   "],
    ]) {
      try {
        await ctx.workbench.startDraft({ text: bad });
        ctx.log.info(`E2E_START_DRAFT_INVALID ${name} ok`);
      } catch (error) {
        ctx.log.info(`E2E_START_DRAFT_INVALID ${name} code=${error?.code ?? "unknown"}`);
      }
    }
  });
}

export function deactivate() {}
