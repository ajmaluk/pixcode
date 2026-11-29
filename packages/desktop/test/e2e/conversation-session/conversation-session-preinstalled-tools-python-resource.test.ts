import { execFile } from "node:child_process";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { prepareV4ConversationE2E } from "#e2e/helpers/v4-conversation";
import { resolveE2EStorageRoot } from "#e2e/helpers/e2e-runtime-paths";
import { setPluginPresentation } from "#e2e/helpers/plugin-management-lifecycle";

const exec = promisify(execFile);

describe("Python real pre-installed resources (to be reviewed)", () => {
  it("PY-08: Delete the confirmation description additional area and delete it with the version", async function () {
    this.timeout(240000);
    await prepareV4ConversationE2E();
    await $('[data-testid="workspace-help-menu-trigger"]').click();
    await $('[data-testid="workspace-help-menu-preinstalled-tools"]').click();
    await $('[data-testid="preinstalled-tools-dialog"]').waitForDisplayed();
    const card = $('[data-testid="preinstalled-tools-card"][data-tool-id="python"]');
    await card.waitForDisplayed();
    await fetch(`${process.env.PIXCODE_E2E_PREINSTALL_FIXTURE_URL}/release`);
    await browser.waitUntil(
      async () =>
        (await card.$('[data-testid="preinstalled-tools-status"]').getAttribute("data-status")) ===
        "ready",
      { timeout: 180000 },
    );
    const roots = join(resolveE2EStorageRoot(), "preinstalled-tools");
    const release = join(roots, (await readdir(roots))[0]!);
    const record = JSON.parse(
      await readFile(join(release, "tools/python/installation.json"), "utf8"),
    );
    const result = await exec(
      join(release, "bin/pixcode-python"),
      ["-c", "import sys; print(sys.prefix)"],
      { timeout: 30000 },
    );
    expect(result.stdout.trim()).toBe(join(record.installationDir, "overlay"));
    const additionalPackage = join(
      record.installationDir,
      "overlay/lib/python3.12/site-packages/pixcode_delete_probe",
    );
    await mkdir(additionalPackage, { recursive: true });
    await writeFile(join(additionalPackage, "__init__.py"), "VALUE = 'delete-probe'\n");
    const imported = await exec(
      join(release, "bin/pixcode-python"),
      ["-c", "import pixcode_delete_probe; print(pixcode_delete_probe.VALUE)"],
      { timeout: 30000 },
    );
    expect(imported.stdout.trim()).toBe("delete-probe");
    for (const locale of ["zh-CN", "en-US"] as const) {
      for (const theme of ["pixcode-dark", "pixcode-light"] as const) {
        await setPluginPresentation({ locale, theme, width: 760, height: 640 });
        await card.$('[data-testid="preinstalled-tools-delete"]').click();
        const confirmation = $('[data-testid="preinstalled-tools-delete-confirm"]');
        await confirmation.waitForDisplayed();
        // The Chinese branch below matches the zh-CN locale resource.
        expect(await confirmation.getText()).toContain(
          locale === "zh-CN"
            ? "Agent 额外安装的 Python 包也会删除。"
            : "Python packages added by the Agent will also be deleted.",
        );
        await browser.saveScreenshot(
          `${process.env.PIXCODE_E2E_ARTIFACT_DIR}/python-delete-${locale}-${theme}.png`,
        );
        await $('[data-testid="preinstalled-tools-delete-confirm-cancel"]').click();
      }
    }
    await card.$('[data-testid="preinstalled-tools-delete"]').click();
    await $('[data-testid="preinstalled-tools-delete-confirm-accept"]').click();
    await browser.waitUntil(
      async () =>
        (await card.$('[data-testid="preinstalled-tools-status"]').getAttribute("data-status")) ===
        "not-installed",
      { timeout: 30000 },
    );
    // The owner first deletes the record and publishes it as uninstalled, and then recycles the large directory; only when the control is restored and available does it mean that the deletion command has been received.
    await card.$('[data-testid="preinstalled-tools-download"]').waitForEnabled({ timeout: 30000 });
    await expect(stat(additionalPackage)).rejects.toHaveProperty("code", "ENOENT");
    await expect(stat(record.installationDir)).rejects.toHaveProperty("code", "ENOENT");
    await expect(stat(join(release, "bin/pixcode-python"))).rejects.toHaveProperty(
      "code",
      "ENOENT",
    );
  });
});
