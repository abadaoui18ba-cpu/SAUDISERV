import type { Article } from '../types';

export const fabricAmount: Article = {
  slug: 'how-much-fabric-does-a-thobe-need',
  topic: 'tailoring',
  published: '2026-12-24',
  updated: '2026-12-24',
  ar: {
    title: 'كم متر قماش يحتاج الثوب؟ ما يحدد الكمية وكيف تحسبها لمحلك',
    description: 'كمية قماش الثوب تتغير بالطول وعرض القماش والقصّة. طريقة عملية لحساب استهلاك محلك وتقليل الهدر.',
    summary: 'لا يوجد رقم واحد: تتغير الكمية بطول العميل، وعرض القماش، واتساع القصّة، ونقشة القماش، وتفاصيل التصميم. احسبها من قصّتك (الباترون) على العرض المستخدم، ثم سجّل الاستهلاك الفعلي لكل مقاس.',
    blocks: [
      { h: 'ما الذي يغيّر الكمية؟' },
      { table: { head: ['العامل', 'أثره'], rows: [['طول العميل وطول الكم', 'كلما زاد زاد القماش'], ['عرض القماش', 'الأعرض يحتاج أمتاراً أقل غالباً'], ['القصّة', 'الواسعة تحتاج أكثر'], ['الخطوط والنقوش', 'مطابقتها تزيد الهدر'], ['الانكماش', 'القطن قد ينكمش، فيلزم هامش']] } },
      { h: 'احسبها لمحلك' },
      { ol: ['افرد قطع الباترون على قماش بالعرض الذي تشتريه.', 'قِس الطول المستهلك، وأضف هامش الخياطة والانكماش.', 'كرّر لثلاثة مقاسات: صغير ومتوسط وكبير.', 'سجّل المستهلك فعلاً في كل طلب شهراً، وعدّل جدولك.'] },
    ],
    faq: [
      { q: 'كم متر قماش أشتري لتفصيل ثوب؟', a: 'اسأل خياطك قبل الشراء واذكر له طولك وعرض القماش؛ فالعرض وحده يغيّر الكمية كثيراً.' },
      { q: 'كيف أقلل هدر القماش؟', a: 'باختيار عرض مناسب، وترتيب القطع قبل القص، وقص أكثر من ثوب من القماش نفسه معاً حين يمكن.' },
    ],
  },
  en: {
    title: 'How much fabric does a thobe need? What decides it, and how to work it out',
    description: 'Fabric for a thobe changes with height, cloth width and fit. A practical way to work out your shop’s consumption and cut waste.',
    summary: 'There is no single figure: it changes with the customer’s height, the cloth’s width, how loose the cut is, the pattern of the cloth and design details. Lay your own pattern on the width you buy, then record what each size really uses.',
    blocks: [
      { h: 'What changes the amount?' },
      { table: { head: ['Factor', 'Effect'], rows: [['Height and sleeve length', 'More length, more cloth'], ['Cloth width', 'Wider cloth mostly needs fewer metres'], ['Fit', 'A loose cut takes more'], ['Stripes and patterns', 'Matching them adds waste'], ['Shrinkage', 'Cotton may shrink, so leave an allowance']] } },
      { h: 'Work it out for your shop' },
      { ol: ['Lay the pattern pieces on cloth of the width you buy.', 'Measure the length used, and add seam and shrinkage allowances.', 'Repeat for three sizes: small, medium and large.', 'Record real use on each order for a month, and correct your table.'] },
    ],
    faq: [
      { q: 'How many metres should I buy for a thobe?', a: 'Ask your tailor before buying, with your height and the cloth’s width; the width alone changes the amount a lot.' },
      { q: 'How can a shop waste less cloth?', a: 'Choose a suitable width, plan the layout before cutting, and cut several thobes of one cloth together where possible.' },
    ],
  },
};
