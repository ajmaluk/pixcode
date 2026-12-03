import {
  createServerHostServices,
  createTopicResourcePeers,
  getAppConfigDir,
} from "@pixcode/services/node";
import {
  materializeBundledPixCodeBuiltinProviderConfig,
  readBundledPixCodeBuiltinProviderConfig,
} from "./bundledPixCodeBuiltinProviderConfig.js";
import {
  DEFAULT_HTTP_SERVER_HOST,
  createHttpServer,
  parseOwnerList,
  resolveHttpServerId,
} from "./http.js";

async function main(): Promise<void> {
  const pixcodeBuiltinProviderConfigFilePath = await materializeBundledPixCodeBuiltinProviderConfig(
    {
      environmentConfigRoot: getAppConfigDir(),
      content: readBundledPixCodeBuiltinProviderConfig(),
    },
  );
  const port = Number(process.env["PORT"]) || 3030;
  // Loopback is the default; Node otherwise listens on every interface when hostname is omitted.
  const host =
    process.env["PIXCODE_SERVER_HOST"]?.trim() ||
    process.env["HOST"]?.trim() ||
    DEFAULT_HTTP_SERVER_HOST;
  const staticRoot = process.env["PIXCODE_WEB_STATIC_ROOT"]?.trim() || undefined;
  const authToken = process.env["PIXCODE_SERVER_AUTH_TOKEN"]?.trim() || undefined;
  // PixCode account: Supabase project URL; when present, accept access tokens from that project.
  const supabaseUrl =
    process.env["PIXCODE_SUPABASE_URL"]?.trim() || process.env["SUPABASE_URL"]?.trim() || undefined;
  // Supabase JWT verification only authenticates a project user. The owner allowlist decides
  // whether that user may control this server's agent, terminal, and file surface.
  const allowedSubjects = parseOwnerList(process.env["PIXCODE_SERVER_OWNER_SUBJECTS"]);
  const allowedEmails = parseOwnerList(process.env["PIXCODE_SERVER_OWNER_EMAILS"]);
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
    host,
    ...(staticRoot ? { staticRoot, spaFallback: true } : {}),
    ...(authToken ? { authToken, authRequired: true } : {}),
    ...(supabaseUrl
      ? {
          supabaseAuth: {
            supabaseUrl,
            ...(allowedSubjects.length > 0 ? { allowedSubjects } : {}),
            ...(allowedEmails.length > 0 ? { allowedEmails } : {}),
          },
          authRequired: true,
        }
      : {}),
  });
}

void main().catch((error: unknown) => {
  console.error("[pixcode-server:http] startup failed", error);
  process.exitCode = 1;
});
