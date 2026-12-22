'use client';

import './globals.css';

/**
 * The last resort: Khayt couldn't make even the page's frame, so there is no language to read and
 * no texts to load. It says the same thing in Arabic then in English, and loads the page afresh.
 */
export default function GlobalErrorPage() {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <title>خيط · Khayt</title>
      </head>
      <body>
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-6 p-6">
          <section className="flex flex-col items-start gap-3">
            <h1 className="k-title m-0 text-[28px] font-semibold">تعذّر فتح الصفحة</h1>
            <p className="m-0 text-muted">حدث خطأ غير متوقع. ما حُفظ قبله ما زال محفوظاً. حدّث الصفحة، وإن تكرر الخطأ فعُد بعد دقائق.</p>
            <Reload>حدّث الصفحة</Reload>
          </section>
          <section lang="en" dir="ltr" className="flex w-full flex-col items-start gap-3 border-t border-line pt-6">
            <h2 className="k-title m-0 text-[22px] font-semibold">The page couldn’t open</h2>
            <p className="m-0 text-muted">Something unexpected went wrong. What was saved before it is still saved. Reload the page, and if it happens again, come back in a few minutes.</p>
            <Reload>Reload the page</Reload>
          </section>
        </main>
      </body>
    </html>
  );
}

function Reload({ children }: { children: string }) {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="inline-flex min-h-11 cursor-pointer items-center rounded-full border-0 bg-ink px-[18px] font-semibold text-bg"
    >
      {children}
    </button>
  );
}
