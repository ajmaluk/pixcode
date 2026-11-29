/**
 * Examples of standard usage of office-runtime: the panel configuration declared by the PDF plug-in in package.json, and the products that can be relied upon after being built.
 */
import { OFFICE_RUNTIME_OUTPUTS, type OfficeRuntimeContract } from "./contract.ts";

export function examplePdfPlugin(): OfficeRuntimeContract {
  return {
    config: { title: { en: "PDF" }, kinds: ["pdf"] },
    outputs: OFFICE_RUNTIME_OUTPUTS,
  };
}
