import { siteConfig } from '@/lib/site-config';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Normalizes untrusted values for plain-text email bodies and subjects. */
export function escapeText(value: unknown): string {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
}

const BRAND = {
  primary: '#059669',
  primarySoft: '#10b981',
  text: '#111827',
  muted: '#6b7280',
  border: '#e5e7eb',
  bg: '#f3f4f6',
  card: '#ffffff',
  footerBg: '#f9fafb',
  headerBg: '#0b1220',
};

function brandName() {
  return escapeHtml(siteConfig.name || 'AturCuan');
}

function websiteUrl() {
  return escapeText((siteConfig.website || 'https://aturcuan.com').replace(/\/$/, ''));
}

function supportEmail() {
  return escapeText(siteConfig.email || 'support@aturcuan.com');
}

/** Absolute logo URL for email clients (relative paths won't load). */
export function emailLogoUrl(variant: 'wordmark' | 'mark' = 'wordmark'): string {
  const base = websiteUrl();
  const path = variant === 'mark' ? '/logo-aturcuan.png' : '/logo-aturcuan-wordmark.png';
  return `${base}${path}`;
}

/**
 * Shared AturCuan email shell: dark logo header, white card body, support footer.
 */
export function wrapEmailHtml(options: {
  title?: string;
  preheader?: string;
  bodyHtml: string;
}): string {
  const title = options.title ? escapeHtml(options.title) : brandName();
  const preheader = options.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(options.preheader)}</div>`
    : '';
  const logoSrc = escapeHtml(emailLogoUrl('wordmark'));
  const siteHref = escapeHtml(websiteUrl());

  return `<!DOCTYPE html>
<html lang="id">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${title}</title></head>
<body style="margin:0;padding:0;background:${BRAND.bg};">
${preheader}
<div style="background:${BRAND.bg};padding:28px 16px;font-family:Arial,Helvetica,sans-serif;color:${BRAND.text};line-height:1.6;">
  <div style="max-width:600px;margin:0 auto;background:${BRAND.card};border-radius:14px;overflow:hidden;border:1px solid ${BRAND.border};">
    <div style="background:${BRAND.headerBg};padding:22px 28px;text-align:left;">
      <a href="${siteHref}" style="display:inline-block;text-decoration:none;border:0;">
        <img
          src="${logoSrc}"
          alt="${brandName()}"
          width="180"
          height="51"
          style="display:block;width:180px;max-width:70%;height:auto;border:0;outline:none;text-decoration:none;"
        />
      </a>
      <div style="font-size:12px;color:#94a3b8;margin-top:10px;">Platform keuangan UMKM</div>
    </div>
    <div style="height:4px;background:linear-gradient(90deg,${BRAND.primary},${BRAND.primarySoft});"></div>
    <div style="padding:24px 28px;">
      ${options.bodyHtml}
    </div>
    <div style="padding:16px 28px;background:${BRAND.footerBg};border-top:1px solid ${BRAND.border};font-size:12px;color:${BRAND.muted};">
      <div>${brandName()} · <a href="${siteHref}" style="color:${BRAND.primary};text-decoration:none;">${escapeHtml(websiteUrl())}</a></div>
      <div style="margin-top:4px;">Bantuan: <a href="mailto:${escapeHtml(supportEmail())}" style="color:${BRAND.primary};text-decoration:none;">${escapeHtml(supportEmail())}</a></div>
      <div style="margin-top:10px;">© ${new Date().getFullYear()} ${brandName()}. Semua hak dilindungi.</div>
    </div>
  </div>
</div>
</body>
</html>`;
}

export function wrapEmailText(body: string): string {
  const name = escapeText(siteConfig.name || 'AturCuan');
  const site = websiteUrl();
  const email = supportEmail();
  return `${body.trim()}

—
${name}
${site}
Bantuan: ${email}`;
}

export function emailButton(href: string, label: string): string {
  return `<p style="margin:28px 0 16px;">
  <a href="${escapeHtml(href)}" style="display:inline-block;background:${BRAND.primary};color:#ffffff;text-decoration:none;padding:13px 22px;border-radius:10px;font-weight:600;font-size:15px;">
    ${escapeHtml(label)}
  </a>
</p>`;
}

export function emailCodeBlock(code: string): string {
  return `<div style="margin:24px 0;padding:18px 20px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;text-align:center;">
  <div style="font-size:11px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:#047857;margin-bottom:8px;">Kode verifikasi</div>
  <div style="font-size:32px;font-weight:700;letter-spacing:10px;color:${BRAND.primary};font-family:ui-monospace,Menlo,Consolas,monospace;">${escapeHtml(code)}</div>
</div>`;
}

export function emailMuted(text: string): string {
  return `<p style="font-size:13px;color:${BRAND.muted};margin:8px 0;">${escapeHtml(text)}</p>`;
}

export { BRAND as EMAIL_BRAND };
