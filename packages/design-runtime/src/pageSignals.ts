import type { DesignPageSignals } from "./contract.js";

// Read design-document signals: data-pixcode-design attribute, CSS variable names in :root/html rules, data-variant options, and section.slide.
// Host uses this to decide whether design tools appear automatically; runtime read-info uses the same definition for consistency.
// Injected into the page via `.toString()`, so the function body may only use parameters and page globals.

export function readDesignPageSignals(maxCount: number): DesignPageSignals {
  const cssVariableNames: string[] = [];
  const visit = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (cssVariableNames.length >= maxCount) return;
      if (rule instanceof CSSStyleRule && /(^|,)\s*(:root|html)\s*(,|$)/u.test(rule.selectorText)) {
        for (const property of Array.from(rule.style)) {
          if (cssVariableNames.length >= maxCount) return;
          if (property.startsWith("--") && !cssVariableNames.includes(property)) {
            cssVariableNames.push(property);
          }
        }
      } else if (rule instanceof CSSMediaRule || rule instanceof CSSSupportsRule) {
        visit(rule.cssRules);
      }
    }
  };
  for (const styleSheet of Array.from(document.styleSheets)) {
    try {
      visit(styleSheet.cssRules);
    } catch {
      // Cross-origin stylesheets are unreadable; skip.
    }
  }
  const variants: string[] = [];
  for (const element of Array.from(document.body?.querySelectorAll("[data-variant]") ?? [])) {
    const value = element.getAttribute("data-variant")?.trim();
    if (value && !variants.includes(value)) variants.push(value);
    if (variants.length >= maxCount) break;
  }
  return {
    isDesignDocument: document.documentElement.hasAttribute("data-pixcode-design"),
    cssVariableNames,
    variants,
    slideCount: document.querySelectorAll("section.slide").length,
  };
}
