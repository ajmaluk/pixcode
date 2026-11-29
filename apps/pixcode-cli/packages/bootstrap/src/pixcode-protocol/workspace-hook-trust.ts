import { resolve } from "node:path";
import { workspaceHookPolicySchema } from "@pixcode/contracts";
import { resolveWorkspaceHookTrustIdentityForWorkspace } from "@pixcode/adapters/config";
import type { WorkspaceHookPolicyProvider } from "@pixcode/core";
import {
  pixcodeWorkspaceHookTrustGrantParamsSchema,
  pixcodeWorkspaceHookTrustGrantReasonCodeSchema,
  pixcodeWorkspaceHookTrustGrantResultSchema,
  type PixCodeWorkspaceHookTrustGrantReasonCode,
  type PixCodeWorkspaceHookTrustGrantResult,
} from "@pixcode/shared";
import {
  grantWorkspaceHookTrust,
  type WorkspaceHookTrustCliStatus,
} from "../workspace-hook-trust-cli.js";

type GrantWorkspaceHookTrust = typeof grantWorkspaceHookTrust;

/**
 * Workspace-level Trust authority without task/session.
 *
 * The trusted host can only submit the exact bundle/declaration seen by Settings; it is still controlled by the Agent before actual authorization.
 * Rediscover canonical snapshot. Hidden tasks are not created here, nor are record contents directly provided by the UI accepted.
 */
export async function grantWorkspaceHookTrustForProtocol(
  rawParams: unknown,
  dependencies: {
    appVersion?: string;
    grant?: GrantWorkspaceHookTrust;
    policyProvider: WorkspaceHookPolicyProvider;
  },
): Promise<PixCodeWorkspaceHookTrustGrantResult> {
  const params = pixcodeWorkspaceHookTrustGrantParamsSchema.parse(rawParams);
  const grant = dependencies.grant ?? grantWorkspaceHookTrust;
  // Enterprise policy is evaluated by Trust identity (D23): the managed worktree and the source warehouse share the same policy determination,
  // Consistent with the record key written by subsequent grant.
  const workspaceIdentity = await resolveWorkspaceHookTrustIdentityForWorkspace({
    workspacePath: resolve(params.workspace.workspacePath),
    ...(params.workspace.workspaceIdentity?.trim()
      ? { workspaceIdentity: params.workspace.workspaceIdentity.trim() }
      : {}),
  });
  const policyRejection = getPolicyRejectionReason(
    dependencies.policyProvider,
    workspaceIdentity,
  );
  if (policyRejection) {
    return pixcodeWorkspaceHookTrustGrantResultSchema.parse({
      accepted: false,
      reasonCode: policyRejection,
    });
  }
  try {
    const status = await grant({
      workspacePath: params.workspace.workspacePath,
      ...(params.workspace.workspaceIdentity
        ? { workspaceIdentity: params.workspace.workspaceIdentity }
        : {}),
      bundleDigest: params.bundleDigest,
      hookDeclarationDigests: [params.hookDeclarationDigest],
      ...(dependencies.appVersion ? { appVersion: dependencies.appVersion } : {}),
    });
    return pixcodeWorkspaceHookTrustGrantResultSchema.parse(
      didGrantExactDeclaration(status, params.hookDeclarationDigest)
        ? { accepted: true }
        : { accepted: false, reasonCode: toPublicReasonCode(status.reasonCode) },
    );
  } catch (error) {
    return pixcodeWorkspaceHookTrustGrantResultSchema.parse({
      accepted: false,
      reasonCode: toPublicReasonCode(error),
    });
  }
}

function getPolicyRejectionReason(
  policyProvider: WorkspaceHookPolicyProvider,
  workspaceIdentity: string,
): PixCodeWorkspaceHookTrustGrantReasonCode | undefined {
  try {
    const policy = workspaceHookPolicySchema.parse(
      policyProvider.getPolicy(workspaceIdentity),
    );
    if (policy.mode === "user_decides") return undefined;
    return policy.mode === "allow_trusted_only"
      ? "workspace_hooks_policy_requires_pretrust"
      : "workspace_hooks_blocked_by_policy";
  } catch {
    // Settings without session path was written directly to the Trust store after rediscovery, bypassing the trusted
    // embedder policy. The policy provider must also fail closed when there is an exception, and cannot return to the default authorization.
    return "workspace_hooks_blocked_by_policy";
  }
}

function toPublicReasonCode(error: unknown): PixCodeWorkspaceHookTrustGrantReasonCode {
  const candidate = error instanceof Error ? error.message : error;
  const parsed = pixcodeWorkspaceHookTrustGrantReasonCodeSchema.safeParse(candidate);
  if (parsed.success) return parsed.data;

  // Here, the underlying Error.message was directly put into reasonCode, resulting in the configuration of absolute paths and
  // Username crosses Agent/Host/UI protocol boundary. Unknown exceptions can only be converged to the public stable code, and the text cannot be transparently transmitted.
  return "workspace_hooks_config_unreadable";
}

function didGrantExactDeclaration(
  status: WorkspaceHookTrustCliStatus,
  hookDeclarationDigest: string,
): boolean {
  return status.items.some(
    (item) =>
      item.hookDeclarationDigest === hookDeclarationDigest &&
      item.trustState === "trusted_persistent",
  );
}
