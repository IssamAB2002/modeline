"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { djangoJson } from "@/lib/browser-api";

// Ported from static contact.html + js/contact.js: same fields, labels,
// inline validation messages, and success panel. The six inquiry values are
// the ones Django's ContactMessage accepts.
const INQUIRY_TYPES = [
  ["general", "استفسار عام"],
  ["order", "طلبية"],
  ["custom", "طلب مخصص"],
  ["wholesale", "جملة"],
  ["returns", "إرجاع"],
  ["artisan", "حرفي"],
];

function validate({ name, email, subject, message }) {
  if (name.length < 2) return "يرجى إدخال اسمك الكامل.";
  if (!email.includes("@")) return "يرجى إدخال بريد إلكتروني صحيح.";
  if (subject.length < 3) return "يرجى إدخال موضوع الرسالة.";
  if (message.length < 10) return "يرجى كتابة رسالتك (10 أحرف على الأقل).";
  return "";
}

export function ContactForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const inFlight = useRef(false);

  async function submit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = event.currentTarget;
    const get = (key) => String(form.elements[key]?.value || "").trim();
    const fields = {
      name: get("name"),
      email: get("email"),
      phone: get("phone"),
      subject: get("subject"),
      message: get("message"),
      inquiry_type: get("inquiry_type") || "general",
    };

    const problem = validate(fields);
    setError(problem);
    if (problem) return;

    inFlight.current = true;
    setBusy(true);
    try {
      await djangoJson("/contact/messages/", { method: "POST", body: fields });
      setSent(true);
    } catch (err) {
      // djangoJson throws with status for HTTP errors; no status = network failure.
      setError(err?.status ? "تعذّر إرسال رسالتك. يرجى المحاولة مجدداً." : "خطأ في الاتصال. يرجى المحاولة لاحقاً.");
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="contact-form-wrap">
      <div className="contact-panel-title">أرسل رسالتك</div>

      {sent ? (
        <div className="contact-success" role="status">
          <div className="contact-success-icon" aria-hidden="true">✓</div>
          <h3>تم إرسال رسالتك!</h3>
          <p>سنتواصل معك في أقرب وقت ممكن. شكراً لتواصلك مع Modeline.</p>
          <Link href="/" className="btn-primary">العودة للرئيسية</Link>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <div className="form-group">
            <label className="form-label" htmlFor="field-inquiry">نوع الاستفسار</label>
            <select name="inquiry_type" id="field-inquiry" className="contact-input contact-select" defaultValue="general">
              {INQUIRY_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="field-name">الاسم الكامل *</label>
              <input name="name" id="field-name" className="contact-input" type="text" placeholder="أدخل اسمك" autoComplete="name" />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="field-email">البريد الإلكتروني *</label>
              <input name="email" id="field-email" className="contact-input" type="email" placeholder="example@email.com" autoComplete="email" />
            </div>
          </div>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="field-phone">رقم الهاتف</label>
              <input name="phone" id="field-phone" className="contact-input" type="tel" placeholder="0555 123 456" autoComplete="tel" />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="field-subject">الموضوع *</label>
              <input name="subject" id="field-subject" className="contact-input" type="text" placeholder="موضوع رسالتك" />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="field-message">الرسالة *</label>
            <textarea name="message" id="field-message" className="contact-input" rows={6} placeholder="اكتب رسالتك هنا…" />
          </div>

          {error && <div className="contact-error" role="alert">{error}</div>}

          <button type="submit" className="contact-submit-btn" disabled={busy}>
            {busy ? "…" : "إرسال الرسالة"}
          </button>
        </form>
      )}
    </div>
  );
}
