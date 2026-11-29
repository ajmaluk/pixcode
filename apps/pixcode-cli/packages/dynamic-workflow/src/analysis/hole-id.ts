/**
 * Blank site id(docs/analysis.md"Sites"of Hole sites part):`hole#<8 bit hexadecimal>`, the key is left blank
 * **Name** (FNV-1a 32 bits, according to Unicode code points, the name is trimmed first), regardless of which level it is nested.
 *
 * Why Not a Position Counter: Completion inserts code in the middle of the script, and any positional numbering scheme will leave white space after the insertion point
 * Change the number, and the journal key, ask spec, and site stage table all rely on id to survive completion. Why is it no longer the outer id prefix?
 * (`hole#1/hole#1/ask#1` before 2026-09-28): Each nesting level is 7 characters long, solitaire completion (each step is in
 * Leave a blank space at the end) Eighty-nine steps will reach the 64-character id upper limit in the protocol, and this upper limit is correct - the protocol payload must
 * Bounded. The name is unique (9012) in the entire valid script, so the name key is stable before and after completion, and does not grow with depth. two
 * If different names hit the same hash, it will be reported by 9012 (32 bits, a script can have at most dozens of blanks, the probability is about 1e-7), never guess.
 *
 * The site in the function body still has the `<holeId>/` prefix (`hole#a91f3c07/ask#1`), but only has one layer: it is left in the body
 * The blank itself is `hole#<hash>`, and the sites within it have their own prefixes. The nested relationship is no longer written in the id, but in the site
 * The `fill` field on the table (HoleSite.fill: the white space surrounding it).
 */

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/** Leave the number of hexadecimal digits in the id blank; the upper bound of the id on the protocol side (64) has nothing to do with it, here we just make the id short and fixed. */
export const HOLE_ID_HEX_LENGTH = 8;

/** Leave the shape of the site id blank. UI and stability reviews rely on it to recognize "this id is a blank". */
export const HOLE_SITE_ID_PATTERN = /^hole#[0-9a-f]{8}$/u;

/** Cast the site id from the blank name. The name is trimmed first (uniqueness is also trimmed and then compared). */
export function holeSiteId(name: string): string {
  let hash = FNV_OFFSET;
  for (const char of name.trim()) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return `hole#${hash.toString(16).padStart(HOLE_ID_HEX_LENGTH, "0")}`;
}

export function isHoleSiteId(id: string): boolean {
  return HOLE_SITE_ID_PATTERN.test(id);
}

/**
 * A blank belonging to a site id: `hole#x/ask#1` → `hole#x`; a blank's own id or external id → undefined.
 * Only look at one level of prefix (there is only one level in the id); if the blank belongs to which blank, you need to ask the `fill` of the site table.
 */
export function holePrefixOf(siteId: string): string | undefined {
  const cut = siteId.indexOf("/");
  return cut < 0 ? undefined : siteId.slice(0, cut);
}
