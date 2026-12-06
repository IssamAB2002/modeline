import Link from "next/link";
import { getContactInfoSafe } from "@/lib/settings";

// Markup and classes match static-frontend/js/footer.js; links use the new URLs.
const DEV_URL = "https://www.facebook.com/issam.ab.79393/";

function External({ href, children, ...rest }) {
  return <a href={href || "#"} target="_blank" rel="noopener noreferrer" {...rest}>{children}</a>;
}

export async function SiteFooter() {
  const info = await getContactInfoSafe();
  const fb = info?.facebook_url;
  const ig = info?.instagram_url;
  const wa = info?.whatsapp_url;

  return (
    <footer>
      <div className="footer-credit-top">
        <External href={DEV_URL}>صنع الموقع من طرف Issam AB</External>
      </div>
      <div className="footer-grid">
        <div>
          <div className="footer-brand">
            Modeline
            <span>الأزياء التراثية الجزائرية</span>
          </div>
          <p className="footer-desc">
            متجر عائلي متخصص في الملابس التقليدية الجزائرية الراقية — كل قطعة تحكي قصة.
          </p>
          <div className="footer-socials">
            <External href={fb} aria-label="Facebook">FB</External>
            <External href={ig} aria-label="Instagram">IG</External>
            <External href={wa} aria-label="WhatsApp">WA</External>
          </div>
        </div>

        <div>
          <div className="footer-col-title">التشكيلات</div>
          <ul className="footer-links">
            <li><Link href="/shop?sort=new">وصل حديثاً</Link></li>
            <li><Link href="/shop?sort=bestseller">الأكثر مبيعاً</Link></li>
            <li><Link href="/shop?sort=featured">مميزة</Link></li>
          </ul>
        </div>

        <div>
          <div className="footer-col-title">معلومات</div>
          <ul className="footer-links">
            <li><Link href="/about">قصتنا</Link></li>
            <li><Link href="/about">حرفيونا</Link></li>
            <li><Link href="/about">الأصالة والضمان</Link></li>
            <li><Link href="/about">الشحن والتوصيل</Link></li>
          </ul>
        </div>

        <div>
          <div className="footer-col-title">تواصل</div>
          <ul className="footer-links">
            <li><External href={wa}>واتساب</External></li>
            <li><Link href="/contact">راسلنا</Link></li>
            <li><Link href="/contact">صالات العرض</Link></li>
          </ul>
        </div>
      </div>

      <div className="footer-credit">
        <External href={DEV_URL}>Website Created By Issam AB</External>
      </div>
      <div className="footer-bottom">
        <span>جميع الحقوق محفوظة © {new Date().getFullYear()} Modeline</span>
        <span>حجوط - تيبازة</span>
      </div>
    </footer>
  );
}
