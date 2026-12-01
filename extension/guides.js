import { workflows } from './knowledge/catalog.mjs';

export function guideFor(id) {
  const sale = id === 'sales';
  const title = workflows[id].title;
  const party = sale ? 'Buyer' : 'Supplier';
  return { title, steps: [
    { label: 'ALL MODULES', en: 'Open All Modules from TranZact Home.', hi: 'TranZact होम से All Modules खोलें।', mr: 'TranZact होमवरून All Modules उघडा.' },
    { label: 'Sales & Purchase', en: 'Open Sales & Purchase.', hi: 'Sales & Purchase खोलें।', mr: 'Sales & Purchase उघडा.' },
    { label: 'Create Document', en: 'Open Create Document.', hi: 'Create Document खोलें।', mr: 'Create Document उघडा.' },
    { label: title, en: 'Choose ' + title + '.', hi: title + ' चुनें।', mr: title + ' निवडा.' },
    { label: 'Select ' + party, en: 'Select an existing ' + party.toLowerCase() + '. Use the built-in dummy option for the sandbox test.', hi: 'मौजूदा ' + party + ' चुनें। टेस्ट के लिए Dummy विकल्प चुन सकते हैं।', mr: 'विद्यमान ' + party + ' निवडा. चाचणीसाठी Dummy पर्याय वापरू शकता.' },
    { label: '+ Add item manually', en: 'Add the items. Enter a quantity greater than zero on every line and remove unused lines.', hi: 'आइटम जोड़ें। हर पंक्ति की मात्रा शून्य से अधिक रखें और अनावश्यक पंक्तियाँ हटाएँ।', mr: 'आयटम जोडा. प्रत्येक ओळीचे प्रमाण शून्यापेक्षा जास्त ठेवा आणि न वापरलेल्या ओळी काढा.' },
    { label: 'Save Draft', en: 'Complete the required fields, review the document and choose Save Draft. Confirm the document opens and shows Draft.', hi: 'ज़रूरी फ़ील्ड भरें, दस्तावेज़ जाँचें और Save Draft चुनें। दस्तावेज़ पर Draft देखें।', mr: 'आवश्यक माहिती भरा, दस्तऐवज तपासा आणि Save Draft निवडा. दस्तऐवजावर Draft दिसतो का ते तपासा.' },
  ] };
}

export function matchQuestion(text) {
  if (/\b(send|approve|delete|cancel)\b|भेज|पाठव|मंजूर|रद्द/i.test(text)) return null;
  const sales = /order confirmation|sales order|\boc\b|सेल्स ऑर्डर|विक्री आदेश/i.test(text);
  const purchase = /purchase order|\bpo\b|परचेस ऑर्डर|पर्चेस ऑर्डर|खरेदी आदेश|खरीद आदेश/i.test(text);
  return sales === purchase ? null : sales ? 'sales' : 'purchase';
}
