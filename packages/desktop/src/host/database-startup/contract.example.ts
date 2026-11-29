import { tasksStorageWorkerDataSchema } from "./contract.js";
/** The host constructs the Worker input; the file path remains the original value, and the actual opening and migration only occur in the Worker. */
export const exampleWorkerData = tasksStorageWorkerDataSchema.parse({
  path: "./tasks-index.sqlite",
});
