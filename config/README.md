# Built-in default configuration

`config/default.json` is the default configuration released with the client and must be retained. Desktop reads from a packed file,
Web is imported at build time; built-in values ​​are used when the remote request fails or is missing a valid field.

## Help configure sources

The new version of the community and feedback portal requests `GET /api/v1/client/configs` of the current endpoint,
Read `data.configs.feedbackUrl`:

- `community_urls["zh-CN" | "en-US"]`: Only fall back to the built-in entry according to the current language, and will not fall back across languages.
- `feedback_url`: The remote effective address takes precedence, otherwise the built-in address is used.
- `feedback_use_external_form`: Remote Boolean value takes precedence, `false` is also a valid override.

The request carries `app_version`; Desktop also carries `platform-arch`, and Web omits the platform parameter.
Successful responses are only cached in memory for 1 hour, requests use `cache: no-store`, and failures are not cached.

```text
Current endpoint client/configs -> Valid help fields -> Platform entrance
                  | missing/failed
                  v
          Built-in default.json -> platform entrance
```

The old CDN default.json is only reserved for compatibility with older versions of clients; the new version has no request or URL construction link.
Do not delete old online files or files built into this directory because of this. Other fields of the built-in file remain unchanged from existing consumers.

For detailed rules, see [User Community Portal Configuration](../docs/ui/settings-community-link-config.md).
