const fs = require('fs');
const f = 'src/lib/billing/midtrans.ts';
let s = fs.readFileSync(f, 'utf8');
if (!s.includes("import { timingSafeEqualString }")) {
  s = s.replace(
    "import { planPriceIdr } from '@/lib/subscription/types';",
    "import { planPriceIdr } from '@/lib/subscription/types';\nimport { timingSafeEqualString } from '@/lib/security-tokens';"
  );
}
if (s.includes('return expected === signature_key;')) {
  s = s.replace(
    'return expected === signature_key;',
    'return timingSafeEqualString(expected, signature_key);'
  );
}
fs.writeFileSync(f, s);
console.log(
  s.includes('timingSafeEqualString(expected, signature_key)')
    ? 'midtrans ok'
    : 'midtrans fail'
);
