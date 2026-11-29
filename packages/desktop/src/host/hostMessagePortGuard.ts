import { hostIncomingMessageSchema } from "@pixcode/shared";

export interface CloseableTransferredPort {
  close(): void;
}

export interface HostIncomingMessageEventLike {
  data: unknown;
  ports: readonly CloseableTransferredPort[];
}

function closeTransferredPort(port: CloseableTransferredPort | undefined): void {
  try {
    port?.close();
  } catch {
    // Rejection cleanup is best effort; close exceptions cannot mask original schema/initialization errors.
  }
}

/** When the schema is invalid, the transferred port will no longer be taken over by any ChannelServer and must be closed locally. */
export function parseHostIncomingMessageEvent(
  event: HostIncomingMessageEventLike,
): ReturnType<typeof hostIncomingMessageSchema.safeParse> {
  // Under clean pnpm install, zod will be located in @pixcode/shared private node_modules; if the export function
  // Depending on the inferred return type, .d.ts will reference the non-portable private ZodSafeParseResult path.
  const result = hostIncomingMessageSchema.safeParse(event.data);
  if (!result.success) {
    for (const port of event.ports) closeTransferredPort(port);
  }
  return result;
}

/** AttachServicePort is rejected and closed when it is ready earlier than activeServices to avoid permanent pending remote RPC. */
export function rejectUnavailableAttachedServicePort(
  port: CloseableTransferredPort,
  servicesReady: boolean,
): boolean {
  if (servicesReady) return false;
  closeTransferredPort(port);
  return true;
}
