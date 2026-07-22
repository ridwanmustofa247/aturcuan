'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

type LandingRevealProps = {
  children: ReactNode;
  className?: string;
  /** Extra delay in ms after entering viewport */
  delay?: number;
  /** as = semantic wrapper; default div */
  as?: 'div' | 'section' | 'article' | 'li';
  style?: CSSProperties;
};

export default function LandingReveal({
  children,
  className = '',
  delay = 0,
  as: Tag = 'div',
  style,
}: LandingRevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setVisible(true);
        observer.disconnect();
      },
      { threshold: 0.14, rootMargin: '0px 0px -6% 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref as never}
      className={`lp-reveal${visible ? ' is-visible' : ''}${className ? ` ${className}` : ''}`}
      style={{
        ...(delay ? { transitionDelay: `${delay}ms` } : null),
        ...style,
      }}
    >
      {children}
    </Tag>
  );
}
