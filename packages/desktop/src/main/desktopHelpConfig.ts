import { net } from "electron";
import {
  buildHelpAppConfigUrl,
  buildPixCodeSourceHeadersFromContext,
  createHelpAppConfigReader,
  resolveOptionalPixCodeAuthorization,
  type PixCodeJwtTokenResolver,
  PIXCODE_ENV,
} from "@pixcode/shared";

export function createDesktopHelpConfigReader(options: {
  resolveEndpointOrigin: () => Promise<string>;
  appVersion: string;
  deviceMid: string;
  /** Current interface language; it was not passed before, and X-Client-Language is fixed to unknown. */
  getClientLanguage: () => string;
  resolvePixCodeJwtToken?: PixCodeJwtTokenResolver;
}) {
  const read = createHelpAppConfigReader({
    fetchImpl: (input, init) => net.fetch(input instanceof URL ? input.href : input, init),
  });
  return async () => {
    const endpointOrigin = await options.resolveEndpointOrigin();
    const authorization = await resolveOptionalPixCodeAuthorization(options.resolvePixCodeJwtToken);
    return read(
      buildHelpAppConfigUrl(
        endpointOrigin,
        options.appVersion,
        `${process.platform}-${process.arch}`,
      ),
      {
        ...(authorization ? { Authorization: authorization } : {}),
        ...buildPixCodeSourceHeadersFromContext({
          endpointOrigin,
          appVersion: options.appVersion,
          clientLanguage: options.getClientLanguage(),
          deviceMid: options.deviceMid,
          platform: process.platform,
          arch: process.arch,
          releaseChannel: PIXCODE_ENV,
          sourceTitle: "electron",
        }),
      },
    );
  };
}
