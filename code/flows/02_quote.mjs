import fs from 'node:fs';
const prices = JSON.parse(fs.readFileSync('flows/price-table.json', 'utf8'));
const req = { business: 'عيادة إبراق لطب و جراحة الفم و الأسنان', service: 'site', extras: ['booking'] };
const base = prices.services[req.service];
const extraLines = req.extras.map(k => prices.extras[k]);
const total = base.price + extraLines.reduce((a, e) => a + e.price, 0);
const quote = `أهلًا ${req.business}،
حسب اللي طلبته، العرض كده:
- ${base.label}: ${base.price} ${prices.currency}${base.per === 'month' ? ' في الشهر' : ''}
${extraLines.map(e => `- ${e.label}: ${e.price} ${prices.currency}`).join('\n')}
الإجمالي: ${total} ${prices.currency}${base.per === 'month' ? ' شهريًا' : ''}
التجربة ١٠ أيام قبل أي دفع، ولو مش عاجبكم مفيش أي التزام.`;
console.log('REQUEST   ', JSON.stringify(req));
console.log('PRICES    ', JSON.stringify({ base: base.price, extras: extraLines.map(e => e.price), total, currency: prices.currency }));
console.log('QUOTE     ');
console.log(quote);
