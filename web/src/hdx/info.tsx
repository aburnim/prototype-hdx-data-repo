import { type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// Short labels on the page; the explanation sits behind an (i) icon, shown on hover, focus
// or tap. The bubble is rendered at the page level (a portal) and placed inside the window,
// so table scroll areas and the page edge never cut it off.
//
// Accessibility (WCAG 1.4.13, 4.1.2): the bubble can be hovered without closing, Escape closes
// it, it is linked to its button with aria-describedby so screen readers read it, and the
// button's target is 24 px although the icon stays small.

const MARGIN = 8;
const CLOSE_DELAY = 150; // ms: time to move the pointer from the button onto the bubble

export function Info({ children, label = "More information", wide = false }: { children: ReactNode; label?: string; wide?: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const show = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    setOpen(true);
  }, []);
  const hideSoon = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false), CLOSE_DELAY);
  }, []);
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  useLayoutEffect(() => {
    if (!open || !btn.current || !tip.current) return;
    const b = btn.current.getBoundingClientRect();
    const t = tip.current.getBoundingClientRect();
    const left = Math.max(MARGIN, Math.min(b.left + b.width / 2 - t.width / 2, window.innerWidth - t.width - MARGIN));
    const below = b.bottom + 6;
    const above = b.top - 6 - t.height;
    const top = below + t.height > window.innerHeight - MARGIN && above > MARGIN ? above : below;
    setPos({ left, top });
  }, [open]);

  // a fixed bubble would drift on scroll; close it instead. Escape closes it from anywhere.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span className="relative inline-flex align-middle">
      <button ref={btn} type="button" aria-label={label} aria-expanded={open} aria-describedby={open ? id : undefined}
        onMouseEnter={show} onMouseLeave={hideSoon}
        onFocus={show} onBlur={hideSoon} onClick={show}
        className="group -m-[4.5px] inline-grid h-6 w-6 place-items-center rounded-full focus:outline-none">
        <span className="inline-grid h-[15px] w-[15px] place-items-center rounded-full border border-line-strong text-ink-muted group-hover:border-accent group-hover:text-accent group-focus-visible:border-accent group-focus-visible:text-accent group-focus-visible:shadow-ring-accent">
          <svg viewBox="0 0 16 16" width="9" height="9" aria-hidden="true">
            <circle cx="8" cy="3.2" r="1.4" fill="currentColor" />
            <rect x="6.8" y="6" width="2.4" height="8" rx="1" fill="currentColor" />
          </svg>
        </span>
      </button>
      {/* always in the DOM while open so aria-describedby resolves; hoverable so it stays open */}
      {open && createPortal(
        <div ref={tip} id={id} role="tooltip" onMouseEnter={show} onMouseLeave={hideSoon}
          style={{ position: "fixed", left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: wide ? 384 : 288, maxWidth: `calc(100vw - ${2 * MARGIN}px)` }}
          className="z-[1000] rounded-md border border-line bg-white px-2.5 py-2 text-left text-[12.5px] font-normal normal-case leading-snug tracking-normal text-ink-secondary shadow-lg">
          {children}
        </div>,
        document.body,
      )}
    </span>
  );
}

/** a label followed by its (i) explanation */
export function Labeled({ label, children }: { label: ReactNode; children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      {label}
      {children && <Info>{children}</Info>}
    </span>
  );
}
