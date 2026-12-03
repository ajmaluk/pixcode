import {
  findMarkdownCodeRanges,
  overlapsAssistantTextRanges,
  type AssistantTextRange,
} from "@/lib/assistantDirectiveParser.js";
import { extractPixCodeFileCitationDirectives } from "@/lib/pixcodeFileCitation.js";

function resolveCitationFileName(path: string): string {
  const normalizedPath = path.trim().replaceAll("\\", "/");
  return normalizedPath.split("/").at(-1) ?? normalizedPath;
}

/**
 * Picture syntax for `![alt](dest ...)`. dest allows `<...>` wrapped (can contain spaces) or bare URLs;
 * The optional title at the end is left as is - only the leading `!` is removed, and the remaining bytes are left unchanged.
 */
const markdownImagePattern = /!(\[[^\]]*\]\((?:<[^>\n]*>|[^)\s]*)(?:[^)\n]*)\))/gu;
/** Raw HTML is allowed by the share renderer, so remote `<img>` tags bypass the Markdown-only degradation. */
const rawHtmlImagePattern = /<img\b[^>]*>/giu;

/** The image address that will cause the visitor's browser to make a request to a third party: absolute http(s) versus protocol relative `//host`. */
function isRemoteImageDestination(destination: string): boolean {
  const trimmed = destination.trim().replace(/^<|>$/gu, "");
  return /^(?:https?:)?\/\//iu.test(trimmed);
}

function readImageDestination(imageSyntax: string): string {
  // imageSyntax is in the form of `[alt](dest "title")`, taking the part between the first `(` and the first blank/end.
  const open = imageSyntax.indexOf("(");
  const inner = imageSyntax.slice(open + 1, -1);
  if (inner.startsWith("<")) return inner.slice(0, inner.indexOf(">") + 1);
  const whitespace = inner.search(/\s/u);
  return whitespace < 0 ? inner : inner.slice(0, whitespace);
}

/**
 * Downgrade the remote image to a normal link.
 *
 * Public sharing page (ConversationShareReadonlyTimeline) does not pass workspacePath /
 * sessionId / readAttachment, MarkdownImage will fallback to `displaySrc = resolvedSrc`
 * and render `<img src={remote} loading="lazy">`, so as soon as any anonymous visitor opens the page, he will automatically
 * A third party designated by the publisher initiates a request and leaks IP / UA / Referer - equivalent to tracking controllable by the publisher
 * pixel. This version of streamdown has no allowedImagePrefixes available (linkSafety is also turned off),
 * So stripping away at the only public projection choke point: `![alt](url)` → `[alt](url)`,
 * No automatic requests are sent, no information is lost, it is loaded only when the visitor clicks, and it takes effect immediately on old shares that have been published.
 * Only handles http(s) and protocol-relative addresses: data: does not go through the network, and the relative path falls on its own origin.
 */
function degradeRemoteImages(
  markdown: string,
  protectedRanges: readonly AssistantTextRange[],
): string {
  const matches = [...markdown.matchAll(markdownImagePattern)].filter(
    (match) =>
      !overlapsAssistantTextRanges(match.index, match.index + match[0].length, protectedRanges) &&
      isRemoteImageDestination(readImageDestination(match[1]!)),
  );
  let result = markdown;
  // Replace from back to front to prevent previous rewrites from invalidating subsequent indexes.
  for (const match of matches.reverse()) {
    result = `${result.slice(0, match.index)}${match[1]!}${result.slice(match.index + match[0].length)}`;
  }
  return result;
}

/**
 * Raw HTML `<img>` is not covered by the Markdown image filter; Streamdown's sanitizer allows
 * http(s) image sources, so an anonymous viewer would fetch a publisher-controlled tracking
 * pixel. Remove the tag at the same public projection choke point. Code examples keep it.
 */
function stripRawHtmlImages(
  markdown: string,
  protectedRanges: readonly AssistantTextRange[],
): string {
  const matches = [...markdown.matchAll(rawHtmlImagePattern)].filter(
    (match) =>
      !overlapsAssistantTextRanges(match.index, match.index + match[0].length, protectedRanges),
  );
  let result = markdown;
  for (const match of matches.reverse()) {
    result = `${result.slice(0, match.index)}${result.slice(match.index + match[0].length)}`;
  }
  return result;
}

/**
 * When sharing text, you cannot pass the local citation directive directly to MessageResponse: it will expose the path.
 * It will also be interpreted as a file operation if you have workspace authority. Public projection keeps only unique matches
 * artifact display name; protocol examples in code blocks are protected by directive parser and remain original.
 *
 * Also strips off the automatic loading of remote images, see degradeRemoteImages.
 */
export function normalizeConversationShareMarkdown(
  markdown: string,
  artifactNames: ReadonlyMap<string, string> = new Map(),
): string {
  const protectedRanges = findMarkdownCodeRanges(markdown);
  const directives = extractPixCodeFileCitationDirectives(markdown).filter(
    (directive) => !overlapsAssistantTextRanges(directive.start, directive.end, protectedRanges),
  );

  let result = markdown;
  for (const directive of [...directives].reverse()) {
    const fileName = directive.path ? resolveCitationFileName(directive.path) : "";
    const candidates = [...artifactNames.values()].filter(
      (displayName) => displayName.trim().toLowerCase() === fileName.toLowerCase(),
    );
    const replacement = candidates.length === 1 ? candidates[0]!.trim() : "";
    result = `${result.slice(0, directive.start)}${replacement}${result.slice(directive.end)}`;
  }
  // Citation stripping will only shorten the text and will not produce new image syntax, but the code fence range may be shifted to the left.
  // Therefore, the protection area is calculated again for the rewritten text, and then the images are degraded.
  const protectedImageRanges = findMarkdownCodeRanges(result);
  result = stripRawHtmlImages(result, protectedImageRanges);
  return degradeRemoteImages(result, findMarkdownCodeRanges(result));
}
