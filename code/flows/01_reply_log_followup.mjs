// flow 1: incoming message -> instant reply -> log row -> follow-up in 2 days
import fs from 'node:fs';
const LOG = 'out/outreach-log.csv';
const REM = 'flows/state/reminders.jsonl';
const inbound = { from: '+201025177036', name: 'Toskanini Restaurant and Cafe', text: 'مهتم' };
const intents = [
  [/مهتم|تمام|عايز|ابعت/, 'حلو. الصفحة التجريبية: https://abdulazizaboetaky.github.io/toskanini-tanta/ — قوللي تحب نغيّر فيها إيه، والتجربة ١٠ أيام من غير أي التزام.'],
  [/سعر|بكام|كلفة/, 'السعر بيتحدد بعد ما تشوف الصفحة وتقوللي محتاج إيه. التجربة ١٠ أيام ببلاش الأول.'],
  [/.*/, 'وصلتني رسالتك. هبعتلك التفاصيل حالًا.'],
];
const reply = (intents.find(([re]) => re.test(inbound.text)) || intents[2])[1];
const ts = new Date();
const row = [ts.toISOString(), inbound.name, inbound.from, 'whatsapp', 'replied', inbound.text, reply].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',');
fs.appendFileSync(LOG, row + '\n');
const due = new Date(ts.getTime() + 2 * 864e5);
fs.appendFileSync(REM, JSON.stringify({ due: due.toISOString(), name: inbound.name, phone: inbound.from, reason: 'no answer after reply', reply }) + '\n');
console.log('INBOUND   ', inbound.name, '|', inbound.from, '|', inbound.text);
console.log('REPLY     ', reply);
console.log('LOG ROW   ', row);
console.log('REMINDER  ', due.toISOString().slice(0, 16).replace('T', ' '), '(بعد يومين)');
