import type { ToolSearchMode } from "@pixcode/contracts";
import { createCliProviderRefreshReporter } from "./provider-runtime-env.js";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { GEN_UI_OUTPUT_ROOT_ENV } from "@pixcode/shared/node";
import { formatJson, isNativeInteractiveIntent, type PresentationSurface } from "@pixcode/core";
import type { RunContext, GlobalOptions } from "@pixcode/shared-types";
import { loadBootstrapModule } from "./bootstrap-loader.js";
import {
  buildManualSkillPrompt,
  createCommandCenter,
  formatSlashCommandHelp,
  parseSlashCommand,
} from "./command-center.js";
import { loadCliDotenv } from "./env.js";
import { createCliHeadlessBrowserRuntime } from "./headless-browser.js";
import {
  createHeadlessPermissionBroker,
  createHeadlessSessionObserver,
  readHeadlessRuntimeFacts,
  waitForHeadlessSettle,
} from "./headless-workflow.js";
import { runLoginCommand, runLogoutCommand } from "./login-command.js";
import { resolveResumeSession } from "./resume.js";
import { readRuntimeEventSubscriber } from "./runtime-event-subscriber.js";
import {
  DEFAULT_CLI_CLEANUP_TIMEOUT_MS,
  registerCliShutdownHandlers,
  runCliCleanupWithTimeout,
} from "./shutdown.js";
import { runSkillsCommand } from "./skills-command.js";
import { runCliUpdateSlash, runCliUpdateSlashResult } from "./update-command.js";
import {
  DEFAULT_CLI_WORKFLOW_MODE,
  isWorkflowModeEnabled,
  resolveWorkflowModeRuntimeConfig,
  WORKFLOW_DISABLED_NOTICE,
} from "./workflow-mode.js";
import type { DynamicWorkflowMode } from "@pixcode/shared";
import type { CommandCenterApp, SlashCommand } from "./command-center.js";
import type {
  CliPermissionMode,
  CliResumeRequest,
  ModeCapableApp,
  RunDependencies,
} from "./cli-types.js";
import { workspaceTrustCommandArgument } from "./hooks-trust-command.js";

/**
 * Does this run print a JSON summary at the end?
 *
 * An explicit --output-format wins over the older --json flag, so that
 * `--output-format text` can turn the summary off again. Checking only
 * `options.json` here is a trap: `--output-format json` would parse fine and
 * then silently print plain text.
 */
const wantsJsonSummary = (options: GlobalOptions): boolean =>
  options.outputFormat === undefined
    ? options.json
    : options.outputFormat === "json" || options.outputFormat === "stream-json";

/** Does this run write each session event as it happens? */
const wantsEventStream = (options: GlobalOptions): boolean =>
  options.outputFormat === "stream-json";

const IMAGE_EXTENSIONS = new Set([".gif", ".jpeg", ".jpg", ".png", ".webp"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".m4v", ".mov", ".webm", ".mkv", ".avi"]);
const EMPTY_PROMPT_ERROR = "--prompt requires non-empty text.";
const MEMORY_BENCH_DISABLED_ERROR =
  "--memory-bench requires Project Memory to be enabled (features.memory=true and memory.use=true).";
const TARGET_SELECTION_UNAVAILABLE_ERROR =
  "Headless goal commands cannot open an interactive replacement picker. Re-run with --target-replace or use /goal replace <objective>.";

export const runPrompt = async (
  ctx: RunContext,
  prompt: string,
  attachmentPaths: string[],
  options: GlobalOptions,
  deps: RunDependencies,
  version: string,
  mode?: CliPermissionMode,
  resumeRequest: CliResumeRequest = { continueSession: false },
  toolDisallowlist?: readonly string[],
  forceMcs = false,
  toolsearchMode: ToolSearchMode = "off",
  presentationSurface: PresentationSurface = "terminal",
  workflowMode: DynamicWorkflowMode = DEFAULT_CLI_WORKFLOW_MODE,
  totalTokensReminder = false,
  agentAlwaysBackground = true,
): Promise<number> => {
  if (prompt.trim().length === 0) {
    ctx.stderr.write(`${EMPTY_PROMPT_ERROR}\n`);
    return 1;
  }

  const slashCommand = parseSlashCommand(prompt);
  if (slashCommand?.type === "known" && slashCommand.name === "help") {
    ctx.stdout.write(
      `${formatSlashCommandHelp(slashCommand.args, await listCustomCommandsForPrompt(deps), {
        workflowMode,
      })}\n`,
    );
    return 0;
  }
  // `/workflow` will not be expanded under disabled (the same as builtin resolver); if the app is built as usual and submitted, the original text will be treated as ordinary text.
  // Send it to the model and exit "successfully", undetected by the script. Exit with an error before building the app, which is the same as the local prompt of TUI.
  if (
    slashCommand?.type === "known" &&
    slashCommand.name === "workflow" &&
    !isWorkflowModeEnabled(workflowMode)
  ) {
    ctx.stderr.write(`Error: ${WORKFLOW_DISABLED_NOTICE}\n`);
    return 1;
  }
  if (slashCommand?.type === "known" && slashCommand.name === "skill" && !slashCommand.skillName) {
    return await runSkillsCommand(ctx, options, deps, []);
  }
  if (slashCommand?.type === "known" && slashCommand.name === "login") {
    if (slashCommand.args.length > 0) {
      ctx.stderr.write("Usage: /login\n");
      return 1;
    }
    return await runLoginCommand(ctx, options, deps, false);
  }
  if (slashCommand?.type === "known" && slashCommand.name === "logout") {
    if (slashCommand.args.length > 0) {
      ctx.stderr.write("Usage: /logout\n");
      return 1;
    }
    return await runLogoutCommand(ctx, options, deps);
  }
  // `/update` is a local distribution operation: it must not build an app or start a model turn.
  if (slashCommand?.type === "known" && slashCommand.name === "update") {
    const result = deps.updateCli
      ? { message: await deps.updateCli(slashCommand.args), ok: true }
      : await runCliUpdateSlashResult(slashCommand.args, { version });
    (result.ok ? ctx.stdout : ctx.stderr).write(`${result.message}\n`);
    return result.ok ? 0 : 1;
  }

  const runtimePrompt =
    slashCommand?.type === "known" && slashCommand.name === "skill"
      ? buildManualSkillPrompt(slashCommand.skillName, slashCommand.task)
      : isNativeInteractiveIntent(prompt)
        ? buildManualSkillPrompt("visualize", prompt)
        : prompt;

  let traceId: string | undefined;
  let app:
    | Awaited<ReturnType<Awaited<ReturnType<typeof loadBootstrapModule>>["createPixCodeApp"]>>
    | undefined;
  let closePromise: Promise<void> | undefined;
  let browserRuntime: ReturnType<typeof createCliHeadlessBrowserRuntime>;
  let shutdownTelemetry: (() => Promise<void>) | undefined;
  // The removal handle of the resident event subscription. The statement is made here instead of inside try so that finally can also close——
  // Any early exit (command-center path, error throwing) cannot leave a sink that is still writing stdout.
  let detachEvents: (() => void) | undefined;
  const stopObservingEvents = () => {
    detachEvents?.();
    detachEvents = undefined;
  };
  let providerRegistryRuntime: Awaited<
    ReturnType<NonNullable<RunDependencies["startProcessProviderRegistryRuntime"]>>
  >;
  const abortController = new AbortController();
  const cleanupTimeoutMs = Math.max(
    1,
    Math.trunc(deps.shutdownCleanupTimeoutMs ?? DEFAULT_CLI_CLEANUP_TIMEOUT_MS),
  );
  const closeApp = async (): Promise<void> => {
    const targetApp = app;
    closePromise ??= (async () => {
      await runCliCleanupWithTimeout(async () => targetApp?.close?.(), cleanupTimeoutMs);
      // The Browser process is held by the CLI adapter; App close must continue to recycle Chromium even if it is suspended or fails.
      await runCliCleanupWithTimeout(async () => browserRuntime?.close(), cleanupTimeoutMs);
      // Bug root cause: App.close only ends the Session and flushes it, and the shared OTLP Owner did not have a process-level final state in the past.
      // A single prompt is the outermost life cycle and must be symmetrical with prepare and shutdown.
      await runCliCleanupWithTimeout(async () => shutdownTelemetry?.(), cleanupTimeoutMs);
      providerRegistryRuntime?.dispose();
    })();
    await closePromise;
  };
  const unregisterShutdownHandlers = registerCliShutdownHandlers({
    abort: (signal) => abortController.abort(new Error(`CLI received ${signal}`)),
    cleanup: closeApp,
    cleanupTimeoutMs: deps.shutdownCleanupTimeoutMs,
    exitProcess: deps.exitProcess,
    process: deps.shutdownProcess,
  });
  try {
    const env = deps.env ?? process.env;
    const workingDirectory = (deps.cwd ?? process.cwd)();
    const dotenvResult = (deps.loadDotenv ?? loadCliDotenv)({
      cwd: workingDirectory,
      env,
    });

    if (dotenvResult.error) {
      throw new Error(`Failed to load environment file: ${dotenvResult.path}`, {
        cause: dotenvResult.error,
      });
    }

    const sessionId = await resolveResumeSession(resumeRequest, workingDirectory, env, deps);
    const bootstrapModule = deps.createPixCodeApp ? undefined : await loadBootstrapModule();
    const createApp = deps.createPixCodeApp ?? bootstrapModule?.createPixCodeApp;
    if (!createApp) throw new Error("PixCode app factory is unavailable.");
    const streamsEvents = wantsEventStream(options);
    let mapSessionEvent: NonNullable<RunDependencies["mapSessionEvent"]> | undefined;
    if (streamsEvents) {
      mapSessionEvent = deps.mapSessionEvent ?? bootstrapModule?.mapSessionEvent;
      if (!mapSessionEvent) {
        throw new Error("Event streaming is unavailable: the bootstrap module did not load.");
      }
    }
    const observer = createHeadlessSessionObserver({
      ...(mapSessionEvent ? { mapSessionEvent } : {}),
      options,
      stderr: ctx.stderr,
      stdout: ctx.stdout,
    });
    const prepareTelemetry =
      deps.preparePixCodeTelemetryEnv ?? bootstrapModule?.preparePixCodeTelemetryEnv;
    if (prepareTelemetry) {
      shutdownTelemetry =
        deps.shutdownPixCodeTelemetry ?? bootstrapModule?.shutdownPixCodeTelemetry;
    }
    let appEnv = prepareTelemetry
      ? await prepareTelemetry(env, {
          cliVersion: version,
          productVersion: env.PIXCODE_APP_VERSION,
        })
      : env;
    if (presentationSurface === "pixcode_desktop" && !appEnv[GEN_UI_OUTPUT_ROOT_ENV]) {
      // Desktop-surface prompts must write generated visuals into the durable visualization
      // root, never into the user's repository.
      appEnv = {
        ...appEnv,
        [GEN_UI_OUTPUT_ROOT_ENV]: join(homedir(), ".pixcode", "v2", "visualizations"),
      };
    }
    const startProviderRegistryRuntime =
      deps.startProcessProviderRegistryRuntime ??
      bootstrapModule?.startProcessProviderRegistryRuntime;
    if (!startProviderRegistryRuntime) {
      throw new Error("Provider Registry runtime is unavailable.");
    }
    providerRegistryRuntime = await startProviderRegistryRuntime(
      appEnv,
      deps.skipUserConfig
        ? {}
        : {
            standalone: {
              ...createCliProviderRefreshReporter(ctx.stderr),
              ...(deps.userConfigPath ? { legacyCliUserConfigFilePath: deps.userConfigPath } : {}),
            },
          },
    );
    const createProviderEndpointRoutingPort =
      deps.createProviderEndpointRoutingPort ??
      bootstrapModule?.createDefaultProviderEndpointRoutingPort;
    const providerEndpointRoutingPort = createProviderEndpointRoutingPort?.({
      appVersion: version,
      env,
      workingDirectory,
    });
    browserRuntime = createCliHeadlessBrowserRuntime(options, deps);
    app = await createApp({
      modelSelectionMode: "cli-default",
      standaloneSessionControl: true,
      includeVisualize: true,
      browserControlPort: browserRuntime?.browserControlPort,
      env: appEnv,
      // Headless does not have an interactive approval interface, so core retreats to deny broker, so CreateWorkflow
      // alwaysAsk gate will definitely be rejected under -p ("PixCode requested permissions to use...").
      // This minimum broker only releases CreateWorkflow according to the tool name, and the other tools delegate back to the same deny
      // broker, the semantics remain unchanged word for word. See the comments of headless-workflow.ts for details.
      permissionBroker: createHeadlessPermissionBroker(),
      ...(providerEndpointRoutingPort ? { providerEndpointRoutingPort } : {}),
      providerRegistry: providerRegistryRuntime.runtime.registryService,
      configuredDefaultModelSelection: providerRegistryRuntime.configuredDefaultModelSelection,
      ...(providerRegistryRuntime.providerRuntimeHeadersPort
        ? {
            providerRuntimeHeadersPort: providerRegistryRuntime.providerRuntimeHeadersPort,
          }
        : {}),
      resume: sessionId !== undefined,
      runtimeConfig: {
        ...(mode ? { mode } : {}),
        ...(toolDisallowlist ? { toolDisallowlist } : {}),
        toolSearch: { mode: toolsearchMode },
        totalTokensReminder: { enabled: totalTokensReminder },
        subagents: { alwaysBackground: agentAlwaysBackground },
        ...(forceMcs ? { midConversationSystem: { mode: "force" as const } } : {}),
        ...resolveWorkflowModeRuntimeConfig(workflowMode),
        memory: { extractionEnabled: options.memoryBench === true },
        modelStreaming: "on",
        presentationSurface,
        workingDirectory,
      },
      sessionId,
      uiDetectedLocale: options.detectedLocale,
      uiLocale: options.locale,
      version,
    });
    // An exit signal may have been received during asynchronous identity import; the existing cleanup cannot yet get the app.
    // Release late instances individually, prohibit further submissions, and do not restart completed process-level cleanup.
    if (abortController.signal.aborted) {
      const lateApp = app;
      app = undefined;
      await runCliCleanupWithTimeout(async () => lateApp.close?.(), cleanupTimeoutMs);
      throw abortController.signal.reason;
    }
    traceId = app.traceId;
    if (options.memoryBench && !app.runtime.isProjectMemoryEnabled()) {
      throw new Error(MEMORY_BENCH_DISABLED_ERROR);
    }

    // Triage by **parsability**, not by spelling.
    //
    // Custom commands are always parsed as `type === "unknown"`. In the past, they all exited and entered early because of this.
    // command-center; that path then returned after submitting, so it only hung on the normal prompt path below.
    // All three mechanisms of `response` are skipped - dwf settlement waiting, single writer of resident event subscription, `response` takes the last one
    // round. The result is that `pixcode -p "/workflow ..."` will exit after the first round, orphaning the running run.
    // into Interrupted. (command-center later also added background work waiting, see runPromptCommandCenterCommand;
    // The last two pieces are still only on the normal prompt path. ) that can be parsed into real custom commands must fall into the ordinary prompt path, and just submit the **original text**:
    // The customCommandPromptResolver of facade will be expanded on the server side ($ARGUMENTS, skills: Preface, put `!`
    // blocks are rewritten as Bash instructions passed to the model).
    // Unparsed names remain in command-center with their "Unknown command" copy; reserved names
    // (`/compress` is the only one that the CLI resolves to unknown and the facade refuses to expand) Also stay there,
    // The criterion shares the same source as the gate of the facade, see isResolvableCustomCommand.
    // `/expert` and `/goal` cannot reach submitPrompt, and the routing remains unchanged.
    if (slashCommand && (await routesToPromptCommandCenter(slashCommand, deps))) {
      return await runPromptCommandCenterCommand(
        ctx,
        options,
        app as ModeCapableApp,
        prompt,
        mode,
        traceId,
        abortController.signal,
        deps,
        workflowMode,
        version,
      );
    }

    // The **single writer** of the event. Resident subscriptions survive across rounds, so complete notification-driven rounds (core self-driven,
    // `runtime-command-queue.ts:336`) events are also included; per-turn `onEvent` is in submitPrompt
    // The finally has been removed (`input-facade.ts:361-372`), and those rounds cannot be seen.
    //
    // The two are absolutely different: the same event is written once by two sinks, which is a repeated line of NDJSON.
    // Here we use "choose one of two" instead of "double installation + remove duplicates by id" because the former makes exactly once a structural fact.
    // Does not depend on any sink calling order.
    //
    // The mount point is deliberately **after** the command-center branch: `/expert` and `/goal` cannot reach submitPrompt.
    // In the past, the event line was never exposed. If you hang it here, the NDJSON line will be added to that path out of thin air.
    const subscribeEvents = readRuntimeEventSubscriber(app.runtime);
    detachEvents = subscribeEvents?.({ onSessionEvent: observer.observe });
    const runtimeFacts = readHeadlessRuntimeFacts(app.runtime);
    const result = await app.submitPrompt(
      attachmentPaths.length > 0
        ? {
            text: runtimePrompt,
            attachments: attachmentPaths.map((path) => ({
              type: inferAttachmentTypeFromPath(path),
              path,
            })),
          }
        : runtimePrompt,
      {
        abortSignal: abortController.signal,
        // Once a resident subscription is installed, a per-turn sink is never installed (see single-writer note above).
        ...(detachEvents ? {} : { onEvent: observer.observe }),
      },
    );
    // Synchronization follows submitPrompt: no event can jump in the queue between this moment and the first await, so
    // In this case, "the run is resolved within the round and the round is informed that it is already running", the first event will not be missed.
    observer.beginWaitPhase(result.turnId ? String(result.turnId) : undefined);
    traceId = result.traceId ?? traceId;
    // The background work (Agent, Bash, workflow) will not exit until the completion of the notification round. For the argument, see the comments of waitForHeadlessSettle.
    // Reason for fix: Originally only waited after observing dwf activity. After Agent always runs in the background, the model dispatches sub-agents and the first round
    // At the end of the process, the process exits. Before the subagent is finished, the benchmark verification starts immediately.
    if (runtimeFacts) {
      await waitForHeadlessSettle({
        runtime: runtimeFacts,
        signal: abortController.signal,
      });
    }
    // Reason for repair: When a signal is received during the waiting period, the waiting returns immediately. The original result is still written down, and the evaluation reads one line like the normal ending result.
    // The result is not written when interrupted. If an error occurs, catch is written to stderr. The exit code is determined by the shutdown handler.
    abortController.signal.throwIfAborted();
    // Bench's normal waiting must precede close; close will cancel Extraction and have an independent cleanup time limit.
    if (options.memoryBench) {
      await app.runtime.drainMemoryExtractions(null);
      abortController.signal.throwIfAborted();
    }
    // The result line must never be followed by an event line - stream-json's result is the terminator of the stream.
    stopObservingEvents();
    // `response` takes the text of the last round: the summary after the workflow is settled is the answer.
    // When waiting is not entered, the array has only one item, so response ≡ result.response, and the behavior remains unchanged byte by byte.
    const turnResponses = [result.response, ...observer.waitPhaseTurnResponses()].filter(
      (text) => text.trim().length > 0,
    );
    const response = turnResponses.at(-1) ?? result.response;
    // Only bring the array if there really is more than one round - the json output of a single round run is therefore unchanged byte by byte.
    // Deliberately inline this conditional expansion in two summaries instead of sharing a variable: expand a union type
    // Variables will cause TS to push keys as optional (`turnResponses?: string[]`), while formatJson only accepts JsonValue.
    const multiTurn = turnResponses.length > 1;
    const hookTrustDiagnostic = await resolveHeadlessWorkspaceHookTrustDiagnostic({
      bootstrapModule,
      deps,
      events: result.events,
      workingDirectory,
    });

    if (streamsEvents) {
      // Closing summary, on its own line and tagged so it can be told apart
      // from the events preceding it. Same fields as --json, so a caller that
      // already parses that keeps working.
      ctx.stdout.write(
        `${JSON.stringify({
          type: "result",
          sessionId: app.sessionId,
          traceId,
          ...(result.turnId ? { turnId: result.turnId } : {}),
          response,
          ...(multiTurn ? { turnResponses } : {}),
          ...(result.usage ? { usage: { ...result.usage } } : {}),
          eventCount: result.events.length,
          projection: {
            status: result.projection.status,
            turnCount: result.projection.turnCount,
            totalTokenCount: result.projection.totalTokenCount,
            contextUsed: result.projection.contextUsed ?? null,
            contextWindow: result.projection.contextWindow ?? null,
          },
        })}\n`,
      );
      return 0;
    }

    if (wantsJsonSummary(options)) {
      ctx.stdout.write(
        formatJson({
          sessionId: app.sessionId,
          traceId,
          ...(result.turnId ? { turnId: result.turnId } : {}),
          response,
          ...(multiTurn ? { turnResponses } : {}),
          ...(result.usage ? { usage: { ...result.usage } } : {}),
          eventCount: result.events.length,
          ...(hookTrustDiagnostic
            ? {
                workspaceHookTrust: {
                  workspacePath: hookTrustDiagnostic.workspacePath,
                  workspaceIdentity: hookTrustDiagnostic.workspaceIdentity,
                  bundleDigest: hookTrustDiagnostic.bundleDigest,
                  reasonCode: hookTrustDiagnostic.reasonCode,
                  items: hookTrustDiagnostic.items.map((item) => ({
                    reviewItemId: item.reviewItemId,
                    event: item.event,
                    matcher: item.matcher,
                    displayCommand: item.displayCommand,
                    sourcePath: item.sourcePath,
                    configuredEnabled: item.configuredEnabled,
                    hookDeclarationDigest: item.hookDeclarationDigest,
                    trustState: item.trustState,
                  })),
                },
              }
            : {}),
          projection: {
            status: result.projection.status,
            turnCount: result.projection.turnCount,
            totalTokenCount: result.projection.totalTokenCount,
            contextUsed: result.projection.contextUsed ?? null,
            contextWindow: result.projection.contextWindow ?? null,
          },
        }),
      );
      return 0;
    }

    if (hookTrustDiagnostic) writeHeadlessWorkspaceHookTrustDiagnostic(ctx, hookTrustDiagnostic);
    // The text of each round is printed in order of arrival, so the last paragraph is naturally the summary after settlement.
    // This is the same as `${result.response}\n` byte-for-byte in a single round.
    ctx.stdout.write(`${turnResponses.join("\n\n")}\n`);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    ctx.stderr.write(`Error: ${message}${traceId ? ` (traceId: ${traceId})` : ""}\n`);
    if (options.verbose) {
      if (error instanceof Error && error.cause) {
        ctx.stderr.write(`Cause: ${error.cause}\n`);
      }
      if (error instanceof Error && error.stack) {
        ctx.stderr.write(`${error.stack}\n`);
      }
    }
    return 1;
  } finally {
    stopObservingEvents();
    unregisterShutdownHandlers();
    await closeApp();
  }
};

function inferAttachmentTypeFromPath(path: string): "file" | "image" | "video" | "pdf" {
  const extension = extname(path).toLowerCase();
  if (IMAGE_EXTENSIONS.has(extension)) return "image";
  if (VIDEO_EXTENSIONS.has(extension)) return "video";
  if (extension === ".pdf") return "pdf";
  return "file";
}

const customCommandNotFoundPattern = /not found/i;

/** Should headless execute this slash command through command-center instead of the normal prompt path? */
async function routesToPromptCommandCenter(
  slashCommand: SlashCommand,
  deps: RunDependencies,
): Promise<boolean> {
  if (slashCommand.type === "known") {
    return slashCommand.name === "expert" || slashCommand.name === "goal";
  }
  return !(await isResolvableCustomCommand(deps, slashCommand.rawName));
}

async function isResolvableCustomCommand(deps: RunDependencies, name: string): Promise<boolean> {
  // Reserve the name and ask first, then try to load - it is the same as the order of the facade gate (`bootstrap/src/
  // resolvePixCodeCustomCommandPrompt of custom-command-prompt.ts`). The criteria must be the same: facade versus reserved name
  // Returns undefined directly without expansion, so if a reserved name is judged as "parsable" here, it will be treated as literal text
  // `/compress …` is submitted to the model as a normal prompt - silently going the wrong way without any error.
  //
  // The detection only uses the pair "reserved name check + load" (load read-only file), and the complete expansion is left to the facade once.
  if (await isReservedSlashCommandName(deps, name)) return false;
  try {
    await loadCustomCommandForPrompt(deps, name);
    return true;
  } catch (error) {
    // Only "does not exist" is considered unresolvable (same criterion as buildCustomCommandPrompt). Failed to read disk,
    // Frontmatter illegal and the like must continue to bubble up: treat them as unknown commands and use the sentence "Unknown command"
    // Cover up the real cause of failure.
    if (error instanceof Error && customCommandNotFoundPattern.test(error.message)) {
      return false;
    }
    throw error;
  }
}

async function isReservedSlashCommandName(deps: RunDependencies, name: string): Promise<boolean> {
  if (deps.isReservedSlashCommandName) return deps.isReservedSlashCommandName(name);
  const bootstrap = await loadBootstrapModule();
  return bootstrap.isReservedPixCodeSlashCommandName(name);
}

async function runPromptCommandCenterCommand(
  ctx: RunContext,
  options: GlobalOptions,
  app: ModeCapableApp,
  prompt: string,
  mode: CliPermissionMode | undefined,
  traceId: string | undefined,
  abortSignal: AbortSignal,
  deps: RunDependencies,
  workflowMode: DynamicWorkflowMode,
  version: string,
): Promise<number> {
  const commandCenter = createCommandCenter({
    getApp: async () => app as unknown as CommandCenterApp,
    getMode: () => app.getMode?.() ?? mode ?? "build",
    listCustomCommands: () => listCustomCommandsForPrompt(deps),
    loadCustomCommand: (name) => loadCustomCommandForPrompt(deps, name),
    recordInputHistory: async (input, kind) => {
      await app.recordInputHistory?.(input, kind);
    },
    resumeApp: async () => app as unknown as CommandCenterApp,
    workflowMode,
    update: deps.updateCli ?? ((args) => runCliUpdateSlash(args, { version })),
    setLocale: async (locale) => {
      if (!app.setLocale) {
        throw new Error("Locale switching is not available in this client.");
      }
      return await app.setLocale(locale);
    },
    setMode: async (nextMode) => {
      if (app.setMode) {
        const result = await app.setMode(nextMode);
        return result.mode;
      }
      app.runtime.updateConfig({ mode: nextMode });
      return nextMode;
    },
  });
  const result = await commandCenter(prompt, {
    abortSignal,
  });
  const nextTraceId = result.traceId ?? traceId;
  if (result.selection) {
    ctx.stderr.write(
      `Error: ${result.response}\n${TARGET_SELECTION_UNAVAILABLE_ERROR}${nextTraceId ? ` (traceId: ${nextTraceId})` : ""}\n`,
    );
    return 1;
  }

  // Reason for repair: --target, /goal, /expert go here, the original command will output and exit when it returns. When the target continues running and encounters a background subagent
  // If it is postponed first, the process will exit immediately, the subagent will be killed, and the continuation in the notification round will not happen. Use the same wait as the normal prompt path:
  // Notifying the round to continue running the target within the runtime, these are all counted in the round work.
  const runtimeFacts = readHeadlessRuntimeFacts(app.runtime);
  if (runtimeFacts) {
    await waitForHeadlessSettle({ runtime: runtimeFacts, signal: abortSignal });
  }
  // The result is not written when interrupted. The reason is the same as the normal prompt path.
  abortSignal.throwIfAborted();

  if (options.memoryBench) {
    await app.runtime.drainMemoryExtractions(null);
    abortSignal.throwIfAborted();
  }

  if (wantsJsonSummary(options)) {
    ctx.stdout.write(
      formatJson({
        sessionId: String(app.sessionId),
        ...(nextTraceId ? { traceId: nextTraceId } : {}),
        response: result.response,
      }),
    );
    return 0;
  }

  ctx.stdout.write(`${result.response}\n`);
  return 0;
}

async function listCustomCommandsForPrompt(deps: RunDependencies) {
  const env = deps.env ?? process.env;
  const workingDirectory = (deps.cwd ?? process.cwd)();
  if (deps.listCustomCommands) {
    return await deps.listCustomCommands({ env, logger: deps.logger, workingDirectory });
  }
  const bootstrap = await loadBootstrapModule();
  return await bootstrap.listPixCodeCustomCommands({ env, logger: deps.logger, workingDirectory });
}

async function loadCustomCommandForPrompt(deps: RunDependencies, name: string) {
  const env = deps.env ?? process.env;
  const workingDirectory = (deps.cwd ?? process.cwd)();
  if (deps.loadCustomCommand) {
    return await deps.loadCustomCommand({ env, logger: deps.logger, name, workingDirectory });
  }
  const bootstrap = await loadBootstrapModule();
  return await bootstrap.loadPixCodeCustomCommand({
    env,
    logger: deps.logger,
    name,
    workingDirectory,
  });
}

const HEADLESS_WORKSPACE_HOOK_BLOCK_REASONS = [
  "workspace_hooks_pending_trust",
  "workspace_hooks_require_trust_capable_host",
  "workspace_hooks_feature_disabled",
] as const;
type HeadlessWorkspaceHookBlockReason = (typeof HEADLESS_WORKSPACE_HOOK_BLOCK_REASONS)[number];

async function resolveHeadlessWorkspaceHookTrustDiagnostic(input: {
  bootstrapModule: Awaited<ReturnType<typeof loadBootstrapModule>> | undefined;
  deps: RunDependencies;
  events: readonly unknown[];
  workingDirectory: string;
}) {
  let reasonCode: HeadlessWorkspaceHookBlockReason | undefined;
  for (const event of input.events) {
    if (!event || typeof event !== "object") continue;
    const value = event as {
      type?: string;
      payload?: { errorCode?: string; descriptor?: { sourceKind?: string } };
    };
    if (value.type !== "hook_run_blocked" || value.payload?.descriptor?.sourceKind !== "project") {
      continue;
    }
    const errorCode = value.payload.errorCode;
    if (isHeadlessWorkspaceHookBlockReason(errorCode)) {
      reasonCode = errorCode;
      break;
    }
  }
  if (!reasonCode) return undefined;
  const inspect =
    input.deps.inspectWorkspaceHookTrust ?? input.bootstrapModule?.inspectWorkspaceHookTrust;
  if (!inspect) return undefined;
  const status = await inspect({
    workspacePath: input.workingDirectory,
    ...(input.deps.userConfigPath ? { userConfigPath: input.deps.userConfigPath } : {}),
  });
  return { ...status, reasonCode };
}

function isHeadlessWorkspaceHookBlockReason(
  value: string | undefined,
): value is HeadlessWorkspaceHookBlockReason {
  return HEADLESS_WORKSPACE_HOOK_BLOCK_REASONS.some((candidate) => candidate === value);
}

function writeHeadlessWorkspaceHookTrustDiagnostic(
  ctx: RunContext,
  status: Awaited<ReturnType<NonNullable<RunDependencies["inspectWorkspaceHookTrust"]>>>,
): void {
  ctx.stderr.write(
    [
      `Workspace Hooks skipped: ${status.reasonCode}`,
      `workspace: ${status.workspaceIdentity}`,
      `bundle: ${status.bundleDigest ?? "none"}`,
      ...status.items
        .filter((item) => item.configuredEnabled && item.trustState !== "trusted_persistent")
        .map((item) => `pending digest: ${item.hookDeclarationDigest}`),
      `Review with: pixcode hooks trust review --workspace ${JSON.stringify(workspaceTrustCommandArgument(status))}`,
    ].join("\n") + "\n",
  );
}
