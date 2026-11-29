import type { PixCodeProvider } from "@pixcode/shared";
import pixcodeLogo from "@/assets/provider-icons/logo-pixcode.svg";
import { cn } from "@/components/lib/utils.js";

export function renderProviderCliIcon(_provider: PixCodeProvider = "glm", className?: string) {
  return (
    <img
      src={pixcodeLogo}
      alt=""
      aria-hidden="true"
      className={cn("shrink-0 object-contain", className)}
    />
  );
}
