# PixCode release notification card

## Goal

After a production version is released, `release:notify:feishu` uses Zara to send a Card 2.0 update note to the configured Feishu groups. The card content comes from the infra-edited shared directory `macos-arm64/latest.yml.releaseNotes`, keeping a clear, restrained information hierarchy on both mobile and desktop.

## Information structure

- Header: version number, production release status, and notification icon, using the blue theme.
- Summary block: shows only "This update has been released" and the counts of new features/fixes; it does not show CI, the releaser, or internal addresses.
- Changelog: shows only non-empty sections; "New features" expands first, fix-only releases expand "Fixes" directly, and unknown headings go into "Other updates" with their full entries kept.
- Links: only the official website and documentation jump buttons remain at the bottom; no server callbacks are produced.

## Visuals and compatibility

- Uses Card 2.0 `schema: "2.0"` and `default` width.
- Colors are limited to blue, white, and gray; no gradients, large images, celebratory emoji, or high-saturation decoration.
- Long-text density is controlled through container padding, light backgrounds, and collapsible sections, without stacking large headings.
- The Feishu conversation preview must include the version number; the card may be forwarded, and unsupported old clients are handled by Feishu's own degraded display.

## Sending boundaries

- Test tags, sandbox releases, and `PIXCODE_ENV=test` do not send production notifications.
- Only after a stable release succeeds does a manual run of `release:notify:feishu` send.
- Tag pipelines automatically use `CI_COMMIT_TAG` as the version; non-Tag rehearsals with `CI_RELEASE_BRANCH=1` must explicitly provide `ZARA_RELEASE_NOTIFY_VERSION`, otherwise the notification Job fails before calling Zara.
- The default recipient scope covers 5 confirmed PixCode user, internal, and platform beta groups; it is maintained centrally through the comma-separated `ZARA_RELEASE_NOTIFY_RECEIVE_ID`, and CI regression assertions are updated in sync when groups are added.
- Production notifications read `releaseNotes` from `${PIXCODE_CI_SHARED_ROOT}/${TARGET_OUTPUT_DIR}/macos-arm64/latest.yml`; a missing manifest, a version mismatch with the notification version, or an empty log fails immediately, with no fallback to the repository `CHANGELOG.md`.
- Each recipient is sent independently with a stable Feishu `uuid` derived from "version + recipient"; a single group's failure does not block later groups, and the final error lists the failures. After Feishu's one-hour deduplication window, failed groups can only be resent precisely through `ZARA_RELEASE_NOTIFY_RETRY_RECEIVE_ID`.
- Before sending, Markdown link targets and bare intranet URLs are removed, and cards exceeding the 24 KiB safety budget are rejected, reserving serialization headroom for Feishu's 30 KiB request limit.
- dry-run only outputs the card JSON and does not call the Feishu API.
- Zara/Feishu failure logs keep only the status code, error code, and a desensitized summary of at most 500 characters; full third-party responses are not recorded.
