/** UI remote images only allow HTTPS; in case of failure, each display component will fall back to the local icon. */
export function isTrustedImageUrl(url: string | undefined): url is string {
  return typeof url === "string" && url.startsWith("https://");
}
