import type { RefObject } from "react";

/**
 * Moves focus to an element once it can take it: mounted and not disabled. The Checkout button is disabled
 * while "Checking…" and is re-rendered after a notice closes, so it may need a moment (NH-17, WCAG 2.4.3).
 */
export function focusWhenReady(ref: RefObject<HTMLElement | null>, tries = 30) {
  const el = ref.current as (HTMLElement & { disabled?: boolean }) | null;
  if (el && el.isConnected && !el.disabled) {
    el.focus();
    return;
  }
  if (tries > 0) window.setTimeout(() => focusWhenReady(ref, tries - 1), 16);
}
