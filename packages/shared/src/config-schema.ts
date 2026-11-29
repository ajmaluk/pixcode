import type { z } from "zod";

/** Keep each field's original schema, deriving only the optional/nullable wrappers needed for overrides; nested structures are derived explicitly by the caller. */
export function sparseShape<T extends Record<string, z.ZodType>>(shape: T) {
  return Object.fromEntries(
    Object.entries(shape).map(([key, schema]) => [key, schema.nullable().optional()]),
  ) as { [K in keyof T]: z.ZodOptional<z.ZodNullable<T[K]>> };
}
