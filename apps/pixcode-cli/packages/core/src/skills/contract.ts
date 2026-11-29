/**
 * skill-live-catalog External Contract: Conversation Reading skill Directory snapshot, append only incremental list by history.
 * The catalog source is the adapters' live catalog (SkillPort.currentCatalog); no IO is done here.
 */

/**
 * Persistent skill list increment: The skill display name and the entire row of fingerprints listed in this announcement are equal in length.
 * Recovery only trusts structured data and does not infer announced rows from the text. Loose fields, ignored when read by older versions.
 */
export interface SkillsListingDelta {
  names: string[];
  fingerprints: string[];
}
