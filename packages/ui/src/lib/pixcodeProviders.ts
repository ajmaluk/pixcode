import {
  PIXCODE_AGENT_PROVIDER,
  PIXCODE_AGENT_PROVIDER_LABEL,
  type PixCodeProvider,
} from "@pixcode/shared";

export const PIXCODE_AGENT_PROVIDERS: PixCodeProvider[] = [PIXCODE_AGENT_PROVIDER];

export const PIXCODE_AGENT_PROVIDER_LABELS: Record<PixCodeProvider, string> = {
  glm: PIXCODE_AGENT_PROVIDER_LABEL,
};

export function supportsPixCodeSessionFork(provider: PixCodeProvider): boolean {
  void provider;
  // Function switch: the fork entrance is restored to be open to all PixCode providers; actual operability is still determined by task status,
  // assistant target and runtime protection guard controls to avoid exposing active/failed branches as forkable.
  return true;
}

export function shouldHidePixCodeSessionForkAction(provider: PixCodeProvider): boolean {
  return !supportsPixCodeSessionFork(provider);
}
