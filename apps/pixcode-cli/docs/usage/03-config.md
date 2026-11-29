# 03 · Configuration

## Two types of configuration files

The current source code manages model configuration and run configuration separately:

```text
Personal provider, model selection → ~/.pixcode/v2/provider_config.json
Run, permission, MCP, Hook, plug-in → ~/.pixcode/cli/config.json
Project run settings → <project>/pixcode.json, <project>/.pixcode/config.json
Account login credentials → Credential storage, not exposed as ordinary model configuration
```

`PIXCODE_DATA_BASE_DIR` changes the data base directory such as provider/credentials. Personal model files can be specified explicitly with `PIXCODE_PERSONAL_PROVIDER_CONFIG_FILE`. The paths and compatibility entries of different builds may be different, so check the behavior of this CLI first.

The running configuration is generally superimposed according to the built-in default, user, project, environment variables and entry parameters. User configuration of the MCP server with the same name has higher priority; the project Hook must also be trusted through a separate workspace. You cannot generalize all fields with a "write later overwrites first" rule.

## Personal model configuration example

Below are the current file formats. It is used to customize OpenAI Chat Completions compatible services, the address, model name and Key must be replaced. The spelling of `api.baseUrl` is different from the old form of `options.baseURL`.

```json
{
  "schemaVersion": 1,
  "config": {
    "providerConfigRules": {
      "providerRules": [
        {
          "providerId": "example",
          "providerName": "Example API",
          "config": {
            "group": "standard-personal",
            "access": { "type": "api-key", "apiKey": "REPLACE_WITH_API_KEY" },
            "api": {
              "type": "openai-chat-completions",
              "baseUrl": "https://api.example.com/v1"
            },
            "personalModelIds": ["example-model"]
          }
        }
      ]
    },
    "modelConfigRules": {
      "providerModelRules": [],
      "manualProviderModelRules": []
    },
    "defaultModelSelection": {
      "providerId": "example",
      "modelId": "example-model"
    }
  }
}
```

Supported API types are `openai-chat-completions`, `openai-responses`, `anthropic-messages`. The service must support the selected protocol and the tool calls required by the task. Model capabilities, inference options, and output limits are also governed by model rules; don't just change a model name and assume all options are compatible.

Custom API Keys can be written to temporary configuration by the launcher from a controlled credential source. This file contains a clear text Key, and file permissions should be restricted. It should not be submitted to Git, and should not be included in the evaluation results archive. Configuration reading does not promise to do `${ENV}` substitutions on `apiKey` strings.

`providerModelRules` is used for model rule coverage; `manualProviderModelRules` is used for complete manual model definition. The same provider/model cannot appear in both at the same time. For the exact schema, see [provider file codec](../../../../packages/provider-node/src/provider-config-file-codec.ts) and [Model Rules](../../../../packages/provider/src/config/rule-data-schema.ts). The `options` selected by the default model can save options supported by the model, and reasoning gears that are not supported by the model cannot be filled in.

## Migrate from old configuration

Old builds use `model` and `provider` from `~/.pixcode/cli/config.json`. The current standalone CLI attempts to import the old user configuration in one go when the person model file does not exist; it does not re-overwrite the person file on every launch.

```text
Personal model file does not exist → try to import old user configuration → save personal configuration
Personal model file already exists → Read personal configuration → Subsequently modify personal configuration
```

Therefore, continuing to change `model`/`provider` in the old file after migration cannot be used as a reliable switching method. Project-level old providers and old `PIXCODE_MODEL`/`PIXCODE_API_KEY` environment variables cannot be used as universal override entries in the new format. `PIXCODE_BASE_URL` is also related to the product service endpoint in the current code, and the model API address cannot be filled in instead of `api.baseUrl`.

Old model configurations may contain fields that cannot be migrated; when errors are found, keep the original files and check the diagnosis. Do not delete personal configurations to force import repeatedly.

## Run configuration example

```json
{
  "features": { "mcp": false, "subagent": false, "memory": false, "skill": false },
  "memory": { "use": false },
  "plugins": { "enabled": false },
  "skills": { "enabled": false },
  "hooks": { "enabled": false },
  "ui": { "locale": "zh-CN" },
  "modelStream": { "idleTimeoutMs": 600000 }
}
```

This is an evaluation configuration to reduce extension interference and is not a general feature default. Tasks that require an MCP, skill, or plug-in should be explicitly enabled and configured. JSON does not support comments. Incorrect fields may cause the entire configuration to be invalid or part of the configuration to be skipped. "The process started successfully" cannot be used as proof that the configuration is valid.

## Environment variables and network

Commonly used runtime variables include `PIXCODE_STORAGE_DIR`, `PIXCODE_SESSION_DB_PATH`, `PIXCODE_LOG_DIR`, `PIXCODE_LOG_CONSOLE=1`, `PIXCODE_HTTP_PROXY`, `PIXCODE_NO_PROXY`, `PIXCODE_AGENT_CA_CERT` and `PIXCODE_MAX_TOOL_CONCURRENCY`. `PIXCODE_LOG_LEVEL` is not a supported log level setting.

The CLI will look up `.env` from the effective working directory, and existing environment variables will not be overwritten. Don't leave accidental `.env`s behind in the evaluation workspace and its parent directory. Use `network.httpProxy` or `PIXCODE_HTTP_PROXY` to configure the CLI network; do not assume that all of the caller's standard proxy, certificate, or telemetry variables will enter the runtime unchanged.

Complete isolation needs to consider the user directory, data base directory, working directory and existing environment variables at the same time, see [Batch Task] (13-automation.md).
