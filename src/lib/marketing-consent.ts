export const MARKETING_CONSENT_STORAGE_KEY = 'aturcuan-marketing-consent-v1';
export const MARKETING_CONSENT_EVENT = 'aturcuan:marketing-consent';

export type MarketingConsent = 'granted' | 'denied';

export function readMarketingConsent(): MarketingConsent | null {
  if (typeof window === 'undefined') return null;

  try {
    const value = window.localStorage.getItem(MARKETING_CONSENT_STORAGE_KEY);
    return value === 'granted' || value === 'denied' ? value : null;
  } catch {
    return null;
  }
}

export function saveMarketingConsent(value: MarketingConsent) {
  try {
    window.localStorage.setItem(MARKETING_CONSENT_STORAGE_KEY, value);
  } catch {
    // Privacy-restricted browsers may block storage; the in-page choice still applies.
  }

  window.dispatchEvent(new CustomEvent<MarketingConsent>(MARKETING_CONSENT_EVENT, {
    detail: value,
  }));
}
