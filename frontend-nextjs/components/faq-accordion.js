"use client";

import { useRef, useState } from "react";

// Static contact.js accordion: one item open at a time; the answer animates
// via max-height set to its content height.
export function FaqAccordion({ faqs }) {
  const [openIndex, setOpenIndex] = useState(-1);
  const inners = useRef([]);

  return (
    <div className="faq-list">
      {faqs.map((faq, i) => {
        const open = openIndex === i;
        const answerId = `faq-answer-${i}`;
        return (
          <div className="faq-item" key={faq.id ?? i}>
            <button
              type="button"
              className="faq-question"
              aria-expanded={open}
              aria-controls={answerId}
              onClick={() => setOpenIndex(open ? -1 : i)}
            >
              <span>{faq.question_ar || faq.question || ""}</span>
              <span className="faq-chevron" aria-hidden="true">›</span>
            </button>
            <div
              className="faq-answer"
              id={answerId}
              role="region"
              style={open ? { maxHeight: `${inners.current[i]?.scrollHeight ?? 200}px` } : undefined}
            >
              <div className="faq-answer-inner" ref={(el) => { inners.current[i] = el; }}>
                {faq.answer_ar || faq.answer || ""}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
