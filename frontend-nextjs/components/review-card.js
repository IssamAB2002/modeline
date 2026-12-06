// Store testimonials (Django apps/about Review). Shown without stars — plan §4 Q7 (b).
// Field fallbacks match the static home.js / about.js renderers.
const body = (r) => r.body_ar || r.body || "";
const author = (r) => r.client_name_ar || r.reviewer_name || r.name || "";
const place = (r) => r.location_ar || r.reviewer_location || "";

function formatDate(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("ar-DZ", { year: "numeric", month: "long" });
}

/** About page `.review-card`: quote, name, location, date. */
export function ReviewCard({ review }) {
  return (
    <div className="review-card">
      <p className="review-body">{body(review)}</p>
      <div className="review-footer">
        <div>
          <div className="reviewer-name">{author(review)}</div>
          <span className="reviewer-location">{place(review)}</span>
        </div>
        <div className="review-date">{formatDate(review.created_at)}</div>
      </div>
    </div>
  );
}

/** Home page `.test-card`: quote, name, location. */
export function TestimonialCard({ review }) {
  return (
    <div className="test-card">
      <p className="test-text">&quot;{body(review)}&quot;</p>
      <div className="test-author">{author(review)}</div>
      <div className="test-place">{place(review)}</div>
    </div>
  );
}
