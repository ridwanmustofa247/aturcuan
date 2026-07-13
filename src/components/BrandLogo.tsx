import type { CSSProperties } from 'react';

const LOGO_SRC = '/logo-aturcuan.png';

type BrandLogoProps = {
  size?: number;
  className?: string;
  alt?: string;
  style?: CSSProperties;
};

export default function BrandLogo({
  size = 36,
  className = 'sidebar-logo',
  alt = 'AturCuan',
  style,
}: BrandLogoProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={LOGO_SRC}
      alt={alt}
      width={size}
      height={size}
      className={className}
      style={{ width: size, height: size, ...style }}
    />
  );
}
