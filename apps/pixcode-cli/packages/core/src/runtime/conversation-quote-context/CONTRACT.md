# Dialogue reference context

Only registers existing model boundaries for `withConversationQuotes`, without changing input persistence or bot delivery paths.

- Quotations are attached as material and are not mixed into canonical text or resolved into control commands.
- The reference can have user comments `comment` and sub-agent source `agent`; if there is a non-empty comment, add a description to indicate that the comment is the user's request for the original text of the paragraph; if there is no comment, the output will remain unchanged.
- Bot identity, message order and native mention location are used for attribution judgment, and the display name cannot grant execution or sending permissions.
- Ordinary final answers are still automatically delivered by the Host; ReplyToChannel guidance is not injected or references are sent by default.
- The function does not modify the incoming arrays and metadata, and does not have mutable session state or external IO.
