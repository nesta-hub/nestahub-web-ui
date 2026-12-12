import { useRef, type ReactNode } from "react";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { FOCUS_RING } from "./a11y";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  /** A line under the title. */
  subtitle?: string;
  children: ReactNode;
  /** Pinned under the content (the Save button). */
  footer?: ReactNode;
  /** Something above the title: the item's picture and name. */
  header?: ReactNode;
}

/**
 * A bottom drawer in the subscription style: no X and no back arrow, tap outside or drag
 * down to close. One drawer holds a whole flow, with its content swapping inside it.
 *
 * A modal dialog for the keyboard and screen readers (D10): named by its title, `aria-modal`, and focus moves onto
 * the sheet itself when it opens (vaul leaves it on the page behind), so Tab starts inside and the sheet is announced,
 * without focusing a field and bringing up the phone's keyboard. Escape closes it and focus goes back to the button
 * that opened it.
 */
export function BottomSheet({ open, onClose, title, subtitle, children, footer, header }: Props) {
  const sheetRef = useRef<HTMLDivElement>(null);
  // What had focus before the sheet took it: the button that opened it. Radix would return focus to its own
  // DialogTrigger, which these sheets do not use, so it would land on the page instead.
  const returnFocusTo = useRef<HTMLElement | null>(null);
  return (
    <Drawer open={open} onOpenChange={(next) => !next && onClose()}>
      <DrawerContent
        ref={sheetRef}
        aria-modal="true"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          returnFocusTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          sheetRef.current?.focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (returnFocusTo.current?.isConnected) returnFocusTo.current.focus();
          returnFocusTo.current = null;
        }}
        className="max-h-[92%] rounded-t-[28px] border-0 bg-shop-cream text-shop-ink shadow-[0_-16px_40px_-12px_rgba(51,38,28,0.4)]"
        handleClassName="mx-auto mb-3.5 mt-2.5 h-1 w-10 shrink-0 rounded-[2px] bg-[#D5CCC1]"
      >
        <div className="px-5">
          {header}
          <DrawerTitle className={header ? "sr-only" : "text-[20px] font-bold leading-[25px] tracking-[-0.01em]"}>{title}</DrawerTitle>
          {subtitle ? (
            <DrawerDescription className="text-[12.5px] leading-[17px] text-shop-muted">{subtitle}</DrawerDescription>
          ) : (
            <DrawerDescription className="sr-only">{title}</DrawerDescription>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-2 pt-2">{children}</div>
        {footer && <div className="border-t border-[#EEE8E1] px-5 pb-[22px] pt-3">{footer}</div>}
        {!footer && <div className="h-4" />}
      </DrawerContent>
    </Drawer>
  );
}

/** The big rounded button the drawers end with. */
export function BigButton({
  children,
  onClick,
  disabled,
  tone = "ink",
  busy,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: "ink" | "danger";
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      className={`flex w-full items-center justify-center text-[15px] font-bold text-shop-cream disabled:opacity-50 ${FOCUS_RING} ${tone === "danger" ? "h-[52px] rounded-[26px] bg-[#9A4A3A]" : "h-14 rounded-[28px] bg-shop-cta hover:bg-shop-cta-hover"}`}
    >
      {busy ? "One moment…" : children}
    </button>
  );
}

/** A quiet text button under a big one: "Never mind". */
export function TextButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`mt-0.5 flex h-12 w-full items-center justify-center rounded-full text-[14px] font-semibold text-shop-brown ${FOCUS_RING}`}>
      {children}
    </button>
  );
}

/** A row in a drawer's menu: a round icon, a label (and maybe a line under it), what it is now, and a chevron. */
export function MenuRow({
  icon,
  label,
  sub,
  detail,
  onClick,
  danger,
}: {
  icon: ReactNode;
  label: string;
  /** A second, lighter line under the label: what it is now, when that is too long for the right-hand side. */
  sub?: string;
  detail?: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-3 border-b border-[#EEE8E1] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-shop-ink ${sub ? "min-h-[60px] py-2.5" : "h-[60px]"} ${danger ? "text-[#9A4A3A]" : "text-shop-ink"}`}
    >
      <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EFEAE4] ${danger ? "" : "text-shop-brown"}`}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold leading-5">{label}</span>
        {sub && <span className="mt-0.5 block truncate text-[13px] font-semibold leading-[18px] text-[#6B5F55]">{sub}</span>}
      </span>
      {detail && <span className="max-w-[40%] truncate text-[13px] font-semibold leading-[18px] text-[#6B5F55]">{detail}</span>}
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9A8F85" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
        <path d="m9 18 6-6-6-6" />
      </svg>
    </button>
  );
}
