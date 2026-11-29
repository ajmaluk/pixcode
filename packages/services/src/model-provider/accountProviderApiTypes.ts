import type { OAuthProviderId } from "@pixcode/shared";

export type AccountApiProviderId = OAuthProviderId;

export interface RemoteEnvelope<T> {
  code?: number;
  data?: T;
}

export interface RemoteProjectInfo {
  projectId?: string;
  projectName?: string;
  projectType?: number | string | null;
}

export interface RemoteOrganizationInfo {
  organizationId?: string;
  organizationName?: string;
  projects?: RemoteProjectInfo[];
}

export interface RemoteCustomerInfo {
  organizations?: RemoteOrganizationInfo[];
}

export interface RemoteApiKeySummary {
  apiKey?: string;
  keyType?: number | null;
  name?: string;
}

export interface RemoteApiKeySecret {
  secretKey?: string;
}

export const DEFAULT_ORG_NAME = "Default Organization";
export const DEFAULT_PROJECT_NAME = "Default Project";
export const PIXCODE_API_KEY_NAME = "pixcode-api-key";
