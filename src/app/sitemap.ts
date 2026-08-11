import type { MetadataRoute } from 'next';
import { siteConfig } from '@/lib/site-config';

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = new URL(siteConfig.website).origin;

  return [
    {
      url: origin,
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: `${origin}/contact`,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${origin}/about`,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${origin}/privacy`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${origin}/terms`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${origin}/refund`,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ];
}
