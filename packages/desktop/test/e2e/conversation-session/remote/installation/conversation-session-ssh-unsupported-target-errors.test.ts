import { generateKeyPairSync } from "node:crypto";
import { mkdir } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import ssh2 from "ssh2";
import { TID_SSH_PASSWORD_INPUT } from "@pixcode/shared/test-ids";
import { clearAppData, setInputValueByTestIdDom } from "#e2e/helpers/desktop-app";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import {
  clickLastEnabledSSHDialogButton,
  fillSSHPasswordSettings,
  openRemoteConnectionSelection,
  prepareSSHConnectionPage,
  waitForSSHError,
} from "#e2e/helpers/ssh-remote-p0";

const MARKER = "E2E_SSH_UNSUPPORTED_TARGET_ERRORS";
const artifactDir = resolve(
  process.env.PIXCODE_E2E_ARTIFACT_DIR ?? ".e2e-artifacts/ssh-unsupported-target-errors",
);

interface TargetCase {
  id: string;
  env: string;
  title: string;
  reason: string;
  forbidden: string[];
  /** The original diagnostic fragment must be retained in the collapsed "Details". */
  details?: string;
  /** The architecture is rejected only when the user confirms the installation and parsing the distribution package: click "Install and Continue" first and then wait for the error. */
  confirmInstall?: boolean;
}

// RDUX-11-05, 07: 3.14/3.15 Two types of "target not supported" failures in the remote feedback review, secondary authentication and Windows native shell,
// A dedicated reason must be given for connecting to the middle screen, not "check password", "remote environment check failed" or garbled characters.
// RDUX-11-06 (old glibc reject) retracted: old glibc/musl only warns in the connection log instead and continues,
// Overridden by the old-glibc subcase of conversation-session-r3-install-environment.
// RDUX-11-08: Only garbled characters are not Windows evidence, preflight failures must be kept and original stderr preserved.
// RDUX-11-09: The number of prompt rounds is not evidence of secondary verification. If the host repeatedly asks for Password and enters the wrong password, the authentication will still fail.
// RDUX-11-10: When the architecture is not supported (riscv64), it is displayed that the system is not supported, and the detailed information retains the complete Chinese reason.
const CASES: TargetCase[] = [
  {
    id: "RDUX-11-05",
    env: "PIXCODE_E2E_SSH_SECOND_FACTOR_TARGET",
    // Expected error copy in this table is zh-CN locale text asserted against the UI.
    title: "服务器要求额外验证",
    reason: "当前只支持密码、私钥和 SSH agent 登录",
    forbidden: ["请检查 SSH 用户名、密码或私钥"],
  },
  {
    // Login shell simulates Chinese PowerShell: GBK error report contains English CommandNotFoundException feature.
    id: "RDUX-11-07",
    env: "PIXCODE_E2E_SSH_WINDOWS_SHELL_TARGET",
    title: "不支持该设备的系统",
    reason: "WSL",
    forbidden: ["远端环境检查失败", "�"],
  },
  {
    // The login shell only outputs a GBK error report (Chinese cmd's "The system cannot find the specified path.") and exits with a non-zero value.
    id: "RDUX-11-08",
    env: "PIXCODE_E2E_SSH_GARBLED_SHELL_TARGET",
    title: "远端环境检查失败",
    reason: "设备环境不满足安装要求",
    forbidden: ["不支持该设备的系统"],
    details: "�",
  },
  {
    // `uname -m` in PATH is packaged into riscv64; probe succeeds. Preview of installation confirmation will swallow parsing failure,
    // The release resolver will reject the architecture only after the user confirms the installation.
    // Bug scenario: The reason is written as "Linux/macOS", the desensitization treats the `/` after the space as the path, and the detailed information is only "Linux [redacted-path]".
    id: "RDUX-11-10",
    env: "PIXCODE_E2E_SSH_RISCV64_TARGET",
    title: "不支持该设备的系统",
    reason: "远程连接只支持 Linux 和 macOS",
    forbidden: ["下载失败", "远端环境检查失败"],
    details: "当前不支持 linux-riscv64 设备：远程服务只提供 Linux、macOS 的 x64 与 arm64 版本",
    confirmInstall: true,
  },
];

function readTarget(item: TargetCase) {
  // Format: user:password@host:port; target is natively isolated Docker sshd, credentials are only used for test containers.
  const match = /^([^:@]+):([^@]+)@([^:]+):(\d+)$/u.exec(process.env[item.env]?.trim() ?? "");
  if (!match) throw new Error(`${MARKER}: ${item.env} must be user:password@host:port`);
  return {
    username: match[1]!,
    password: match[2]!,
    host: match[3]!,
    port: Number(match[4]),
  };
}

async function captureErrorScreen(name: string) {
  await mkdir(artifactDir, { recursive: true });
  for (const theme of ["light", "dark"]) {
    await browser.execute((value) => {
      const actions = (window as Window & { __testActions?: { setTheme(value: string): void } })
        .__testActions;
      if (!actions) throw new Error("Missing theme test actions");
      actions.setTheme(value);
    }, theme);
    for (const width of [1440, 900]) {
      await browser.electron.execute((electron, size) => {
        electron.BrowserWindow.getAllWindows()
          .find((window) => !window.isDestroyed())
          ?.setSize(size, 900);
      }, width);
      await browser.executeAsync((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
      await browser.saveScreenshot(join(artifactDir, `${name}-${theme}-${width}.png`));
    }
  }
}

// wdio uses native ESM to load spec. CJS's ssh2 does not have a named export and can only use the default export.
const { Server: SSHServer } = ssh2;

// RDUX-11-09: Linux x64, uninstalled environment detection output; after correcting the password, the connection stops at installation confirmation, proving that the authentication has been passed.
const NOT_INSTALLED_PROBE_OUTPUT =
  "__PIXCODE_PROBE_PLATFORM__\nLinux\n__PIXCODE_PROBE_ARCH__\nx86_64\n" +
  "__PIXCODE_PROBE_ROOT__\n/home/dev/.pixcode/server\n__PIXCODE_PROBE_KERNEL__\nLinux\n" +
  "__PIXCODE_PROBE_LIBC__\nglibc 2.35\n__PIXCODE_PROBE_INSTALLED__\n0\n" +
  "__PIXCODE_PROBE_VERSION__\n\n__PIXCODE_PROBE_STATUS__\n\n__PIXCODE_PROBE_END__\n";

/**
 * A simulated server that can ask for `Password:` up to 3 times in the same keyboard-interactive exchange.
 * OpenSSH + Linux-PAM's pam_get_authtok will reuse cached passwords and cannot create such a host, so it is started within the test process.
 */
async function startRepeatedPasswordPromptServer(password: string) {
  const { privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
    publicKeyEncoding: { type: "pkcs1", format: "pem" },
  });
  const clients = new Set<{ end(): void }>();
  const server = new SSHServer({ hostKeys: [privateKey] }, (client) => {
    clients.add(client);
    client.on("close", () => clients.delete(client));
    client.on("error", () => undefined);
    client.on("authentication", (ctx) => {
      if (ctx.method !== "keyboard-interactive") {
        ctx.reject(["keyboard-interactive"]);
        return;
      }
      let round = 0;
      const ask = () =>
        ctx.prompt([{ prompt: "Password: ", echo: false }], (answers) => {
          if (answers[0] === password) ctx.accept();
          else if (++round < 3) ask();
          else ctx.reject();
        });
      ask();
    });
    client.on("session", (acceptSession) => {
      acceptSession().on("exec", (acceptExec) => {
        const stream = acceptExec();
        stream.write(NOT_INSTALLED_PROBE_OUTPUT);
        stream.exit(0);
        stream.end();
      });
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return {
    port: (server.address() as AddressInfo).port,
    // The application will still maintain the SSH connection when the installation is confirmed; server.close will wait for all connections to end and then actively disconnect them.
    close: () =>
      new Promise<void>((done) => {
        server.close(() => done());
        for (const client of clients) client.end();
      }),
  };
}

async function confirmInstallInDialog(caseLabel: string) {
  await browser.waitUntil(
    () =>
      browser.execute(() => {
        const button = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-testid="ssh-dialog"] button'),
        ).find(
          (item) =>
            !item.disabled && /^(安装并继续|Install and continue)$/u.test(item.innerText.trim()),
        );
        button?.click();
        return Boolean(button);
      }),
    {
      timeout: 60_000,
      interval: 500,
      timeoutMsg: `${caseLabel}: installation confirmation did not appear`,
    },
  );
}

async function closeSSHDialog() {
  await browser.keys("Escape");
  await $('[data-testid="ssh-dialog"]').waitForExist({ reverse: true, timeout: 15_000 });
}

describe(`${MARKER}: connection errors for unsupported targets`, () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("RDUX-11-05/07/08/10 Reasons for failure of second-step verification, Windows native shell, garbled characters, and unsupported architecture", async function () {
    this.timeout(15 * 60_000);
    await prepareSSHConnectionPage(MARKER);
    await prepareV4ConversationE2E({ skipProvider: true });

    for (const item of CASES) {
      const target = readTarget(item);
      await openRemoteConnectionSelection();
      await $('[data-testid="remote-kind-ssh"]').click();
      await fillSSHPasswordSettings(target);
      await clickLastEnabledSSHDialogButton(MARKER);
      if (item.confirmInstall) await confirmInstallInDialog(`${MARKER} ${item.id}`);

      const errorText = await waitForSSHError(`${MARKER} ${item.id}`);
      expect(errorText).toContain(item.title);
      expect(errorText).toContain(item.reason);
      for (const text of item.forbidden) expect(errorText).not.toContain(text);
      if (item.details) {
        const details = await browser.execute(
          () => document.querySelector('[data-testid="ssh-error"] details pre')?.textContent ?? "",
        );
        expect(details).toContain(item.details);
      }
      const panel = await browser.execute(() => {
        const dialog = document.querySelector('[data-testid="ssh-dialog"]');
        return {
          // Two-step verification cannot guide users to re-enter their passwords; the other two categories cannot fall into credential supplementary interactions.
          passwordInError: Boolean(
            document.querySelector('[data-testid="ssh-error"] input[type="password"]'),
          ),
          installConfirmation: Array.from(dialog?.querySelectorAll("button") ?? []).some((button) =>
            /安装并继续|Install and continue/u.test(button.textContent ?? ""),
          ),
        };
      });
      expect(panel).toEqual({ passwordInError: false, installConfirmation: false });
      await captureErrorScreen(item.id);
      await closeSSHDialog();
    }
  });

  it("RDUX-11-09 The host that repeatedly asks for Password can still fill in the password on the spot after entering the wrong password.", async function () {
    this.timeout(5 * 60_000);
    const correctPassword = "e2e-correct-password";
    const server = await startRepeatedPasswordPromptServer(correctPassword);
    try {
      await openRemoteConnectionSelection();
      await $('[data-testid="remote-kind-ssh"]').click();
      await fillSSHPasswordSettings({
        username: "dev",
        password: "e2e-wrong-password",
        host: "127.0.0.1",
        port: server.port,
      });
      await clickLastEnabledSSHDialogButton(MARKER);

      // Bug scenario: The server asks for Password three times in the same round. The old logic determines "requires additional verification" based on the number of rounds and does not provide a password box.
      const errorText = await waitForSSHError(`${MARKER} RDUX-11-09`);
      expect(errorText).toContain("SSH 认证失败");
      expect(errorText).not.toContain("服务器要求额外验证");
      const inlineCredentials = await browser.execute(() =>
        Boolean(
          document.querySelector('[data-testid="ssh-error"] input[type="password"]')?.closest("li"),
        ),
      );
      expect(inlineCredentials).toBe(true);
      await captureErrorScreen("RDUX-11-09");

      await setInputValueByTestIdDom(TID_SSH_PASSWORD_INPUT, correctPassword);
      await clickLastEnabledSSHDialogButton(MARKER);
      await browser.waitUntil(
        async () =>
          await browser.execute(() =>
            Array.from(
              document.querySelector('[data-testid="ssh-dialog"]')?.querySelectorAll("button") ??
                [],
            ).some((button) => /安装并继续|Install and continue/u.test(button.textContent ?? "")),
          ),
        {
          timeout: 60_000,
          interval: 500,
          timeoutMsg: `${MARKER} RDUX-11-09: Did not enter installation confirmation after correcting the password`,
        },
      );
      await closeSSHDialog();
    } finally {
      await server.close();
    }
  });
});
