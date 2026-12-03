import type { Messages } from "..";
import { review } from "../review";
import { formatCount } from "../locales";

export const report: Messages["report"] = {
  title: "आपकी रिपोर्ट",
  markerCount: (count: number) => `${formatCount("hi", count)} मार्कर`,
  loadError: "हम यह रिपोर्ट लोड नहीं कर सके।",
  readError: "हम यह रिपोर्ट पढ़ नहीं सके।",
  deleted: review("हमने रिपोर्ट हटा दी।"),
  dateAmbiguous: review(
    "रिपोर्ट की तारीख जाँचें। लैब ने इसे ऐसे छापा है कि इसे दो तरह से पढ़ा जा सकता है।",
  ),
  compare: "रिपोर्ट की तुलना करें",
  export: "डॉक्टर के लिए एक्सपोर्ट करें",
  delete: "रिपोर्ट हटाएँ",
  paused: "अभी रिपोर्ट पढ़ना रुका हुआ है। पढ़ना फिर शुरू होने पर हम आपकी रिपोर्ट पढ़ेंगे।",
  reading: "हम आपकी रिपोर्ट पढ़ रहे हैं। रिपोर्ट तैयार होने पर यह पेज अपडेट होगा।",
  readAgain: "फिर से पढ़ें",
  sections: {
    nav: review("रिपोर्ट के हिस्से"),
    markers: "मार्कर",
    followUps: "अगले कदम",
    unmeasured: review("नहीं मापे गए"),
    doctorQuestions: "डॉक्टर से पूछने के सवाल",
  },
  status: {
    draft: "अपलोड हो रही है",
    queued: "कतार में",
    processing: "पढ़ी जा रही है",
    paused: "रुकी हुई",
    done: "तैयार",
    failed: "पढ़ नहीं सके",
  },
  summary: {
    score: (score: number | null) => `आपका स्कोर ${score} है।`,
    coverage: (panel: string, measured: number, core: number) =>
      review(
        `${panel}, ${formatCount("hi", core)} में से ${formatCount("hi", measured)} मुख्य मार्कर`,
      ),
    verdictHint: review(
      "यह वाक्य सिर्फ़ आपके स्कोर के वे मार्कर गिनता है जिनकी कैलिब्रेटेड रेंज है। रिपोर्ट का नाम सभी मार्कर गिनता है।",
    ),
    capped: (measured: number, core: number) =>
      review(
        `हमने स्कोर की ऊपरी सीमा तय की। इस रिपोर्ट में ${formatCount("hi", core)} में से ${formatCount("hi", measured)} मुख्य मार्कर हैं।`,
      ),
    tiers: {
      apex: review("एपेक्स"),
      platinum: review("प्लैटिनम"),
      gold: review("गोल्ड"),
      silver: review("सिल्वर"),
      bronze: review("ब्रॉन्ज़"),
    },
    panels: {
      partial: review("अधूरा पैनल"),
      comprehensive: review("पूरा पैनल"),
      standard: review("सामान्य पैनल"),
    },
  },
  labs: (names: string[]) => `लैब: ${names.join(", ")}`,
  rename: {
    open: "नाम बदलें",
    label: "रिपोर्ट का नाम",
    help: "MediWise रिपोर्ट की तारीख़ों और उसकी जाँचों से नाम बनाता है।",
    save: "नाम सेव करें",
    cancel: "रद्द करें",
    restore: "MediWise का बनाया नाम लगाएँ",
    saveError: "हम नाम सेव नहीं कर सके। फिर से कोशिश करें।",
    characters: (count: string, max: string) => `${max} में से ${count} अक्षर`,
  },
  note: {
    label: "इस जाँच के नोट",
    help: review("MediWise यह नोट नहीं पढ़ता। आपके डॉक्टर इसे एक्सपोर्ट में देखते हैं।"),
    placeholder: review("उदाहरण: इस टेस्ट से पहले मुझे दो हफ़्ते तक थकान थी।"),
    saving: "सेव हो रहा है",
    saved: "सेव हो गया",
    saveError: "हम नोट सेव नहीं कर सके। फिर से कोशिश करने के लिए फ़ील्ड के बाहर क्लिक करें।",
    characters: (count: string, max: string) => `${max} में से ${count} अक्षर`,
  },
  patterns: {
    title: "पैटर्न",
    description: review("ये संकेत दो या ज़्यादा मार्कर से मिलते हैं।"),
    markers: "इस पैटर्न के मार्कर",
    whatToDo: review("क्या करें: "),
    sources: (count: number) => `स्रोत (${formatCount("hi", count)})`,
  },
  findings: {
    title: "नतीजे",
    description: review("आपकी पिछली रिपोर्ट के बाद क्या बदला, और कौन से नतीजे एक साथ जुड़े हैं।"),
    cited: "इस नतीजे में बताए गए",
  },
  settled: {
    title: review("बाद की रिपोर्ट से तय"),
    description: review(
      "बाद की एक रिपोर्ट इन नतीजों का जवाब देती है। हर लाइन छपी हुई रिपोर्ट से ली गई है।",
    ),
    settledBy: (date: string, lab: string | null) =>
      review(
        lab ? `${date} की ${lab} रिपोर्ट ने इसे तय किया।` : `${date} की रिपोर्ट ने इसे तय किया।`,
      ),
  },
  sequence: {
    confirmedBy: (date: string, lab: string | null) =>
      review(
        lab
          ? `${date} की ${lab} रिपोर्ट में यह नतीजा फिर से आया।`
          : `${date} की रिपोर्ट में यह नतीजा फिर से आया।`,
      ),
    steps: "तारीख के क्रम में नतीजे",
  },
  links: {
    title: "जुड़ी हुई रिपोर्ट",
    description: review(
      "किसी रिपोर्ट की दोबारा जाँच या दूसरी राय। बाद की रिपोर्ट पहले की रिपोर्ट की किसी लाइन को तय कर सकती है।",
    ),
    repeatOf: (report: string) => `"${report}" की दोबारा जाँच`,
    secondOpinionOf: (report: string) => `"${report}" पर दूसरी राय`,
    repeatedIn: (report: string) => `"${report}" में दोबारा जाँच`,
    secondOpinionIn: (report: string) => `"${report}" में दूसरी राय`,
    proposed: review(
      "MediWise ने यह जोड़ी ढूँढी। अगर बाद की रिपोर्ट वही जाँच दोहराती है, तो इसकी पुष्टि करें।",
    ),
    detected: review(
      "दोनों रिपोर्ट में 90 दिन के अंदर एक ही जाँच है। इसलिए MediWise ने इन्हें जोड़ा।",
    ),
    undo: "लिंक हटाएँ",
    confirm: "लिंक की पुष्टि करें",
    dismiss: "लिंक हटाएँ",
    otherReport: "रिपोर्ट",
    kind: "प्रकार",
    kinds: { repeat: "दोबारा जाँच", second_opinion: "दूसरी राय" },
    add: "रिपोर्ट जोड़ें",
    adding: "जोड़ रहे हैं",
    failed: "हम लिंक सेव नहीं कर सके। फिर से कोशिश करें।",
  },
  moveFirst: {
    title: review("पहले इन पर काम करें"),
    more: (count: number) => review(`${formatCount("hi", count)} और`),
  },
  narrative: {
    title: "आपकी रिपोर्ट क्या कहती है",
    headings: {
      "The headline": "मुख्य बात",
      "What stands out": "क्या अलग दिखता है",
      "What looks good": "क्या अच्छा है",
      "What to do next": "आगे क्या करें",
    },
  },
  translation: {
    writing: "हम यह रिपोर्ट हिंदी में लिख रहे हैं। तब तक कुछ हिस्से अंग्रेज़ी में दिखेंगे।",
    failed: "हम यह पूरी रिपोर्ट हिंदी में नहीं लिख सके। कुछ हिस्से अंग्रेज़ी में दिखते हैं।",
  },
  followUps: {
    empty: "इस रिपोर्ट में कोई अगला कदम नहीं है।",
    next: "अगला कदम: ",
    kinds: {
      retest: review("फिर से टेस्ट"),
      supplement: review("सप्लीमेंट"),
      measure: review("माप लें"),
    },
  },
  unmeasured: {
    empty: review("इस रिपोर्ट में हर मुख्य मार्कर है।"),
    intro: review(
      "इस रिपोर्ट में ये मार्कर नहीं हैं। ज़्यादा मार्कर वाली रिपोर्ट से आपका स्कोर ज़्यादा सटीक होता है।",
    ),
  },
  doctorQuestions: {
    empty: "इस रिपोर्ट में डॉक्टर के लिए कोई सवाल नहीं है।",
    intro: "अगली बार डॉक्टर के पास जाएँ, तो ये सवाल साथ ले जाएँ।",
    copyAll: "सब कॉपी करें",
    copied: "हमने सवाल कॉपी कर दिए।",
    copyError: "हम सवाल कॉपी नहीं कर सके। टेक्स्ट चुनें और उसे कॉपी करें।",
  },
  markers: {
    all: "सभी",
    filterLabel: "मार्कर फ़िल्टर करें",
    shown: "मार्कर दिख रहे हैं",
    noneInFilter: review("इस रिपोर्ट के किसी मार्कर की यह स्थिति नहीं है।"),
    ratios: "अनुपात",
    unmapped: "पहचाना नहीं गया",
    unmappedNote: review("हम इस मार्कर को पहचान नहीं सके। हमने इसे स्कोर नहीं किया।"),
    noValue: "कोई मान नहीं",
  },
  studies: {
    title: "स्टडी",
    description: review(
      "MediWise ये शब्द और मान छपी रिपोर्ट से कॉपी करता है। यह स्कैन की फ़ोटो या ECG ट्रेस नहीं पढ़ता।",
    ),
    kinds: {
      xray: "एक्स-रे",
      ultrasound: "अल्ट्रासाउंड",
      ct: "CT स्कैन",
      mri: "MRI स्कैन",
      ecg: "ECG टेस्ट",
      examination: review("एग्ज़ामिनेशन फ़ॉर्म"),
      pathology: "पैथोलॉजी रिपोर्ट",
      other: "स्टडी",
    },
    impression: review("निष्कर्ष"),
    impressionLabels: {
      ecg: review("छपी हुई व्याख्या"),
      examination: review("डॉक्टर का फ़ैसला"),
    },
    noImpression: review("रिपोर्ट में कोई निष्कर्ष छपा नहीं है।"),
    result: review("परिणाम"),
    specimen: review("सैंपल"),
    adequacy: review("सैंपल की पर्याप्तता"),
    measurements: "माप",
    findings: review("छपे हुए नतीजे"),
    familyHistory: review("परिवार का मेडिकल इतिहास"),
    image: (name: string) => `हम फ़ोटो ${name} इस स्टडी के साथ रखते हैं।`,
    signedBy: (name: string) => `${name} के हस्ताक्षर`,
    page: (fileName: string, page: number) => `${fileName}, पेज ${page}`,
    imageOnly: "यह बिना रिपोर्ट की फ़ोटो है। इसे पढ़ने के लिए रेडियोलॉजिस्ट की रिपोर्ट अपलोड करें।",
  },
  files: {
    title: "इस रिपोर्ट के दूसरे दस्तावेज़",
    description: "हम ये फ़ाइलें इस रिपोर्ट के साथ रखते हैं। हम अभी इन्हें नहीं पढ़ते।",
    identityRemoved: review("हमने पहचान वाला एक पेज हटाया। MediWise पहचान पत्र नहीं रखता।"),
    skipped: (name: string) => `हमने ${name} को छोड़ दिया। यह फ़ाइल पहले से आपकी रिपोर्ट में है।`,
    documentClasses: {
      lab_panel: "लैब रिपोर्ट",
      imaging_report: "इमेजिंग रिपोर्ट",
      ecg_printout: "ECG प्रिंटआउट",
      examination_form: review("एग्ज़ामिनेशन फ़ॉर्म"),
      pathology_report: "पैथोलॉजी रिपोर्ट",
      identity_document: "पहचान पत्र",
      raw_image: "फ़ोटो",
      other: "दूसरी फ़ाइल",
    },
  },
  deleteDialog: {
    title: "यह रिपोर्ट हटाएँ?",
    description: review(
      "इससे रिपोर्ट, उसकी फ़ाइलें और उसके मान हट जाएँगे। आप इसे वापस नहीं ला सकते।",
    ),
    cancel: "रद्द करें",
    deleting: "हटाई जा रही है",
    confirm: "हटाएँ",
  },
};
