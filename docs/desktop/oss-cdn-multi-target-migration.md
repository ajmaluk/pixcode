# OSS/CDN multi-target migration

## Background

The current repository version is already `3.1.2`, so the CDN/OSS migration bridge release starts at `3.1.3`. Installed legacy versions fixedly read the generic stable feed written into their bundled `app-update.yml`, so the legacy CDN's stable feed cannot be retired before the bridge release.

## CI variable model

The migration switch is completed only through CI environment variables:

```bash
CDN_DOMAIN=pixcode.uthakkan.in,cdn.pixcode-ai.com,cdn.codegeex.cn
OSS_BUCKET=new-bucket,old-bucket-a,old-bucket-b
OSS_PATH_PREFIX=zcode/electron/releases
OSS_CONFIG_FILE=/etc/ossutil/new,/etc/ossutil/old-a,/etc/ossutil/old-b
```

- `CDN_DOMAIN` supports a comma-separated list; the first item is the primary domain written into the client at packaging and used by the release API.
- `OSS_BUCKET` supports a comma-separated list; it must be a single value or match `CDN_DOMAIN` in count.
- `OSS_PATH_PREFIX` supports single-value reuse; if configured with multiple values, the count must also match `CDN_DOMAIN`.
- `OSS_CONFIG_FILE` is optional and supports single-value reuse or a count matching `CDN_DOMAIN`; when configured, each OSS upload group uses its corresponding ossutil configuration file, so new and legacy OSS can use different AK/SK and regions.
- On a count mismatch, CI must fail, avoiding writing to the wrong bucket or path.

## Version flow

### 3.1.2

Already released; no further changes. The legacy CDN/OSS continues to retain the stable feed, installers, blockmaps, `manifest-*.json`, and `components/**`.

R3 Source Server versions no longer add legacy manifest/components; this retention rule serves only existing-client compatibility, and the regular new-version pipeline must not delete historical objects.

### 3.1.3 bridge release

Configure three target groups:

```bash
CDN_DOMAIN=pixcode.uthakkan.in,cdn.pixcode-ai.com,cdn.codegeex.cn
OSS_BUCKET=new-bucket,old-bucket-a,old-bucket-b
OSS_CONFIG_FILE=/etc/ossutil/new,/etc/ossutil/old-a,/etc/ossutil/old-b
```

CI uploads the complete `3.1.3` artifacts to all three OSS/CDN groups and, after publish succeeds, overwrites all three stable feeds. Legacy `3.1.2` clients continue upgrading from the legacy feed to `3.1.3`; upgraded `3.1.3` clients carry the built-in primary domain `pixcode.uthakkan.in` and use the new CDN thereafter.

### 3.1.4 switch to the new target

Configure a single target group:

```bash
CDN_DOMAIN=pixcode.uthakkan.in
OSS_BUCKET=new-bucket
OSS_CONFIG_FILE=/etc/ossutil/new
```

From `3.1.4` onward, uploads go only to the new OSS/CDN. The legacy CDN retains the `3.1.3` stable feed for a period, covering `3.1.2` users who have not launched for a long time.

## Upload contents per target

Every `{domain, bucket, pathPrefix}` group must have complete artifacts:

```text
oss://<bucket>/<pathPrefix>/<version>/
  PixCode-...
  latest.yml
  manifest-*.json

oss://<bucket>/<pathPrefix>/components/**

oss://<bucket>/<pathPrefix>/update/<platform>/<arch>/
  updater package
  *.blockmap
```

The update manifest inside each versioned platform directory is uniformly named `latest.yml`, with multilingual notes in `releaseNotesByLocale`; the current release path no longer overwrites the legacy stable feed. `manifest-*.json` must enter the version directory.

## Verification

- The `ci*` branch first validates three-target upload, preheating, and publish.
- Manually verify the `3.1.2 -> 3.1.3` upgrade from the legacy feed.
- Manually verify the `3.1.3 -> 3.1.4` upgrade from the new feed.
- Verify that the remote runtime can pull `manifest-*.json` and `components/**` from all three CDNs.
