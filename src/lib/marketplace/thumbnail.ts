/** Prefer the lightest marketplace CDN thumbnail we can request (~96px). */
const THUMB_EDGE = 96;

function pickShortestUrl(urls: string[]): string | undefined {
  if (!urls.length) return undefined;
  return [...urls].sort((left, right) => left.length - right.length)[0];
}

function collectHttpUrls(value: unknown, bucket: string[] = []): string[] {
  if (typeof value === 'string') {
    if (value.startsWith('http://') || value.startsWith('https://')) bucket.push(value);
    return bucket;
  }
  if (Array.isArray(value)) {
    for (const entry of value) collectHttpUrls(entry, bucket);
    return bucket;
  }
  if (!value || typeof value !== 'object') return bucket;
  const image = value as Record<string, unknown>;
  for (const key of [
    'thumb_url_list',
    'thumb_urls',
    'thumb_url',
    'url_list',
    'urls',
    'url',
    'image_url_list',
    'image_url',
  ]) {
    if (image[key] !== undefined) collectHttpUrls(image[key], bucket);
  }
  return bucket;
}

function rewriteTikTokThumbnail(url: string): string {
  const resized = url.replace(
    /(~tplv-[^/~]+-(?:resize|crop)-(?:png|jpe?g|webp)):\d+:\d+/i,
    `$1:${THUMB_EDGE}:${THUMB_EDGE}`
  );
  if (resized !== url) return resized;

  // Some TikTok product URIs omit a resize template; inject a compact crop.
  return url.replace(
    /(\/tos-[^/?#~]+)(~tplv-[^/?#]+)?(\.(?:png|jpe?g|webp|image))?(\?|$)/i,
    (_match, path: string, tplv: string | undefined, ext: string | undefined, tail: string) => {
      if (tplv && /resize|crop/i.test(tplv)) return `${path}${tplv}${ext || ''}${tail}`;
      return `${path}~tplv-o3syd03w54-resize-jpeg:${THUMB_EDGE}:${THUMB_EDGE}.jpeg${tail}`;
    }
  );
}

function rewriteShopeeThumbnail(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (
      !host.includes('shopee') &&
      !host.includes('susercontent') &&
      !host.includes('shopeesz')
    ) {
      return url;
    }
    // Official CDN accepts @resize_wN_hN on /file/{id} paths.
    if (parsed.pathname.includes('/file/')) {
      parsed.pathname = parsed.pathname.replace(/@resize_w\d+_h\d+$/i, '');
      if (!/_tn$/i.test(parsed.pathname)) {
        parsed.pathname = `${parsed.pathname.replace(/\/$/, '')}@resize_w${THUMB_EDGE}_h${THUMB_EDGE}`;
      }
      return parsed.toString();
    }
  } catch {
    return url;
  }
  return url;
}

export function compactMarketplaceThumbnailUrl(url: string | undefined | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.includes('tiktokcdn') || trimmed.includes('ttcdn') || /~tplv-/i.test(trimmed)) {
    return rewriteTikTokThumbnail(trimmed);
  }
  if (
    trimmed.includes('shopee') ||
    trimmed.includes('susercontent') ||
    trimmed.includes('shopeesz')
  ) {
    return rewriteShopeeThumbnail(trimmed);
  }
  return trimmed;
}

/** Extract the smallest usable product image URL from marketplace payloads. */
export function extractMarketplaceThumbnail(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === 'string' || Array.isArray(value)) {
    return compactMarketplaceThumbnailUrl(pickShortestUrl(collectHttpUrls(value)));
  }
  if (typeof value !== 'object') return undefined;
  const image = value as Record<string, unknown>;
  const preferred = collectHttpUrls(
    image.thumb_url_list ?? image.thumb_urls ?? image.thumb_url
  );
  if (preferred.length) {
    return compactMarketplaceThumbnailUrl(pickShortestUrl(preferred));
  }
  return compactMarketplaceThumbnailUrl(pickShortestUrl(collectHttpUrls(value)));
}
