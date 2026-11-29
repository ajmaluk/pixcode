import { ProjectAccessTokenClient, type ProjectAccessTokenMaterial } from "@pixcode/shared";
import { createServiceLogger } from "../logger/serviceLogger.js";
import {
  DEFAULT_ORG_NAME,
  DEFAULT_PROJECT_NAME,
  type AccountApiProviderId,
  type RemoteCustomerInfo,
} from "./accountProviderApiTypes.js";

const log = createServiceLogger("account-project-token-resolver");

export function pickOrgAndProject(customerInfo: RemoteCustomerInfo): {
  organizationId: string;
  projectId: string;
} | null {
  const personalOrganizations = (customerInfo.organizations ?? [])
    .map((organization) => ({
      organization,
      // Team Plan projects are returned along with personal projects; personal keys can only be resolved from non-team projects.
      projects: (organization.projects ?? []).filter(
        (project) => String(project.projectType ?? "").trim() !== "2",
      ),
    }))
    .filter(({ organization, projects }) =>
      Boolean(organization.organizationId && projects.length),
    );
  if (personalOrganizations.length === 0) {
    return null;
  }

  const selected =
    personalOrganizations.find(({ organization }) =>
      (organization.organizationName ?? "").includes(DEFAULT_ORG_NAME),
    ) ?? personalOrganizations[0];
  if (!selected?.organization.organizationId) {
    return null;
  }

  const project =
    selected.projects.find((item) => (item.projectName ?? "").includes(DEFAULT_PROJECT_NAME)) ??
    selected.projects[0];
  if (!project?.projectId) {
    return null;
  }

  return {
    organizationId: selected.organization.organizationId,
    projectId: project.projectId,
  };
}

export class AccountProviderApiKeyResolver {
  readonly tokenClient: ProjectAccessTokenClient;
  constructor(
    fetchRemoteData: <T>(url: string, init: RequestInit) => Promise<T | null>,
    tokenClient?: ProjectAccessTokenClient,
  ) {
    this.tokenClient =
      tokenClient ??
      new ProjectAccessTokenClient({
        request: async (url, init) => ({
          code: 200,
          data: await fetchRemoteData(url, init),
        }),
        observe: (event) => log.warn(undefined, "Failed to obtain project token", event),
      });
  }

  async resolveProviderApiKey(
    ...args: Parameters<AccountProviderApiKeyResolver["resolveProviderMaterial"]>
  ): Promise<string> {
    return (await this.resolveProviderMaterial(...args)).token;
  }

  async resolveProviderMaterial(
    _provider: AccountApiProviderId,
    _accessToken: string,
    _accountIdentity?: string,
    _rejectedProjectTokenFingerprint?: string,
  ): Promise<ProjectAccessTokenMaterial> {
    // PixCode does not have a built-in account model provider, and there is no parsable project token.
    throw new Error("account_provider_unavailable");
  }
}
