/**
 * Two class strings the subscription screens' controls share (NH-55 P0, accessibility).
 */

/** The design kit's keyboard focus ring: it shows when a control is reached with the keyboard, never on a tap. */
export const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-shop-ink focus-visible:ring-offset-2";

/**
 * A touch target at least 44px tall for a control drawn shorter, without changing how it looks: an invisible layer,
 * centred on the control, that takes the tap. The control must not set its own `position`.
 */
export const TALL_TARGET = "relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:min-h-full after:-translate-y-1/2 after:content-['']";
