/**
 * The words of the worker's own page (decision 450), in the five languages of the workshops: it is the only
 * page of Khayt that isn't only in Arabic and English, because those who open it may read neither. Short words,
 * for a small screen. A figure goes where {n} is.
 */
import type { WorkerLanguage } from './file';

export interface WorkerWords {
  /** What the owner's message says over the link; the shop's name goes where {shop} is */
  invite: string;
  hello: string;
  /** The first time: what is kept, before anything is */
  noticeTitle: string;
  noticeTime: string;
  noticePlace: string;
  noticeFinger: string;
  understood: string;
  bindTitle: string;
  bindBody: string;
  bind: string;
  usePin: string;
  bound: string;
  checkIn: string;
  checkOut: string;
  lockHint: string;
  pinLabel: string;
  confirm: string;
  cancel: string;
  since: string;
  leftAt: string;
  today: string;
  dayOff: string;
  onLeave: string;
  notYet: string;
  working: string;
  savedIn: string;
  savedOut: string;
  far: string;
  unsure: string;
  noPlace: string;
  denied: string;
  noLock: string;
  /** A phone without a lock, and nobody gave them a PIN */
  needLock: string;
  failed: string;
  wrongPin: string;
  pinWait: string;
  pinStopped: string;
  already: string;
  piecesToday: string;
  piecesMonth: string;
  payMonth: string;
  slips: string;
  noSlips: string;
  paid: string;
  approved: string;
  basic: string;
  housing: string;
  other: string;
  pieces: string;
  overtime: string;
  added: string;
  absence: string;
  unpaid: string;
  /** Days of unpaid leave that a month had taken off, and that they didn't take: their pay comes back */
  unpaidBack: string;
  insurance: string;
  instalment: string;
  taken: string;
  net: string;
  askLeave: string;
  from: string;
  to: string;
  kind: string;
  annual: string;
  sick: string;
  unpaidLeave: string;
  otherLeave: string;
  leaveLeft: string;
  askAdvance: string;
  amount: string;
  advanceLeft: string;
  send: string;
  sent: string;
  asks: string;
  waiting: string;
  agreed: string;
  refused: string;
  badDates: string;
  badAmount: string;
  hasOne: string;
  papers: string;
  iqama: string;
  work_permit: string;
  insurancePaper: string;
  passport: string;
  contract: string;
  health: string;
  licence: string;
  ends: string;
  ended: string;
  stoppedTitle: string;
  stoppedBody: string;
  language: string;
  riyal: string;
  metres: string;
}

const ar: WorkerWords = {
  invite: 'هذا رابطك الخاص في {shop}: سجّل منه حضورك وشاهد أجرك. هو لك وحدك، فلا ترسله لأحد.',
  hello: 'السلام عليكم', noticeTitle: 'قبل أن تبدأ', noticeTime: 'يحفظ المحل وقت حضورك وانصرافك.',
  noticePlace: 'يُقرأ موقعك لحظة التسجيل فقط، ليُعرف أنك في المحل. لا يُحفظ مكانك، ولا يتتبّعك أحد بعدها.', noticeFinger: 'بصمتك تبقى في جوالك. لا تصل إلى المحل ولا إلى خيط.', understood: 'فهمت، ابدأ',
  bindTitle: 'اربط هذا الجوال بك', bindBody: 'يتأكد الجوال منك ببصمتك أو وجهك أو رمز قفله، كلما سجّلت حضورك. افعل ذلك مرة واحدة.', bind: 'اربط الجوال', usePin: 'جوالي بلا قفل: أستخدم رمزي', bound: 'ارتبط جوالك. سجّل حضورك الآن.',
  checkIn: 'سجّل الحضور', checkOut: 'سجّل الانصراف', lockHint: 'ببصمة جوالك', pinLabel: 'رمزك من 4 أرقام', confirm: 'أكّد', cancel: 'إلغاء', since: 'حضرت', leftAt: 'انصرفت', today: 'اليوم', dayOff: 'يوم راحة', onLeave: 'في إجازة',
  notYet: 'لم تسجّل حضورك بعد', working: 'أنت في الدوام', savedIn: 'سُجّل حضورك', savedOut: 'سُجّل انصرافك. في أمان الله', far: 'أنت خارج نطاق المحل، على بعد {n} م. اقترب وحاول مرة أخرى.', unsure: 'موقعك غير دقيق الآن. شغّل الموقع الدقيق، واقترب من نافذة، ثم حاول.',
  noPlace: 'لم يحدد المحل نطاقه بعد. أخبر صاحب المحل.', denied: 'اسمح لهذه الصفحة بمعرفة موقعك، ثم حاول.', needLock: 'ضع قفلاً لشاشة جوالك، أو اطلب من صاحب المحل رمزاً لك، ثم افتح الصفحة من جديد.', noLock: 'لم يتأكد الجوال منك. حاول مرة أخرى.', failed: 'لم يُسجَّل. تأكد من الإنترنت وحاول مرة أخرى.', wrongPin: 'الرمز غير صحيح.', pinWait: 'محاولات كثيرة. حاول بعد ربع ساعة.', pinStopped: 'أُوقف رمزك. اطلب رمزاً جديداً من صاحب المحل.', already: 'سُجّل ذلك من قبل.',
  piecesToday: 'قطعك اليوم', piecesMonth: 'هذا الشهر', payMonth: 'أجرك هذا الشهر', slips: 'قسائم الراتب', noSlips: 'تظهر هنا حين يعتمد المحل الراتب.', paid: 'دُفع', approved: 'اعتُمد', basic: 'الأساسي', housing: 'السكن', other: 'بدلات أخرى', pieces: 'أجر القطع', overtime: 'ساعات إضافية', added: 'إضافة', absence: 'غياب', unpaid: 'إجازة بلا أجر', unpaidBack: 'إجازة بلا أجر لم تأخذها', insurance: 'التأمينات', instalment: 'قسط السلفة', taken: 'خصم', net: 'الصافي',
  askLeave: 'اطلب إجازة', from: 'من', to: 'إلى', kind: 'النوع', annual: 'سنوية', sick: 'مرضية', unpaidLeave: 'بلا أجر', otherLeave: 'أخرى', leaveLeft: 'رصيد إجازتك: {n} يوم', askAdvance: 'اطلب سلفة', amount: 'المبلغ', advanceLeft: 'الباقي من سلفتك', send: 'أرسل الطلب', sent: 'وصل طلبك إلى صاحب المحل.', asks: 'طلباتك', waiting: 'ينتظر الرد', agreed: 'وافق', refused: 'لم يوافق',
  badDates: 'اختر التاريخين، والثاني بعد الأول.', badAmount: 'اكتب المبلغ بالريال.', hasOne: 'لك طلب ينتظر الرد.', papers: 'وثائقك', iqama: 'الإقامة', work_permit: 'رخصة العمل', insurancePaper: 'التأمين الطبي', passport: 'جواز السفر', contract: 'عقد العمل', health: 'الشهادة الصحية', licence: 'رخصة القيادة', ends: 'تنتهي {n}', ended: 'انتهت {n}', stoppedTitle: 'هذا الرابط لم يعد يعمل', stoppedBody: 'اطلب رابطاً جديداً من صاحب المحل.', language: 'اللغة', riyal: 'ر.س', metres: 'م',
};

const en: WorkerWords = {
  invite: 'This is your own link at {shop}: check in with it and see your pay. It is for you alone, so don’t send it to anyone.',
  hello: 'Hello', noticeTitle: 'Before you start', noticeTime: 'The shop keeps the time you check in and out.',
  noticePlace: 'Your location is read at that moment only, to know that you are at the shop. Your place isn’t kept, and nobody follows you after.', noticeFinger: 'Your fingerprint stays in your phone. It never reaches the shop or Khayt.', understood: 'I understand, start',
  bindTitle: 'Link this phone to you', bindBody: 'Your phone checks that it is you, with your fingerprint, your face or its lock code, each time you check in. You do this once.', bind: 'Link the phone', usePin: 'My phone has no lock: use my PIN', bound: 'Your phone is linked. Check in now.',
  checkIn: 'Check in', checkOut: 'Check out', lockHint: 'With your phone’s fingerprint', pinLabel: 'Your 4-digit PIN', confirm: 'Confirm', cancel: 'Cancel', since: 'In at', leftAt: 'Out at', today: 'Today', dayOff: 'Day off', onLeave: 'On leave',
  notYet: 'You haven’t checked in yet', working: 'You are at work', savedIn: 'You are checked in', savedOut: 'You are checked out. Goodbye', far: 'You are outside the shop’s zone, {n} m away. Come closer and try again.', unsure: 'Your phone isn’t sure where you are. Turn on precise location, go near a window, and try again.',
  noPlace: 'The shop hasn’t set its zone yet. Tell the owner.', denied: 'Allow this page to know your location, then try again.', needLock: 'Set a screen lock on your phone, or ask the owner to give you a PIN, then open this page again.', noLock: 'The phone couldn’t check that it is you. Try again.', failed: 'It wasn’t saved. Check your connection and try again.', wrongPin: 'The PIN is wrong.', pinWait: 'Too many tries. Try again in a quarter of an hour.', pinStopped: 'Your PIN is stopped. Ask the owner for a new one.', already: 'That is recorded already.',
  piecesToday: 'Your pieces today', piecesMonth: 'This month', payMonth: 'Your pay for this month', slips: 'Payslips', noSlips: 'They show here once the shop approves the pay.', paid: 'Paid', approved: 'Approved', basic: 'Basic', housing: 'Housing', other: 'Other allowances', pieces: 'Piece pay', overtime: 'Overtime', added: 'Added', absence: 'Absence', unpaid: 'Unpaid leave', unpaidBack: 'Unpaid leave not taken', insurance: 'Social insurance', instalment: 'Advance instalment', taken: 'Deduction', net: 'Net pay',
  askLeave: 'Ask for leave', from: 'From', to: 'To', kind: 'Kind', annual: 'Yearly', sick: 'Sick', unpaidLeave: 'Unpaid', otherLeave: 'Other', leaveLeft: 'Leave left: {n} days', askAdvance: 'Ask for an advance', amount: 'Amount', advanceLeft: 'Left of your advance', send: 'Send', sent: 'Your request reached the owner.', asks: 'Your requests', waiting: 'Waiting', agreed: 'Agreed', refused: 'Refused',
  badDates: 'Choose both dates, the second after the first.', badAmount: 'Type the amount in riyals.', hasOne: 'You have a request waiting already.', papers: 'Your papers', iqama: 'Residence permit', work_permit: 'Work permit', insurancePaper: 'Health insurance', passport: 'Passport', contract: 'Work contract', health: 'Health certificate', licence: 'Driving licence', ends: 'Ends {n}', ended: 'Ended {n}', stoppedTitle: 'This link no longer works', stoppedBody: 'Ask the owner for a new one.', language: 'Language', riyal: 'SAR', metres: 'm',
};

const ur: WorkerWords = {
  invite: 'یہ {shop} میں آپ کا ذاتی لنک ہے: اس سے حاضری لگائیں اور اپنی اجرت دیکھیں۔ یہ صرف آپ کے لیے ہے، کسی کو نہ بھیجیں۔',
  hello: 'السلام علیکم', noticeTitle: 'شروع کرنے سے پہلے', noticeTime: 'دکان آپ کے آنے اور جانے کا وقت محفوظ کرتی ہے۔',
  noticePlace: 'آپ کی جگہ صرف حاضری کے وقت دیکھی جاتی ہے تاکہ معلوم ہو کہ آپ دکان پر ہیں۔ آپ کی جگہ محفوظ نہیں ہوتی اور بعد میں کوئی آپ کا پیچھا نہیں کرتا۔', noticeFinger: 'آپ کا فنگر پرنٹ آپ کے فون میں ہی رہتا ہے۔ یہ دکان یا خیط تک نہیں پہنچتا۔', understood: 'میں سمجھ گیا، شروع کریں',
  bindTitle: 'یہ فون اپنے نام کریں', bindBody: 'ہر حاضری پر آپ کا فون فنگر پرنٹ، چہرے یا فون کے لاک سے آپ کی تصدیق کرتا ہے۔ یہ صرف ایک بار کرنا ہے۔', bind: 'فون جوڑیں', usePin: 'میرے فون میں لاک نہیں: میرا پن استعمال کریں', bound: 'آپ کا فون جڑ گیا۔ اب حاضری لگائیں۔',
  checkIn: 'حاضری لگائیں', checkOut: 'چھٹی درج کریں', lockHint: 'اپنے فون کے فنگر پرنٹ سے', pinLabel: 'آپ کا 4 ہندسوں کا پن', confirm: 'تصدیق کریں', cancel: 'منسوخ', since: 'آمد', leftAt: 'روانگی', today: 'آج', dayOff: 'چھٹی کا دن', onLeave: 'رخصت پر',
  notYet: 'آپ نے ابھی حاضری نہیں لگائی', working: 'آپ کام پر ہیں', savedIn: 'آپ کی حاضری لگ گئی', savedOut: 'آپ کی روانگی درج ہو گئی۔ اللہ حافظ', far: 'آپ دکان کی حد سے باہر ہیں، {n} میٹر دور۔ قریب آ کر دوبارہ کوشش کریں۔', unsure: 'فون کو آپ کی جگہ کا صحیح علم نہیں۔ درست لوکیشن آن کریں، کھڑکی کے قریب جائیں اور دوبارہ کوشش کریں۔',
  noPlace: 'دکان نے ابھی اپنی حد مقرر نہیں کی۔ مالک کو بتائیں۔', denied: 'اس صفحے کو اپنی لوکیشن دیکھنے کی اجازت دیں، پھر کوشش کریں۔', needLock: 'اپنے فون پر اسکرین لاک لگائیں، یا مالک سے اپنا پن لیں، پھر یہ صفحہ دوبارہ کھولیں۔', noLock: 'فون آپ کی تصدیق نہ کر سکا۔ دوبارہ کوشش کریں۔', failed: 'محفوظ نہیں ہوا۔ انٹرنیٹ دیکھیں اور دوبارہ کوشش کریں۔', wrongPin: 'پن غلط ہے۔', pinWait: 'بہت زیادہ کوششیں۔ پندرہ منٹ بعد کوشش کریں۔', pinStopped: 'آپ کا پن بند ہے۔ مالک سے نیا پن لیں۔', already: 'یہ پہلے ہی درج ہے۔',
  piecesToday: 'آج کے پیس', piecesMonth: 'اس مہینے', payMonth: 'اس مہینے کی اجرت', slips: 'تنخواہ کی پرچیاں', noSlips: 'دکان تنخواہ منظور کرے گی تو یہاں نظر آئیں گی۔', paid: 'ادا ہو گئی', approved: 'منظور', basic: 'بنیادی تنخواہ', housing: 'رہائش', other: 'دیگر الاؤنس', pieces: 'پیس کی اجرت', overtime: 'اوور ٹائم', added: 'اضافہ', absence: 'غیر حاضری', unpaid: 'بغیر تنخواہ رخصت', unpaidBack: 'بغیر تنخواہ رخصت جو نہیں لی', insurance: 'سماجی بیمہ', instalment: 'ایڈوانس کی قسط', taken: 'کٹوتی', net: 'کل ادائیگی',
  askLeave: 'رخصت مانگیں', from: 'سے', to: 'تک', kind: 'قسم', annual: 'سالانہ', sick: 'بیماری', unpaidLeave: 'بغیر تنخواہ', otherLeave: 'دیگر', leaveLeft: 'باقی رخصت: {n} دن', askAdvance: 'ایڈوانس مانگیں', amount: 'رقم', advanceLeft: 'ایڈوانس میں سے باقی', send: 'درخواست بھیجیں', sent: 'آپ کی درخواست مالک تک پہنچ گئی۔', asks: 'آپ کی درخواستیں', waiting: 'جواب کا انتظار', agreed: 'منظور', refused: 'نامنظور',
  badDates: 'دونوں تاریخیں چنیں، دوسری پہلی کے بعد ہو۔', badAmount: 'رقم ریال میں لکھیں۔', hasOne: 'آپ کی ایک درخواست پہلے ہی زیر غور ہے۔', papers: 'آپ کے کاغذات', iqama: 'اقامہ', work_permit: 'ورک پرمٹ', insurancePaper: 'ہیلتھ انشورنس', passport: 'پاسپورٹ', contract: 'ملازمت کا معاہدہ', health: 'ہیلتھ سرٹیفکیٹ', licence: 'ڈرائیونگ لائسنس', ends: 'میعاد ختم: {n}', ended: 'میعاد ختم ہو گئی: {n}', stoppedTitle: 'یہ لنک اب کام نہیں کرتا', stoppedBody: 'مالک سے نیا لنک لیں۔', language: 'زبان', riyal: 'ریال', metres: 'میٹر',
};

const bn: WorkerWords = {
  invite: 'এটি {shop}-এ আপনার নিজের লিংক: এটি দিয়ে হাজিরা দিন এবং আপনার মজুরি দেখুন। এটি শুধু আপনার জন্য, কাউকে পাঠাবেন না।',
  hello: 'আসসালামু আলাইকুম', noticeTitle: 'শুরু করার আগে', noticeTime: 'দোকান আপনার আসা ও যাওয়ার সময় রাখে।',
  noticePlace: 'শুধু হাজিরার মুহূর্তে আপনার অবস্থান দেখা হয়, আপনি দোকানে আছেন কি না জানতে। আপনার অবস্থান রাখা হয় না, পরে কেউ আপনাকে অনুসরণ করে না।', noticeFinger: 'আপনার আঙুলের ছাপ আপনার ফোনেই থাকে। তা দোকান বা খাইতের কাছে যায় না।', understood: 'বুঝেছি, শুরু করুন',
  bindTitle: 'এই ফোনটি আপনার নামে যুক্ত করুন', bindBody: 'প্রতিবার হাজিরার সময় ফোন আঙুলের ছাপ, মুখ বা ফোনের লক দিয়ে আপনাকে যাচাই করে। এটি একবারই করতে হয়।', bind: 'ফোন যুক্ত করুন', usePin: 'আমার ফোনে লক নেই: আমার পিন ব্যবহার করব', bound: 'আপনার ফোন যুক্ত হয়েছে। এখন হাজিরা দিন।',
  checkIn: 'হাজিরা দিন', checkOut: 'ছুটির সময় দিন', lockHint: 'আপনার ফোনের আঙুলের ছাপ দিয়ে', pinLabel: 'আপনার ৪ সংখ্যার পিন', confirm: 'নিশ্চিত করুন', cancel: 'বাতিল', since: 'এসেছেন', leftAt: 'গিয়েছেন', today: 'আজ', dayOff: 'ছুটির দিন', onLeave: 'ছুটিতে',
  notYet: 'আপনি এখনও হাজিরা দেননি', working: 'আপনি কাজে আছেন', savedIn: 'আপনার হাজিরা হয়েছে', savedOut: 'আপনার যাওয়ার সময় রাখা হয়েছে। আল্লাহ হাফেজ', far: 'আপনি দোকানের সীমার বাইরে, {n} মিটার দূরে। কাছে এসে আবার চেষ্টা করুন।', unsure: 'ফোন আপনার অবস্থান ঠিকমতো জানে না। সঠিক লোকেশন চালু করুন, জানালার কাছে যান, আবার চেষ্টা করুন।',
  noPlace: 'দোকান এখনও সীমা ঠিক করেনি। মালিককে জানান।', denied: 'এই পাতাকে আপনার লোকেশন দেখার অনুমতি দিন, তারপর চেষ্টা করুন।', needLock: 'আপনার ফোনে স্ক্রিন লক দিন, অথবা মালিকের কাছে একটি পিন চান, তারপর এই পাতা আবার খুলুন।', noLock: 'ফোন আপনাকে যাচাই করতে পারেনি। আবার চেষ্টা করুন।', failed: 'রাখা হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।', wrongPin: 'পিন ভুল।', pinWait: 'অনেকবার চেষ্টা হয়েছে। পনেরো মিনিট পরে চেষ্টা করুন।', pinStopped: 'আপনার পিন বন্ধ। মালিকের কাছে নতুন পিন নিন।', already: 'এটি আগেই রাখা হয়েছে।',
  piecesToday: 'আজকের পিস', piecesMonth: 'এই মাসে', payMonth: 'এই মাসের মজুরি', slips: 'বেতনের স্লিপ', noSlips: 'দোকান বেতন অনুমোদন করলে এখানে দেখা যাবে।', paid: 'দেওয়া হয়েছে', approved: 'অনুমোদিত', basic: 'মূল বেতন', housing: 'বাসা ভাতা', other: 'অন্য ভাতা', pieces: 'পিসের মজুরি', overtime: 'ওভারটাইম', added: 'যোগ', absence: 'অনুপস্থিতি', unpaid: 'বেতন ছাড়া ছুটি', unpaidBack: 'না নেওয়া বেতন ছাড়া ছুটি', insurance: 'সামাজিক বীমা', instalment: 'অগ্রিমের কিস্তি', taken: 'কাটা', net: 'হাতে পাবেন',
  askLeave: 'ছুটি চান', from: 'থেকে', to: 'পর্যন্ত', kind: 'ধরন', annual: 'বার্ষিক', sick: 'অসুস্থতা', unpaidLeave: 'বেতন ছাড়া', otherLeave: 'অন্য', leaveLeft: 'বাকি ছুটি: {n} দিন', askAdvance: 'অগ্রিম চান', amount: 'টাকার পরিমাণ', advanceLeft: 'অগ্রিমের বাকি', send: 'আবেদন পাঠান', sent: 'আপনার আবেদন মালিকের কাছে পৌঁছেছে।', asks: 'আপনার আবেদন', waiting: 'উত্তরের অপেক্ষায়', agreed: 'মঞ্জুর', refused: 'মঞ্জুর হয়নি',
  badDates: 'দুটি তারিখ বাছুন, দ্বিতীয়টি প্রথমটির পরে।', badAmount: 'রিয়ালে পরিমাণ লিখুন।', hasOne: 'আপনার একটি আবেদন আগেই অপেক্ষায় আছে।', papers: 'আপনার কাগজপত্র', iqama: 'ইকামা', work_permit: 'কাজের অনুমতি', insurancePaper: 'স্বাস্থ্য বীমা', passport: 'পাসপোর্ট', contract: 'কাজের চুক্তি', health: 'স্বাস্থ্য সনদ', licence: 'ড্রাইভিং লাইসেন্স', ends: 'মেয়াদ শেষ: {n}', ended: 'মেয়াদ শেষ হয়েছে: {n}', stoppedTitle: 'এই লিংক আর কাজ করে না', stoppedBody: 'মালিকের কাছে নতুন লিংক চান।', language: 'ভাষা', riyal: 'রিয়াল', metres: 'মি',
};

const hi: WorkerWords = {
  invite: 'यह {shop} में आपका अपना लिंक है: इससे हाज़िरी लगाएँ और अपनी मज़दूरी देखें। यह सिर्फ़ आपके लिए है, किसी को न भेजें।',
  hello: 'नमस्ते', noticeTitle: 'शुरू करने से पहले', noticeTime: 'दुकान आपके आने और जाने का समय रखती है।',
  noticePlace: 'आपकी जगह सिर्फ़ हाज़िरी के समय देखी जाती है, ताकि पता चले कि आप दुकान पर हैं। आपकी जगह रखी नहीं जाती, और बाद में कोई आपका पीछा नहीं करता।', noticeFinger: 'आपका फ़िंगरप्रिंट आपके फ़ोन में ही रहता है। वह दुकान या खैत तक नहीं पहुँचता।', understood: 'मैं समझ गया, शुरू करें',
  bindTitle: 'यह फ़ोन अपने नाम जोड़ें', bindBody: 'हर हाज़िरी पर फ़ोन आपके फ़िंगरप्रिंट, चेहरे या फ़ोन के लॉक से आपकी पहचान करता है। यह एक ही बार करना है।', bind: 'फ़ोन जोड़ें', usePin: 'मेरे फ़ोन में लॉक नहीं है: मेरा पिन इस्तेमाल करें', bound: 'आपका फ़ोन जुड़ गया। अब हाज़िरी लगाएँ।',
  checkIn: 'हाज़िरी लगाएँ', checkOut: 'छुट्टी दर्ज करें', lockHint: 'अपने फ़ोन के फ़िंगरप्रिंट से', pinLabel: 'आपका 4 अंकों का पिन', confirm: 'पक्का करें', cancel: 'रद्द करें', since: 'आए', leftAt: 'गए', today: 'आज', dayOff: 'छुट्टी का दिन', onLeave: 'छुट्टी पर',
  notYet: 'आपने अभी हाज़िरी नहीं लगाई', working: 'आप काम पर हैं', savedIn: 'आपकी हाज़िरी लग गई', savedOut: 'आपके जाने का समय दर्ज हो गया। अलविदा', far: 'आप दुकान की सीमा से बाहर हैं, {n} मीटर दूर। पास आकर फिर कोशिश करें।', unsure: 'फ़ोन को आपकी सही जगह नहीं पता। सटीक लोकेशन चालू करें, खिड़की के पास जाएँ और फिर कोशिश करें।',
  noPlace: 'दुकान ने अभी अपनी सीमा तय नहीं की। मालिक को बताएँ।', denied: 'इस पेज को अपनी लोकेशन देखने दें, फिर कोशिश करें।', needLock: 'अपने फ़ोन पर स्क्रीन लॉक लगाएँ, या मालिक से अपना पिन लें, फिर यह पेज दोबारा खोलें।', noLock: 'फ़ोन आपकी पहचान नहीं कर सका। फिर कोशिश करें।', failed: 'दर्ज नहीं हुआ। इंटरनेट देखें और फिर कोशिश करें।', wrongPin: 'पिन गलत है।', pinWait: 'बहुत बार कोशिश हुई। पंद्रह मिनट बाद कोशिश करें।', pinStopped: 'आपका पिन बंद है। मालिक से नया पिन लें।', already: 'यह पहले ही दर्ज है।',
  piecesToday: 'आज के पीस', piecesMonth: 'इस महीने', payMonth: 'इस महीने की मज़दूरी', slips: 'वेतन पर्चियाँ', noSlips: 'दुकान वेतन मंज़ूर करेगी तो यहाँ दिखेंगी।', paid: 'भुगतान हुआ', approved: 'मंज़ूर', basic: 'मूल वेतन', housing: 'आवास', other: 'अन्य भत्ते', pieces: 'पीस की मज़दूरी', overtime: 'ओवरटाइम', added: 'जोड़ा गया', absence: 'गैरहाज़िरी', unpaid: 'बिना वेतन छुट्टी', unpaidBack: 'न ली गई बिना वेतन छुट्टी', insurance: 'सामाजिक बीमा', instalment: 'एडवांस की किस्त', taken: 'कटौती', net: 'कुल भुगतान',
  askLeave: 'छुट्टी माँगें', from: 'से', to: 'तक', kind: 'प्रकार', annual: 'सालाना', sick: 'बीमारी', unpaidLeave: 'बिना वेतन', otherLeave: 'अन्य', leaveLeft: 'बाकी छुट्टी: {n} दिन', askAdvance: 'एडवांस माँगें', amount: 'रकम', advanceLeft: 'एडवांस में से बाकी', send: 'अर्ज़ी भेजें', sent: 'आपकी अर्ज़ी मालिक तक पहुँच गई।', asks: 'आपकी अर्ज़ियाँ', waiting: 'जवाब का इंतज़ार', agreed: 'मंज़ूर', refused: 'नामंज़ूर',
  badDates: 'दोनों तारीखें चुनें, दूसरी पहली के बाद।', badAmount: 'रकम रियाल में लिखें।', hasOne: 'आपकी एक अर्ज़ी पहले से जवाब के इंतज़ार में है।', papers: 'आपके कागज़ात', iqama: 'इक़ामा', work_permit: 'वर्क परमिट', insurancePaper: 'स्वास्थ्य बीमा', passport: 'पासपोर्ट', contract: 'काम का अनुबंध', health: 'स्वास्थ्य प्रमाणपत्र', licence: 'ड्राइविंग लाइसेंस', ends: 'खत्म: {n}', ended: 'खत्म हो गई: {n}', stoppedTitle: 'यह लिंक अब काम नहीं करता', stoppedBody: 'मालिक से नया लिंक लें।', language: 'भाषा', riyal: 'रियाल', metres: 'मी',
};

export const WORDS: Record<WorkerLanguage, WorkerWords> = { ar, en, ur, bn, hi };

/** Its own name, for the choice of language. */
export const LANGUAGE_NAMES: Record<WorkerLanguage, string> = { ar: 'العربية', en: 'English', ur: 'اردو', bn: 'বাংলা', hi: 'हिन्दी' };

export const directionOf = (language: WorkerLanguage): 'rtl' | 'ltr' => (language === 'ar' || language === 'ur' ? 'rtl' : 'ltr');

/** Puts a figure where {n} is. */
export const said = (words: string, n: string | number): string => words.replace('{n}', String(n));
