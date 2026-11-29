import { expect, it } from "vitest";
import { runConfirmedProcess } from "#e2e/helpers/confirmed-process";

it("Read two real prompts and confirm them separately; the prompts can span stdout chunks and do not use fixed waits.", async () => {
  const code = `
    process.stdout.write("First confirmation: ");
    process.stdin.once("data", (first) => {
      if (String(first) !== "DELETE\\n") process.exit(11);
      process.stdout.write("Second ");
      setImmediate(() => process.stdout.write("confirmation: "));
      process.stdin.once("data", (second) => {
        if (String(second) !== "DELETE\\n") process.exit(12);
        process.stdout.write('{"uninstalled":true}');
        process.stdin.pause();
      });
    });
  `;
  const result = await runConfirmedProcess(process.execPath, ["-e", code], {
    prompts: ["First confirmation: ", "Second confirmation: "],
    answer: "DELETE",
    timeoutMs: 5000,
  });
  expect(result.stdout).toContain('"uninstalled":true');
});

it("The process exits without completing all confirmations and cannot report successful uninstallation.", async () => {
  await expect(
    runConfirmedProcess(process.execPath, ["-e", 'process.stdout.write("early exit")'], {
      prompts: ["Confirm"],
      answer: "DELETE",
      timeoutMs: 5000,
    }),
  ).rejects.toThrow("confirmed 0/1");
});
