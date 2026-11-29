import {
  PIXCODE_AGENT_PROVIDER,
  PIXCODE_COMMAND_AGENT_SOURCES,
  type PixCodeProvider,
  type CommandAgentSource,
} from "@pixcode/shared";

export const COMMAND_AGENT_SOURCES = [
  ...PIXCODE_COMMAND_AGENT_SOURCES,
] as const satisfies readonly CommandAgentSource[];

export const COMMAND_AGENT_SOURCE_META: Record<
  CommandAgentSource,
  {
    labelId: string;
    provider: PixCodeProvider;
    pathHint: string;
  }
> = {
  pixcodeAgent: {
    labelId: "settings.commands.source.pixcodeAgent",
    pathHint: "~/.pixcode/commands",
    provider: PIXCODE_AGENT_PROVIDER,
  },
};
