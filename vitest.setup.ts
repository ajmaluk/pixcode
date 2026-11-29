import { afterEach, vi } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";

process.env.GIT_CONFIG_COUNT = "2";

// Bugfix: Git Bash prepends /usr/bin (GNU tar 1.35) to PATH, so a child process spawning "tar"
// resolves GNU tar, which treats `C:` in archive arguments as a remote host ("Cannot connect to C").
// That made pixcode-server-cli packaging/release and native-search archive tests fail wholesale on
// Windows dev machines. A real Windows user has System32 first on PATH and the product has always
// used bsdtar, so the same order is restored here.
if (process.platform === "win32") {
  const system32 = join(process.env.SystemRoot ?? "C:\\Windows", "System32");
  if (existsSync(join(system32, "tar.exe"))) {
    const entries = (process.env.PATH ?? "").split(";");
    const rest = entries.filter((entry) => entry.toLowerCase() !== system32.toLowerCase());
    process.env.PATH = [system32, ...rest].join(";");
  }
}
process.env.GIT_CONFIG_KEY_0 = "core.autocrlf";
process.env.GIT_CONFIG_VALUE_0 = "false";
process.env.GIT_CONFIG_KEY_1 = "core.eol";
process.env.GIT_CONFIG_VALUE_1 = "lf";
process.env.PIXCODE_TEST_RELEASE_TARGET = process.env.PIXCODE_TEST_RELEASE_TARGET ?? "darwin";
process.env.PIXCODE_TEST_RELEASE_ARCH = process.env.PIXCODE_TEST_RELEASE_ARCH ?? "aarch64";
process.env.PIXCODE_TEST_CLIENT_CONFIG_PLATFORM =
  process.env.PIXCODE_TEST_CLIENT_CONFIG_PLATFORM ?? "darwin-aarch64";
// Bugfix: the desktop app injects a custom dataBaseDir into host/git subprocesses through an env var.
// Many services-layer unit tests isolate temporary directories only by overriding HOME; keeping that
// variable makes path resolution keep hitting the real dataBaseDir, so cases that pass in a local
// terminal write into the same directory when an in-app git push triggers pre-push. The variable is
// cleared at the test entry point so unit tests are controlled only by their own HOME / setDataBaseDir.
delete process.env.PIXCODE_DATA_BASE_DIR;

afterEach(() => {
  delete process.env.PIXCODE_DATA_BASE_DIR;
});

vi.mock("node:os", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:os")>();

  return {
    ...actual,
    homedir: () => {
      const envHome = process.env.HOME?.trim() || process.env.USERPROFILE?.trim();
      return envHome && envHome.length > 0 ? envHome : actual.homedir();
    },
  };
});
