// The old default is the same 30 second page wait commonly used by models, with side effects like sending being aborted before the results are read.
// The execution layer and model visible copy share this constant to avoid real timeout and tools/list description drift.
export const NODE_REPL_DEFAULT_TIMEOUT_MS = 60_000;

// MCP serverInfo was hard-coded to 0.1.0 for a long time, which was forked from the plug-in release version, causing the host to be unable to judge based on it.
// The actual loaded Browser Use runtime. This value should be synchronized with package.json during version upgrades.
// The host's own version, not the browser-use plugin's version. Extract the host into @pixcode/node-repl-host
// This number has been retained: it has always been the version announced by the node_repl server. Changing the number is equivalent to changing the protocol needlessly.
// From then on it changes with the host contract (bridge members, tool surface) and is decoupled from the respective versions of the two plugins.
// Upgraded to 0.5.0: The host contract itself has changed this time (node_repl was extracted from browser-use into an independent seed unit,
// The tool surface is adjusted according to the reconstruction and adjustment of CUA's node_repl SDK), and it should be moved according to the above rule. Numbers are the same as browser-use 0.5.0
// It's just a coincidence of homologous history and does not constitute coupling - the two are still upgraded independently.
// Upgraded to 0.6.0: The tool surface has converged to only `js`, `js_reset` and `js_add_node_module_dir` together
// moduleDirs capability is removed together. The former has been a fixed return successful no-op since the fresh-kernel transformation, and "never fails"
// The model will be called repeatedly (repeated calls will continue to consume the budget); the latter
// It pushes the hosting responsibility to the model - the model cannot know which node_modules to pass on its own, all it can tell is the skill document.
// The path that the document knows can be injected by the host itself. The measured call volume of both is 0. If the host protocol changes, serverInfo must be
// Identify based on this, otherwise the host cannot distinguish which generation of tool surface it is connected to.
// Upgraded to 0.6.1: browser bridge no longer rejects subagent according to runtime_scope, subagent can also use Browser Use;
// Installed users must change to the new cache directory to get the new server.js.
// Upgraded to 0.6.2: Press turn to append the js result with no progress prompt (same code, same result, call volume), and also need to change the cache directory to take effect; 0.7.1 revoked.
export const NODE_REPL_SERVER_VERSION = "0.7.1";

// The underlying capability of node_repl is universal JS, but the old copy did not declare model routing boundaries, resulting in non-browser tasks
// You may also choose this high-privilege tool by mistake. Browser Use and Computer Use are legal entries, so the server and tool copywriting must be explicitly restricted.
// The "Import only" in the old copy is read as a restricted runtime, and loading node:child_process is therefore judged as a sandbox escape, so it is stated truthfully that it is not a sandbox.
// The routing ban cannot be relaxed accordingly: js is not verified by Bash's guarded dangerous command, and the model bypasses verification by using it as a shell.
const NODE_REPL_CAPABILITY_AND_ROUTING =
  "The code runs unsandboxed with the PixCode agent's privileges and skips Bash's dangerous-command approval, " +
  "so never use it for shell, file, package inspection, or data processing work; use the dedicated tools. ";

export const NODE_REPL_SERVER_INSTRUCTIONS =
  "Browser Use and Computer Use only. Use `js` to run JavaScript in a fresh Node.js kernel when " +
  "the corresponding official skill instructs you to control a browser or computer. " +
  NODE_REPL_CAPABILITY_AND_ROUTING +
  `Calls default to a ${NODE_REPL_DEFAULT_TIMEOUT_MS} ms timeout. ` +
  "Always provide `title` as a short user-facing description in the user's language. " +
  "Every `js` call starts fresh.";

export const JS_TOOL_DESCRIPTION =
  "Browser Use and Computer Use only. Run JavaScript in a fresh Node.js kernel with top-level await as " +
  "instructed by the corresponding official skill to control a browser or computer. " +
  NODE_REPL_CAPABILITY_AND_ROUTING +
  "Always provide the required `title` as a short " +
  "user-facing description in the user's language without implementation terms. If `timeout_ms` is omitted, execution times out " +
  `after ${NODE_REPL_DEFAULT_TIMEOUT_MS} ms. If the code may take more than 30000 ms including all awaited operations, you MUST set \`timeout_ms\` to at least the estimated total runtime plus 15000 ms; split the work into multiple calls if that exceeds the 120000 ms maximum. ` +
  "Use `nodeRepl.write(value)` for text and `await nodeRepl.emitImage(imageLike)` for images. " +
  "Bootstrap the requested official capability in every call.";
