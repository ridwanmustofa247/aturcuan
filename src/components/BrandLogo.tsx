import type { CSSProperties } from 'react';

const MARK_SRC = '/logo-aturcuan.webp';
const WORDMARK_SRC = '/logo-aturcuan-wordmark.webp';

type BrandLogoProps = {
  /** mark = ikon saja; wordmark = logo + teks AturCuan.com (default) */
  variant?: 'mark' | 'wordmark';
  size?: number;
  className?: string;
  alt?: string;
  style?: CSSProperties;
};

export default function BrandLogo({
  variant = 'wordmark',
  size = 36,
  className = 'sidebar-logo',
  alt = 'AturCuan',
  style,
}: BrandLogoProps) {
  if (variant === 'mark') {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={MARK_SRC}
        alt={alt}
        width={size}
        height={size}
        className={className}
        style={{ width: size, height: size, objectFit: 'contain', display: 'block', ...style }}
      />
    );
  }

  // Aspect ~1078x387 ≈ 2.79:1
  const height = size;
  const width = Math.round(size * 2.79);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={WORDMARK_SRC}
      alt={alt}
      width={width}
      height={height}
      className={className}
      data-variant="wordmark"
      style={{ width, height, objectFit: 'contain', display: 'block', ...style }}
    />
  );
}
