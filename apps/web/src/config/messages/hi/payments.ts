import type { Messages } from "..";
import { plural } from "../plural";
import { review } from "../review";
import { formatCount } from "../locales";

export const payments: Messages["payments"] = {
  policyLinks: {
    terms: "इस्तेमाल की शर्तें",
    privacy: "निजता नीति",
    refunds: "रिफ़ंड नीति",
    contact: "संपर्क",
  },
  deletion: {
    title: review("अपना MediWise खाता हटाएँ"),
    signIn: review("MediWise ऐप में साइन इन करें।"),
    menu: review("ऊपर दाईं ओर बना गोला चुनें।"),
    settings: review("सेटिंग चुनें।"),
    select: review("“खाता हटाएँ” चुनें।"),
    type: review("DELETE लिखें।"),
    confirm: review("फिर से “खाता हटाएँ” चुनें।"),
    effect: review(
      "MediWise आपकी प्रोफ़ाइल, रिपोर्ट, अपलोड की हुई फ़ाइलें और साइन इन की जानकारी हटा देता है। अगर कोई फ़ाइल नहीं हटती है, तो MediWise फिर से कोशिश करता है। आप इसे वापस नहीं ला सकते।",
    ),
    family: review("परिवार के एक सदस्य की प्रोफ़ाइल हटाएँ"),
    remove: review(
      "फ़ोन पर परिवार या बड़ी स्क्रीन पर प्रोफ़ाइल खोलें। सदस्य के नाम के पास कूड़ेदान का निशान चुनें। “हटाएँ” चुनें। MediWise उस प्रोफ़ाइल, उसकी रिपोर्ट और उन रिपोर्ट की फ़ाइलों को हटा देता है। आपका खाता बना रहता है।",
    ),
    unreadTitle: review("वे रिपोर्ट जिन्हें MediWise पढ़ नहीं पाता"),
    unread: review(
      "अगर MediWise कोई रिपोर्ट नहीं पढ़ पाता और उसमें कोई नतीजे नहीं हैं, तो MediWise उसे हटा देता है। ऐसा आखिरी कोशिश के कम से कम 30 दिन बाद होता है।",
    ),
    kept: review("हम क्या रखते हैं"),
    payments: review("टैक्स कानून के कारण हम पेमेंट का रिकॉर्ड रखते हैं।"),
    usage: review(
      "हम क्रेडिट का रिकॉर्ड रखते हैं। हम असिस्टेंट से पूछे गए आपके सवाल और उनके जवाब हटा देते हैं। हम असिस्टेंट के इस्तेमाल का कुछ डेटा 90 दिनों तक रखते हैं, जैसे सवालों की गिनती और खर्च। इन रिकॉर्ड में आपकी खाता आईडी होती है।",
    ),
    record: review(
      "हम क्या हटाते हैं, इसका एक रिकॉर्ड कम से कम एक साल तक रखते हैं। इसमें समय, हटाई गई चीज़ों की गिनती और आपकी खाता आईडी से बना एकतरफ़ा कोड होता है। इसमें नाम, ईमेल पता या रिपोर्ट की कोई वैल्यू नहीं होती।",
    ),
    help: review("साइन इन नहीं कर पा रहे हैं?"),
    email: review("अपने खाते के ईमेल पते से खाता हटाने का अनुरोध इस पते पर भेजें। "),
    reply: review("हम 30 दिनों के अंदर जवाब देते हैं।"),
  },
  policy: {
    lastChange: (date: string) => `पिछला बदलाव: ${date}।`,
    version: (version: string) => review(`नीति का वर्शन ${version}।`),
    washingtonLink: review("वॉशिंगटन राज्य के उपभोक्ताओं का हेल्थ डेटा"),
    copyright: (year: number, company: string) =>
      review(`© ${year} MediWise. MediWise, ${company} का एक ब्रांड है।`),
  },
  buy: {
    title: "रिपोर्ट क्रेडिट खरीदें",
    loadError: "हम क्रेडिट पैक लोड नहीं कर सके।",
    checkoutError: review("पेमेंट विंडो नहीं खुली। फिर से कोशिश करें।"),
    buy: "खरीदें",
    buyPack: (label: string) => `${label} खरीदें`,
    opening: "पेमेंट खुल रहा है",
  },
  status: {
    waiting: review("हम आपके बैंक से पेमेंट पक्का होने का इंतज़ार कर रहे हैं।"),
    paid: (n: number) =>
      review(
        plural("hi", n, {
          one: `पेमेंट मिल गया। हमने आपके खाते में ${formatCount("hi", n)} रिपोर्ट क्रेडिट जोड़ दिया।`,
          other: `पेमेंट मिल गया। हमने आपके खाते में ${formatCount("hi", n)} रिपोर्ट क्रेडिट जोड़ दिए।`,
        }),
      ),
    late: review(
      "आपके बैंक ने अभी पेमेंट पक्का नहीं किया है। पक्का होने पर आपके क्रेडिट यहाँ दिखेंगे।",
    ),
  },
};
