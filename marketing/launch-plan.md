# Khayt launch plan: marketing and social media, 3 weeks

Khayt (خيط) is the system a tailoring shop runs on. This plan covers the first 21 days on TikTok, Instagram and X: 13 reels, 10 feed posts and a caption for every post. Every asset is already rendered in `marketing/out/`. Every reel has a Saudi Arabic voiceover, a music bed and UI sounds.

## Two rules for every post

1. **No prices on social media.** Not in videos, posts, captions, comments or stories. Price questions get a quote or a demo. Prices go on the website later.
2. **No launch date and no «قريباً».** The calendar counts days instead of dates. Day 8 is launch day.

## Decide before Day 1

| Open point | Where it stands | What to do |
| --- | --- | --- |
| Launch day | No date appears in any content | Pick launch day and count back 7 days for Day 1. In this plan Day 1 is a Sunday, so the Fridays stay quiet |
| Call to action | «احجز عرضاً تجريبياً» with «أو اطلب عرض سعر لمحلّك» underneath, and the link in the bio | Point the bio link to WhatsApp Business or a short form. To change the wording, edit `CONFIG` in `studio/content.js` and re-render |
| Example shop numbers in r03 | The cost-of-remakes reel uses example figures: 300 thobes, an average of 320 ر.س, and 2,400 ر.س a month. That is the shop's own money, not Khayt's price | Drop r03 (Day 5) if you want no riyal amounts at all |
| Handle | Not chosen yet. No handle is printed on any asset | Register the same name on Instagram, TikTok, X and Snapchat. X allows only letters, numbers and underscores, up to 15 characters, so avoid dots: for example `khayt`, `khayt_sa` or `khaytapp` |
| What is live | The reels show features as the prototype shows them: the customer's file, the measurements on the thobe and the warning on a wrong number, customer approval by link, the workshop stages and the pickup message. Some of these are simulated in the prototype | Before Day 1, check that every feature a reel shows will be live. Pull any reel whose feature will not be |
| Voiceover | Every scene has a line read by Mansour, a Saudi voice from the ElevenLabs library | Listen to r05 and r13 first. To change a line, edit `vo` in `studio/content.js` and re-run the sound steps in [How the assets are made](#how-the-assets-are-made) |
| Music licence | The music under the voice was generated with ElevenLabs Music | Check that your ElevenLabs plan allows commercial use. If it does not, delete `out/music/bed.mp3` and re-render, and the reels keep the voice and UI sounds |

## Who we are talking to

The owners and managers of men's tailoring shops and ateliers in Saudi Arabia, starting with Riyadh. They have one to three branches and a workshop in the back or across town. Orders live in a paper notebook and on WhatsApp. They check their phone at the counter between customers and again after closing.

The second audience is the front-desk and workshop staff. They decide whether the owner's new system actually gets used.

The end customer buying a thobe is not the audience. Khayt is not a marketplace, and the content never sells thobes.

## What we say

**One line:** من رقم جوال العميل إلى ثوب اعتمده بنفسه، يُقصّ مرة واحدة ويُسلَّم في موعده.

**Tagline:** يُقصّ مرة واحدة. (Cut once.)

There are four messages. Each one is tied to something the owner already loses money on:

1. **الاعتماد.** The customer approves the design with his signature. Nothing is cut before approval.
2. **الورشة بلا ورق.** Each tailor sees his next piece on a screen, with every choice as a code.
3. **موعد تقدر توفي به.** The promised date comes from the workshop's real load.
4. **القماش محسوب بالمتر.** Fabric is reserved with the order, so you know how many thobes are left in a roll.

**Why now:** Ramadan 2027 is expected to start around 8 February and Eid al-Fitr around 10 March. Moon sighting decides both dates. This is the trade's peak season. A shop that signs up four to five weeks before Ramadan has time to settle in, and week 3 leans on this. If launch moves past mid-January, cut r11 and p10 or rework them for Eid.

## Voice and look

These rules come from the design system, applied to social:

- Arabic first, in the shop's own words: قلاب، كبك، جبزور، طاقة قماش، عربون. Hooks use light Saudi dialect. Explanations use plain Arabic.
- Measurements use Latin digits (148), the same as the workshop sheet.
- Colours: thobe white `#FBF9F4`, bisht ink `#16130F`, and one zari thread `#A87412` (`#E0B04A` on dark). Gold only marks one thing per frame: the dot, one stitch line or one word.
- Fonts: Alexandria for headlines, IBM Plex Sans Arabic for text, Inter for numbers.
- No emoji in captions or on screen. A status always carries a word.
- Tell people what happens next. No «ثورة في عالم الخياطة».

## Channels

| Channel | Role | Rhythm |
| --- | --- | --- |
| TikTok | Reach. Shop owners and their staff scroll it after closing | 4 to 5 reels a week, 9:00 pm |
| Instagram | Credibility. It is where a shop owner checks before replying. Reels, carousels and stories | The same reels, plus 3 carousels a week at 1:30 pm and daily stories |
| WhatsApp Business | Conversion. Every call to action ends here: book a demo or ask for a quote. Quotes are sent here, privately | Reply within the hour during shop hours |
| X | Conversation. Saudi business owners follow the trade and the news here. Post the reels and carousels natively and answer questions; make no separate content | Same days as TikTok |
| Snapchat | Optional. Repost the reels to Spotlight; make no separate content | Same days as TikTok |

The posting times are a starting guess: the midday break and after 9 pm. Check each platform's audience-activity chart after week 1 and adjust.

**When someone asks for the price** in comments or DMs, reply: «يختلف حسب محلّك. أرسل لنا رسالة ونرسل لك عرض سعر.» Then continue the conversation on WhatsApp.

## Profiles

Use the same picture and name on Instagram, TikTok and X. The files are in `marketing/out/profile/`.

**Picture.** The brand icon: the letter خ drawn as a thread, with the zari dot, on bisht ink. Each platform crops it to a circle, and it stays readable down to the 32 px avatar next to a comment. `preview.png` shows it at the sizes the apps use, in light and dark mode. `avatar-wordmark.png` is a spare with the full wordmark, but it cannot be read below about 56 px, so use the icon.

**X header.** «يُقصّ مرة واحدة.» above the six steps of an order, with the last step, التسليم, in gold. Everything sits in the middle, clear of the avatar in both the Arabic and the English interface.

| | Instagram | TikTok | X |
| --- | --- | --- | --- |
| Picture | `instagram-avatar.png`, 1080 × 1080 | `tiktok-avatar.png`, 1080 × 1080 | `x-avatar.png`, 400 × 400, and `x-header.png`, 1500 × 500 |
| Name | خيط \| نظام محلات الخياطة | خيط \| نظام محلات الخياطة | خيط \| نظام محلات الخياطة |
| Link | The booking link: WhatsApp Business or the short form | The same link. It needs a Business account | The same link, in the Website field |
| Settings | Business account, category Software, and a WhatsApp contact button | Business account | Location: الرياض. Pin the launch film |

The name puts «الخياطة» in the searchable name field. None of the bios has a price, a date or «قريباً».

**Instagram bio** (146 of 150 characters):

> نظام محل الخياطة، بالعربية أولاً.
> من رقم جوال العميل إلى ثوب اعتمده بنفسه، يُقصّ مرة واحدة ويُسلَّم في موعده.
> احجز عرضاً تجريبياً أو اطلب عرض سعر:

EN: The system for a tailoring shop, Arabic first. From the customer's phone number to a thobe he approved himself, cut once and delivered on time. Book a demo or request a quote: (the link follows).

**TikTok bio** (72 of 80 characters):

> نظام محل الخياطة: من أول مقاس لين يستلم العميل ثوبه.
> احجز عرضاً تجريبياً

EN: The system for a tailoring shop, from the first measurement until the customer picks up his thobe. Book a demo.

**X bio** (157 of 160 characters):

> نظام محل الخياطة، بالعربية أولاً: المقاسات، التصميم، اعتماد العميل، الورشة، والتسليم. يُقصّ مرة واحدة ويُسلَّم في موعده. احجز عرضاً تجريبياً أو اطلب عرض سعر.

EN: The system for a tailoring shop, Arabic first: measurements, design, customer approval, the workshop and handover. Cut once and delivered on time. Book a demo or request a quote.

## The three weeks

| Week | Days | Job | What the audience should think |
| --- | --- | --- | --- |
| 1. Tease | 1 to 7 | Name the pain without showing the product | «هذا محلّي بالضبط» |
| 2. Launch | 8 to 14 | Show the product, one feature a day | «أبي أشوفه على محلّي» |
| 3. Convert | 15 to 21 | Answer objections, prove it and use the season | «أحجز قبل رمضان» |

## Day by day

Use these hashtags on every post: `#خيط #خياطة_رجالية #تفصيل_ثياب #ثوب_سعودي #محلات_الخياطة`. Add one or two per post from: `#خياط #تفصيل #مشغل_خياطة #رمضان #العيد #رواد_الأعمال`.

The files are in `marketing/out/reels/` and `marketing/out/posts/`.

### Week 1: Tease

**Day 1 · Sunday · Reel `r01-teaser` + post `p01-reveal`**

> كل ثوب يبدأ بخيط.
> ومحلّك يستاهل نظاماً يمسك الخيط من أوّله.
> لمحلات وورش الخياطة. تابعنا.

EN: Every thobe starts with a thread, and your shop deserves a system that holds that thread from the start. For tailoring shops and workshops. Follow us.
Story: the logo on ink with a question sticker: «وش أكثر شيء يتعبك في المحل؟»

**Day 2 · Monday · Carousel `p02-five-things` (7 slides)**

> 5 أشياء تضيع في كل محل خياطة. عدّ كم واحد منها صار عندك هذا الأسبوع.
> دفتر المقاسات، كلمة العميل، موعد التسليم، القماش، والعربون.
> اكتب لنا في التعليقات: وش أكثر شيء يضيع عندكم؟

EN: Five things that get lost in every tailoring shop. Count how many happened to you this week. Tell us in the comments which one you lose most.
Story: a poll: «دفتر المقاسات عندكم: ورق ولا جوال؟»

**Day 3 · Tuesday · Reel `r02-notebook`**

> وين دفتر المقاسات؟
> الطول 148 ولا 143؟ قلاب ولا سادة؟ والعربون كم؟
> مقاس غلط يعني ثوب ينعاد، وأنت اللي تدفع ثمنه.
> في طريقة أرتب. تابعنا.

EN: Where is the measurements notebook? A wrong measurement means a remade thobe, and you pay for it. There is a tidier way. Follow us.
Story: share the reel, with a question box: «أغرب خلاف صار مع عميل على ثوب؟»

**Day 4 · Wednesday · Post `p03-who-pays`**

> الثوب اللي ينعاد، مين يدفع ثمنه؟
> القماش، وأجر الخياط، ووقت الورشة، وعميل زعلان.
> بكرة نحسبها.

EN: Who pays for the thobe that gets remade? The fabric, the tailor's wage, the workshop's time and an unhappy customer. Tomorrow we do the sum.
Story: a slider: «كم ثوب ينعاد عندكم بالشهر؟»

**Day 5 · Thursday · Reel `r03-math`**

> خلّنا نحسبها.
> 300 ثوب بالشهر، بمتوسط 320 ر.س. لو 5% منها تنعاد أو عليها خلاف، هذي 4,800 ر.س تروح كل شهر.
> لو رجع لك نصّها بس: 2,400 ر.س.
> الأرقام مثال. احسبها بأرقام محلّك.

EN: Let's do the sum. Take 300 thobes a month at an average of SAR 320. If 5% are remade or disputed, SAR 4,800 is lost every month. Win back half of it and that is SAR 2,400. These are example numbers, so run the sum with your own.
Story: answer two replies from yesterday's slider.

**Day 6 · Friday · Stories only**

Post three stories, one for each pain so far (الدفتر، الخلاف، الحساب), each ending with «تابعنا». No feed post on Friday.

**Day 7 · Saturday · Reel `r04-tomorrow` + post `p04-tomorrow`**

> بكرة.
> من رقم جوال العميل إلى ثوب اعتمده بنفسه.

EN: Tomorrow. From the customer's phone number to a thobe he approved himself.
Story: a countdown sticker that ends at the launch post, so followers get a reminder.

### Week 2: Launch

**Day 8 · Sunday · LAUNCH · Reel `r05-launch` + carousel `p05-launch` (5 slides)**

> هذا خيط. نظام محل الخياطة.
> تابع معنا ثوباً واحداً: رقم جوال العميل، المقاسات، التصميم، الاعتماد، الورشة، والتسليم.
> يُقصّ مرة واحدة ويُسلَّم في موعده. على الحاسوب والجوال وتابلت الورشة، بالعربية أولاً.
> احجز عرضاً تجريبياً أو اطلب عرض سعر لمحلّك، الرابط في البايو.

EN: This is Khayt, the system a tailoring shop runs on. Follow one thobe with us: the customer's phone number, the measurements, the design, the approval, the workshop and the handover. Cut once and delivered on time, on the computer, the phone and the workshop tablet, Arabic first. Book a demo or request a quote for your shop; the link is in the bio.
The launch film runs about 70 seconds and follows one order through six steps, with a progress bar along the top. Instagram and TikTok both take reels of this length.
On the day:
- Pin the launch reel on both platforms.
- Put the booking link in the bio.
- Save a «خيط» story highlight.
- Reply to every comment within the hour.

Stories: the launch reel, then a screen recording of one order from start to finish, then the link sticker.

**Day 9 · Monday · Reel `r13-measure`**

> كل مرة تقيس العميل من جديد؟
> في خيط رقم الجوال يكفي: يفتح ملفه، ويقول لك إذا مقاساته تحتاج تحديث.
> تكتب المقاسات على الجوال وتشوف كل مقاس على الثوب قدّامك. ولو انكتب رقم غلط، ينبّهك قبل القص.
> ينقاس مرة، وينحفظ: له ولعياله.

EN: Do you measure the customer from scratch every time? In Khayt his phone number is enough: it opens his file and tells you if his measurements need updating. You enter the measurements on the phone and see each one on the thobe in front of you. If a number is wrong, it warns you before cutting. Measured once and saved, for him and his sons.
Story: a question box: «وش أكثر مقاس ينكتب غلط عندكم؟»

**Day 10 · Tuesday · Reel `r06-studio` + carousel `p06-how-it-moves` (7 slides)**

Reel:

> العميل يقول: «أبيه مثل اللي قبل، بس غير.»
> في خيط تصمّمه قدّامه: الياقة، الأكمام، الجبزور، ويشوف كل اختيار على ثوبه.
> يشوف ثوبه قبل ما ينقصّ.

EN: The customer says he wants it "like the last one, but different." In Khayt you design it in front of him, choosing the collar, cuffs and placket, and he sees every choice on his thobe. He sees his thobe before it is cut.

Carousel:

> كيف يمرّ الثوب في المحل مع خيط، في 5 خطوات.
> من رقم الجوال، إلى الاعتماد، إلى الورشة، إلى الفحص، إلى التسليم.
> احفظ المنشور وأرسله لشريكك في المحل.

EN: How a thobe moves through the shop with Khayt, in five steps. Save this post and send it to your business partner.
Stories: a poll, «قلاب ولا سادة؟», then one carousel slide per story, ending on the link sticker.

**Day 11 · Wednesday · Reel `r07-approval`**

> «ما قلت لك كذا!» جملة تكلّفك ثوباً.
> مع خيط التصميم يوصل العميل على جواله، يراجعه ويعتمده بتوقيعه.
> لا يُقصّ شيء قبل الاعتماد.

EN: "That's not what I said!" is a sentence that costs you a thobe. With Khayt the design reaches the customer's phone, and he approves it with his signature. Nothing is cut before approval.
Story: a question box: «وش تسوون اليوم إذا العميل أنكر؟»

**Day 12 · Thursday · Reel `r08-workshop`**

> الورشة ما تقرأ أفكارك.
> كل خيّاط يشوف قطعته التالية على الشاشة: المواصفات والمقاسات، وكل اختيار برمز. وإذا خلّص: انتهيت.
> ورشة بلا ورق.

EN: The workshop cannot read your mind. Each tailor sees his next piece on a screen, with the specs, the measurements and a code for every choice. When he finishes, he taps «انتهيت». A paperless workshop.
Story: behind the scenes in a real workshop, if a pilot shop agrees.

**Day 13 · Friday · Stories only**

Post a question box: «اسألنا أي شيء عن خيط». Collect the questions for Day 18.

**Day 14 · Saturday · Carousel `p07-quote` (5 slides)**

> كم يكلّفك خيط؟
> كل محل يختلف: عدد الفروع، والورشة، وعدد المستخدمين.
> قل لنا عن محلّك ويوصلك عرض سعر مكتوب، أو احجز عرضاً تجريبياً وشوف طلباً كاملاً من المقاسات إلى التسليم.

EN: What does Khayt cost? Every shop is different: the number of branches, the workshop and the number of users. Tell us about your shop and get a written quote, or book a demo and watch a full order go from measurements to delivery.
Keep prices out of the caption, the comments and the stories. Answer with the price reply above and continue on WhatsApp.

### Week 3: Convert

**Day 15 · Sunday · Reel `r09-promise`**

> «متى يجهز؟» أصعب سؤال في المحل.
> خيط يشوف شغل الورشة الفعلي ويقترح لك موعداً. وإذا صار طلب مهدّداً بالتأخير، تعرف قبل العميل.
> موعد تقدر توفي به.

EN: "When will it be ready?" is the hardest question in the shop. Khayt looks at how much work the workshop really has and suggests a date. If an order is at risk of being late, you know before the customer does. A date you can keep.
Story: a poll: «كم مرة هذا الشهر اعتذرت لعميل عن تأخير؟»

**Day 16 · Monday · Carousel `p08-passport` (5 slides)**

> عميلك ما ينقاس كل مرة.
> بطاقة المقاسات محفوظة في ملفه، وتصميمه المعتمد جاهز: يطلبه مرة ثانية بضغطة.
> والأب وأولاده في ملف واحد.

EN: Your customer does not get measured on every visit. His measurement card is saved in his file, and he can reorder his approved design in one tap. A father and his sons share one file.
Story: the measurements slide with the link sticker.

**Day 17 · Tuesday · Reel `r10-fabric`**

> آخر طاقة قماش، وانحجزت لطلبين.
> في خيط القماش ينحجز مع كل طلب وينخصم عند القص. وتعرف كم ثوب باقي في كل طاقة قبل ما يخلص.

EN: The last roll of fabric, promised to two orders. In Khayt fabric is reserved with each order and deducted at cutting, so you know how many thobes are left in every roll before it runs out.
Story: a question box: «وش القماش اللي يخلص عندكم أول شيء قبل العيد؟»

**Day 18 · Wednesday · Carousel `p09-faq` (7 slides)**

> سألتونا، وهذي الإجابات.
> على أي جهاز؟ بالعربي؟ عميلي يحتاج تطبيق؟ والفواتير؟ وعملائي لمين؟
> عندك سؤال سادس؟ اكتبه في التعليقات.

EN: You asked, and here are the answers: which devices, whether it is in Arabic, whether my customer needs an app, what about invoices, and who owns my customers. Got a sixth question? Write it in the comments.
If a better real question came in on Day 13, swap it in for one of the slides.

**Day 19 · Thursday · Reel `r11-ramadan`**

> رمضان قرّب، والعيد موسمك.
> الطلبات تتضاعف، والأخطاء معها.
> ادخل الموسم ومحلّك مرتّب. احجز عرضاً تجريبياً هذا الأسبوع.

EN: Ramadan is close and Eid is your season. Orders double, and so do mistakes. Go into the season with your shop in order. Book a demo this week.
Story: a countdown sticker to Ramadan.

**Day 20 · Friday · Stories only**

A pilot shop owner, in his own words, over 3 stories. Only do this if a real shop has agreed; otherwise repost the two best-performing reels. Do not write a testimonial for him.

**Day 21 · Saturday · Reel `r12-recap` + post `p10-last-call`**

> وش يتغيّر في محلّك مع خيط؟
> مقاسات محفوظة. تصميم معتمد بتوقيع. ورشة بلا ورق. موعد تقدر توفي به. وقماش محسوب بالمتر.
> يُقصّ مرة واحدة.
> احجز عرضاً تجريبياً أو اطلب عرض سعر لمحلّك، الرابط في البايو.

EN: What changes in your shop with Khayt? Measurements saved, designs approved with a signature, a paperless workshop, dates you can keep and fabric counted by the metre. Cut once. Book a demo or request a quote for your shop; the link is in the bio.

## Reel scripts

Every reel is 1080 × 1920 at 30 fps, with the text inside the safe area. Most run 20 to 25 seconds. The launch film runs 70 seconds, and the measurements reel 34. The voiceover line for each scene is in `studio/content.js` (`vo`). Every reel that shows the product ends on «احجز عرضاً تجريبياً» with «أو اطلب عرض سعر لمحلّك» underneath.

| Reel | Length | Hook (first 2 seconds) | Middle | Close |
| --- | --- | --- | --- | --- |
| r01-teaser | 12 s | كل ثوب يبدأ بخيط | ومحلّك يستاهل نظاماً يمسك الخيط من أوّله | The logo draws itself, then «لمحلات وورش الخياطة» |
| r02-notebook | 21 s | وين دفتر المقاسات؟ | A notebook page fills up with crossed-out numbers | مقاس غلط = ثوب ينعاد, then the logo |
| r03-math | 25 s | خلّنا نحسبها | 300 thobes × 320 ر.س × 5% = 4,800 ر.س | 2,400 ر.س كل شهر, then the logo |
| r04-tomorrow | 11 s | بكرة | من رقم جوال العميل إلى ثوب اعتمده بنفسه | The logo |
| r05-launch | 70 s | The logo, then «تعال نتابع ثوب واحد، من أول مقاس» | One thobe through six steps, with a progress bar along the top. The customer's file opens from his phone number. His measurements are drawn on the thobe, and a wrong sleeve length is caught before cutting. Then the design studio, his signature, the workshop screen and stages, and the pickup message | يُقصّ مرة واحدة، ويُسلَّم في موعده, then the call to action |
| r06-studio | 21 s | «أبيه مثل اللي قبل… بس غير.» | The collar, cuffs and placket are picked on the thobe | يشوف ثوبه قبل ما ينقصّ |
| r07-approval | 22 s | «ما قلت لك كذا!» | The design arrives on the customer's phone, he signs, and it is approved | لا يُقصّ شيء قبل الاعتماد |
| r08-workshop | 24 s | الورشة ما تقرأ أفكارك | The workshop screen with the specs, the measurements and «انتهيت» | ورشة بلا ورق |
| r09-promise | 21 s | «متى يجهز؟» | The workshop's load by day, a suggested date and an at-risk chip | موعد تقدر توفي به |
| r10-fabric | 23 s | آخر طاقة قماش… وانحجزت لطلبين | The roll's meter drops as orders reserve fabric, then a low-stock warning | كم ثوب باقي؟ |
| r11-ramadan | 22 s | رمضان قرّب | والعيد موسمك, then one order moving through the stages | ادخل الموسم ومحلّك مرتّب |
| r12-recap | 23 s | وش يتغيّر في محلّك مع خيط؟ | Five changes, one at a time | يُقصّ مرة واحدة, then the call to action |
| r13-measure | 34 s | كل مرة تقيس العميل من جديد؟ | His phone number opens his file and flags measurements more than a year old. Each measurement is typed in and drawn on the thobe. A wrong sleeve length is caught and fixed, and the card is saved for him and his sons | ينقاس مرة، وينحفظ, then the call to action |

### Sound

Every reel has three layers of sound, mixed into the file:

- **Voice.** Mansour, a Saudi male voice from the ElevenLabs library, speaks Arabic with the `eleven_v4` model. Each line was transcribed back with ElevenLabs Speech to Text and compared with the script. Three mispronounced lines were regenerated. The voice plays 12% faster than generated, at the same pitch, so it fits the pace of a reel.
- **Music.** One 90-second instrumental bed with frame drum, oud and a soft pad. It sits far below the voice and dips further while he speaks.
- **UI sounds.** A soft tap on every press, typing as numbers are entered, a whoosh between scenes and a chime on the logo.
- **Level.** About −14 LUFS with peaks under −1 dB, as loud as most audio on TikTok and Instagram. Each finished reel was transcribed once more to check that every line can be heard over the music.

Scenes stretch to fit their line. Every tap and highlight lands on the word it shows, using the word timings ElevenLabs returns.

When you upload, keep the reel's own sound. Platform music on top competes with the voice. If you add a trending sound for reach, keep it very low under the original.

## Beyond the feed

Social media gets attention. These steps close the sale:

1. **Walk the tailoring streets.** Spend two afternoons a week in the shops themselves with a tablet, and show the design studio on the owner's own customer. This will bring in more first customers than any reel.
2. **Ten founding shops.** Offer the first ten shops hands-on setup (catalogue, prices and staff) and a direct line to you. In return, ask for honest feedback and permission to film. Agree the commercial terms before Day 8.
3. **Fabric wholesalers.** They know every tailor in the city. Put one poster with a QR code on the counter at two wholesalers.
4. **WhatsApp follow-up.** Everyone who books gets the launch reel and a time slot within the hour. Everyone who asks for a quote gets a written one within a day.
5. **Paid boost.** After Day 10, put a small budget behind the two reels with the best watch time. Target Riyadh, men aged 25 to 55, with interests in tailoring and small business. Start small, then move the money to whichever reel brings demo bookings and quote requests.

## What to measure

| Stage | Number | Check |
| --- | --- | --- |
| Attention | Reel views, 3-second hold, average watch time | Daily |
| Interest | Carousel saves and shares, profile visits | Twice a week |
| Intent | Link clicks, WhatsApp conversations started, quote requests | Daily |
| Result | Demos booked and held, quotes sent, shops signed | Weekly |

Set targets once you know the budget. The number that matters most at the end of week 3 is demos held. After week 1, keep the two hooks with the best 3-second hold and reuse their pattern in week 3.

## How the assets are made

Everything is generated from one file, `marketing/studio/content.js`. Change a line of copy there and re-render.

```
cd marketing/studio
npm install
node render-posts.cjs           # 40 slides → out/posts
node render-profile.cjs         # profile pictures and the X header → out/profile
export ELEVENLABS_API_KEY=...   # needs Text to Speech, Speech to Text and Music
node generate-vo.cjs --check    # voiceover → out/vo, each line checked against the script
node generate-music.cjs         # music bed → out/music/bed.mp3 (once)
node render-reels.cjs           # 13 reels with sound → out/reels
node render-reels.cjs r05       # one reel
node render-reels.cjs --stills  # two stills per scene for review → out/stills
```

`generate-vo.cjs` only regenerates the lines whose text changed. With `--check` it redoes any line that does not match the script closely enough, up to three times. Set `ELEVENLABS_VOICE_ID` to try another voice. The renderer needs `ffmpeg` with `rubberband`. Pass the API key in the environment and keep it out of the repo.
