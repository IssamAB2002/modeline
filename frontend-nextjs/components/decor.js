// Section furniture from main.css §7–8, same markup as the static pages.

/** Gold "*" rule between sections. */
export function OrnamentDivider() {
  return (
    <div className="ornament-divider" aria-hidden="true">
      <span className="ornament-sym">*</span>
    </div>
  );
}

/**
 * Eyebrow + title + short rule. Pass the title as children so part of it can
 * be emphasised: <SectionHeader eyebrow="آراء">كلمات من <span>عملائنا</span></SectionHeader>
 */
export function SectionHeader({ eyebrow, children }) {
  return (
    <div className="section-header">
      {eyebrow && <span className="section-eyebrow">{eyebrow}</span>}
      <h2 className="section-title">{children}</h2>
      <div className="section-rule" />
    </div>
  );
}

/** Thin gold line with a centred label, e.g. "✦ قصتنا ✦". */
export function GoldRule({ children }) {
  return (
    <div className="gold-rule">
      <span className="gold-rule-icon">{children}</span>
    </div>
  );
}

/** Centred eyebrow / heading / paragraph block (About, Contact). Title may include a <span>. */
export function IntroStatement({ eyebrow, title, text }) {
  return (
    <div className="intro-statement">
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      {title && <h2>{title}</h2>}
      {text && <p>{text}</p>}
    </div>
  );
}

/** Loading spinner (`.spinner::after`). Use as a Suspense fallback. */
export function Spinner({ label = "جارٍ التحميل…" }) {
  return <div className="spinner" role="status" aria-label={label} />;
}
