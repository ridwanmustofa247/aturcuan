const fs = require('fs');

function patch(file, old, neu, label) {
  let s = fs.readFileSync(file, 'utf8');
  if (!s.includes(old)) {
    console.error('FAIL', label || file);
    process.exitCode = 1;
    return;
  }
  fs.writeFileSync(file, s.replace(old, neu));
  console.log('OK', label || file);
}

// admin users POST
patch(
  'src/app/api/admin/users/route.ts',
  `import { requireSuperAdmin } from '@/lib/admin';
import { resolveEffectivePlan } from '@/lib/subscription/trial';
import { PLAN_LABELS, normalizePlan } from '@/lib/subscription/plans';`,
  `import { requireSuperAdmin } from '@/lib/admin';
import { resolveEffectivePlan } from '@/lib/subscription/trial';
import { PLAN_LABELS, normalizePlan } from '@/lib/subscription/plans';
import { getPasswordPolicyError } from '@/lib/password-policy';`,
  'admin users import'
);

patch(
  'src/app/api/admin/users/route.ts',
  `    const hashedPassword = password ? await bcrypt.hash(password, 10) : null;
    if (!hashedPassword) {
      return NextResponse.json(
        { error: 'Password wajib diisi untuk user baru (minimal 6 karakter)' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json({ error: 'Password minimal 6 karakter' }, { status: 400 });
    }

    const user = await prisma.user.create({`,
  `    if (!password) {
      return NextResponse.json(
        { error: 'Password wajib diisi untuk user baru' },
        { status: 400 }
      );
    }

    const passwordError = getPasswordPolicyError(password);
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({`,
  'admin users POST policy'
);

// admin users PUT
patch(
  'src/app/api/admin/users/[id]/route.ts',
  `import { requireSuperAdmin } from '@/lib/admin';`,
  `import { requireSuperAdmin } from '@/lib/admin';
import { getPasswordPolicyError } from '@/lib/password-policy';`,
  'admin id import'
);

patch(
  'src/app/api/admin/users/[id]/route.ts',
  `    if (password) {
      if (password.length < 6) {
        return NextResponse.json({ error: 'Password minimal 6 karakter' }, { status: 400 });
      }
      data.password = await bcrypt.hash(password, 10);
    }`,
  `    if (password) {
      const passwordError = getPasswordPolicyError(password);
      if (passwordError) {
        return NextResponse.json({ error: passwordError }, { status: 400 });
      }
      data.password = await bcrypt.hash(password, 10);
    }`,
  'admin id PUT policy'
);

console.log('done');
