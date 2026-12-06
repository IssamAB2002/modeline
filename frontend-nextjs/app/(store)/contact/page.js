import { publicData } from "@/lib/public-data";
import { getSettings, getContactInfoSafe } from "@/lib/settings";
import { PageHero } from "@/components/page-hero";
import { GoldRule, IntroStatement, OrnamentDivider, SectionHeader } from "@/components/decor";
import { ContactForm } from "@/components/contact-form";
import { FaqAccordion } from "@/components/faq-accordion";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "تواصل معنا",
  description: "تواصل مع Modeline — طلبات مخصصة، صالات عرض، وأسئلة عامة.",
  ogDescription: "سواء كنت تسعى لطلب مخصص أو لديك سؤال — نحن هنا.",
});

const asList = (data) => (data === null ? null : Array.isArray(data) ? data : []);
const external = { target: "_blank", rel: "noopener noreferrer" };

function infoRows(info) {
  const rows = [];
  if (info.store_email) rows.push({ icon: "✉", label: "البريد الإلكتروني", value: <a href={`mailto:${info.store_email}`}>{info.store_email}</a> });
  if (info.store_phone) rows.push({ icon: "☎", label: "الهاتف", value: <a href={`tel:${info.store_phone}`}>{info.store_phone}</a> });
  if (info.whatsapp_url) rows.push({ icon: "◈", label: "واتساب", value: <a href={info.whatsapp_url} {...external}>تواصل عبر واتساب</a> });
  if (info.facebook_url) rows.push({ icon: "f", label: "فيسبوك", value: <a href={info.facebook_url} {...external}>صفحتنا على فيسبوك</a> });
  if (info.instagram_url) rows.push({ icon: "◇", label: "إنستغرام", value: <a href={info.instagram_url} {...external}>صفحتنا على إنستغرام</a> });
  const hours = info.store_hours_ar || info.store_hours;
  if (hours) rows.push({ icon: "◎", label: "أوقات العمل", value: hours });
  return rows;
}

// Markup follows static-frontend/contact.html + js/contact.js.
export default async function ContactPage() {
  const [s, info, showroomsData, faqsData] = await Promise.all([
    getSettings(),
    getContactInfoSafe(),
    publicData("/contact/showrooms/", null),
    publicData("/contact/faqs/", null),
  ]);
  const showrooms = asList(showroomsData);
  const faqs = asList(faqsData);

  return (
    <div className="page-contact">
      <PageHero
        crumb="تواصل معنا"
        title={s.contact_hero_title_main}
        emphasis={s.contact_hero_title_emphasis}
        subtitle={s.contact_hero_subtitle}
      />

      <GoldRule>✦ راسلنا ✦</GoldRule>

      <IntroStatement
        title={<>{s.contact_intro_title_main} <span>{s.contact_intro_title_emphasis}</span></>}
        text={s.contact_intro_text}
      />

      <div className="contact-layout">
        <ContactForm />
        <div className="contact-info">
          {info ? (
            <div className="contact-info-panel">
              <div className="contact-info-title">معلومات التواصل</div>
              <ul className="contact-info-list">
                {infoRows(info).map((row) => (
                  <li className="contact-info-item" key={row.label}>
                    <span className="contact-info-icon" aria-hidden="true">{row.icon}</span>
                    <div>
                      <div className="contact-info-label">{row.label}</div>
                      <div className="contact-info-value">{row.value}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="section-empty-msg">تعذّر تحميل معلومات التواصل.</p>
          )}
        </div>
      </div>

      <OrnamentDivider />
      <SectionHeader eyebrow="حضور فعلي">
        صالات <span>العرض</span>
      </SectionHeader>
      <section className="showrooms-section">
        <div className="showrooms-grid">
          {showrooms === null ? (
            <p className="section-empty-msg">تعذّر تحميل صالات العرض.</p>
          ) : showrooms.length ? (
            showrooms.map((room, i) => (
              <div className="showroom-card" key={room.id ?? i}>
                {room.image_url && (
                  <img className="showroom-img" src={room.image_url} alt={room.name_ar || room.name || ""} loading="lazy" decoding="async" />
                )}
                <div className="showroom-body">
                  <div className="showroom-name">{room.name_ar || room.name || ""}</div>
                  <div className="showroom-address">{room.address_ar || room.address || ""}</div>
                  {room.phone && <div className="showroom-detail"><a href={`tel:${room.phone}`}>{room.phone}</a></div>}
                  {room.hours_ar && <div className="showroom-detail">{room.hours_ar}</div>}
                </div>
              </div>
            ))
          ) : (
            <p className="section-empty-msg">لا توجد صالات عرض بعد.</p>
          )}
        </div>
      </section>

      <OrnamentDivider />
      <SectionHeader eyebrow="أسئلة شائعة">
        الأسئلة <span>المتكررة</span>
      </SectionHeader>
      <section className="faq-section">
        {faqs === null ? (
          <div className="faq-list"><p className="section-empty-msg">تعذّر تحميل الأسئلة الشائعة.</p></div>
        ) : faqs.length ? (
          <FaqAccordion faqs={faqs} />
        ) : (
          <div className="faq-list"><p className="section-empty-msg">لا توجد أسئلة بعد.</p></div>
        )}
      </section>
    </div>
  );
}
