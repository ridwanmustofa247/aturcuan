const fs = require('fs');
const f = 'src/app/(dashboard)/settings/page.tsx';
let s = fs.readFileSync(f, 'utf8');
const old = `        if (invite?.emailSent) {
          showFeedback('success', 'Undangan terkirim ke email anggota.');
        } else if (invite?.isNewUser && invite?.temporaryPassword) {
          showFeedback(
            'success',
            \`Anggota ditambahkan, tapi email gagal dikirim\${invite.emailError ? \` (\${invite.emailError})\` : ''}. Password sementara: \${invite.temporaryPassword}\`
          );
        } else if (invite?.isNewUser === false) {
          showFeedback(
            'success',
            \`Anggota ditambahkan, tapi email undangan gagal dikirim\${invite.emailError ? \` (\${invite.emailError})\` : ''}. Minta mereka login lalu pilih workspace ini.\`
          );
        } else {
          showFeedback('success', 'Anggota berhasil ditambahkan');
        }`;
const neu = `        if (invite?.emailSent) {
          showFeedback('success', 'Undangan terkirim ke email anggota.');
        } else if (invite?.isNewUser === false) {
          showFeedback(
            'success',
            \`Anggota ditambahkan, tapi email undangan gagal dikirim\${invite.emailError ? \` (\${invite.emailError})\` : ''}. Minta mereka login lalu pilih workspace ini.\`
          );
        } else {
          showFeedback('success', 'Anggota berhasil ditambahkan');
        }`;
if (!s.includes(old)) {
  console.error('OLD NOT FOUND');
  process.exit(1);
}
fs.writeFileSync(f, s.replace(old, neu));
console.log('settings invite UI updated');
