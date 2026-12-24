import type { Article } from '../types';

export const workshop: Article = {
  slug: 'managing-a-tailoring-workshop',
  topic: 'shop',
  published: '2026-12-24',
  updated: '2026-12-24',
  ar: {
    title: 'إدارة ورشة الخياطة: من الدفتر إلى متابعة كل قطعة',
    description: 'مراحل الطلب في ورشة الثياب، وكيف تعرف مكان كل قطعة ومن عنده، وتقلل إعادة العمل والتأخير.',
    blocks: [
      { p: 'السؤال الذي يتكرر في كل محل: «ثوبي وين وصل؟». إذا كان الجواب يحتاج مكالمة للورشة، فالمتابعة هي المشكلة لا الخياطة.' },
      { h: 'ثبّت المراحل' },
      { ol: ['استلام الطلب', 'القص', 'الخياطة', 'التطريز (إن وجد)', 'التشطيب والكي', 'فحص الجودة', 'جاهز', 'التسليم'] },
      { p: 'لكل مرحلة شخص مسؤول، ولا تنتقل القطعة إلا بتسجيل. بهذا تعرف أين تتراكم القطع.' },
      { h: 'ورقة لا تُقرأ خطأً' },
      { ul: ['رقم الطلب وموعد التسليم بخط واضح.', 'المقاسات كلها، لا «مثل المرة السابقة».', 'رموز الياقة والجبزور والأكمام والجيوب واللون والأزرار.'] },
      { h: 'سجّل سبب إعادة العمل' },
      { p: 'عندما ترجع قطعة، اكتب السبب ومن أي مرحلة. بعد شهر ستعرف هل المشكلة في المقاس أو القص أو التعليمات.' },
      { h: 'المال مع الطلب' },
      { p: 'سجّل العربون والمتبقي على الطلب نفسه، وسلّم برمز استلام أو إيصال، وأقفل الصندوق يومياً.' },
      { p: 'خيط يجمع هذا في مكان واحد: الاستقبال والمالك والورشة يرون الطلب نفسه، والعامل يرى قطعته التالية على تابلت الورشة.' },
    ],
  },
  en: {
    title: 'Running a tailoring workshop: from the notebook to tracking every piece',
    description: 'The stages of a thobe order, how to know where each piece is and who has it, and how to cut rework and delays.',
    blocks: [
      { p: 'The question every shop hears: “Where is my thobe?” If the answer needs a phone call to the workshop, the problem is tracking, not sewing.' },
      { h: 'Fix the stages' },
      { ol: ['Order taken', 'Cutting', 'Sewing', 'Embroidery (if any)', 'Finishing and ironing', 'Quality check', 'Ready', 'Delivered'] },
      { p: 'Each stage has a person responsible, and a piece moves only when it is recorded. That shows you where pieces pile up.' },
      { h: 'A ticket that cannot be misread' },
      { ul: ['The order number and due date, clearly.', 'All the measurements, never “same as last time”.', 'The codes for collar, placket, cuffs, pockets, colour and buttons.'] },
      { h: 'Record why work came back' },
      { p: 'When a piece returns, write why and from which stage. After a month you will know whether the trouble is measuring, cutting or instructions.' },
      { h: 'Money stays with the order' },
      { p: 'Record the deposit and balance on the order itself, hand over against a pickup code or receipt, and close the cash drawer daily.' },
      { p: 'Khayt puts this in one place: the counter, the owner and the workshop see the same order, and a worker sees his next piece on the workshop tablet.' },
    ],
  },
};
