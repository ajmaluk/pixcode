// PLM-EXT-STORE fixture: Only one line of activation log is recorded.
export function activate(ctx) {
  ctx.log.info("E2E_EXT_COMPAT_ACTIVATED plugin=" + ctx.extension.id);
}
