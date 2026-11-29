import {
  ServiceChannels,
  type ClientConfigReadOptions,
  type ClientConfigSnapshot,
} from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

/** Window-level public configuration reading. The business module only consumes its own fields and does not have a second request cache. */
export interface IClientConfigService {
  getSnapshot(options?: ClientConfigReadOptions): Promise<ClientConfigSnapshot>;
}

export const IClientConfigService = createServiceDescriptor<IClientConfigService>(
  ServiceChannels.ClientConfig,
);
