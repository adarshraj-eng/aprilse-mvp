// Pre-written answers to common general money and tax questions that don't depend on the payslip.
// The chat shows them when live AI is unavailable. Plain words, no rupee amounts that could date.

type Answer = { en: string; hi: string };

const GENERAL: { match: RegExp; answer: Answer }[] = [
  {
    match: /\bitr\b|income ?tax return|file (my |a |the |an )?(income ?tax )?return|filing (my |a |the )?return|रिटर्न/i,
    answer: {
      en: "An income tax return (ITR) is the yearly form you file with the Income Tax Department to report your income and the tax already paid. Salaried people file it after the year ends, usually by 31 July. You must file if your income is above the tax-free limit, and it's worth filing anyway to get back any tax that was cut by mistake. Most people with one job use ITR-1.",
      hi: "आयकर रिटर्न (ITR) वह सालाना फ़ॉर्म है जिसमें आप आयकर विभाग को अपनी आमदनी और पहले से कटा टैक्स बताते हैं। नौकरीपेशा लोग इसे साल खत्म होने के बाद, आम तौर पर 31 जुलाई तक भरते हैं। अगर आमदनी टैक्स-फ़्री सीमा से ऊपर है तो भरना ज़रूरी है, और गलती से कटा टैक्स वापस पाने के लिए भी भरना फ़ायदेमंद है। एक नौकरी वाले ज़्यादातर लोग ITR-1 भरते हैं।",
    },
  },
  {
    match: /form ?16\b|form ?130\b|फ़ॉर्म ?16|फॉर्म ?16/i,
    answer: {
      en: "Form 16 (being renamed Form 130 under the new Income-tax Act) is the certificate your employer gives you after the year ends. It shows your salary, the deductions they allowed and the tax they cut and paid to the government. You use it to file your return; employers usually give it by mid-June.",
      hi: "फ़ॉर्म 16 (नए आयकर कानून में इसका नाम फ़ॉर्म 130 हो रहा है) वह प्रमाणपत्र है जो कंपनी साल खत्म होने के बाद देती है। इसमें आपकी सैलरी, दी गई छूट और काटकर सरकार को जमा किया गया टैक्स होता है। रिटर्न भरने में इसका इस्तेमाल होता है; कंपनियाँ आम तौर पर इसे जून के बीच तक देती हैं।",
    },
  },
  {
    match: /\bgst\b|goods and services tax|जीएसटी/i,
    answer: {
      en: "GST (Goods and Services Tax) is the tax added to the price of most things you buy, from groceries to phone plans. Shops and companies collect it and pay it to the government. It's separate from income tax, so it doesn't change the tax on your salary.",
      hi: "GST (वस्तु एवं सेवा कर) वह टैक्स है जो ज़्यादातर चीज़ों की कीमत में जुड़ता है, किराने से लेकर फ़ोन प्लान तक। दुकानें और कंपनियाँ इसे लेकर सरकार को जमा करती हैं। यह आयकर से अलग है, इसलिए इससे आपकी सैलरी के टैक्स पर फ़र्क नहीं पड़ता।",
    },
  },
  {
    match: /\bsip\b|systematic investment|lump ?sum|एसआईपी/i,
    answer: {
      en: "A SIP (systematic investment plan) puts a fixed amount into a mutual fund every month, so you buy more units when prices are low and fewer when they're high. A lump sum invests everything at once. SIPs suit a monthly salary and take the guesswork out of timing the market; a lump sum can do better if prices rise soon after, but it's riskier.",
      hi: "SIP (सिस्टमैटिक इन्वेस्टमेंट प्लान) में हर महीने एक तय रकम म्यूचुअल फंड में जाती है, इसलिए दाम कम होने पर ज़्यादा यूनिट और ज़्यादा होने पर कम यूनिट मिलती हैं। लंपसम में सारा पैसा एक बार में लगता है। SIP महीने की सैलरी के लिए ठीक है और बाज़ार का सही समय ढूँढने की चिंता नहीं रहती; लंपसम दाम जल्दी बढ़ें तो बेहतर कर सकता है, पर उसमें जोखिम ज़्यादा है।",
    },
  },
  {
    match: /mutual fund|म्यूचुअल फंड|म्यूचुअल फ़ंड/i,
    answer: {
      en: "A mutual fund pools money from many people, and a professional manager invests it in shares, bonds or both. You own units whose value rises and falls with the market. Equity funds suit goals five or more years away; debt funds are steadier for shorter goals. Past returns don't promise future ones, and AprilSe doesn't recommend specific funds.",
      hi: "म्यूचुअल फंड में बहुत से लोगों का पैसा इकट्ठा होता है, और एक पेशेवर मैनेजर उसे शेयर, बॉन्ड या दोनों में लगाता है। आपके पास यूनिट होती हैं जिनकी कीमत बाज़ार के साथ ऊपर-नीचे होती है। इक्विटी फंड पाँच साल या उससे लंबे लक्ष्यों के लिए ठीक हैं; डेट फंड छोटे लक्ष्यों के लिए ज़्यादा स्थिर हैं। पिछला रिटर्न आगे की गारंटी नहीं है, और AprilSe कोई खास फंड नहीं सुझाता।",
    },
  },
  {
    match: /emergency fund|rainy day|इमरजेंसी फंड|आपातकालीन/i,
    answer: {
      en: "Keep three to six months of your essential expenses (rent, food, EMIs and bills) somewhere safe that you can reach within a day, such as a savings account or a liquid fund. Build it before investing for the long term. If your job or health feels less certain, aim for six months or more.",
      hi: "अपने ज़रूरी खर्च (किराया, खाना, EMI और बिल) के तीन से छह महीने के बराबर पैसा ऐसी सुरक्षित जगह रखें जहाँ से एक दिन में निकाल सकें, जैसे सेविंग्स खाता या लिक्विड फंड। लंबे निवेश से पहले यह बनाएँ। अगर नौकरी या सेहत को लेकर अनिश्चितता है, तो छह महीने या उससे ज़्यादा रखें।",
    },
  },
  {
    match: /monthly budget|make a budget|budgeting|plan my (monthly )?(expenses|spending)|50.?30.?20|खर्च का बजट|बजट (कैसे|बनाएँ|बनाऊँ)/i,
    answer: {
      en: "A simple start is 50/30/20: about half your take-home for needs (rent, food, bills, EMIs), 30% for wants, and 20% for savings and investments. Track one month of spending first to see where it goes, then set limits. Move your savings out on payday, so they happen before the spending.",
      hi: "शुरुआत के लिए 50/30/20 आसान तरीका है: हाथ में आने वाली सैलरी का लगभग आधा ज़रूरतों (किराया, खाना, बिल, EMI) पर, 30% शौक पर, और 20% बचत और निवेश में। पहले एक महीने का खर्च लिखकर देखें कि पैसा कहाँ जाता है, फिर सीमा तय करें। बचत सैलरी वाले दिन ही अलग कर दें, ताकि खर्च से पहले हो जाए।",
    },
  },
  {
    match: /credit score|cibil|क्रेडिट स्कोर|सिबिल/i,
    answer: {
      en: "A credit score, such as your CIBIL score, is a number from 300 to 900 that tells lenders how reliably you repay; above about 750 is seen as good. To raise it, pay every EMI and card bill in full and on time, keep card spending well under your limit, and don't apply for many loans or cards at once. Check your report once a year for mistakes.",
      hi: "क्रेडिट स्कोर, जैसे CIBIL स्कोर, 300 से 900 के बीच की एक संख्या है जो बताती है कि आप कर्ज़ कितने भरोसे से चुकाते हैं; लगभग 750 से ऊपर अच्छा माना जाता है। इसे बढ़ाने के लिए हर EMI और कार्ड बिल पूरा और समय पर भरें, कार्ड का खर्च सीमा से काफ़ी नीचे रखें, और एक साथ कई लोन या कार्ड के लिए आवेदन न करें। साल में एक बार अपनी रिपोर्ट में गलतियाँ जाँचें।",
    },
  },
  {
    match: /inflation|मुद्रास्फीति/i,
    answer: {
      en: "Inflation is the rise in prices over time, so the same rupee buys a little less each year. That's why money left idle loses value, and why long-term savings should aim to grow faster than prices. It also means a raise smaller than inflation is, in real terms, a pay cut.",
      hi: "मुद्रास्फीति का मतलब है समय के साथ दाम बढ़ना, यानी हर साल उसी रुपये में थोड़ा कम सामान आता है। इसलिए खाली पड़ा पैसा अपनी कीमत खोता है, और लंबी बचत ऐसी होनी चाहिए जो दाम से तेज़ बढ़े। इसका यह भी मतलब है कि महंगाई से कम बढ़ोतरी असल में सैलरी में कटौती है।",
    },
  },
  {
    match: /term (life )?insurance|life insurance|health insurance|medical insurance|insurance policy|टर्म इंश्योरेंस|जीवन बीमा|स्वास्थ्य बीमा|हेल्थ इंश्योरेंस/i,
    answer: {
      en: "Term insurance pays your family a lump sum if you die during the policy; it's the cheapest way to get life cover. Health insurance pays hospital bills. Your employer's group health cover usually ends when you leave the job, so a personal policy is worth having too. Keep insurance and investing separate: plans that mix them usually give less of both.",
      hi: "टर्म इंश्योरेंस में पॉलिसी के दौरान आपकी मृत्यु होने पर परिवार को एकमुश्त रकम मिलती है; जीवन बीमा का यह सबसे सस्ता तरीका है। स्वास्थ्य बीमा अस्पताल के बिल भरता है। कंपनी का ग्रुप हेल्थ कवर आम तौर पर नौकरी छोड़ने पर खत्म हो जाता है, इसलिए अपनी पॉलिसी भी रखना ठीक है। बीमा और निवेश अलग रखें: दोनों को मिलाने वाले प्लान आम तौर पर दोनों में कम देते हैं।",
    },
  },
  {
    match: /\bppf\b|public provident|\belss\b|tax.?saver fund/i,
    answer: {
      en: "PPF (Public Provident Fund) is a government savings scheme with a 15-year lock-in and tax-free interest. ELSS is a tax-saving mutual fund that invests in shares, with a 3-year lock-in and returns that go up and down. Both count under 80C, but only in the old tax regime; in the new regime they don't cut your tax.",
      hi: "PPF (पब्लिक प्रोविडेंट फंड) सरकार की बचत योजना है जिसमें 15 साल का लॉक-इन है और ब्याज टैक्स-फ़्री है। ELSS टैक्स बचाने वाला म्यूचुअल फंड है जो शेयरों में लगता है, इसमें 3 साल का लॉक-इन है और रिटर्न ऊपर-नीचे होता है। दोनों 80C में गिने जाते हैं, पर सिर्फ़ पुरानी टैक्स व्यवस्था में; नई व्यवस्था में इनसे टैक्स कम नहीं होता।",
    },
  },
];

/** A pre-written answer to a common general question, or null. */
export function generalAnswer(question: string): Answer | null {
  return GENERAL.find((g) => g.match.test(question))?.answer ?? null;
}

/** How many general topics have a pre-written answer (for tests). */
export const GENERAL_TOPICS = GENERAL.length;
