export default function MarketplacePlatformLogo({
  platform,
  compact = false,
  label,
}: {
  platform: string;
  compact?: boolean;
  label?: string;
}) {
  const isShopee = platform === 'SHOPEE' || platform === 'shopee';
  const accessibleLabel = label ?? (isShopee ? 'Shopee' : 'TikTok Shop');

  return (
    <span
      className={`marketplace-platform-logo ${isShopee ? 'shopee' : 'tiktok'}${compact ? ' is-compact' : ''}`}
      role="img"
      aria-label={`Logo ${accessibleLabel}`}
    >
      {isShopee ? (
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path d="M12 16.5h24l2.5 22.1a3 3 0 0 1-3 3.4h-23a3 3 0 0 1-3-3.4L12 16.5Z" fill="#EE4D2D" />
          <path d="M18.5 17v-2.4a5.5 5.5 0 0 1 11 0V17" fill="none" stroke="#EE4D2D" strokeWidth="3.2" strokeLinecap="round" />
          <text x="24" y="33.5" textAnchor="middle" fill="#fff" fontFamily="Arial, sans-serif" fontSize="17" fontWeight="800">S</text>
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.16 15.7a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.73a8.19 8.19 0 0 0 4.76 1.52V6.79a4.84 4.84 0 0 1-1.01-.1Z" fill="#25F4EE" transform="translate(-0.65 0.65)" />
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.16 15.7a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.73a8.19 8.19 0 0 0 4.76 1.52V6.79a4.84 4.84 0 0 1-1.01-.1Z" fill="#FE2C55" transform="translate(0.65 -0.25)" />
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.16 15.7a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.73a8.19 8.19 0 0 0 4.76 1.52V6.79a4.84 4.84 0 0 1-1.01-.1Z" fill="#111827" />
        </svg>
      )}
    </span>
  );
}
