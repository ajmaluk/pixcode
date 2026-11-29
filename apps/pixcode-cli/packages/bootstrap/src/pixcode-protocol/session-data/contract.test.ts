import { describe, expect, it } from "vitest";
import { cliSessionDataModule } from "./module.js";

// The behavioral tests on the execution side are in packages/bootstrap/tests/session-data.test.ts (release order, retention during operation, failure to leave a line, idempotent, etc.).
describe("cli-session-data contract", () => {
  it("declares its module manifest", () => {
    expect(cliSessionDataModule.id).toBe("cli-session-data");
  });
});
