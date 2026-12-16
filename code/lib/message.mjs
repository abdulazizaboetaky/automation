// lib/message.mjs — the three outreach angles he approved, parameterised per business.
const CAT = {
  restaurant: { what: 'المنيو والفروع', action: 'طلبه', loss: 'مش بيلاقي المنيو وبيسأل حد تاني' },
  cafe:       { what: 'المنيو والفرع', action: 'طلبه', loss: 'مش بيلاقي المنيو وبيسأل حد تاني' },
  gym:        { what: 'المواعيد والاشتراكات', action: 'حجز مكانه', loss: 'مش بيلاقي المواعيد وبيشترك في جيم تاني' },
  clinic:     { what: 'المواعيد والخدمات', action: 'يحجز', loss: 'مش بيلاقي المواعيد وبيحجز عند عيادة تانية' },
  furniture:  { what: 'المعروض والأسعار', action: 'يستفسر', loss: 'مش بيلاقي المعروض وبيشتري من حد تاني' },
  generic:    { what: 'الخدمات والمواعيد', action: 'يتواصل', loss: 'مش بيلاقي التفاصيل وبيسأل حد تاني' },
};

export function waLink(phone, text) {
  const d = String(phone || '').replace(/[^0-9]/g, '');
  let n = '';
  if (/^20(10|11|12|15)[0-9]{8}$/.test(d)) n = d;
  else if (/^0(10|11|12|15)[0-9]{8}$/.test(d)) n = '20' + d.slice(1);
  if (!n) return '';
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

export function renderMessages(d, { demoUrl }) {
  const c = CAT[d.category] || CAT.generic;
  const facts = [
    d.phone ? 'تليفونكم' : null,
    ((Array.isArray(d.hours_table) && d.hours_table.length) || (d.hours && (d.hours.raw || d.hours))) ? 'مواعيدكم' : null,
    d.address ? 'مكانكم على الخريطة' : null,
  ].filter(Boolean);
  const factLine = facts.length ? facts.join(' و') : 'بيانات النشاط';
  const gap = d.gap === 'dead_site'
    ? `الموقع اللي على جوجل مش شغال، فاللي بيدور عليكم ${c.loss}`
    : `على جوجل مفيش لكم موقع، فاللي بيدور عليكم ${c.loss}`;
  return {
    result: `أهلًا ${d.name}، أقدر أعملكم صفحة بتخلي الزبون يشوف ${c.what} ويعمل ${c.action} من الموبايل في خطوتين، وتشوفوها مجانًا ١٠ أيام قبل أي حاجة. تحب أبعتهالك؟`,
    loss: `أهلًا ${d.name}، ${gap}. أقدر أعملكم صفحة بتحل ده، وتشوفوها مجانًا ١٠ أيام. تحب أبعتهالك؟`,
    proof: `أهلًا ${d.name}، عملت لكم نسخة تجريبية من صفحتكم تشوفوها هنا: ${demoUrl}\nفيها ${factLine}. مجانًا ١٠ أيام، ولو مش عاجبتكم مفيش أي التزام. تحب أعدّل فيها إيه؟`,
  };
}
