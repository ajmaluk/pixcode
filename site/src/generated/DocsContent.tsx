/* Auto-converted from the legacy static site. legacy docs.html <main> inner
 * Keep class names in sync with src/styles/global.css. */
export default function DocsContent() {
  return (
    <>
      <div className="wrap">
        {" "}
        <div className="kicker">Documentation</div> <h1>Start here</h1>{" "}
        <p className="sub">Install · connect a provider · run a task</p> <h2>Install</h2>{" "}
        <p>
          {" "}
          Download the installer for your platform from the{" "}
          <a href="/downloads">downloads page</a>. On macOS, first open with right-click → Open;
          if blocked, go to System Settings → Privacy &amp; Security → Open Anyway. On Windows, if
          SmartScreen appears, choose More info → Run anyway; PixCode is not code-signed yet. On
          Linux, run <code>chmod +x PixCode-*.AppImage</code> before opening the AppImage.{" "}
        </p>{" "}
        <h2>Connect a model</h2>{" "}
        <p>
          {" "}
          Open Settings → Model providers, add the provider you use (OpenAI, Anthropic, Google,
          DeepSeek, OpenRouter, or a local Ollama endpoint) and paste your API key. PixCode calls
          that provider directly; nothing is routed through us.{" "}
        </p>{" "}
        <h2>Run a task</h2>{" "}
        <p>
          {" "}
          Create a task, point it at a workspace folder, and describe the outcome. For multi-step
          work, give the agent a goal (<code>/goal</code>) or schedule an automation so progress is
          tracked across turns.{" "}
        </p>{" "}
        <h2>Bundled plugins &amp; integrations</h2>{" "}
        <p>
          {" "}
          PixCode ships 19 official plugins ready to enable or connect from{" "}
          <strong>Settings → Plugins</strong> —{" "}
          <a href="/plugins">browse the full plugin catalog</a>:{" "}
        </p>{" "}
        <ul>
          {" "}
          <li>
            {" "}
            <strong>Documents &amp; Creative</strong>: <code>Documents</code> (DOCX),{" "}
            <code>PDF</code>, <code>Presentations</code> (PPTX), <code>Spreadsheets</code> (XLSX),{" "}
            <code>Visualize</code>, <code>Image Search</code>, <code>Design</code>, and{" "}
            <code>PixCode Sites</code>.{" "}
          </li>{" "}
          <li>
            {" "}
            <strong>Automation &amp; Apps</strong>: <code>Browser Use</code> (built-in browser),{" "}
            <code>Computer Use</code>, <code>Android Emulator</code>, and{" "}
            <code>iOS Simulator</code>.{" "}
          </li>{" "}
          <li>
            {" "}
            <strong>Account Connections</strong>: <code>GitHub</code> (device-flow CLI auth),{" "}
            <code>GitLab</code> (OAuth CLI auth), and <code>Canva</code> (Canva MCP OAuth).{" "}
          </li>{" "}
          <li>
            {" "}
            <strong>Workspace &amp; Extensibility</strong>: <code>Plugin Creator</code>,{" "}
            <code>Skill Creator</code>, <code>PixCode Guide</code>, and{" "}
            <code>Restore Legacy Sessions</code>.{" "}
          </li>{" "}
        </ul>{" "}
        <h2>MCP, CLI, remote &amp; bot channels</h2>{" "}
        <ul>
          {" "}
          <li>
            {" "}
            <strong>MCP servers</strong>: configure custom <code>stdio</code>, <code>http</code>, or{" "}
            <code>sse</code> servers (including OAuth and workspace trust approvals) in{" "}
            <strong>Settings → Plugins → MCP Servers</strong> or <code>.pixcode/config.json</code>
            .{" "}
          </li>{" "}
          <li>
            {" "}
            <strong>CLI &amp; Web mode</strong>: run <code>pixcode</code> in your terminal for the
            TUI, <code>pixcode --web</code> for browser mode, or non-interactive CLI
            subcommands.{" "}
          </li>{" "}
          <li>
            {" "}
            <strong>Remote workspaces &amp; mobile control</strong>: connect SSH/WSL workspaces or
            pair mobile devices over Web Relay without spawning extra agent sessions.{" "}
          </li>{" "}
          <li>
            {" "}
            <strong>Bot channels</strong>: trigger and follow tasks from Feishu, Telegram, WeChat
            (Weixin), and Webhooks.{" "}
          </li>{" "}
        </ul>{" "}
        <h2>Deeper documentation</h2>{" "}
        <div className="links">
          {" "}
          <a href="https://github.com/ajmaluk/pixcode#readme">
            Getting started<span>README</span>
          </a>{" "}
          <a href="https://github.com/ajmaluk/pixcode/tree/main/apps/pixcode-cli/docs/usage">
            CLI usage<span>apps/pixcode-cli/docs/usage</span>
          </a>{" "}
          <a href="https://github.com/ajmaluk/pixcode/blob/main/docs/architecture/pixcode-code-architecture-overview.md">
            Architecture<span>docs/architecture</span>
          </a>{" "}
          <a href="https://github.com/ajmaluk/pixcode/issues">
            Report a problem<span>GitHub Issues</span>
          </a>{" "}
        </div>{" "}
      </div>
    </>
  );
}
