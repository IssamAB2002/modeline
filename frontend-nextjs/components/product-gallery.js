"use client";

import { useEffect, useRef, useState } from "react";
import { ImageLightbox } from "@/components/image-lightbox";
import { BADGE_AR, GALLERY_SIZES, smallestSrcsetUrl } from "@/lib/product";
import { centerThumb } from "@/lib/scroll";

/**
 * Product image slider, ported from static product.js _initSlider:
 * counter, prev/next arrows, swipe, arrow keys, hints, inline video slide
 * with a mute toggle, and a thumb strip. Clicking an image opens the
 * full-screen viewer (replaces static's click-to-zoom).
 * Controlled: the parent owns `index` so a colour pick can jump to its image.
 */
export function ProductGallery({ slides, index, onIndex, badge }) {
  const wrapRef = useRef(null);
  const videoRef = useRef(null);
  const stripRef = useRef(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const viewerOpenRef = useRef(false);
  viewerOpenRef.current = viewerOpen;
  const [muted, setMuted] = useState(true);
  const [videoLoaded, setVideoLoaded] = useState(false);

  const count = slides.length;
  const current = slides[index] || null;
  const videoActive = current?.type === "video";
  // The <img> shows the current image slide; while the video is active it
  // stays mounted (hidden) on the first image so switching back is instant.
  const shownImage = current?.type === "image" ? current : slides.find((s) => s.type === "image") || null;
  const videoSlide = slides.find((s) => s.type === "video") || null;
  const multiple = count > 1;

  // The viewer shows image slides only; map between its positions and slide indexes.
  const imageSlides = slides
    .map((slide, slideIndex) => ({ ...slide, slideIndex }))
    .filter((slide) => slide.type === "image");
  const viewerPosition = Math.max(0, imageSlides.findIndex((s) => s.slideIndex === index));
  const canOpenViewer = !videoActive && Boolean(shownImage) && imageSlides.length > 0;

  const go =(next) => onIndex(Math.max(0, Math.min(next, count - 1)));
  const goRef = useRef(go);
  goRef.current = go;
  const indexRef = useRef(index);
  indexRef.current = index;

  // Play the video while its slide is active; pause and rewind when leaving it.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (videoActive) {
      if (!videoLoaded) setVideoLoaded(true); // lazy: only fetch once the slide is shown
      video.muted = muted;
      video.play().catch(() => {});
    } else if (!video.paused || video.currentTime) {
      video.pause();
      video.currentTime = 0;
    }
  }, [videoActive, videoLoaded, muted]);

  // Keep the active thumb visible (after the first render only). Scrolls the
  // strip sideways only: scrollIntoView would also scroll the page up to the
  // strip, e.g. when a colour picked in the checkout switches the image.
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    centerThumb(stripRef.current, `[data-idx="${index}"]`);
  }, [index]);

  // Arrow keys (RTL: → is previous). Ignored while typing in a form field, and
  // while the viewer is open (it handles its own arrow keys).
  useEffect(() => {
    if (!multiple) return undefined;
    function onKey(event) {
      if (viewerOpenRef.current) return;
      if (event.target.closest?.("input, select, textarea, [contenteditable]")) return;
      if (event.key === "ArrowRight") goRef.current(indexRef.current - 1);
      if (event.key === "ArrowLeft") goRef.current(indexRef.current + 1);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [multiple]);

  // Swipe. touchend must be non-passive so a swipe doesn't also open the viewer.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !multiple) return undefined;
    let startX = 0;
    let startY = 0;
    const onStart = (event) => { startX = event.touches[0].clientX; startY = event.touches[0].clientY; };
    const onEnd = (event) => {
      const dx = event.changedTouches[0].clientX - startX;
      const dy = event.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
        event.preventDefault();
        goRef.current(indexRef.current + (dx < 0 ? 1 : -1));
      }
    };
    wrap.addEventListener("touchstart", onStart, { passive: true });
    wrap.addEventListener("touchend", onEnd, { passive: false });
    return () => {
      wrap.removeEventListener("touchstart", onStart);
      wrap.removeEventListener("touchend", onEnd);
    };
  }, [multiple]);

  function toggleMute(event) {
    event.stopPropagation();
    const next = !muted;
    setMuted(next);
    if (videoRef.current) {
      videoRef.current.muted = next;
      if (!next) videoRef.current.play().catch(() => {});
    }
  }

  const arrow = (delta) => (event) => { event.stopPropagation(); go(index + delta); };

  return (
    <div className="slider-wrap" id="slider-wrap">
      <div
        ref={wrapRef}
        className={`main-image-wrap${videoActive ? " video-active" : ""}`}
        id="main-image-wrap"
        {...(canOpenViewer ? { role: "button", tabIndex: 0, "aria-label": "عرض الصورة كاملة", "aria-haspopup": "dialog" } : {})}
        onClick={() => { if (canOpenViewer) setViewerOpen(true); }}
        onKeyDown={(e) => {
          if (canOpenViewer && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            setViewerOpen(true);
          }
        }}
      >
        {shownImage ? (
          <picture>
            {shownImage.webpSrcset && <source type="image/webp" srcSet={shownImage.webpSrcset} sizes={GALLERY_SIZES} />}
            {shownImage.fallbackSrcset && <source srcSet={shownImage.fallbackSrcset} sizes={GALLERY_SIZES} />}
            <img
              id="main-img"
              className={videoActive ? "hidden" : undefined}
              src={shownImage.url}
              alt={shownImage.alt}
              {...(index === 0 && !videoActive ? { fetchPriority: "high" } : { loading: videoActive ? "lazy" : undefined })}
            />
          </picture>
        ) : !videoSlide ? (
          <div id="main-img" className="img-placeholder" />
        ) : null}

        {videoSlide && (
          <video
            ref={videoRef}
            id="main-video"
            className={videoActive ? undefined : "hidden"}
            src={videoLoaded ? videoSlide.url : undefined}
            poster={videoSlide.poster || undefined}
            playsInline
            loop
            muted
            preload="metadata"
          />
        )}
        {videoSlide && (
          <button
            type="button"
            className={`video-mute-btn${videoActive ? "" : " hidden"}${muted ? "" : " unmuted"}`}
            aria-label={muted ? "تفعيل الصوت" : "كتم الصوت"}
            onClick={toggleMute}
          >
            {muted ? "🔇" : "🔊"}
          </button>
        )}

        {badge && <span className={`main-badge badge-${badge}`}>{BADGE_AR[badge] ?? badge}</span>}
        <div className="img-counter" aria-live="polite">{multiple ? `${index + 1} / ${count}` : ""}</div>
        <div className="view-hint" aria-hidden="true">انقر لعرض الصورة</div>
        <div className={`drag-hint${multiple ? "" : " hidden"}`} aria-hidden="true">اسحب لتغيير الصورة</div>
        <button type="button" className={`slider-arrow arrow-prev${multiple ? "" : " hidden"}`} aria-label="الصورة السابقة" onClick={arrow(-1)}>‹</button>
        <button type="button" className={`slider-arrow arrow-next${multiple ? "" : " hidden"}`} aria-label="الصورة التالية" onClick={arrow(1)}>›</button>
      </div>

      <div className="thumb-strip" ref={stripRef}>
        {multiple && slides.map((slide, i) => {
          const label = `عرض ${slide.type === "video" ? "الفيديو" : `الصورة ${i + 1}`}`;
          if (slide.type === "video") {
            return (
              <span
                key="video"
                role="button"
                tabIndex={0}
                aria-label={label}
                className={`thumb thumb-video${i === index ? " active" : ""}`}
                data-idx={i}
                onClick={() => go(i)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(i); } }}
              >
                {slide.poster && <img src={slide.poster} alt="" loading="lazy" fetchPriority="low" />}
                <span className="thumb-play-icon" aria-hidden="true">▶</span>
              </span>
            );
          }
          const src = smallestSrcsetUrl(slide.webpSrcset) || smallestSrcsetUrl(slide.fallbackSrcset) || slide.url;
          return (
            <img
              key={`${slide.url}-${i}`}
              className={`thumb${i === index ? " active" : ""}`}
              src={src}
              alt={slide.alt}
              loading="lazy"
              // Near the fold, so "lazy" alone still fetches them during the
              // main photo's download. Low priority lets the photo go first.
              fetchPriority="low"
              role="button"
              tabIndex={0}
              aria-label={label}
              data-idx={i}
              onClick={() => go(i)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(i); } }}
            />
          );
        })}
      </div>

      {viewerOpen && (
        <ImageLightbox
          images={imageSlides}
          position={viewerPosition}
          onPosition={(pos) => onIndex(imageSlides[pos].slideIndex)}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </div>
  );
}
