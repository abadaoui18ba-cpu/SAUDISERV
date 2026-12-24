import type { Article } from '../types';

export const fabricChoice: Article = {
  slug: 'choosing-thobe-fabric',
  topic: 'tailoring',
  published: '2026-12-24',
  updated: '2026-12-24',
  ar: {
    title: 'أنواع أقمشة الثياب: أيها للصيف وأيها للشتاء',
    description: 'مقارنة مبسطة بين القطن والمخلوط والساتان والكتان والصوف للثوب الرجالي، وما تسأل عنه العميل قبل الاختيار.',
    summary: 'للصيف يُفضّل الخفيف الذي يتنفس كالقطن ومخلوط الكتان؛ ولقلة الكي تناسب الأقمشة المخلوطة؛ وللشتاء الصوف المخلوط. اختر بحسب الجو وعناية العميل بثوبه وميزانيته.',
    blocks: [
      { table: { head: ['القماش', 'يميزه', 'انتبه إلى'], rows: [['قطن', 'ناعم ويتنفس', 'يتجعد وقد ينكمش'], ['مخلوط (قطن وبوليستر)', 'ثابت وسهل الكي', 'أقل تهوية بحسب نسبة البوليستر'], ['ساتان', 'لمعة للمناسبات', 'يظهر الأثر أسرع'], ['كتان مخلوط', 'خفيف ومنعش', 'تجاعيد ظاهرة'], ['صوف مخلوط', 'دافئ للشتاء', 'يحتاج عناية في الغسيل']] } },
      { h: 'اسأل العميل' },
      { ul: ['لبس يومي أم مناسبة؟', 'يغسله في البيت أم في مغسلة؟', 'يحب القماش ثقيلاً ثابتاً أم خفيفاً؟'] },
    ],
    faq: [
      { q: 'ما أفضل قماش ثوب للصيف؟', a: 'الخفيف جيد التهوية، كالقطن أو مخلوط الكتان. والمخلوط الخفيف خيار عملي لمن يريد أقل تجعّداً.' },
      { q: 'ما أفضل قماش ثوب للشتاء؟', a: 'الصوف المخلوط أو الأقمشة الأثقل، مع ألوان داكنة يفضلها كثيرون في الشتاء.' },
    ],
  },
  en: {
    title: 'Thobe fabrics: which for summer and which for winter',
    description: 'A simple comparison of cotton, blends, satin, linen and wool for men’s thobes, and what to ask a customer before choosing.',
    summary: 'For summer, light breathable cloth such as cotton or a linen blend; for less ironing, a blend; for winter, a wool blend. Choose by the weather, how the customer looks after it and his budget.',
    blocks: [
      { table: { head: ['Cloth', 'Good for', 'Watch for'], rows: [['Cotton', 'Soft and breathable', 'Creases and may shrink'], ['Cotton and polyester blend', 'Holds shape, easy to iron', 'Less airy, depending on the polyester share'], ['Satin finish', 'A sheen for occasions', 'Shows marks sooner'], ['Linen blend', 'Light and cool', 'Visible creases'], ['Wool blend', 'Warm in winter', 'Needs careful washing']] } },
      { h: 'Ask the customer' },
      { ul: ['Daily wear or an occasion?', 'Washed at home or at a laundry?', 'Does he like a heavier, steady cloth or a light one?'] },
    ],
    faq: [
      { q: 'What is the best thobe fabric for summer?', a: 'Light and breathable, such as cotton or a linen blend. A light blend suits someone who wants fewer creases.' },
      { q: 'What is the best thobe fabric for winter?', a: 'A wool blend or a heavier cloth, often in the darker colours many prefer in winter.' },
    ],
  },
};
