"use client";

const DASH = "—";

/**
 * Size + colour picker. Rendered twice on the product page: under the gallery
 * (idPrefix "") and inside the quick-order form (idPrefix "qo-"). Both copies
 * are controlled by the same parent state, so they always show the same choice.
 * Ids keep static's names for the first copy (#size-option-section, ...).
 */
export function VariantPicker({ idPrefix = "", sizes, colors, size, color, error, onSize, onColor }) {
  const sizeLabelId = `${idPrefix}size-label`;
  const colorLabelId = `${idPrefix}color-label`;
  return (
    <>
      {sizes.length > 0 && (
        <div className={`pi-option-section${error.size ? " error" : ""}`} id={`${idPrefix}size-option-section`}>
          <div className="pi-option-label" id={sizeLabelId}>المقاس: <span>{size || DASH}</span></div>
          <div className="pi-size-btns" role="group" aria-labelledby={sizeLabelId}>
            {sizes.map((s) => (
              <button
                key={s.name}
                type="button"
                className={`size-btn${size === s.name ? " active" : ""}`}
                aria-pressed={size === s.name}
                onClick={() => onSize(s.name)}
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {colors.length > 0 && (
        <div className={`pi-option-section${error.color ? " error" : ""}`} id={`${idPrefix}color-option-section`}>
          <div className="pi-option-label" id={colorLabelId}>اللون: <span>{color?.name || DASH}</span></div>
          <div className="pi-color-swatches" role="group" aria-labelledby={colorLabelId}>
            {colors.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`color-swatch${color?.id === c.id ? " active" : ""}`}
                title={c.name_ar}
                aria-label={c.name_ar}
                aria-pressed={color?.id === c.id}
                style={{ background: c.hex || "#ccc" }}
                onClick={() => onColor(c)}
              />
            ))}
          </div>
        </div>
      )}
    </>
  );
}
