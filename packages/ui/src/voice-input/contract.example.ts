/**
 * voice-input Standard usage:Composer call once hook, place the button to the left of the send key;
 * Call settle when the user modifies the input box (onUserInputStart); await settle before sending, get the final text and then read the draft.
 */
import type { ComposerVoiceInput } from "./contract.js";

export function exampleComposerHooks(voiceInput: ComposerVoiceInput) {
  return {
    onUserInputStart: () => void voiceInput.settle("user-input"),
    // Wait only when there is voice input in progress; after waiting, verify that the sending target has not changed.
    beforeSubmit: () => voiceInput.settle("submit"),
  };
}
