// ==========================================================================
// غزل — كل رقم وكل اسم في ملف واحد.
//
// يُقرأ من المتصفح ومن دوال الخادم معًا، فلا يمكن أن تعرض الصفحة سعرًا وتُحاسب
// عليه سعرًا آخر، ولا أن تقبل الواجهة عشر صور ويرفضها الخادم عند ست.
//
// تغيير الأسعار أو أسماء الطوابق أو حدود الصور: هنا وحده.
// ==========================================================================

export const PRODUCT = "غزل";
export const SITE_NAME = "Ghazal";

// ------------------------------------------------------------------ واتساب
//
// الرقم بالصيغة الدولية بلا علامة +، لأن wa.me يريدها كذلك. هو رقم خالد نفسه.
// تغييره يعني تغيير هذا السطر وحده. تركه فارغًا يخفي زر واتساب بدل أن يفتح
// رابطًا ميتًا.
export const WHATSAPP_NUMBER = "201014647014";

// نص يصل مكتوبًا في المحادثة عند فتح واتساب.
export const WHATSAPP_TEXT = "أهلاً، جاي من صفحة غزل وعايز أعمل صفحة حب";

// ------------------------------------------------------------------ الطوابق
//
// كل طابق يوسّع ما يسمح به الاستوديو فعلًا: عدد الصور، وطول الرسالة، والمظهر،
// والموسيقى. لا سطر في هذه القائمة لا يقابله تحقّق في api/admin.js.
export const TIERS = [
  {
    id: "page",
    name: "الصفحة",
    price: 150,
    tagline: "صفحة واحدة، بالاسمان والرسالة",
    photos: 5,
    messageMax: 400,
    themes: 1,
    music: false,
    revisions: 0,
    bullets: [
      "صفحة خاصة على رابط غير مُدرج",
      "الاسمان والمناسبة والرسالة",
      "حتى ٥ صور",
      "مظهر «وردة»",
      "أولوية عادية في التنفيذ",
    ],
  },
  {
    id: "music",
    name: "موسيقى ومظهر",
    price: 250,
    tagline: "ومعاها موسيقى، ومظهر تختاره",
    photos: 10,
    messageMax: 800,
    themes: 9,
    music: true,
    revisions: 1,
    bullets: [
      "كل ما في «الصفحة»",
      "موسيقى: أربعة عشر مقطعًا من عندنا، أو ملف ترفعه أنت",
      "حتى ١٠ صور",
      "اختيار المظهر من تسعة",
      "رسالة حتى ٨٠٠ حرف",
      "تعديل واحد بعد التسليم",
    ],
  },
  {
    id: "full",
    name: "الكاملة",
    price: 400,
    tagline: "أكبر رسالة، وأكثر صور، وأولوية",
    photos: 15,
    messageMax: 1500,
    themes: 9,
    music: true,
    revisions: 2,
    bullets: [
      "كل ما في «موسيقى ومظهر»",
      "حتى ١٥ صورة",
      "رسالة حتى ١٥٠٠ حرف",
      "تعديلان بعد التسليم",
      "أولوية: تُعمل قبل غيرها",
    ],
  },
];

export const TIER = (id) => TIERS.find((tier) => tier.id === id) || TIERS[0];

// ------------------------------------------------------------------ المدة
//
// مدة بقاء الصفحة قبل أن تُقفل ويُحذف كل ما فيها. الأيام هنا هي الحقيقة: الخادم
// يحسب بها الأجل، ومهمة التنظيف اليومية تحذف ما انتهى. ولا سعر هنا: التسعير
// لصاحب المنتج، يُضاف حقل price حين يحدّده.
export const DURATIONS = [
  { days: 30, label: "شهر واحد" },
  { days: 90, label: "ثلاثة أشهر" },
  { days: 180, label: "ستة أشهر" },
  { days: 365, label: "سنة كاملة" },
];

export const DURATION = (days) => DURATIONS.find((item) => item.days === Number(days)) || DURATIONS[2];

// ------------------------------------------------------------------ المناسبات
//
// لكل مناسبة حقولها: فرح يحتاج مكانًا وتاريخًا ووقتًا وخريطة، ورسالة حب لا تحتاج
// مكانًا. النموذج في الاستوديو يعرض حقول المناسبة وحدها، والصفحة تعرض ما مُلئ منها.
//
// line: سطر الغلاف، و{to} يُستبدل بالاسم. closing: سطر الخاتمة. sign: كيف يوقّع
// المُهدي. layout: شكل الصفحة (letter أو invitation). fields: الحقول الإضافية.
// rsvp: هل تطلب الصفحة من الضيف تأكيد حضوره؟ الدعوات وحدها، لأن الحضور لا معنى
// له في رسالة حب أو معايدة.
export const OCCASIONS = [
  {
    id: "love",
    label: "رسالة حب",
    line: "لأنك أنت",
    closing: "من قلبي",
    sign: "بحبك،",
    layout: "letter",
    fields: [],
    hint: "صورة أو صورتان تكفيان.",
    modes: ["congratulation"],
  },
  {
    id: "birthday",
    label: "عيد ميلاد",
    line: "عيد ميلاد سعيد يا {to}",
    closing: "كل سنة وأنت بخير",
    sign: "من",
    layout: "letter",
    fields: ["eventDate"],
    hint: "تاريخ الميلاد يظهر تحت الاسمين، وصورة أو صورتان.",
    modes: ["congratulation"],
  },
  {
    id: "anniversary",
    label: "ذكرى",
    line: "كل سنة وأنت معي",
    closing: "وكل سنة وأنت أقرب",
    sign: "من",
    layout: "letter",
    fields: ["eventDate"],
    hint: "تاريخ البداية يظهر تحت الاسمين.",
    modes: ["congratulation"],
  },
  {
    id: "valentine",
    label: "عيد الحب",
    line: "كل عيد حب وأنت حبيبي",
    closing: "وعيدك سعيد",
    sign: "من",
    layout: "letter",
    fields: [],
    hint: "بلا مكان ولا خريطة.",
    modes: ["congratulation"],
  },
  {
    id: "eid",
    label: "عيد",
    line: "عيد سعيد يا {to}",
    closing: "وكل عام وأنت بخير",
    sign: "من",
    layout: "letter",
    fields: [],
    hint: "بلا مكان ولا خريطة.",
    modes: ["congratulation"],
  },
  {
    id: "success",
    label: "نجاح",
    line: "مبروك يا {to}",
    closing: "وعقبال اللي بعده",
    sign: "من",
    layout: "letter",
    fields: ["grade"],
    hint: "اكتب السنة أو الصف اللي عدّاه، وصورة أو صورتان.",
    modes: ["congratulation"],
  },
  {
    id: "newborn",
    label: "مولود جديد",
    line: "ألف مبروك المولود",
    closing: "ربنا يحفظه",
    sign: "من",
    layout: "letter",
    fields: ["eventDate"],
    hint: "تاريخ الميلاد، وصور المولود.",
    modes: ["invitation", "congratulation"],
  },
  {
    id: "engagement",
    label: "خطوبة",
    line: "مبروك الخطوبة",
    closing: "وعقبال الفرح",
    sign: "من",
    layout: "invitation",
    rsvp: true,
    fields: ["venue", "eventDate", "eventTime", "mapUrl"],
    hint: "دعوة: المكان والتاريخ والوقت وخريطة.",
    modes: ["invitation", "congratulation"],
  },
  {
    id: "katb_ketab",
    label: "كتب كتاب",
    line: "دعوة كتب كتاب",
    closing: "بارك الله لهما",
    sign: "من",
    layout: "invitation",
    rsvp: true,
    fields: ["venue", "eventDate", "eventTime", "mapUrl"],
    hint: "دعوة: المكان والتاريخ والوقت وخريطة.",
    modes: ["invitation"],
  },
  {
    id: "wedding",
    label: "فرح",
    line: "دعوة فرح",
    closing: "مبروك يا حبايب",
    sign: "من",
    layout: "invitation",
    rsvp: true,
    fields: ["venue", "eventDate", "eventTime", "mapUrl"],
    hint: "دعوة: المكان والتاريخ والوقت وخريطة، وصور أكثر من غيرها.",
    modes: ["invitation", "congratulation"],
  },
];

export const OCCASION = (id) => OCCASIONS.find((item) => item.id === id) || OCCASIONS[0];

// ------------------------------------------------------------------ الوضعان
//
// كل مناسبة لها وضع أو وضعان:
//   دعوة: المكان والوقت والخريطة وتأكيد الحضور وألبوم الضيوف.
//   تهنئة: رسالة منك لصاحب المناسبة، وخلاص — بلا مكان ولا عدّ حضور.
// الخطوبة والفرح والمولود فيهم الاتنين. رسالة الحب والنجاح تهنئة بطبيعتها.
export const MODES = [
  { id: "congratulation", label: "تهنئة", note: "رسالة منك لصاحب المناسبة: الأسماء، والكلام، والصور، والموسيقى، وصوتك." },
  { id: "invitation", label: "دعوة", note: "دعوة للضيوف: المكان والتاريخ والوقت والخريطة، وتأكيد الحضور، وألبوم صور." },
];

export const MODE = (id) => MODES.find((item) => item.id === id) || MODES[0];

export const occasionModes = (occasion) => (occasion && occasion.modes) || ["congratulation"];

// حقول المناسبة: الاسم على الشاشة، والحد الأقصى لما يُكتب فيه.
export const FIELDS = {
  grade: { label: "السنة أو الصف", placeholder: "الثالث الثانوي", max: 60 },
  venue: { label: "المكان", placeholder: "قاعة النيل — الزمالك", max: 120 },
  eventDate: { label: "التاريخ", type: "date", max: 10 },
  eventTime: { label: "الوقت", placeholder: "٨ مساءً", max: 40 },
  mapUrl: { label: "رابط الموقع على الخريطة", placeholder: "https://maps.app.goo.gl/...", max: 500 },
};

// شكل الصفحة يُشتق من المناسبة، فلا خيار إضافي في النموذج على الهاتف.
export const LAYOUTS = ["letter", "invitation"];

// ------------------------------------------------------------------ المظاهر
//
// تسعة مظاهر، كل واحد يغيّر الخط والمقاس والزخرفة والحركة، لا لون الخلفية وحده:
// خطّان (Amiri للنص، وAlmarai للواجهة) بأحجام وتباعد مختلف، وزخرفة مرسومة في
// التنسيق نفسه، وحركة مختلفة (قطرات، أو شرارات صاعدة، أو تلاشٍ بطيء بلا حركة).
export const THEMES = [
  { id: "rose", label: "وردة", note: "خمري وذهبي", fits: "حب، ذكرى" },
  { id: "ivory", label: "عاجي", note: "ورق كريمي وحبر بنّي", fits: "عيد ميلاد، رسالة" },
  { id: "midnight", label: "منتصف الليل", note: "كحلي وفضي", fits: "حب، عيد الحب" },
  { id: "emerald", label: "زمرّدي", note: "أخضر داكن وذهبي", fits: "خطوبة، عيد" },
  { id: "classic", label: "كلاسيكي", note: "أسود على ورق، بلا حركة", fits: "رسالة، ذكرى" },
  { id: "cinematic", label: "سينمائي", note: "أسود بضوء دافئ وشرارات", fits: "حب، فرح" },
  { id: "ornament", label: "زخرفي", note: "نجمة ثمانية ذهبية", fits: "فرح، كتب كتاب" },
  { id: "ottoman", label: "عثماني", note: "عنّابي وذهبي، وطغراء", fits: "فرح، مولود" },
  { id: "pharaonic", label: "فرعوني", note: "حجر رمل ولازورد", fits: "فرح، خطوبة" },
];

export const THEME_IDS = THEMES.map((theme) => theme.id);

// ------------------------------------------------------------------ الموسيقى
//
// أربعة عشر مقطعًا صُنعت لهذا المشروع خصيصًا: كل نغمة فيها موجة تُحسب في
// scripts/make-music.py (بيانو، ووتريات، وعود، وناي، وجرس، وإيقاع يد)، فلا
// عيّنة ولا تسجيل ولا أغنية لأحد فيها. لا حقّ لطرف ثالث ولا سؤال ترخيص،
// ويجوز للعميل بيع صفحته وعلى الصفحة هذه الموسيقى.
//
// البديل: رابط يختاره العميل. الصفحة تعرضه زرًّا يفتحه في تاب جديد، ولا تُشغّل
// من عند غيرنا شيئًا.
export const TRACKS = [
  { id: "liqaa", title: "لقاء", mood: "رومانسي دافئ", note: "راست، قانون يعزف وأكورديون يمدّ تحته", fits: "حب، خطوبة", file: "/music/liqaa.mp3", seconds: 96 },
  { id: "whisper", title: "همس", mood: "هادئ وحميم", note: "بيانو على الراست ووتريات خفيفة", fits: "حب، ذكرى", file: "/music/whisper.mp3", seconds: 96 },
  { id: "tide", title: "مدّ", mood: "ساكن وعريض", note: "وتريات عريضة وباص عميق، بلا إيقاع", fits: "منتصف الليل، سينمائي", file: "/music/tide.mp3", seconds: 96 },
  { id: "dawn", title: "فجر", mood: "صباحي خفيف", note: "جرس يعزف لحنًا قصيرًا فوق وتر هادئ", fits: "عاجي، عيد ميلاد", file: "/music/dawn.mp3", seconds: 96 },
  { id: "oud", title: "عود", mood: "شرقي دافئ", note: "تقاسيم حجاز على العود، وإيقاع في نصفها الثاني", fits: "عثماني، زخرفي", file: "/music/oud.mp3", seconds: 96 },
  { id: "ney", title: "ناي", mood: "شوق شرقي", note: "لحن طويل على البياتي، ووتر يفتح تحته", fits: "عثماني، فرعوني", file: "/music/ney.mp3", seconds: 96 },
  { id: "longing", title: "شوق", mood: "شوق طويل", note: "ناي متقطّع على الكرد بمسافات وسكوت", fits: "فراق، رسالة", file: "/music/longing.mp3", seconds: 96 },
  { id: "zaffa", title: "زفّة", mood: "فرح وزغرودة", note: "إيقاع بلدي وأكورديون وعود وقانون", fits: "فرح، كتب كتاب", file: "/music/zaffa.mp3", seconds: 96 },
  { id: "nile", title: "نيل", mood: "إيقاع وحركة", note: "طبلة ثابتة وباص طويل وناي يعبر", fits: "فرعوني، فرح", file: "/music/nile.mp3", seconds: 96 },
  { id: "tahnia", title: "تهنئة", mood: "خبر حلو", note: "أجراس سعيدة ووتريات خفيفة", fits: "مولود، عيد", file: "/music/tahnia.mp3", seconds: 96 },
  { id: "lace", title: "دانتيلا", mood: "مرح خفيف", note: "علبة موسيقى سريعة، جرسان يتلاحقان", fits: "عيد ميلاد، عاجي", file: "/music/lace.mp3", seconds: 96 },
  { id: "cinema", title: "سينما", mood: "واسع ومؤثر", note: "وتريات عريضة ونبض منخفض وبيانو بطيء", fits: "سينمائي، فرح", file: "/music/cinema.mp3", seconds: 96 },
  { id: "huzn", title: "حنين", mood: "ذكرى وحزن خفيف", note: "أكورديون بطيء على النهاوند وقانون ينقر", fits: "ذكرى، رسالة", file: "/music/huzn.mp3", seconds: 96 },
  { id: "sakina", title: "سكينة", mood: "عزاء وسكون", note: "صبا هادئة، قانون متفرّق بلا إيقاع", fits: "عزاء، رسالة صامتة", file: "/music/sakina.mp3", seconds: 96 },
];

export const TRACK = (id) => TRACKS.find((track) => track.id === id) || null;

// ------------------------------------------------------------------ حدود
// أوسع طابق هو السقف الذي يقبله الخادم من أي مدخل.
export const HARD_MAX_PHOTOS = Math.max(...TIERS.map((tier) => tier.photos));
export const HARD_MAX_MESSAGE = Math.max(...TIERS.map((tier) => tier.messageMax));

// ------------------------------------------------------------------ المثال
//
// صفحة المثال: صفحة كاملة من النوع الذي يستلمه العميل، بصور رُسمت لهذا المشروع
// (انظر img/)، فلا صورة شخص ولا حقّ لطرف ثالث.
export const DEMO = {
  data: {
    from: "أحمد",
    to: "مروة",
    occasion: "anniversary",
    theme: "rose",
    eventDate: "2026-12-17",
    layout: "letter",
    tier: "music",
    message:
      "مروة،\nفي يوم زي النهارده قررنا نمشي الطريق ده مع بعض، وكل سنة بتعدّي وأنا متأكد إن القرار ده أحسن حاجة عملتها في حياتي.\n\nمش محتاج مناسبة عشان أقولك إني بحبك، بس المناسبة النهارده بتخلّيني أقولها بصوت أعلى شوية.\n\nكل سنة وأنت أقرب، وكل سنة وأنا بختارك من أول وجديد.",
  },
  photos: ["/img/night.jpg", "/img/wreath.jpg", "/img/heart.jpg", "/img/stars.jpg"],
  music: { kind: "track", track: "whisper" },
};

// ------------------------------------------------------------------ صفحات المثال
//
// صفحة مثال حقيقية لكل مناسبة، لا لقطة ولا محاكاة: الضيف يفتحها فيعزف الموسيقى،
// وتتكتب الرسالة، ويجرّب تأكيد الحضور والألبوم فعلًا. معرّفاتها هنا وحدها،
// واللاندنج تقرأ منها.
export const DEMO_PAGES = {
  love: "KV22WT46izAV4nT2",
  birthday: "rSKWW4MU9yySR9MA",
  anniversary: "XTVS5w3zfeEGJpRW",
  valentine: "6ufWVxaDCrjz5aKk",
  eid: "v6byiVHdsNsbhWHM",
  newborn: "wBtyGdHEEaajeE8r",
  engagement: "AzebwhF58cHTp6Ry",
  katb_ketab: "hyH9GNwazyDeEK6T",
  wedding: "mtpgDu5KtRYwVxqD",
  success: "ahbUVUDJsXK9ek3D",
  sealed: "S3hrtRpKo9SFTrxr",
  congrats: "qJqAQhVVQ94SAx8q",
};

export const demoUrl = (occasionId) => `/p/${DEMO_PAGES[occasionId] || DEMO_PAGES.love}`;
