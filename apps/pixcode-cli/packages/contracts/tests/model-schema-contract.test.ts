import { describe, expectTypeOf, it } from "vitest";
import type {
  ModelInputFormatData,
  ModelOutputFormatData,
  ModelPropertiesData,
  EnumOptionSpecData,
  LimitOptionSpecData,
  ModelOptionSpecsData,
} from "@pixcode/shared/model-config";
import type {
  ModelInputFormat,
  ModelOutputFormat,
  ModelProperties,
  EnumOptionSpec,
  LimitOptionSpec,
  ModelOptionSpecs,
} from "../src/model/model.js";

describe("CLI and data contract for shared Model Schema", () => {
  it("All model data types are bidirectionally consistent and do not maintain parallel field lists in the CLI", () => {
    expectTypeOf<ModelInputFormat>().toEqualTypeOf<ModelInputFormatData>();
    expectTypeOf<ModelOutputFormat>().toEqualTypeOf<ModelOutputFormatData>();
    expectTypeOf<ModelProperties>().toEqualTypeOf<ModelPropertiesData>();
    expectTypeOf<EnumOptionSpec>().toEqualTypeOf<EnumOptionSpecData>();
    expectTypeOf<LimitOptionSpec>().toEqualTypeOf<LimitOptionSpecData>();
    expectTypeOf<ModelOptionSpecs>().toEqualTypeOf<ModelOptionSpecsData>();
  });
});
