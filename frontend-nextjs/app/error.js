"use client";

export default function Error({ reset }) {
  return (
    <main className="grid min-h-[65vh] content-center justify-items-start px-4 py-16 sm:px-8 lg:px-[8vw]">
      <h1 className="text-3xl font-semibold text-espresso">حدث خطأ غير متوقع</h1>
      <p className="mt-4 text-warm-gray">تعذر تحميل هذه الصفحة. يرجى المحاولة مرة أخرى.</p>
      <button className="mt-5 cursor-pointer rounded border border-bark bg-bark px-5 py-2.5 text-white" onClick={() => reset()}>
        إعادة المحاولة
      </button>
    </main>
  );
}
