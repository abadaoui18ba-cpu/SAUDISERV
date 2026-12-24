import type { Article } from '../types';

export const pricing: Article = {
  slug: 'how-to-price-a-thobe',
  topic: 'shop',
  published: '2026-12-24',
  updated: '2026-12-24',
  ar: {
    title: 'كيف تسعّر الثوب في محل الخياطة: التكلفة والإضافات والعربون',
    description: 'طريقة حساب سعر الثوب من القماش والأجرة ومصاريف المحل، مع سعر الإضافات والاستعجال والعربون. بمثال توضيحي.',
    summary: 'سعر الثوب = تكلفة القماش + أجرة العمل + نصيب القطعة من مصاريف المحل + هامش الربح، ثم أسعار الإضافات. احسب من أرقام محلك الفعلية، لا من سعر الجار.',
    blocks: [
      { h: 'اجمع التكلفة' },
      { ul: ['القماش: ما يستهلكه الثوب فعلاً مع الهدر، لا ثمن المتر وحده.', 'المستلزمات: أزرار، خيوط، حشوة، كيس وعلاقة.', 'العمل: أجرة القص والخياطة والتطريز والكي.', 'المصاريف: الإيجار والرواتب الثابتة والكهرباء مقسومة على عدد الأثواب الشهري.'] },
      { h: 'مثال توضيحي بأرقام افتراضية' },
      { table: { head: ['البند', 'ريال'], rows: [['قماش', '60'], ['مستلزمات', '10'], ['أجرة العمل', '50'], ['نصيب المصاريف', '40'], ['التكلفة', '160'], ['هامش الربح', '70'], ['السعر', '230']] } },
      { p: 'هذه الأرقام للشرح فقط وليست متوسط السوق. ضع أرقامك.' },
      { h: 'الإضافات والاستعجال والعربون' },
      { ul: ['اجعل لكل إضافة سعراً ظاهراً: التطريز، الأزرار الخاصة، الحروف.', 'سعّر الاستعجال زيادة واضحة، وضع له حداً يومياً.', 'خذ عربوناً عند الطلب يغطي القماش على الأقل.', 'إن كنت مسجلاً في الضريبة فاذكر أن السعر شامل 15%.'] },
    ],
    faq: [
      { q: 'كم سعر تفصيل الثوب؟', a: 'لا يوجد سعر موحد: يختلف بحسب القماش والمدينة والتطريز وسرعة التسليم. احسب تكلفتك ثم أضف هامشك.' },
      { q: 'كم العربون المناسب؟', a: 'لا توجد نسبة ملزمة. المهم أن يغطي ما ستخسره لو لم يعد العميل، وأن يُكتب على الإيصال. خيط يبدأ بعربون 50% ويمكنك تغييره.' },
    ],
  },
  en: {
    title: 'How to price a thobe: cost, extras and the deposit',
    description: 'Work out a thobe’s price from cloth, labour and shop costs, then extras, rush and deposit. With a worked example.',
    summary: 'A thobe’s price = cloth + labour + its share of shop costs + margin, then the extras. Work from your own shop’s real figures, not the neighbour’s price.',
    blocks: [
      { h: 'Add up the cost' },
      { ul: ['Cloth: what a thobe really uses, waste included, not only the price per metre.', 'Supplies: buttons, thread, interfacing, bag and hanger.', 'Labour: cutting, sewing, embroidery and ironing.', 'Overheads: rent, fixed salaries and power divided by thobes a month.'] },
      { h: 'A worked example with made-up figures' },
      { table: { head: ['Item', 'SAR'], rows: [['Cloth', '60'], ['Supplies', '10'], ['Labour', '50'], ['Share of overheads', '40'], ['Cost', '160'], ['Margin', '70'], ['Price', '230']] } },
      { p: 'These figures only illustrate the method and are not a market average. Use your own.' },
      { h: 'Extras, rush and deposit' },
      { ul: ['Give each extra a visible price: embroidery, special buttons, monogram.', 'Charge clearly more for rush work, and cap it per day.', 'Take a deposit with the order that at least covers the cloth.', 'If you are VAT-registered, say the price includes 15%.'] },
    ],
    faq: [
      { q: 'How much does it cost to have a thobe tailored?', a: 'There is no single price: it depends on cloth, city, embroidery and speed. Work out your cost, then add your margin.' },
      { q: 'What deposit should a tailor take?', a: 'There is no set share. It should cover what you lose if the customer never returns, and be written on the receipt. Khayt starts at 50%, and you can change it.' },
    ],
  },
};
