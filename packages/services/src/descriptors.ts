/**
 * ServiceDescriptor — Identifies the service by channel name and associates the type with a generic.
 *
 * Taking advantage of TypeScript's feature of allowing interface + const with the same name (type and value in different namespaces),
 * Let the caller refer to the service type and runtime descriptor using the same name.
 */

export interface ServiceDescriptor<T> {
  readonly channelName: string;
  /** Phantom type — only used for type inference, does not exist at runtime */
  readonly _brand?: T;
}

export function createServiceDescriptor<T>(channelName: string): ServiceDescriptor<T> {
  return { channelName };
}
