import { LocalTtftObserver } from "./contract.js";
import type { LocalTtftRecord } from "@pixcode/shared";

/** Desktop local observation does not enter the cloud exit by default. */
export function createLocalObserver(onRecord: (record: LocalTtftRecord) => void) {
  const observer = new LocalTtftObserver(onRecord);
  observer.enabled = true;
  observer.localOnly = true;
  return observer;
}
