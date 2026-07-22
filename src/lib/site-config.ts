function optionalUrl(value: string | undefined): string | null {
  const trimmed = (value || '').trim();
  return trimmed || null;
}

export const siteConfig = {
  name: process.env.BUSINESS_NAME || 'AturCuan',
  legalName: process.env.BUSINESS_LEGAL_NAME || 'PT AturCuan Digital Indonesia',
  email: process.env.BUSINESS_EMAIL || 'support@aturcuan.com',
  phone: process.env.BUSINESS_PHONE || '021-50886600',
  whatsapp: process.env.BUSINESS_WHATSAPP || '6281234567890',
  address: process.env.BUSINESS_ADDRESS || 'Jakarta, Indonesia',
  website: process.env.NEXTAUTH_URL || 'https://aturcuan.com',
  social: {
    instagram: optionalUrl(process.env.BUSINESS_INSTAGRAM),
    facebook: optionalUrl(process.env.BUSINESS_FACEBOOK),
    tiktok: optionalUrl(process.env.BUSINESS_TIKTOK),
    youtube: optionalUrl(process.env.BUSINESS_YOUTUBE),
    linkedin: optionalUrl(process.env.BUSINESS_LINKEDIN),
    x: optionalUrl(process.env.BUSINESS_X),
  },
};

export type SiteSocialKey = keyof typeof siteConfig.social;

export function getConfiguredSocialLinks(): Array<{ key: SiteSocialKey; label: string; href: string }> {
  const labels: Record<SiteSocialKey, string> = {
    instagram: 'Instagram',
    facebook: 'Facebook',
    tiktok: 'TikTok',
    youtube: 'YouTube',
    linkedin: 'LinkedIn',
    x: 'X',
  };
  return (Object.keys(labels) as SiteSocialKey[])
    .map((key) => {
      const href = siteConfig.social[key];
      return href ? { key, label: labels[key], href } : null;
    })
    .filter((item): item is { key: SiteSocialKey; label: string; href: string } => Boolean(item));
}
