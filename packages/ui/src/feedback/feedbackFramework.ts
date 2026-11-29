import {
  DEFAULT_FEEDBACK_TICKET_FRAMEWORK,
  type PixCodeProvider,
  type FeedbackTicketFramework,
} from "@pixcode/shared";

export function inferFeedbackFrameworkFromAgentProvider(
  _provider: PixCodeProvider | null | undefined,
): FeedbackTicketFramework {
  return DEFAULT_FEEDBACK_TICKET_FRAMEWORK;
}
