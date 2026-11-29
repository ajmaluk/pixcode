/**
 * MCP User Directory Module - OpenCode Format Conversion
 */

import type { McpServerConfig } from "@pixcode/shared";
import type { OpenCodeMcpServerConfig } from "./types.js";

/**
 * Convert OpenCode configuration format to standard McpServerConfig
 * OpenCode format: { type: "local", command: ["npx", "-y", "server"], env: {...} }
 * Standard format: { command: "npx", args: ["-y", "server"], env: {...} }
 */
export function convertOpenCodeToStandard(config: OpenCodeMcpServerConfig): McpServerConfig {
  const result: McpServerConfig = {};

  if (config.type === "local" && config.command && config.command.length > 0) {
    // The first element of the command array is the command itself
    result.command = config.command[0];
    // The remaining elements are parameters
    if (config.command.length > 1) {
      result.args = config.command.slice(1);
    }
  } else if (config.type === "remote" && config.url) {
    result.type = "http";
    result.url = config.url;
  }

  if (config.env) {
    result.env = config.env;
  }
  if (config.headers) {
    result.headers = config.headers;
  }

  return result;
}

/**
 * Convert standard McpServerConfig to OpenCode configuration format
 */
export function convertStandardToOpenCode(config: McpServerConfig): OpenCodeMcpServerConfig {
  const result: OpenCodeMcpServerConfig = {
    type: config.url ? "remote" : "local",
  };

  if (result.type === "local") {
    // Combine command and args into an array
    const commandParts: string[] = [];
    if (config.command) {
      commandParts.push(config.command);
    }
    if (config.args && config.args.length > 0) {
      commandParts.push(...config.args);
    }
    if (commandParts.length > 0) {
      result.command = commandParts;
    }
  } else {
    if (config.url) {
      result.url = config.url;
    }
  }

  if (config.env) {
    result.env = config.env;
  }
  if (config.headers) {
    result.headers = config.headers;
  }

  return result;
}

/**
 * Check if the configuration is in OpenCode format
 */
export function isOpenCodeFormat(config: McpServerConfig): boolean {
  return "type" in config || Array.isArray((config as unknown as OpenCodeMcpServerConfig).command);
}
