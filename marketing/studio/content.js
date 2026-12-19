/* Khayt launch campaign: single source of truth for reels, posts and the calendar.
   Loaded by the browser templates (window.KHAYT) and by the Node scripts (module.exports).
   [[word]] marks the one gold word a scene may have. */
(function () {
  // ---- Things to confirm before posting -------------------------------------------------
  const CONFIG = {
    cta: 'احجز عرضاً تجريبياً',
    ctaHint: 'الرابط في البايو',
    ctaSub: 'أو اطلب عرض سعر لمحلّك',
    kicker: 'لمحلات وورش الخياطة',
  };

  const cta = (dur = 3.6, sub) => ({ type: 'cta', bg: 'ink', dur, sub, vo: 'خيط. احجز عرضاً تجريبياً، أو اطلب عرض سعر لمحلّك. الرابط في البايو.' });

  // ---- Reels (1080 x 1920) ---------------------------------------------------------------
  const REELS = [
    {
      id: 'r01-teaser', title: 'Teaser: one thread',
      scenes: [
        { type: 'text', bg: 'ink', dur: 2.8, lines: ['كل ثوب', 'يبدأ بـ[[خيط]].'], vo: 'كل ثوب يبدأ بخيط.' },
        { type: 'text', bg: 'ink', dur: 3.6, lines: ['ومحلّك يستاهل', 'نظاماً يمسك الخيط', 'من أوّله.'], vo: 'ومحلّك يستاهل نظاماً يمسك الخيط من أوّله.' },
        { type: 'logo', bg: 'ink', dur: 4.6, tagline: CONFIG.kicker, vo: 'خيط. لمحلات وورش الخياطة.' },
      ],
    },
    {
      id: 'r02-notebook', title: 'Pain: the measurements notebook',
      scenes: [
        { type: 'text', bg: 'paper', dur: 2.6, kicker: 'سؤال كل يوم', lines: ['وين دفتر', 'المقاسات؟'], vo: 'وين دفتر المقاسات؟' },
        { type: 'paper', bg: 'paper', dur: 5.2, caption: 'الطول 148… ولا 143؟', vo: 'الطول مية وثمانية وأربعين، ولا مية وثلاثة وأربعين؟ قلاب ولا سادة؟ والعربون، كم دفع؟' },
        { type: 'text', bg: 'ink', dur: 3.4, lines: ['مقاس غلط', '= ثوب [[ينعاد]].'], sub: 'وأنت اللي تدفع ثمنه.', vo: 'مقاس غلط يعني ثوب ينعاد. وأنت اللي تدفع ثمنه.' },
        { type: 'text', bg: 'paper', dur: 2.4, lines: ['في طريقة', 'أرتب.'], vo: 'في طريقة أرتب.' },
        { type: 'logo', bg: 'ink', dur: 3.6, tagline: CONFIG.kicker, vo: 'خيط. لمحلات وورش الخياطة.' },
      ],
    },
    {
      id: 'r03-math', title: 'Pain: the cost of a remade thobe',
      scenes: [
        { type: 'text', bg: 'paper', dur: 2.2, lines: ['خلّنا', 'نحسبها.'], vo: 'خلّنا نحسبها.' },
        {
          type: 'math', bg: 'paper', dur: 7.4, caption: 'محل يفصّل 300 ثوب بالشهر',
          // cue: the word in the voiceover on which each row appears
          rows: [
            { label: 'ثوب بالشهر', value: 300, cue: 'يفصّل' },
            { label: 'متوسط سعر الثوب', value: 320, unit: 'ر.س', cue: 'بمتوسط' },
            { label: 'تنعاد أو عليها خلاف', value: 5, unit: '%', cue: 'خمسة' },
          ],
          result: { label: 'تروح كل شهر', value: 4800, unit: 'ر.س', cue: 'هذي' },
          vo: 'محل يفصّل ثلاثمية ثوب بالشهر، بمتوسط ثلاثمية وعشرين ريال. لو خمسة بالمية منها تنعاد أو عليها خلاف، هذي أربعة آلاف وثمانمية ريال تروح كل شهر.',
        },
        { type: 'text', bg: 'ink', dur: 4.2, kicker: 'لو رجع لك نصّها بس', lines: ['[[2,400]] ر.س', 'كل شهر.'], sub: 'حساب على أرقام مثال. احسبها بأرقام محلّك.', vo: 'لو رجع لك نصّها بس، ألفين وأربعمية ريال كل شهر. احسبها بأرقام محلّك.' },
        { type: 'logo', bg: 'ink', dur: 3.6, tagline: CONFIG.kicker, vo: 'خيط. لمحلات وورش الخياطة.' },
      ],
    },
    {
      id: 'r04-tomorrow', title: 'Countdown: tomorrow',
      scenes: [
        { type: 'text', bg: 'ink', dur: 2.0, lines: ['[[بكرة]].'], vo: 'بكرة.' },
        { type: 'text', bg: 'ink', dur: 4.2, lines: ['من رقم جوال العميل', 'إلى ثوب', 'اعتمده بنفسه.'], vo: 'من رقم جوال العميل، إلى ثوب اعتمده بنفسه.' },
        { type: 'logo', bg: 'ink', dur: 4.2, tagline: CONFIG.kicker, vo: 'خيط. بكرة.' },
      ],
    },
    {
      // Follows one thobe through the shop; the tracker at the top shows which step we are on.
      id: 'r05-launch', title: 'Launch film: follow one thobe',
      tracker: ['العميل', 'المقاسات', 'التصميم', 'الاعتماد', 'الورشة', 'التسليم'],
      scenes: [
        { type: 'logo', bg: 'ink', dur: 3.0, tagline: 'نظام محل الخياطة', vo: 'هذا خيط، نظام محل الخياطة.' },
        { type: 'text', bg: 'ink', dur: 3.4, lines: ['تعال نتابع', 'ثوب واحد،', 'من أول [[مقاس]].'], vo: 'تعال نتابع ثوب واحد، من أول مقاس، لين يستلمه العميل.' },
        { type: 'customer', bg: 'paper', step: 1, dur: 5.2, caption: 'يبدأ برقم الجوال', vo: 'تكتب رقم جوال العميل، ويفتح ملفه كامل: طلباته، وتصاميمه، وعائلته.' },
        { type: 'measure', bg: 'paper', step: 2, dur: 6.9, caption: 'تاخذ مقاساته', vo: 'تاخذ مقاساته على الجوال، وكل مقاس تشوفه على الثوب قدّامك.' },
        { type: 'check', bg: 'paper', step: 2, dur: 5.4, caption: 'رقم غلط؟ ينبّهك', vo: 'ولو انكتب رقم غلط، خيط ينبّهك قبل القص. والمقاسات تنحفظ في بطاقته، له ولعياله.' },
        { type: 'studio', bg: 'paper', step: 3, dur: 6.4, caption: 'تصمّمه معه', vo: 'بعدها تصمّم الثوب معه: اللون، والياقة، والأكمام، والجبزور. ويشوف ثوبه قبل ما ينقصّ.' },
        { type: 'approve', bg: 'paper', step: 4, dur: 5.0, caption: 'يعتمده بتوقيعه', vo: 'ويعتمد التصميم بتوقيعه، من جوّاله أو في المحل.' },
        { type: 'sheet', bg: 'paper', step: 5, dur: 5.4, caption: 'ورشة بلا ورق', vo: 'والخيّاط يشوف القطعة على شاشة الورشة، بالمقاسات، وكل اختيار برمز.' },
        { type: 'pipeline', bg: 'paper', step: 5, dur: 4.8, caption: 'تعرف وين وصل', vo: 'وأنت تعرف وين وصل كل طلب، من القص لين فحص الجودة.' },
        { type: 'ready', bg: 'paper', step: 6, dur: 5.0, caption: 'جاهز للاستلام', vo: 'وإذا جهز، توصل العميل رسالة برمز الاستلام.' },
        { type: 'text', bg: 'ink', dur: 3.0, lines: ['يُقصّ [[مرة واحدة]]،', 'ويُسلَّم في موعده.'], vo: 'يُقصّ مرة واحدة، ويُسلَّم في موعده.' },
        cta(4.6),
      ],
    },
    {
      id: 'r06-studio', title: 'Feature: design studio',
      scenes: [
        { type: 'text', bg: 'paper', dur: 3.2, kicker: 'العميل يقول', lines: ['«أبيه مثل', 'اللي قبل…', 'بس غير.»'], vo: 'العميل يقول: أبيه مثل اللي قبل، بس غير.' },
        { type: 'studio', bg: 'paper', dur: 8.0, caption: 'صمّمه قدّامه', vo: 'صمّمه قدّامه. الياقة، الأكمام، الجبزور. ويشوف كل اختيار على ثوبه.' },
        { type: 'text', bg: 'ink', dur: 3.0, lines: ['يشوف ثوبه', 'قبل ما [[ينقصّ]].'], vo: 'يشوف ثوبه قبل ما ينقصّ.' },
        cta(),
      ],
    },
    {
      id: 'r07-approval', title: 'Feature: approval with a signature',
      scenes: [
        { type: 'text', bg: 'paper', dur: 3.0, kicker: 'جملة تكلّفك ثوباً', lines: ['«ما قلت', 'لك كذا!»'], vo: 'ما قلت لك كذا! جملة تكلّفك ثوباً.' },
        { type: 'approve', bg: 'paper', dur: 8.0, caption: 'اعتماد بتوقيع', vo: 'مع خيط، التصميم يوصل العميل على جواله. يراجعه، ويعتمده بتوقيعه.' },
        { type: 'text', bg: 'ink', dur: 3.2, lines: ['لا يُقصّ شيء', 'قبل [[الاعتماد]].'], vo: 'لا يُقصّ شيء قبل الاعتماد.' },
        cta(),
      ],
    },
    {
      id: 'r08-workshop', title: 'Feature: paperless workshop',
      scenes: [
        { type: 'text', bg: 'ink', dur: 2.8, lines: ['الورشة', 'ما تقرأ', 'أفكارك.'], vo: 'الورشة ما تقرأ أفكارك.' },
        { type: 'sheet', bg: 'paper', dur: 7.6, caption: 'شاشة الورشة', vo: 'كل خيّاط يشوف قطعته التالية على الشاشة: المواصفات، والمقاسات، وكل اختيار برمز. وإذا خلّص، ضغطة وحدة: انتهيت.' },
        { type: 'text', bg: 'paper', dur: 3.6, lines: ['ورشة', '[[بلا ورق]].'], sub: 'ولا شيء يعتمد على الذاكرة.', vo: 'ورشة بلا ورق. ولا شيء يعتمد على الذاكرة.' },
        cta(),
      ],
    },
    {
      id: 'r09-promise', title: 'Feature: a date you can keep',
      scenes: [
        { type: 'text', bg: 'paper', dur: 2.8, kicker: 'أصعب سؤال في المحل', lines: ['«متى', 'يجهز؟»'], vo: 'متى يجهز؟ أصعب سؤال في المحل.' },
        { type: 'promise', bg: 'paper', dur: 7.6, caption: 'الموعد من شغل الورشة', vo: 'خيط يشوف شغل الورشة الفعلي، ويقترح لك موعداً. وإذا طلب صار مهدّداً بالتأخير، تعرف قبل العميل.' },
        { type: 'text', bg: 'ink', dur: 3.0, lines: ['موعد تقدر', '[[توفي به]].'], vo: 'موعد تقدر توفي به.' },
        cta(),
      ],
    },
    {
      id: 'r10-fabric', title: 'Feature: fabric stock',
      scenes: [
        { type: 'text', bg: 'ink', dur: 3.0, lines: ['آخر طاقة قماش…', 'وانحجزت', 'لطلبين.'], vo: 'آخر طاقة قماش، وانحجزت لطلبين.' },
        { type: 'stock', bg: 'paper', dur: 7.6, caption: 'القماش محسوب بالمتر', vo: 'في خيط، القماش ينحجز مع كل طلب، وينخصم عند القص. وتعرف كم ثوب باقي في كل طاقة، قبل ما يخلص.' },
        { type: 'text', bg: 'paper', dur: 3.2, lines: ['كم ثوب', '[[باقي]]؟'], sub: 'تعرف قبل ما تعتذر للعميل.', vo: 'كم ثوب باقي؟ تعرف قبل ما تعتذر للعميل.' },
        cta(),
      ],
    },
    {
      id: 'r11-ramadan', title: 'Season: Ramadan is close',
      scenes: [
        { type: 'text', bg: 'ink', dur: 2.2, lines: ['رمضان', '[[قرّب]].'], vo: 'رمضان قرّب.' },
        { type: 'text', bg: 'ink', dur: 3.4, lines: ['والعيد', 'موسمك.'], sub: 'الطلبات تتضاعف. والأخطاء معها.', vo: 'والعيد موسمك. الطلبات تتضاعف، والأخطاء معها.' },
        { type: 'pipeline', bg: 'paper', dur: 5.2, caption: 'كل طلب، وين وصل؟', vo: 'مع خيط، كل طلب تعرف وين وصل. من القص، إلى جاهز للاستلام.' },
        { type: 'text', bg: 'paper', dur: 3.0, lines: ['ادخل الموسم', 'ومحلّك [[مرتّب]].'], vo: 'ادخل الموسم ومحلّك مرتّب.' },
        cta(),
      ],
    },
    {
      id: 'r12-recap', title: 'Recap and last call',
      scenes: [
        { type: 'text', bg: 'paper', dur: 2.8, lines: ['وش يتغيّر', 'في محلّك', 'مع خيط؟'], vo: 'وش يتغيّر في محلّك مع خيط؟' },
        {
          type: 'steps', bg: 'paper', dur: 8.4, caption: 'خمسة أشياء',
          items: ['مقاسات محفوظة لكل عميل', 'تصميم يعتمده العميل بتوقيعه', 'ورشة بلا ورق', 'موعد تقدر توفي به', 'قماش محسوب بالمتر'],
          cues: ['مقاسات', 'تصميم', 'ورشة', 'موعد', 'قماش'],
          vo: 'مقاسات محفوظة لكل عميل. تصميم يعتمده العميل بتوقيعه. ورشة بلا ورق. موعد تقدر توفي به. وقماش محسوب بالمتر.',
        },
        { type: 'text', bg: 'ink', dur: 2.8, lines: ['يُقصّ', '[[مرة واحدة]].'], vo: 'يُقصّ مرة واحدة.' },
        cta(4.2),
      ],
    },
    {
      id: 'r13-measure', title: 'Feature: measurements on the thobe',
      scenes: [
        { type: 'text', bg: 'ink', dur: 2.8, lines: ['كل مرة', 'تقيس العميل', 'من [[جديد]]؟'], vo: 'كل مرة تقيس العميل من جديد؟' },
        { type: 'customer', bg: 'paper', dur: 5.4, caption: 'رقم الجوال يكفي', vo: 'في خيط، رقم الجوال يكفي. يفتح ملفه، ويقول لك إذا مقاساته تحتاج تحديث.' },
        { type: 'measure', bg: 'paper', dur: 7.4, caption: 'مقاساته على الثوب', vo: 'تكتب المقاسات على الجوال، وتشوف كل مقاس على الثوب قدّامك.' },
        { type: 'check', bg: 'paper', dur: 5.8, caption: 'ينبّهك قبل القص', vo: 'ولو انكتب رقم غلط، خيط ينبّهك قبل القص. والبطاقة صالحة سنة، له ولعياله.' },
        { type: 'text', bg: 'paper', dur: 2.8, lines: ['ينقاس [[مرة]]،', 'وينحفظ.'], vo: 'ينقاس مرة، وينحفظ.' },
        cta(),
      ],
    },
  ];

  // ---- Feed posts (1080 x 1350). Each slide is one image. --------------------------------
  const end = (sub) => ({ type: 'end', bg: 'ink', sub });
  const POSTS = [
    { id: 'p01-reveal', title: 'Logo reveal', slides: [{ type: 'logo', bg: 'paper', tagline: CONFIG.kicker }] },
    {
      id: 'p02-five-things', title: 'Five things that get lost in a tailoring shop',
      slides: [
        { type: 'cover', bg: 'ink', kicker: 'اسحب', lines: ['5 أشياء', 'تضيع في محل', '[[الخياطة]]'] },
        { type: 'point', bg: 'paper', n: 1, head: 'دفتر المقاسات', body: 'مقاس مكتوب بخط مستعجل، أو في دفتر الفرع الثاني. والعميل واقف ينتظر.' },
        { type: 'point', bg: 'paper', n: 2, head: 'كلمة العميل', body: 'قال قلاب ولا سادة؟ كبك ولا زرار؟ إذا ما انكتب واعتمده، صار خلافاً عند الاستلام.' },
        { type: 'point', bg: 'paper', n: 3, head: 'موعد التسليم', body: 'موعد انقال من الذاكرة، والورشة عندها شغل ما يدري عنه أحد.' },
        { type: 'point', bg: 'paper', n: 4, head: 'القماش', body: 'آخر طاقة انحجزت لطلبين. ولون من صبغتين في ثوب واحد.' },
        { type: 'point', bg: 'paper', n: 5, head: 'العربون والمتبقي', body: 'كم دفع؟ كم باقي؟ والفاتورة وين؟' },
        end('شيء جديد لمحلات الخياطة'),
      ],
    },
    { id: 'p03-who-pays', title: 'Who pays for the remade thobe', slides: [{ type: 'cover', bg: 'paper', kicker: 'سؤال صريح', lines: ['الثوب اللي ينعاد…', 'مين يدفع', '[[ثمنه]]؟'], foot: CONFIG.kicker }] },
    { id: 'p04-tomorrow', title: 'Tomorrow', slides: [{ type: 'cover', bg: 'ink', lines: ['[[بكرة]].'], foot: CONFIG.kicker }] },
    {
      id: 'p05-launch', title: 'Launch: this is Khayt',
      slides: [
        { type: 'logo', bg: 'paper', tagline: 'نظام محل الخياطة', sub: 'وصل اليوم' },
        { type: 'cover', bg: 'ink', lines: ['من رقم جوال العميل', 'إلى ثوب اعتمده بنفسه،', 'يُقصّ [[مرة واحدة]]', 'ويُسلَّم في موعده.'], small: true },
        { type: 'thobe', bg: 'paper', head: 'استوديو التصميم', body: 'تصمّم الثوب مع العميل، ويشوف كل اختيار على ثوبه قبل ما يوافق.' },
        { type: 'list', bg: 'paper', head: 'نظام واحد', items: ['الطلبات والمقاسات', 'التصميم واعتماد العميل', 'شاشة الورشة ولوحة الإنتاج', 'الأقمشة والمخزون', 'الفواتير الضريبية والتقارير'], foot: 'على الحاسوب والجوال وتابلت الورشة. بالعربية أولاً.' },
        end(),
      ],
    },
    {
      id: 'p06-how-it-moves', title: 'How a thobe moves through the shop',
      slides: [
        { type: 'cover', bg: 'paper', kicker: 'اسحب', lines: ['كيف يمرّ', 'الثوب', 'في [[المحل]]'] },
        { type: 'point', bg: 'paper', n: 1, head: 'الطلب والمقاسات', body: 'رقم جوال العميل يفتح ملفه: مقاساته، وتصاميمه السابقة، وطلباته.' },
        { type: 'point', bg: 'paper', n: 2, head: 'التصميم والاعتماد', body: 'تصمّمه معه، ويعتمده بتوقيعه في المحل أو من رابط على جواله.' },
        { type: 'point', bg: 'paper', n: 3, head: 'القص والخياطة', body: 'كل خيّاط يشوف قطعته التالية على شاشة الورشة، وكل اختيار برمز.' },
        { type: 'point', bg: 'paper', n: 4, head: 'فحص الجودة', body: 'ما يطلع ثوب من الورشة قبل ما ينفحص.' },
        { type: 'point', bg: 'paper', n: 5, head: 'التسليم والدفع', body: 'رسالة «ثوبك جاهز» برمز الاستلام، والمتبقي واضح، والفاتورة ضريبية.' },
        end(),
      ],
    },
    {
      id: 'p07-quote', title: 'Request a quote or a demo (no prices on social)',
      slides: [
        { type: 'cover', bg: 'ink', kicker: 'سؤال يتكرّر', lines: ['كم يكلّفك', '[[خيط]]؟'] },
        { type: 'point', bg: 'paper', n: 1, head: 'كل محل يختلف', body: 'فرع واحد أو عدة فروع. ورشة داخل المحل أو ورشة مركزية. ثلاثة مستخدمين أو ثلاثون.' },
        { type: 'point', bg: 'paper', n: 2, head: 'عرض سعر على مقاسك', body: 'قل لنا عدد الفروع والمستخدمين، ويوصلك عرض سعر مكتوب لمحلّك.' },
        { type: 'point', bg: 'paper', n: 3, head: 'جرّبه قبل ما تقرّر', body: 'احجز عرضاً تجريبياً، وشوف طلباً كاملاً يمشي من المقاسات إلى التسليم.' },
        end(),
      ],
    },
    {
      id: 'p08-passport', title: 'Measurement passport and one-tap reorder',
      slides: [
        { type: 'cover', bg: 'paper', kicker: 'بطاقة المقاسات', lines: ['عميلك', 'ما ينقاس', '[[كل مرة]]'] },
        { type: 'measure', bg: 'paper', head: 'خالد الحربي', rows: [['الطول', 148], ['الكتف', 46], ['طول الكم', 62], ['الرقبة', 41]], foot: 'صالحة 12 شهراً، و6 أشهر للأطفال.' },
        { type: 'point', bg: 'paper', n: 2, head: 'اطلب مجدداً', body: 'تصميمه المعتمد محفوظ. يطلبه مرة ثانية بضغطة، بلون ثاني لو حب.' },
        { type: 'point', bg: 'paper', n: 3, head: 'العائلة في ملف واحد', body: 'الأب وأولاده في ملف واحد، وكل واحد بمقاساته.' },
        end(),
      ],
    },
    {
      id: 'p09-faq', title: 'Questions shop owners asked',
      slides: [
        { type: 'cover', bg: 'ink', kicker: 'سألتونا', lines: ['5 أسئلة', 'عن [[خيط]]'] },
        { type: 'qa', bg: 'paper', q: 'يشتغل على أي جهاز؟', a: 'على الحاسوب والجوال وتابلت الورشة. نفس النظام.' },
        { type: 'qa', bg: 'paper', q: 'بالعربي؟', a: 'بالعربية أولاً، وبمصطلحات المهنة: قلاب، كبك، جبزور. والإنجليزية موجودة.' },
        { type: 'qa', bg: 'paper', q: 'عميلي يحتاج تطبيق؟', a: 'لا. يوصله رابط خاص: يعتمد تصميمه ويتابع طلبه بدون تطبيق ولا تسجيل.' },
        { type: 'qa', bg: 'paper', q: 'والفواتير؟', a: 'فاتورة ضريبية، والضريبة 15% محسوبة في السعر.' },
        { type: 'qa', bg: 'paper', q: 'عملائي لمين؟', a: 'عملاؤك يخصّون مشغلك. خيط نظام لمحلّك، مو سوق.' },
        end(),
      ],
    },
    { id: 'p10-last-call', title: 'Last call before the season', slides: [{ type: 'cover', bg: 'ink', kicker: 'رمضان قرّب', lines: ['ادخل الموسم', 'ومحلّك', '[[مرتّب]].'], foot: CONFIG.cta + ' · ' + CONFIG.ctaHint }] },
  ];

  const K = { CONFIG, REELS, POSTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = K;
  else window.KHAYT = K;
})();
