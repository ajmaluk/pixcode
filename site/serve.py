#!/usr/bin/env python3
"""Local preview server for the PixCode site.

Mirrors Cloudflare Pages clean-URL behavior so the site can be reviewed
locally exactly as it will ship:

  /plugins            -> /plugins.html
  /plugins/gitlab     -> /plugins/gitlab.html
  /plugins/           -> /plugins/index.html
  /docs               -> /docs.html

Directory listings are disabled; unknown paths return 404.

Usage:  python3 serve.py [port]   (default 8642)
"""

import http.server
import os
import posixpath
import socketserver
import sys
from urllib.parse import unquote, urlparse

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dist")


class PagesLikeHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    # Translate a clean URL to a real file, like Cloudflare Pages does.
    def translate_path(self, path):
        parsed = urlparse(path)
        rel = unquote(parsed.path)

        # Strip query/fragment, normalize, keep it inside ROOT.
        rel = posixpath.normpath(rel).lstrip("/")
        candidate = os.path.join(ROOT, rel)

        # Real file: serve as-is.
        if os.path.isfile(candidate):
            return candidate

        # Directory with index.html: serve it (never list a directory).
        if os.path.isdir(candidate):
            index = os.path.join(candidate, "index.html")
            if os.path.isfile(index):
                return index

        # Extensionless path: try adding .html (Pages clean URLs), e.g.
        # /plugins -> plugins.html even while /plugins/ is a real directory.
        html_candidate = candidate + ".html"
        if os.path.isfile(html_candidate):
            return html_candidate

        if os.path.isdir(candidate):
            raise IsADirectoryError(candidate)

        return candidate

    def list_directory(self, path):  # never expose directory listings
        self.send_error(404, "File not found")
        return None

    def send_head(self):
        # IsADirectoryError from translate_path -> clean 404.
        try:
            return super().send_head()
        except IsADirectoryError:
            self.send_error(404, "File not found")
            return None

    def log_message(self, fmt, *args):
        sys.stderr.write("  %s - %s\n" % (self.address_string(), fmt % args))


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8642
    if len(sys.argv) > 2:
        root = os.path.abspath(sys.argv[2])
        os.chdir(root)
        global ROOT
        ROOT = root
    with Server(("127.0.0.1", port), PagesLikeHandler) as httpd:
        print(f"PixCode site preview: http://localhost:{port} (clean URLs enabled)")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
