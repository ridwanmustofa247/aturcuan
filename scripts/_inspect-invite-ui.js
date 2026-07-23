const fs = require('fs');
const f = 'src/app/(dashboard)/settings/page.tsx';
let s = fs.readFileSync(f, 'utf8');
const old = `        if (invite?.emailSent) {
          setInviteMessage('Undangan berhasil dikirim ke email anggota.');
        } else if (invite?.isNewUser && invite?.temporaryPassword) {
          setInviteMessage(
            \`Anggota ditambahkan, tapi email gagal dikirim\${invite.emailError ? \` (\${invite.emailError})\` : ''}. Password sementara: \${invite.temporaryPassword}\`
          );`;
// Try to find the actual block more flexibly
const idx = s.indexOf('invite?.temporaryPassword');
console.log('idx', idx);
if (idx >= 0) {
  console.log(JSON.stringify(s.slice(idx - 200, idx + 350)));
}
