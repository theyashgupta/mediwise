import type { Messages } from "..";
import { review } from "../review";

export const hero: Messages["hero"] = {
  title: "आपकी लैब रिपोर्ट, हर मार्कर आसान भाषा में",
  body: review(
    "रिपोर्ट की PDF, फ़ोटो या स्क्रीनशॉट अपलोड करें। MediWise हर मार्कर समझाता है। यह हर मान की तुलना छपी हुई रेफ़रेंस रेंज से और आपकी उम्र, लिंग व वंश की रेंज से करता है। फिर यह हर मार्कर को एक रिपोर्ट से अगली रिपोर्ट तक ट्रैक करता है।",
  ),
  howItWorks: "देखें यह कैसे काम करता है",
  forOneReport: "में एक रिपोर्ट।",
  perReportInPack: (credits: number) => `प्रति रिपोर्ट, ${credits} रिपोर्ट के पैक में।`,
  tax: review("कीमतों में टैक्स शामिल है।"),
  reportAlt:
    "MediWise की एक रिपोर्ट: 81 में से 67 मार्कर कैलिब्रेटेड रेंज में हैं। सबसे पहले urine albumin पर काम करना है। स्कोर 89, Platinum।",
  callouts: {
    files: (count: number) => `${count} फ़ाइलें`,
    filesLabel: "एक रिपोर्ट में PDF या फ़ोटो",
    markers: (count: number) => `${count} मार्कर`,
    markersLabel: "हर मार्कर की जानकारी, प्रकाशित स्रोत के साथ",
    fileTypes: (count: number) => `${count} फ़ाइल टाइप`,
    fileTypesLabel: "PDF, फ़ोटो या पेशेंट पोर्टल का स्क्रीनशॉट",
    patterns: (count: number) => `${count} पैटर्न`,
    patternsLabel: "दो या ज़्यादा मार्कर को जोड़ते हैं",
    sources: (count: number) => `${count} स्रोत`,
    sourcesLabel: "प्रकाशित, जिन पर रेंज आधारित हैं",
  },
};
