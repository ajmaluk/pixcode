import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  SHARED_PIXCODE_CREDENTIAL_KEYS,
  createSharedPixCodeCredentialStore,
} from "@pixcode/adapters/auth";
import { hasConfiguredStandaloneCodingPlan, logoutPixCodeCli } from "../src/auth-login.js";

const TEST_ENV = {
  PIXCODE_CREDENTIAL_SECRET: "bootstrap-test-secret",
  PIXCODE_BUILTIN_PROVIDER_CONFIG_FILE: fileURLToPath(
    new URL("../../../../../config/provider/pixcode-builtin.json", import.meta.url),
  ),
};

describe("PixCode CLI auth", () => {
  it("It will not falsely report that the Coding Plan has been configured without any Standalone account credentials.", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-no-login-"));
    const credentialStore = createSharedPixCodeCredentialStore({
      baseDir: dir,
      env: TEST_ENV,
    });
    try {
      await expect(
        hasConfiguredStandaloneCodingPlan({ credentialStore, env: TEST_ENV }),
      ).resolves.toBe(false);
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("logout clears shared PixCode login credentials", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-logout-"));
    const filePath = join(dir, "credentials.json");
    const credentialStore = createSharedPixCodeCredentialStore({ filePath, env: TEST_ENV });
    try {
      await credentialStore.updateMany({
        [SHARED_PIXCODE_CREDENTIAL_KEYS.activeProvider]: "supabase",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseAccessToken]: "e2e-access-token",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseRefreshToken]: "e2e-refresh-token",
        [SHARED_PIXCODE_CREDENTIAL_KEYS.supabaseUserInfo]: JSON.stringify({
          id: "e2e-user",
          username: "Fixture User",
        }),
        [SHARED_PIXCODE_CREDENTIAL_KEYS.pixcodeJwtToken]: "e2e-jwt-token",
      });

      await expect(logoutPixCodeCli({ credentialStore })).resolves.toEqual({
        credentialsPath: filePath,
      });

      const remaining = await credentialStore.loadMany(
        Object.values(SHARED_PIXCODE_CREDENTIAL_KEYS),
      );
      for (const value of Object.values(remaining)) {
        expect(value).toBeNull();
      }
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it("logout can still succeed when there is no login state", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pixcode-logout-empty-"));
    const credentialStore = createSharedPixCodeCredentialStore({
      baseDir: dir,
      env: TEST_ENV,
    });
    try {
      await expect(logoutPixCodeCli({ credentialStore })).resolves.toEqual({
        credentialsPath: credentialStore.filePath,
      });
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });
});
