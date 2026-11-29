package in.uthakkan.pixcode.remote

import android.net.Uri
import in.uthakkan.pixcode.BuildConfig

private const val PIXCODE_REMOTE_SCHEME = "pixcode"
private const val REMOTE_HOST = "remote"
// Legacy QR codes handed out before the rebrand still use zcode://remote; keep accepting them.
private const val LEGACY_ZCODE_REMOTE_SCHEME = "zcode"

object RemoteControlUrlPolicy {
    fun resolve(raw: String?): String? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) {
            return null
        }

        val uri = runCatching { Uri.parse(trimmed) }.getOrNull() ?: return null
        return resolve(uri)
    }

    fun resolve(uri: Uri?): String? {
        if (uri == null) {
            return null
        }

        val scheme = uri.scheme
        if (
            (scheme == PIXCODE_REMOTE_SCHEME || scheme == LEGACY_ZCODE_REMOTE_SCHEME) &&
            uri.host == REMOTE_HOST
        ) {
            return buildDefaultRemoteUrl(uri)
        }

        if (isAllowedRemoteUrl(uri)) {
            return uri.toString()
        }

        return null
    }

    fun isAllowedRemoteUrl(raw: String?): Boolean {
        val uri = runCatching { Uri.parse(raw?.trim().orEmpty()) }.getOrNull() ?: return false
        return isAllowedRemoteUrl(uri)
    }

    private fun buildDefaultRemoteUrl(uri: Uri): String {
        val base = Uri.parse(BuildConfig.REMOTE_CONTROL_DEFAULT_URL).buildUpon()
        uri.encodedQuery?.let { base.encodedQuery(it) }
        uri.encodedFragment?.let { base.encodedFragment(it) }
        return base.build().toString()
    }

    private fun isAllowedRemoteUrl(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase()
        val host = uri.host?.lowercase().orEmpty()
        val path = uri.path.orEmpty()

        if (scheme == "https" && host == "pixcode.uthakkan.in" && path.startsWith("/remote")) {
            return true
        }

        if (!BuildConfig.DEBUG) {
            return false
        }

        // Bugfix: when debugging on a physical device, the QR code points at the LAN Vite address.
        // Release builds still allow only pixcode.uthakkan.in; debug builds additionally allow test
        // domains and local/LAN http(s) so the remote-control shell cannot become an open browser.
        if (!path.startsWith("/remote")) {
            return false
        }
        if (host == "pixcode.uthakkan.in") {
            return scheme == "https"
        }
        return (scheme == "http" || scheme == "https") && isDebugHost(host)
    }

    private fun isDebugHost(host: String): Boolean {
        if (host == "localhost" || host == "127.0.0.1" || host == "10.0.2.2") {
            return true
        }
        if (host.endsWith(".local")) {
            return true
        }
        if (host.startsWith("192.168.") || host.startsWith("10.")) {
            return true
        }
        return Regex("^172\\.(1[6-9]|2\\d|3[0-1])\\.").containsMatchIn(host)
    }
}
