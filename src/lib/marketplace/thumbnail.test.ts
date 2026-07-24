import { describe, expect, it } from 'vitest';
import {
  compactMarketplaceThumbnailUrl,
  extractMarketplaceThumbnail,
} from './thumbnail';

describe('marketplace thumbnail compaction', () => {
  it('mengecilkan URL resize TikTok ke 96px', () => {
    const url =
      'https://p16-oec-va.ibyteimg.com/tos-maliva-i-o3syd03w54-us/abc~tplv-o3syd03w54-resize-jpeg:800:800.jpeg?x=1';
    expect(compactMarketplaceThumbnailUrl(url)).toContain(':96:96');
    expect(compactMarketplaceThumbnailUrl(url)).not.toContain(':800:800');
  });

  it('memilih thumb_url_list sebelum url penuh', () => {
    const url = extractMarketplaceThumbnail({
      url_list: [
        'https://p16.tiktokcdn.com/big~tplv-x-resize-jpeg:1200:1200.jpeg',
      ],
      thumb_url_list: [
        'https://p16.tiktokcdn.com/small~tplv-x-crop-webp:200:200.webp',
      ],
    });
    expect(url).toContain(':96:96');
    expect(url).toContain('small');
  });

  it('mengecilkan URL file Shopee', () => {
    const url = compactMarketplaceThumbnailUrl(
      'https://down-id.img.susercontent.com/file/id-11134207-7r98o-abc123'
    );
    expect(url).toContain('@resize_w96_h96');
  });
});
