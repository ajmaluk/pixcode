/**
 * Generate a CSS property selector based on the test-ids constant value.
 * Usage: sel(TID_LOGIN_BUTTON) => '[data-testid="login-button"]'
 */
export function sel(tid: string): string {
  return `[data-testid="${tid}"]`;
}
