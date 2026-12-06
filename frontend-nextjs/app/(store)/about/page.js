import { publicData } from "@/lib/public-data";
import { getSettings } from "@/lib/settings";
import { PageHero } from "@/components/page-hero";
import { GoldRule, IntroStatement, OrnamentDivider, SectionHeader } from "@/components/decor";
import { ReviewCard } from "@/components/review-card";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "من نحن",
  description: "قصة Modeline — ثلاثة عقود من التفاني في الأزياء التقليدية الجزائرية.",
  ogDescription: "ثلاثة عقود من التفاني في الأزياء التقليدية الجزائرية.",
});

// Markup follows static-frontend/about.html + js/about.js, without the rating
// summary, review form and stars (plan §4 Q7 = b).
export default async function AboutPage() {
  const [s, principlesData, reviewsData] = await Promise.all([
    getSettings(),
    publicData("/about/principles/", null),
    publicData("/about/reviews/", null),
  ]);
  // null = Django unreachable (error message); otherwise always an array.
  const principles = principlesData === null ? null : Array.isArray(principlesData) ? principlesData : [];
  const reviews = reviewsData === null ? null : Array.isArray(reviewsData) ? reviewsData : [];
  const storyImage = s.about_story_image_full_url || s.about_story_image_url;
  const paragraphs = [s.about_story_paragraph_1, s.about_story_paragraph_2, s.about_story_paragraph_3].filter(Boolean);
  const stats = [1, 2, 3, 4].map((n) => ({ value: s[`about_stat_${n}_value`], label: s[`about_stat_${n}_label`] }));

  return (
    <div className="page-about">
      <PageHero
        crumb="من نحن"
        title={s.about_hero_title_main}
        emphasis={s.about_hero_title_emphasis}
        subtitle={s.about_hero_subtitle}
      />

      <IntroStatement eyebrow={s.about_intro_eyebrow} title={s.about_intro_title} text={s.about_intro_text} />

      <GoldRule>✦ قصتنا ✦</GoldRule>

      <div className="story-section" id="story">
        <div className="story-img">
          <div className="story-img-frame">
            <img src={storyImage} alt="قصة Modeline" loading="lazy" decoding="async" />
            {s.about_story_image_label && <div className="story-img-label">{s.about_story_image_label}</div>}
          </div>
        </div>
        <div className="story-text">
          <div className="story-eyebrow">قصة المتجر</div>
          <h2 className="story-title">
            {s.about_story_title_main} <span>{s.about_story_title_emphasis}</span>
          </h2>
          {paragraphs.map((text, i) => <p key={i}>{text}</p>)}
        </div>
      </div>

      <div className="stats-row">
        {stats.map((stat, i) => (
          <div className="stat-item" key={i}>
            <div className="stat-value">{stat.value}</div>
            <div className="stat-label">{stat.label}</div>
          </div>
        ))}
      </div>

      <OrnamentDivider />
      <SectionHeader eyebrow="قيمنا">
        مبادئنا <span>الأساسية</span>
      </SectionHeader>
      <div className="pillars-section">
        <div className="pillars-grid">
          {principles === null ? (
            <p className="section-empty-msg">تعذّر تحميل المبادئ.</p>
          ) : principles.length ? (
            principles.map((p, i) => (
              <div className="pillar-card" key={p.id ?? i}>
                <div className="pillar-icon">{p.icon || "✦"}</div>
                <h3 className="pillar-title">{p.title_ar || p.title || ""}</h3>
                <p className="pillar-desc">{p.body_ar || p.description_ar || p.description || ""}</p>
              </div>
            ))
          ) : (
            <p className="section-empty-msg">لا توجد مبادئ بعد.</p>
          )}
        </div>
      </div>

      <OrnamentDivider />
      <section className="reviews-section" id="reviews">
        <div className="reviews-intro reviews-intro--text-only">
          <div className="reviews-left">
            <span className="section-eyebrow">أصوات العملاء</span>
            <h2>كلمات من <span>يتسوقون معنا</span></h2>
            <p>كل مراجعة صادرة عن عميل موثّق. نشاركها كما وردت — الثناء والاقتراحات على السواء — لأن الثقة لم تُبنَ إلا في النور.</p>
          </div>
        </div>
        <div className="reviews-grid">
          {reviews === null ? (
            <p className="section-empty-msg">تعذّر تحميل التقييمات.</p>
          ) : reviews.length ? (
            reviews.map((review, i) => <ReviewCard key={review.id ?? i} review={review} />)
          ) : (
            <p className="section-empty-msg">لا توجد مراجعات بعد.</p>
          )}
        </div>
      </section>
    </div>
  );
}
