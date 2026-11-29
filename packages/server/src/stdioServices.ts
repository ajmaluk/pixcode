import {
  createLocalServices,
  getCredentialsFilePath,
  type PixCodeAgentCommandResolver,
} from "@pixcode/services/node";
import { createServerCredentialCipher } from "@pixcode/shared/credential-security";
import type { IChannel } from "@pixcode/rpc";
import {
  parseServiceAuthorityMode,
  PIXCODE_REMOTE_HTTP_PROXY_ENV_KEY,
  PIXCODE_REMOTE_NO_PROXY_ENV_KEY,
  PIXCODE_REMOTE_RUNTIME_NETWORK_AUTHORITY_ENV_KEY,
} from "@pixcode/shared";

export interface CreateStdioServicesOptions {
  topicResourceRelayChannel?: () => IChannel;
  env?: Record<string, string | undefined>;
  pixcodeBuiltinProviderConfigFilePath: string;
  pixcodeAgentCommandResolver?: PixCodeAgentCommandResolver;
}

export interface RemoteAgentNetworkOptions {
  httpProxy?: string;
  noProxy?: string;
}

export function resolveRemoteAgentNetworkFromEnv(
  env: Record<string, string | undefined>,
): RemoteAgentNetworkOptions | undefined {
  if (env[PIXCODE_REMOTE_RUNTIME_NETWORK_AUTHORITY_ENV_KEY]?.trim() !== "1") {
    return undefined;
  }
  return {
    httpProxy: env[PIXCODE_REMOTE_HTTP_PROXY_ENV_KEY]?.trim() || undefined,
    noProxy: env[PIXCODE_REMOTE_NO_PROXY_ENV_KEY]?.trim() || undefined,
  };
}

export async function createStdioServices(options: CreateStdioServicesOptions) {
  const env = options.env ?? process.env;
  const authorityModeParseResult = parseServiceAuthorityMode(env);
  const remoteAgentNetwork = resolveRemoteAgentNetworkFromEnv(env);
  // The legacy stdio entry must also validate storage before publishing ready rather than failing mid-sync.
  // cipher and the credential service inside createLocalServices share the same path resolution entry point.
  const credentialCipherProvider = await createServerCredentialCipher({
    filePath: getCredentialsFilePath(),
    env,
  });
  // Remote Desktop presentation capabilities must flow into the Services derivation chain from the authority mode received at the stdio entry.
  // Test-injected resolver is only used to observe the final command before spawn and does not change the production default resolver.
  const services = createLocalServices({
    credentialCipherProvider,
    pixcodeBuiltinProviderConfigFilePath: options.pixcodeBuiltinProviderConfigFilePath,
    topicResourceRelayChannel: options.topicResourceRelayChannel,
    serviceAuthorityMode: authorityModeParseResult.mode,
    pixcodeAgentCommandResolver: options.pixcodeAgentCommandResolver,
    remoteAgentNetwork,
  });

  return {
    authorityModeParseResult,
    services,
  };
}
