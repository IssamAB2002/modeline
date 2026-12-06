"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { smallestSrcsetUrl } from "@/lib/product";
import { centerThumb } from "@/lib/scroll";

const LIGHTBOX_SIZES = "(max-width: 820px) 100vw, 90vw";
const HISTORY_KEY = "mlLightbox";

/**
 * Full-screen product image viewer (images only; the video stays in the page
 * gallery). Closes on ✕, a tap on the dark background, Esc, or the browser/phone
 * back button. Controlled: `position` is the index into `images`, and `onPosition`
 * reports moves so the page gallery stays on the last image viewed.
 */
export function ImageLightbox({ images, position, onPosition, onClose }) {
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const count = images.length;
  const multiple = count > 1;
  const current = images[position] || images[0];

  const go = (next) => { if (next >= 0 && next < count && next !== position) onPosition(next); };
  const goRef = useRef(go);
  goRef.current = go;
  const positionRef = useRef(position);
  positionRef.current = position;

  // Back button closes the viewer: add a history entry on open and close on
  // popstate. Closing any other way calls history.back() so the entry doesn't
  // stay behind. The check on history.state keeps React Strict Mode's double
  // effect run (dev only) from adding two entries.
  useEffect(() => {
    if (!window.history.state?.[HISTORY_KEY]) {
      window.history.pushState({ ...window.history.state, [HISTORY_KEY]: true }, "");
    }
    const onPop = () => onCloseRef.current();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const requestClose = () => {
    if (window.history.state?.[HISTORY_KEY]) window.history.back(); // popstate -> onClose
    else onCloseRef.current();
  };
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  // Lock page scroll, move focus in, and give focus back on close.
  useEffect(() => {
    const previous = document.activeElement;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      root.style.overflow = overflow;
      if (previous && typeof previous.focus === "function") previous.focus({ preventScroll: true });
    };
  }, []);

  // Esc, arrow keys (RTL: → is previous, as in the page gallery) and a Tab focus trap.
  useEffect(() => {
    function onKey(event) {
      if (event.key === "Escape") { event.preventDefault(); requestCloseRef.current(); return; }
      if (event.key === "ArrowRight") { event.preventDefault(); goRef.current(positionRef.current - 1); return; }
      if (event.key === "ArrowLeft") { event.preventDefault(); goRef.current(positionRef.current + 1); return; }
      if (event.key === "Tab" && dialogRef.current) {
        const focusable = [...dialogRef.current.querySelectorAll("button:not([disabled]), [tabindex='0']")]
          .filter((el) => el.offsetParent !== null);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Swipe between images. Two-finger gestures (pinch) are left to the browser.
  const stageRef = useRef(null);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !multiple) return undefined;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    const onStart = (event) => {
      tracking = event.touches.length === 1;
      if (tracking) { startX = event.touches[0].clientX; startY = event.touches[0].clientY; }
    };
    const onEnd = (event) => {
      if (!tracking) return;
      tracking = false;
      const dx = event.changedTouches[0].clientX - startX;
      const dy = event.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
        event.preventDefault(); // a swipe must not also count as a background tap
        goRef.current(positionRef.current + (dx < 0 ? 1 : -1));
      }
    };
    stage.addEventListener("touchstart", onStart, { passive: true });
    stage.addEventListener("touchend", onEnd, { passive: false });
    return () => {
      stage.removeEventListener("touchstart", onStart);
      stage.removeEventListener("touchend", onEnd);
    };
  }, [multiple]);

  // Keep the active thumbnail in view (strip scrolls sideways; the page never moves).
  const stripRef = useRef(null);
  useEffect(() => {
    centerThumb(stripRef.current, `[data-pos="${position}"]`);
  }, [position]);

  // A tap on the dark area (not on the image, arrows or thumbnails) closes.
  const closeOnBackdrop = (event) => { if (event.target === event.currentTarget) requestClose(); };

  if (!current) return null;

  return createPortal(
    <div
      ref={dialogRef}
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="عرض صور المنتج"
      onClick={closeOnBackdrop}
    >
      <div className="lightbox-top" onClick={closeOnBackdrop}>
        <div className="lightbox-counter" aria-live="polite">{multiple ? `${position + 1} / ${count}` : ""}</div>
        <button ref={closeRef} type="button" className="lightbox-close" aria-label="إغلاق" onClick={requestClose}>✕</button>
      </div>

      <div ref={stageRef} className="lightbox-stage" onClick={closeOnBackdrop}>
        <picture key={current.url}>
          {current.webpSrcset && <source type="image/webp" srcSet={current.webpSrcset} sizes={LIGHTBOX_SIZES} />}
          {current.fallbackSrcset && <source srcSet={current.fallbackSrcset} sizes={LIGHTBOX_SIZES} />}
          <img className="lightbox-img" src={current.url} alt={current.alt} />
        </picture>

        {multiple && (
          <>
            <button type="button" className="lightbox-arrow lightbox-prev" aria-label="الصورة السابقة" disabled={position === 0} onClick={() => go(position - 1)}>‹</button>
            <button type="button" className="lightbox-arrow lightbox-next" aria-label="الصورة التالية" disabled={position === count - 1} onClick={() => go(position + 1)}>›</button>
          </>
        )}
      </div>

      {multiple && (
        <div ref={stripRef} className="lightbox-thumbs" onClick={closeOnBackdrop}>
          {images.map((image, i) => (
            <button
              key={`${image.url}-${i}`}
              type="button"
              className={`lightbox-thumb${i === position ? " active" : ""}`}
              aria-label={`عرض الصورة ${i + 1}`}
              aria-current={i === position ? "true" : undefined}
              data-pos={i}
              onClick={() => go(i)}
            >
              <img src={smallestSrcsetUrl(image.webpSrcset) || smallestSrcsetUrl(image.fallbackSrcset) || image.url} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
