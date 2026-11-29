const serviceAuthorityIds = new WeakMap<object, number>();
let nextServiceAuthorityId = 1;

// Reason for bug: The same path/identity can exist in Controller and multiple Sources at the same time; bucketing only by path will make
// in-flight Promise across RPC authority Reuse. The service instance is renderer The smallest and stable authority boundary.
export function getServiceAuthorityId(service: object): number {
  const existing = serviceAuthorityIds.get(service);
  if (existing !== undefined) return existing;
  const created = nextServiceAuthorityId++;
  serviceAuthorityIds.set(service, created);
  return created;
}
