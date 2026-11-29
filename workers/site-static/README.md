# PixCode site static fallback

Temporary static-site fallback for `pixcode.uthakkan.in` while Cloudflare Pages Direct Upload rejects fresh upload JWTs with error `8000013`.

The Worker serves the files from `site/` stored in the `pixcode-site-static` KV namespace. KV values are JSON objects with `contentType` and base64 `base64` content; `og.png` is stored as ordered parts referenced by its `/og.png` value.

Keep the Pages project as the primary target. Remove the `pixcode.uthakkan.in/*` Worker route to fall back to Pages once Direct Upload works again.
