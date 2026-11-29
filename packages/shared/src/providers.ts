import { z } from "zod";

/**
 * Single source of truth for PixCode agent providers.
 *
 * Both the PixCodeProvider type and the runtime pixcodeProviderSchema derive from here,
 * preventing inline z.enum([...]) copies from drifting as providers are added or removed.
 * This module depends only on zod (a leaf) and can be imported cycle-free by validation, pixcode-protocol, etc.
 */
export const PIXCODE_PROVIDERS = ["glm"] as const;

export const pixcodeProviderSchema = z.enum(PIXCODE_PROVIDERS);

export type PixCodeProvider = (typeof PIXCODE_PROVIDERS)[number];
