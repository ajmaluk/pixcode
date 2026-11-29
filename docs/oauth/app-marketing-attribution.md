# App Marketing Attribution and Burial Point

## Objective

PixCode Desktop, from Unified OAuth, back to take-overs for marketing, all sent to `/api/v1/event/report` . The App business burying point to hold a top-level string field `marketing_params`.

## Revert protocol.

Unified Echo `pixcode://oauth/callback` Support for:

- `channel_id`
- `utm_source`
- `utm_campaign`

Three marketing parameters allow partial presence and blank values are not saved. App does not receive or maintain marketing attributions due to expiry.

## Life cycle

```text
startOAuth
  -> pending(state, phase="awaiting-attribution-or-code")
       ├─ The first pure attribution correction
       │ -> Save Attribution
       │    -> pending(state, phase="awaiting-code-after-attribution")
       │ ├─ Repeat pure attribution callback -> reject, do not write repeatedly
       │ └─ Final authorization code callback -> clear pending -> token exchange
       ├─ Directly receive the final authorization code callback -> clear pending -> token exchange
       ├─ StartOAuth again -> clean up old pending -> create new state
       └─ 5 minutes timeout -> clear pending

Local attribution record
  -> telemetry report reading
       ├─ Read successfully -> marketing_params={...}
       └─ Reading failure -> Single controlled alarm + marketing_params={}, continue reporting
```

- A new effective roll-back adjuster covers old values.
- Pure attribution is the transit phase before the final authorization, and the same Outlook state accepts it at most once; It won't consume the final authorization code back.
- Repetition of pure attribution calls may not be repeated in the attribution or extend the five-minute life cycle of the pending state.
- Relaunch OAuth will cancel the old state; The final authorization after attribution is allowed to continue only on the same untimely state.
- Saved attributions do not automatically lapse over time until new attributions are covered or local certificates are cleared.
- Compatible with the early and brief use of this branch. `{ params, expiresAt }` Storage structure, ignored while reading `expiresAt`, only three marketing fields are retained.

## Bury a little contract.

All Passes `TelemetryCore` Check in. `/api/v1/event/report` OF THE UNITED NATIONS, INCLUDING `app_launch`,`app_daily_active` and renderer business events, both carrying:

```json
{
  "marketing_params": "{\"channel_id\":\"douyin\",\"utm_source\":\"wechat\",\"utm_campaign\":\"summer_sale_2026\"}"
}
```

Fields are retained without attribution:

```json
{
  "marketing_params": "{}"
}
```

ARMS Crashes, performances, resources and network observations do not belong to `/api/v1/event/report` Business site, no marketing attribution.

Attribution is a context attached to telemetry, not a prefix to be reported. This post is part of our special coverage Syria Protests 2011. `marketing_params` Use empty objects; The same. `TelemetryCore` Only once a fixed dissensitization alert is recorded through service logger without the original Error, track, or back-end details, avoiding high frequency event brushes and expanding privacy exposures.

## Audit and repair coverage

| Case ID       | Setup                                          | Action                                                               | Assertions                                                    |
| ------------- | ---------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------- |
| OAuth-ATTR-01 | Sending state has not yet received attribution | The delivery is due to a direct return.                              | Save once and enter `phase="awaiting-code-after-attribution"` |
| OAuth-ATTR-02 | Same state received attribution                | Duplicate delivery pure attribute return                             | Reject and do not overwrite the initial attribution           |
| OAuth-ATTR-03 | Same state received attribution                | Can not open message                                                 | Cleaning pending and completing login                         |
| OAuth-ATTR-04 | Old state received attributions                | Again. `startOAuth`                                                  | The old state is invalid, the new state can continue          |
| OAuth-ATTR-05 | Same state received attribution                | Waiting for more than five minutes to deliver the authorization code | Denied as state                                               |
| OAuth-ATTR-06 | Attribution Failed to read on the certificate  | Tellemetry to report                                                 | Use `{}` Continue sending and report only once.               |

## Storage Borders

Attribution `oauth:login_attribution` Saves for key, encrypted by CrystalService, to App global certificate storage. It is not segregated by provider, window or workspace, and the same App attribution is shared locally with the remote workspace window.
