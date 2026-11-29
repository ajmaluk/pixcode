/* Auto-converted from the legacy static site. legacy privacy.html <main> inner
 * Keep class names in sync with src/styles/global.css. */
export default function PrivacyContent() {
  return (
    <>
      <div className="wrap">
        {" "}
        <div className="kicker">Legal</div> <h1>Privacy Policy</h1>{" "}
        <p className="sub">
          {" "}
          Last updated: 2026 · Applies to the PixCode app, CLI and pixcode.uthakkan.in{" "}
        </p>{" "}
        <div className="card">
          {" "}
          <p>
            {" "}
            PixCode is operated by Muhammed Ajmal U K (UTHAKKAN), Kerala, India. Contact:{" "}
            <a href="mailto:contact@uthakkan.in">contact@uthakkan.in</a>.{" "}
          </p>{" "}
        </div>{" "}
        <h2>1. Data that stays on your machine</h2>{" "}
        <ul>
          {" "}
          <li>Your conversations, task history and workspace files.</li>{" "}
          <li>Model provider API keys (stored locally, never uploaded by us).</li>{" "}
          <li>Settings, plugin configuration and caches.</li>{" "}
        </ul>{" "}
        <p>
          {" "}
          These live in the app data directory on your computer. Uninstalling the app does not
          delete them; remove the directory yourself if you want them gone.{" "}
        </p>{" "}
        <h2>2. Data sent to model providers</h2>{" "}
        <p>
          {" "}
          Prompts, attached files and tool output are sent to the provider you configured, over that
          provider’s API, using your key. That traffic is subject to the provider’s privacy policy,
          including their retention and training policies. PixCode does not see it.{" "}
        </p>{" "}
        <h2>3. Optional services</h2>{" "}
        <p>
          {" "}
          PixCode account sign-in is optional and is needed only for account features and future
          PixCode Models. If you sign in, your account email and profile are stored with our
          authentication provider (Supabase). Update checks and the mobile remote-control relay
          contact pixcode.uthakkan.in; the relay sees the device identifier, session metadata and
          the content required to route the connection — not your model provider keys.{" "}
        </p>{" "}
        <h2>4. Telemetry and crash reports</h2>{" "}
        <p>
          {" "}
          Telemetry and RUM reporting are off unless the build is compiled with an explicit
          endpoint. There is no analytics script on this website.{" "}
        </p>{" "}
        <h2>5. Cookies</h2>{" "}
        <p>
          {" "}
          This website sets no cookies. The app stores a session token locally only if you sign in
          to a backend you control.{" "}
        </p>{" "}
        <h2>6. Your rights</h2>{" "}
        <p>
          {" "}
          If you created a PixCode account, you can ask us to export or delete the account data we
          hold for you by writing to <a href="mailto:contact@uthakkan.in">contact@uthakkan.in</a>.
          Data that stays on your machine is under your control; delete the app data directory to
          remove it.{" "}
        </p>{" "}
        <h2>7. Operator and contact</h2>{" "}
        <p>
          {" "}
          PixCode is operated by Muhammed Ajmal U K (UTHAKKAN), Kerala, India.{" "}
          <a href="mailto:contact@uthakkan.in">contact@uthakkan.in</a>{" "}
        </p>{" "}
      </div>
    </>
  );
}
