import type { TextLocale } from "@mediwise/engine";

const review = (text: string) => text;

const hindi = {
  "Not Found": review("नहीं मिला"),
  Unauthorized: review("साइन इन ज़रूरी है।"),
  "Sign in to continue.": review("आगे बढ़ने के लिए साइन इन करें।"),
  "Your session is not valid. Sign in again.": review("आपका सत्र मान्य नहीं है। फिर से साइन इन करें।"),
  "Service Unavailable": review("सेवा उपलब्ध नहीं है।"),
  "We cannot check your session. Try again later.": review(
    "हम आपके सत्र की जाँच नहीं कर पा रहे हैं। बाद में फिर कोशिश करें।",
  ),
  "Internal Server Error": review("सर्वर में गड़बड़ी हुई।"),
  "Invalid request": review("अनुरोध सही नहीं है।"),
  "Malformed JSON in request body": review("अनुरोध में JSON सही नहीं है।"),
  "Content Too Large": review("अनुरोध बहुत बड़ा है।"),
  "The request is larger than 100 KB.": review("अनुरोध का आकार 100 KB से ज़्यादा है।"),
  "Too Many Requests": review("बहुत ज़्यादा अनुरोध आए हैं।"),
  "We deleted your data but not your sign-in. Try again.": review(
    "हमने आपका डेटा हटा दिया, लेकिन साइन इन की जानकारी नहीं हटा सके। फिर से कोशिश करें।",
  ),
  "You already have a self profile": review("आपकी अपनी प्रोफ़ाइल पहले से है।"),
  "You can have up to 8 profiles": review("आप 8 प्रोफ़ाइल की सीमा तक पहुँच गए हैं।"),
  "The self relation cannot change": review("“आप” वाला रिश्ता बदला नहीं जा सकता।"),
  "You cannot remove the self profile": review("आप अपनी प्रोफ़ाइल नहीं हटा सकते।"),
  "We could not find this profile": review("हमें यह प्रोफ़ाइल नहीं मिली।"),
  "Confirm that you are this child’s parent or guardian": review(
    "पुष्टि करें कि आप इस बच्चे के माता-पिता या अभिभावक हैं",
  ),
  "Accept the health data consent before MediWise reads a report.": review(
    "MediWise को रिपोर्ट पढ़ने देने से पहले अपने स्वास्थ्य डेटा के इस्तेमाल की सहमति दें।",
  ),
  "We could not find this report": review("हमें यह रिपोर्ट नहीं मिली।"),
  "We do not accept new reports at the moment. Try again later.": review(
    "अभी हम नई रिपोर्ट नहीं ले रहे हैं। बाद में फिर कोशिश करें।",
  ),
  "MediWise cannot read reports at the moment. Try again later.": review(
    "MediWise अभी रिपोर्ट नहीं पढ़ सकता। बाद में फिर कोशिश करें।",
  ),
  "Some files did not finish uploading": review("कुछ फ़ाइलें पूरी तरह अपलोड नहीं हुईं।"),
  "This upload is too old. Upload the report again.": review(
    "यह अपलोड बहुत पुराना है। रिपोर्ट फिर से अपलोड करें।",
  ),
  "This file is damaged or is not a PDF. Upload the report again.": review(
    "यह फ़ाइल खराब है या PDF नहीं है। रिपोर्ट फिर से अपलोड करें।",
  ),
  "We could not open the photos. Upload JPEG or PNG photos.": review(
    "हम फ़ोटो नहीं खोल सके। JPEG या PNG फ़ोटो अपलोड करें।",
  ),
  "This file is already in your reports.": review("यह फ़ाइल पहले से आपकी रिपोर्ट में है।"),
  "We found no lab values in this file. Upload a lab report.": review(
    "हमें इस फ़ाइल में लैब जाँच के मान नहीं मिले। लैब रिपोर्ट अपलोड करें।",
  ),
  "These files are larger than 40 MB together. Upload a smaller PDF.": review(
    "इन फ़ाइलों का कुल साइज़ 40 MB से ज़्यादा है। छोटी PDF अपलोड करें।",
  ),
  "Add a date of birth to this profile. Then try again.": review(
    "इस प्रोफ़ाइल में जन्म की तारीख डालें। फिर से कोशिश करें।",
  ),
  "You reached your limit for reading reports today. Try again tomorrow.": review(
    "आज आपकी रिपोर्ट पढ़ने की सीमा पूरी हो गई है। कल फिर कोशिश करें।",
  ),
  "We could not read this report. Upload clearer photos or a smaller PDF.": review(
    "हम यह रिपोर्ट नहीं पढ़ सके। साफ़ फ़ोटो या छोटी PDF अपलोड करें।",
  ),
  "We could not read this report. Try again in a few minutes.": review(
    "हम यह रिपोर्ट पढ़ नहीं सके। कुछ मिनट बाद फिर से कोशिश करें।",
  ),
  "We could not read the values in this report. Upload clearer photos or a PDF.": review(
    "हम इस रिपोर्ट के मान नहीं पढ़ सके। ज़्यादा साफ़ फ़ोटो या PDF अपलोड करें।",
  ),
  "This marker is not in this report": review("यह मार्कर इस रिपोर्ट में नहीं है"),
  "This profile has no value for this marker": review("इस मार्कर का कोई मान नहीं"),
  "You can retry only a report that failed": review(
    "आप सिर्फ़ उसी रिपोर्ट के लिए फिर कोशिश कर सकते हैं जिसे हम पढ़ नहीं सके।",
  ),
  "We are reading this report": review("हम आपकी रिपोर्ट पढ़ रहे हैं।"),
  "MediWise can write the Hindi text only after it reads the report": review(
    "MediWise रिपोर्ट पढ़ने के बाद ही हिंदी में लिख सकता है।",
  ),
  "We cannot write the Hindi text at the moment. Try again later.": review(
    "अभी हम हिंदी में नहीं लिख पा रहे हैं। बाद में फिर कोशिश करें।",
  ),
  "Report reads need attention": review("रिपोर्ट पढ़ने में समस्या है।"),
  "A year in review needs two reports from one year": review(
    "साल के सार के लिए एक साल की दो रिपोर्ट चाहिए।",
  ),
  "You can share a report only after MediWise reads it": review(
    "जब MediWise रिपोर्ट पढ़ ले, तभी आप उसे शेयर कर सकते हैं।",
  ),
  "We could not find this link": review("हमें यह लिंक नहीं मिला।"),
  "This link has ended": review("यह लिंक बंद हो गया है"),
  "We could not find this episode": review("हमें यह एपिसोड नहीं मिला"),
  "Select reports of the same person": review("एक ही व्यक्ति की रिपोर्ट चुनें।"),
  "Wait until we read the report": review("जब तक हम रिपोर्ट पढ़ न लें, तब तक इंतज़ार करें।"),
  "Select an end date on or after the start date": review(
    "अंत की तारीख शुरुआत की तारीख के बराबर या उसके बाद की चुनें।",
  ),
  "Select a different report": review("कोई दूसरी रिपोर्ट चुनें।"),
  "Select a report of the same person": review("उसी व्यक्ति की कोई रिपोर्ट चुनें।"),
  "Wait until we read both reports": review("जब तक हम दोनों रिपोर्ट पढ़ न लें, तब तक इंतज़ार करें।"),
  "You have no report credits left.": review("आपके पास कोई रिपोर्ट क्रेडिट नहीं बचा।"),
  "You can add 5 reports in one day. Try again tomorrow.": review(
    "आप एक दिन में 5 रिपोर्ट जोड़ सकते हैं। कल फिर कोशिश करें।",
  ),
  "MediWise can read your reports 10 times in one day. Try again tomorrow.": review(
    "MediWise एक दिन में आपकी रिपोर्ट 10 बार पढ़ सकता है। कल फिर कोशिश करें।",
  ),
  "You have no free credits.": review("आपके पास इस्तेमाल के लिए कोई क्रेडिट नहीं बचा।"),
  "You have no free credits. Buy credits to get more questions.": review(
    "आपके पास इस्तेमाल के लिए कोई क्रेडिट नहीं बचा। और सवाल पूछने के लिए क्रेडिट खरीदें।",
  ),
  "You have no questions left. Use 1 credit to get 20 more questions.": review(
    "आपके पास कोई सवाल बाकी नहीं है। 20 और सवालों के लिए 1 क्रेडिट इस्तेमाल करें।",
  ),
  "You have no questions left. Buy credits to ask more questions.": review(
    "आपके पास कोई सवाल बाकी नहीं है। और सवाल पूछने के लिए क्रेडिट खरीदें।",
  ),
  "You have no questions left. Add a report to get 5 more questions.": review(
    "आपके पास कोई सवाल बाकी नहीं है। 5 और सवालों के लिए एक रिपोर्ट जोड़ें।",
  ),
  "This pack does not exist.": review("यह पैक मौजूद नहीं है।"),
  "Order not found": review("ऑर्डर नहीं मिला।"),
  "The webhook signature is not valid.": review("वेबहुक का हस्ताक्षर मान्य नहीं है।"),
  "We could not save this question. Try again.": review("हम यह सवाल सेव नहीं कर सके। फिर से कोशिश करें।"),
  "We could not find this question": review("हमें यह सवाल नहीं मिला।"),
  "The assistant is not available now. Try again later.": review(
    "सहायक अभी उपलब्ध नहीं है। बाद में फिर कोशिश करें।",
  ),
  "You can ask 6 questions in one minute. Try again later.": review(
    "आप एक मिनट में 6 सवाल पूछ सकते हैं। बाद में फिर कोशिश करें।",
  ),
  "You can ask 30 questions in one day. Try again tomorrow.": review(
    "आप एक दिन में 30 सवाल पूछ सकते हैं। कल फिर कोशिश करें।",
  ),
  "Agree to the review before you ask a question.": review(
    "सवाल पूछने से पहले सहमति दें कि MediWise की टीम आपके सवाल और उत्तर पढ़ सकती है।",
  ),
};

export type ProblemText = keyof typeof hindi;

export function isProblemText(text: string): text is ProblemText {
  return Object.hasOwn(hindi, text);
}

export function problemText(text: string, locale: TextLocale) {
  return locale === "hi" && isProblemText(text) ? hindi[text] : text;
}
