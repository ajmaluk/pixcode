// E2E extension fixture: Write an infinite loop in the command to jam the event loop of the extension process for survival detection and crash budget acceptance.
export function activate(ctx) {
  ctx.commands.register("hang", () => {
    ctx.log.warn("E2E_EXT_HANG_START");
    for (;;) {
      // Deliberately not returning.
    }
  });
  ctx.slots.update("hang", { text: "E2E hang", tooltip: "E2E_EXT_HANG_TOOLTIP" });
}
