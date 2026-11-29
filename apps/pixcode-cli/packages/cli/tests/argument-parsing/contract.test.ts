import assert from "node:assert/strict";
import { test } from "node:test";
import {
  extractDisallowedToolsArgs,
  isProtocolServerInvocation,
  parseGlobalArgs,
} from "../../src/arguments.js";
import type { CliArgumentsContract } from "../../src/argument-parsing/contract.js";

const contract: CliArgumentsContract = {
  extractDisallowedToolsArgs,
  isProtocolServerInvocation,
  parseGlobalArgs,
};

test("Tool disabling rules and ToolSearch mode can be parsed at the same time without modifying the original parameters.", () => {
  const argv = [
    "--disallowedTools",
    "web_search,Bash(git status)",
    "--toolsearch-mode",
    "local",
    "--prompt",
    "hello",
  ];
  const original = [...argv];
  const extracted = contract.extractDisallowedToolsArgs(argv);
  assert.deepEqual(extracted.toolDisallowlist, ["WebSearch", "Bash(git status)"]);
  assert.equal(contract.parseGlobalArgs(extracted.args).values["toolsearch-mode"], "local");
  assert.equal(contract.parseGlobalArgs(extracted.args).values.prompt, "hello");
  assert.deepEqual(argv, original);
});

test("Global parameters must be strictly verified and disabling rules cannot be missing.", () => {
  assert.throws(() => contract.parseGlobalArgs(["--unknown-argument"]));
  assert.throws(() => contract.extractDisallowedToolsArgs(["--disallowedTools"]));
});

test("Protocol entry identification remains separate from ordinary prompt calls", () => {
  assert.equal(contract.isProtocolServerInvocation(["app-server"]), true);
  assert.equal(contract.isProtocolServerInvocation(["agent-server"]), true);
  assert.equal(contract.isProtocolServerInvocation(["--prompt", "app-server"]), false);
});
