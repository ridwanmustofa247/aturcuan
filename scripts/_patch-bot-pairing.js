const fs = require('fs');
const path = 'src/lib/whatsapp/bot.ts';
let s = fs.readFileSync(path, 'utf8');
const old = `  const pairingCode = match[1];
  const pairLimit = checkRateLimit(\`whatsapp-pair:\${phoneE164}\`, RATE_LIMITS.otpVerify);
  if (!pairLimit.ok) {
    return \`Terlalu banyak percobaan pairing. Coba lagi dalam \${pairLimit.retryAfterSec} detik.\`;
  }

  const pending = await prisma.whatsAppLink.findFirst({
    where: {
      pairingCode,
      status: 'PENDING',
      pairingExpiresAt: { gt: new Date() },
    },
  });

  if (!pending) {
    return 'Kode tidak valid atau sudah kedaluwarsa. Buat kode baru di AturCuan → Pengaturan → WhatsApp.';
  }`;
const neu = `  const pairingCode = match[1];
  const pending = await prisma.whatsAppLink.findFirst({
    where: {
      pairingCode,
      status: 'PENDING',
      pairingExpiresAt: { gt: new Date() },
    },
  });

  if (!pending) {
    const pairLimit = checkRateLimit(\`whatsapp-pair:\${phoneE164}\`, RATE_LIMITS.otpVerify);
    if (!pairLimit.ok) {
      return \`Terlalu banyak percobaan pairing. Coba lagi dalam \${pairLimit.retryAfterSec} detik.\`;
    }
    return 'Kode tidak valid atau sudah kedaluwarsa. Buat kode baru di AturCuan → Pengaturan → WhatsApp.';
  }`;
if (!s.includes(old)) {
  console.error('OLD NOT FOUND');
  process.exit(1);
}
s = s.replace(old, neu);
fs.writeFileSync(path, s);
console.log('bot.ts failed-claim rate limit updated');
