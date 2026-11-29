import type { OAuthProviderId } from "@pixcode/shared";
import { LogInIcon } from "lucide-react";
import { cn } from "@/components/lib/utils.js";

export function renderOAuthProviderIcon(_provider: OAuthProviderId, className?: string) {
  return <LogInIcon className={cn("shrink-0", className)} />;
}
