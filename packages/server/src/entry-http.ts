import {
  createServerHostServices,
  createTopicResourcePeers,
  getAppConfigDir,
} from "@pixcode/services/node";
import {
  materializeBundledPixCodeBuiltinProviderConfig,
  readBundledPixCodeBuiltinProviderConfig,
} from "./bundledPixCodeBuiltinProviderConfig.js";
import { createHttpServer, resolveHttpServerId } from "./http.js";

async function main(): Promise<void> {
  const pixcodeBuiltinProviderConfigFilePath = await materializeBundledPixCodeBuiltinProviderConfig(
    {
      environmentConfigRoot: getAppConfigDir(),
      content: readBundledPixCodeBuiltinProviderConfig(),
    },
  );
  const port = Number(process.env["PORT"]) || 3030;
  const host =
    process.env["PIXCODE_SERVER_HOST"]?.trim() || process.env["HOST"]?.trim() || undefined;
  const staticRoot = process.env["PIXCODE_WEB_STATIC_ROOT"]?.trim() || undefined;
  const authToken = process.env["PIXCODE_SERVER_AUTH_TOKEN"]?.trim() || undefined;
  // PixCode account: Supabase project URL; when present, accept access tokens from that project.
  const supabaseUrl =
    process.env["PIXCODE_SUPABASE_URL"]?.trim() || process.env["SUPABASE_URL"]?.trim() || undefined;
  const topicResourcePeers = createTopicResourcePeers();
  const serverId = resolveHttpServerId();
  const { services, workspaceIdentityMapper, migrationFailedPathCount } =
    await createServerHostServices({
      topicResourceRelayChannel: (request) => topicResourcePeers.getChannel(request),
      sourceServerId: serverId,
      pixcodeBuiltinProviderConfigFilePath,
      providerProvisioningTargetEnabled: Boolean(authToken) || Boolean(supabaseUrl),
    });

  createHttpServer(services, port, {
    serverId,
    workspaceIdentityMapper,
    migrationFailedPathCount,
    virtualProjects: true,
    topicResourcePeers,
    ...(host ? { host } : {}),
    ...(staticRoot ? { staticRoot, spaFallback: true } : {}),
    ...(authToken ? { authToken, authRequired: true } : {}),
    ...(supabaseUrl ? { supabaseAuth: { supabaseUrl }, authRequired: true } : {}),
  });
}

void main().catch((error: unknown) => {
  console.error("[pixcode-server:http] startup failed", error);
  process.exitCode = 1;
});
