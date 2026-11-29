import type {
  ConnectionProfile,
  RemoteAssetInstallMode,
  RemoteTarget,
  SourceServerManagementSnapshot,
} from "@pixcode/shared";
import { isValidWslUser, normalizeRemoteResourcePackageSelection } from "@pixcode/shared";
import type { SSHAuthMethod } from "@/hooks/useRemoteConnectionForm.js";
import type { RemoteWizardStep } from "@/RemoteConnectionWizardChrome.js";

type WizardIntlLike = {
  formatMessage: (descriptor: { id: string }, values?: Record<string, string>) => string;
};

export interface RemoteConnectionFormSnapshot {
  kind: RemoteTarget["kind"];
  host: string;
  port: string;
  username: string;
  sshAuthMethod: SSHAuthMethod;
  assetInstallMode?: RemoteAssetInstallMode;
  selectedSshConfigAlias?: string | null;
  password: string;
  privateKeyPath: string;
  privateKeyPassphrase: string;
  wslDistro: string;
  wslUser?: string;
  dockerContainer: string;
  manualDockerContainer?: string;
  serverUrl?: string;
  serverName?: string;
  serverToken?: string;
  serverWorkspacePath?: string;
}

export function getRemoteWizardStepCopy(
  intl: WizardIntlLike,
  step: RemoteWizardStep,
  kind: RemoteTarget["kind"],
  context?: {
    /** Line name (SSH alias / line displayName), the default fallback is user@host:port, which is spelled and passed in by the caller. */
    lineName?: string;
    /** Recognized device name, used for step 4 success subtitle and step 5 "Select directory on {device}". */
    deviceName?: string;
    connectionReady?: boolean;
    hasError?: boolean;
    updating?: boolean;
    cancelled?: boolean;
  },
) {
  switch (step) {
    case "device":
      return {
        title: intl.formatMessage({ id: "remote.deviceStepTitle" }),
        description: intl.formatMessage({ id: "remote.deviceStepDescription" }),
      };
    case "settings":
      // The form screen no longer displays instructions, and the header is changed to a real-time target preview (RDUX-27).
      return {
        title: intl.formatMessage({ id: "remote.settingsStepTitle" }),
        description: "",
      };
    case "connecting": {
      // Errors that need to be upgraded are retained for recovery after cancellation; during the update, the current operation is given priority to avoid using the old failure subtitle.
      const description = context?.cancelled
        ? intl.formatMessage({ id: "remote.connectionCancelled" })
        : context?.updating
          ? intl.formatMessage({ id: "remote.connectingSubtitleUpdating" })
          : context?.hasError
            ? intl.formatMessage({ id: "remote.connectingSubtitleFailed" })
            : context?.connectionReady
              ? intl.formatMessage(
                  { id: "remote.connectingSubtitleConnected" },
                  {
                    device:
                      context.deviceName ??
                      context.lineName ??
                      intl.formatMessage({ id: `remote.kind.${kind}` }),
                  },
                )
              : intl.formatMessage(
                  { id: "remote.connectingStepDescription" },
                  {
                    method: context?.lineName ?? intl.formatMessage({ id: `remote.kind.${kind}` }),
                  },
                );
      return {
        title: intl.formatMessage({ id: "remote.connectingStepTitle" }),
        description,
      };
    }
    case "directory":
      return {
        title: intl.formatMessage({ id: "remote.selectDirectoryTitle" }),
        description: intl.formatMessage(
          { id: "remote.selectDirectoryDescription" },
          {
            // The subtitle of the prototype is "Select a directory on dev as a workspace" - pass the device name instead of the connection method name.
            method:
              context?.deviceName ??
              context?.lineName ??
              intl.formatMessage({ id: `remote.kind.${kind}` }),
          },
        ),
      };
  }
}

export function findPreferredSourceConnectionProfile(
  snapshot: Pick<SourceServerManagementSnapshot, "servers" | "profiles">,
  sourceServerId: string,
): ConnectionProfile | undefined {
  const server = snapshot.servers.find((candidate) => candidate.sourceServerId === sourceServerId);
  if (!server) return undefined;

  const activeProfiles = snapshot.profiles.filter(
    (profile) => profile.sourceServerId === sourceServerId && profile.lifecycleState !== "retired",
  );
  return (
    activeProfiles.find((profile) => profile.profileId === server.preferredProfileId) ??
    activeProfiles[0]
  );
}

/** Fields with inline errors can be displayed in the form; the order is from top to bottom on the page. */
export type RemoteFormField =
  | "host"
  | "port"
  | "username"
  | "password"
  | "privateKey"
  | "docker"
  | "wslUser"
  | "serverUrl";

export interface RemoteFormFieldError {
  field: RemoteFormField;
  message: string;
}

function isInvalidPort(port: string): boolean {
  return Boolean(port) && (!/^\d+$/u.test(port) || Number(port) < 1 || Number(port) > 65535);
}

/**
 * The only rule source for form validation: return all field errors in page order.
 * Both the new wizard and the edit connection pop-up window use it to render inline errors, and buildRemoteTarget only takes the first one to prevent submission.
 */
export function collectRemoteFormFieldErrors(
  intl: WizardIntlLike,
  snapshot: RemoteConnectionFormSnapshot,
  options: {
    /** When editing a connection with a saved password, an empty password means the saved credentials will be inherited. */
    passwordOptional?: boolean;
  } = {},
): RemoteFormFieldError[] {
  const errors: RemoteFormFieldError[] = [];
  const add = (field: RemoteFormField, id: string) =>
    errors.push({ field, message: intl.formatMessage({ id }) });
  switch (snapshot.kind) {
    case "ssh":
      if (!snapshot.host.trim()) add("host", "ssh.validation.hostRequired");
      if (isInvalidPort(snapshot.port.trim())) add("port", "ssh.validation.port");
      if (!snapshot.username.trim()) add("username", "ssh.validation.usernameRequired");
      if (
        snapshot.sshAuthMethod === "password" &&
        !snapshot.password &&
        !options.passwordOptional
      ) {
        add("password", "ssh.validation.passwordRequired");
      }
      if (snapshot.sshAuthMethod === "privateKey" && !snapshot.privateKeyPath.trim()) {
        add("privateKey", "ssh.validation.privateKeyRequired");
      }
      break;
    case "docker":
      if (!(snapshot.manualDockerContainer?.trim() || snapshot.dockerContainer.trim())) {
        add("docker", "docker.validation.required");
      }
      break;
    case "wsl": {
      const wslUser = snapshot.wslUser?.trim();
      if (wslUser && !isValidWslUser(wslUser)) add("wslUser", "wsl.validation.invalidUser");
      break;
    }
    case "server": {
      const url = snapshot.serverUrl?.trim() ?? "";
      if (!url) {
        add("serverUrl", "server.validation.urlRequired");
      } else {
        try {
          new URL(url);
        } catch {
          add("serverUrl", "server.validation.invalidUrl");
        }
      }
      break;
    }
  }
  return errors;
}

/** The real-time target preview of the form header is isomorphic to the equal-width target of the connection page header; returns null when key fields are missing. */
export function formatRemoteDraftPreview(snapshot: RemoteConnectionFormSnapshot): string | null {
  switch (snapshot.kind) {
    case "ssh": {
      const host = snapshot.host.trim();
      if (!host) return null;
      return `${snapshot.username.trim() || "user"}@${host}:${snapshot.port.trim() || 22}`;
    }
    case "docker":
      return snapshot.manualDockerContainer?.trim() || snapshot.dockerContainer.trim() || null;
    case "wsl":
      return snapshot.wslDistro.trim() || null;
    case "server":
      return snapshot.serverUrl?.trim() || null;
  }
}

export function buildRemoteTarget(
  intl: WizardIntlLike,
  snapshot: RemoteConnectionFormSnapshot,
): { target?: RemoteTarget; errorMessage?: string } {
  const [firstError] = collectRemoteFormFieldErrors(intl, snapshot);
  if (firstError) return { errorMessage: firstError.message };
  switch (snapshot.kind) {
    case "ssh": {
      const sshConfigAlias = snapshot.selectedSshConfigAlias?.trim();
      // Bugfix: Verify and read the port after trimming. The original value was read here. When only filling in the blanks, the verification is allowed and Number(" ") gets 0.
      // The request was rejected by the main process schema. Construction and verification read the same trim value, and blanks are equivalent to not being filled in (default 22).
      const port = snapshot.port.trim();

      return {
        target: {
          kind: "ssh",
          host: snapshot.host.trim(),
          port: port ? Number(port) : undefined,
          username: snapshot.username.trim(),
          ...(sshConfigAlias ? { sshConfigAlias } : {}),
          assetInstallMode: snapshot.assetInstallMode,
          ...(snapshot.sshAuthMethod === "password" && snapshot.password
            ? { password: snapshot.password }
            : {}),
          ...(snapshot.sshAuthMethod === "privateKey" && snapshot.privateKeyPath
            ? { privateKeyPath: snapshot.privateKeyPath }
            : {}),
          ...(snapshot.sshAuthMethod === "privateKey" && snapshot.privateKeyPassphrase
            ? { privateKeyPassphrase: snapshot.privateKeyPassphrase }
            : {}),
        },
      };
    }
    case "docker": {
      // The Docker running list may be incomplete due to probe failures or refresh delays.
      // Manual input must be independent of the drop-down selection. Manual input will be used first when submitting, and empty values ​​will fall back to the drop-down selection.
      const dockerContainer =
        snapshot.manualDockerContainer?.trim() || snapshot.dockerContainer.trim();

      return {
        target: {
          kind: "docker",
          container: dockerContainer,
        },
      };
    }
    case "wsl": {
      const wslUser = snapshot.wslUser?.trim();
      return {
        target: {
          kind: "wsl",
          distro: snapshot.wslDistro || undefined,
          ...(wslUser ? { user: wslUser } : {}),
        },
      };
    }
    case "server": {
      const url = snapshot.serverUrl?.trim() ?? "";
      const name = snapshot.serverName?.trim();
      const token = snapshot.serverToken?.trim();
      const workspacePath = snapshot.serverWorkspacePath?.trim();

      return {
        target: {
          kind: "server",
          url,
          ...(name ? { name } : {}),
          ...(token ? { token } : {}),
          ...(workspacePath ? { workspacePath } : {}),
        },
      };
    }
  }
}

export function withDefaultRemoteResourcePackages(target: RemoteTarget): RemoteTarget {
  if (target.kind !== "ssh") {
    return target;
  }

  return {
    ...target,
    resourcePackages: {
      // The current branch only retains one PixCode Agent. If the SSH wizard allows users to manually select resource packages, it will produce meaningless forks.
      // The default active resource set is unified here, and the old selections passed in by historical reconnection will no longer affect the deployment scope.
      selectedPackageIds: normalizeRemoteResourcePackageSelection(),
    },
  };
}

/** Convert a saved line to a connection target without credentials, the credentials are still authoritatively resolved by the Host Directory. */
export function buildRemoteTargetFromProfile(
  profile: ConnectionProfile,
): Exclude<RemoteTarget, { kind: "server" }> {
  switch (profile.target.kind) {
    case "ssh":
      return {
        kind: "ssh",
        host: profile.target.host,
        ...(profile.target.port ? { port: profile.target.port } : {}),
        username: profile.target.username,
        ...(profile.target.sshConfigAlias ? { sshConfigAlias: profile.target.sshConfigAlias } : {}),
        ...(profile.target.privateKeyPath ? { privateKeyPath: profile.target.privateKeyPath } : {}),
        ...(profile.target.assetInstallMode
          ? { assetInstallMode: profile.target.assetInstallMode }
          : {}),
      };
    case "wsl":
      return {
        kind: "wsl",
        ...(profile.target.distro ? { distro: profile.target.distro } : {}),
        ...(profile.target.user ? { user: profile.target.user } : {}),
      };
    case "docker":
      return { kind: "docker", container: profile.target.container };
  }
}

export function profileMatchesRemoteTarget(
  profile: ConnectionProfile,
  target: Exclude<RemoteTarget, { kind: "server" }>,
): boolean {
  if (profile.target.kind !== target.kind) return false;
  switch (target.kind) {
    case "ssh":
      return (
        profile.target.kind === "ssh" &&
        profile.target.host === target.host &&
        (profile.target.port ?? 22) === (target.port ?? 22) &&
        profile.target.username === target.username &&
        (profile.target.sshConfigAlias?.trim() ?? "") === (target.sshConfigAlias?.trim() ?? "")
      );
    case "wsl":
      return (
        profile.target.kind === "wsl" &&
        (profile.target.distro?.trim() ?? "") === (target.distro?.trim() ?? "") &&
        (profile.target.user?.trim() ?? "") === (target.user?.trim() ?? "")
      );
    case "docker":
      return profile.target.kind === "docker" && profile.target.container === target.container;
  }
}

export function findSourceServerUpgradeProfileId(
  snapshot: SourceServerManagementSnapshot,
  target: Exclude<RemoteTarget, { kind: "server" }>,
  failedProfileId?: string,
  upgradeTarget: "controller" | "server" = "server",
): string | null {
  const requiredByProfileId = new Map(
    snapshot.states
      .filter(
        (state) =>
          state.state === "needs-upgrade" &&
          state.upgradeTarget === upgradeTarget &&
          state.updateAvailability === "required",
      )
      .map((state) => [state.profileId, state.updatedAt]),
  );
  return (
    snapshot.profiles
      .filter(
        (profile) =>
          (!failedProfileId || profile.profileId === failedProfileId) &&
          profile.lifecycleState !== "retired" &&
          requiredByProfileId.has(profile.profileId) &&
          profileMatchesRemoteTarget(profile, target),
      )
      .toSorted(
        (left, right) =>
          (requiredByProfileId.get(right.profileId) ?? 0) -
          (requiredByProfileId.get(left.profileId) ?? 0),
      )[0]?.profileId ?? null
  );
}

/** SSH target extracted from the text pasted in the host box; default fields are left to be filled in by the user. */
export interface SshPasteTarget {
  host: string;
  username?: string;
  port?: string;
}

function parsePort(value: string | undefined): string | undefined | null {
  if (value == null) return undefined;
  if (!/^\d+$/u.test(value)) return null;
  const port = Number(value);
  return port >= 1 && port <= 65535 ? String(port) : null;
}

function parseUserHostPort(value: string): SshPasteTarget | null {
  // Bugfix: Username used to allow ":" and "/", `ssh://user@host` would strip out the username `ssh://user`,
  // `user:password@host` will fill in the password into the username. These two categories are not within the recognition range. The user name excludes these two characters and then pastes it as it is.
  const match = /^(?:([^@\s:/]+)@)?(\[[^\]\s]+\]|[^:@\s[\]/]+)(?::([^:\s]+))?$/u.exec(value);
  if (!match) return null;
  const [, username, rawHost = "", rawPort] = match;
  const port = parsePort(rawPort);
  if (port === null) return null;
  const host = rawHost.startsWith("[") ? rawHost.slice(1, -1) : rawHost;
  return {
    host,
    ...(username ? { username } : {}),
    ...(port ? { port } : {}),
  };
}

/**
 * Only recognize `user@host`, `user@host:port`, `ssh [-p N] user@host [-p N]` (including `[IPv6]:port`).
 * Other content returns null and is left to the browser to be pasted as is by the caller; if the pure host name has no separable information, null is also returned.
 */
export function parseSshPasteTarget(text: string): SshPasteTarget | null {
  const trimmed = text.trim();
  const sshMatch = /^ssh\s+(.+)$/u.exec(trimmed);
  if (sshMatch) {
    const tokens = sshMatch[1]!.split(/\s+/u);
    let target: string | undefined;
    let portToken: string | undefined;
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index]!;
      if (token === "-p") {
        portToken = tokens[index + 1];
        if (portToken == null) return null;
        index += 1;
      } else if (token.startsWith("-") || target) {
        // Other ssh options may change target semantics (e.g. -i, -J), no guessing, paste as is.
        return null;
      } else {
        target = token;
      }
    }
    if (!target) return null;
    const parsed = parseUserHostPort(target);
    const port = parsePort(portToken);
    if (!parsed || port === null) return null;
    return port ? { ...parsed, port } : parsed;
  }
  const parsed = parseUserHostPort(trimmed);
  if (!parsed || (!parsed.username && !parsed.port)) return null;
  return parsed;
}
