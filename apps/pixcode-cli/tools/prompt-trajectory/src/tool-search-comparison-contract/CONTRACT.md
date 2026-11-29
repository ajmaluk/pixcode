# Tool search trajectory comparison

Register offline `toolSearchComparisonMessages` without introducing runtime module dependencies or state.

- Filter structured search announcements, references to related search results and tips following successful results only in comparison view.
- Recognizes both ToolSearch and LocalToolSearch; normal text, other tool results, and call pairings must be preserved.
- Incoming messages are not modified; trace output continues to use the original request, and comparison views cannot be used as playback or persistence content.
