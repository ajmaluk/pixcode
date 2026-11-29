# GLM API Error Quota Banner (V4 migration pending)

The legacy path provided model settings, upgrade, or recovery CTAs for GLM quota/API errors. The current V4 composer uses the generic `ChatErrorBanner` and has not yet reconnected those dedicated CTAs and suppression rules.

Current behavior therefore shows the generic error from the projection and allows local dismissal; it cannot promise the dedicated quota experience named in this document's title. A later implementation should use structured fault codes and provider/entitlement state rather than depending on error-text matching.
