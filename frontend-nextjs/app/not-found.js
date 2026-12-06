import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { SiteChrome } from "@/components/site-chrome";

export const metadata = { title: { absolute: "الصفحة غير موجودة — Modeline" } };

// The root layout has no chrome, so the 404 page adds it itself.
export default function NotFound() {
  return (
    <SiteChrome>
      <PageShell>
        <p className="mb-3 text-sm font-semibold text-bark">404</p>
        <h1 className="text-3xl font-semibold text-espresso">الصفحة غير موجودة</h1>
        <p className="mt-4 text-warm-gray">قد يكون الرابط غير صحيح أو أن الصفحة نُقلت.</p>
        <Link className="mt-5 text-bark underline-offset-4 hover:underline" href="/">
          العودة إلى الرئيسية
        </Link>
      </PageShell>
    </SiteChrome>
  );
}
