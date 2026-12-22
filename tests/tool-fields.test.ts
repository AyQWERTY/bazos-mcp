import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createServer } from '../src/tools.js';
import { RateLimiter } from '../src/rate-limiter.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { TextContent } from '@modelcontextprotocol/sdk/types.js';

const searchAd = {
  id: '100',
  from: '2026-12-01 10:13:24',
  title: 'Example bike',
  price_formatted: '1 000 Kč',
  currency: 'Kč',
  image_thumbnail: 'https://example.com/thumb.jpg',
  locality: 'Example Town',
  topped: 'false',
  image_thumbnail_width: '100',
  image_thumbnail_height: '75',
  favourite: 'false',
  url: 'https://example.com/ad/100',
  views: '7',
};

const adDetail = {
  id: '100',
  from: 'Tue, 01 Dec 2026 10:13:24 +0100',
  status: 'active',
  topped: false,
  title: 'Example flat',
  description: 'A made-up flat.',
  price_formatted: '1 000 Kč',
  currency: 'Kč',
  price: '1000',
  price_type: '1',
  name: 'Example Seller',
  phone: '000000000',
  phone_id: 'phone-id-1',
  email_id: 'email-id-1',
  zip_code: '00000',
  locality: 'Example Town',
  latitude: '50.0',
  longitude: '14.0',
  category: { id: '2', title: 'Example category', url: 'category' },
  type: 'rent',
  url: 'https://example.com/ad/100',
  top_possible: 'false',
  top_total: '0',
  top_limit: '0',
  topped_for_days: '0',
  action_possible: 'false',
  views: '7',
  section: { id: '1', title: 'Example section', url: 'section', image: 'section.png' },
  images: ['https://example.com/1.jpg', 'https://example.com/2.jpg'],
  image_thumbnail: 'https://example.com/thumb.jpg',
  user_ads_count: '3',
  user_reviews_count: '1',
};

const rating = {
  id: '5',
  name: 'Example Reviewer',
  type: 'positive',
  from: 'Wed, 01 Jul 2026 08:00:00 +0200',
  message: 'A made-up review.',
  phone: '999888777',
  email_id: 'reviewer-email-id',
};

const detailKeys = [
  'id', 'title', 'price_formatted', 'type', 'section', 'category',
  'locality', 'zip_code', 'latitude', 'longitude', 'from', 'views', 'url',
  'name', 'phone_id', 'email_id', 'user_ads_count', 'user_reviews_count',
  'images_count', 'description',
];

describe('MCP tool response fields', () => {
  let client: Client;

  beforeEach(async () => {
    vi.spyOn(RateLimiter.prototype, 'throttle').mockResolvedValue();
    vi.spyOn(global, 'fetch');
    const transports = InMemoryTransport.createLinkedPair();
    await createServer().connect(transports[0]);
    client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(transports[1]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function call(name: string, answer: unknown, args: Record<string, unknown> = {}): Promise<string> {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify(answer)));
    const result = await client.callTool({ name, arguments: { domain: 'cz', ...args } });
    expect(result.isError).toBeFalsy();
    return (result.content as TextContent[])[0].text;
  }

  async function searchOne(ad: object) {
    return JSON.parse(await call('search_ads', [ad]))[0];
  }

  async function detail(answer: object, args: Record<string, unknown> = {}) {
    return JSON.parse(await call('get_ad_detail', answer, { ad_id: '100', ...args }));
  }

  it('returns the agreed search fields in order', async () => {
    const ad = await searchOne(searchAd);
    expect(Object.keys(ad)).toEqual(['id', 'title', 'price_formatted', 'locality', 'from', 'views', 'url']);
    expect(ad.from).toBe('2026-12-01 10:13:24');
  });

  it('uses the same fields for the markdown table', async () => {
    const table = await call('search_ads', [{ ...searchAd, topped: 'true' }], { format: 'markdown' });
    expect(table.split('\n')).toEqual([
      '| id | title | price_formatted | locality | from | views | url |',
      '|---|---|---|---|---|---|---|',
      '| 100 | Example bike | 1 000 Kč | Example Town | TOP | 7 | https://example.com/ad/100 |',
    ]);
  });

  it('returns the agreed detail fields in order, without the image links', async () => {
    const fields = await detail(adDetail);
    expect(Object.keys(fields)).toEqual(detailKeys);
    expect(fields.section).toBe('Example section');
    expect(fields.category).toBe('Example category');
    expect(fields.images_count).toBe(2);
  });

  it('adds the image links before the description on request', async () => {
    const fields = await detail(adDetail, { include_images: true });
    expect(Object.keys(fields)).toEqual([...detailKeys.slice(0, -1), 'images', 'description']);
    expect(fields.images).toEqual(adDetail.images);
    expect(fields.images_count).toBe(2);
  });

  it('leaves out the image links when include_images is false', async () => {
    expect(await detail(adDetail, { include_images: false })).not.toHaveProperty('images');
  });

  it('counts zero photos', async () => {
    expect((await detail({ ...adDetail, images: [] })).images_count).toBe(0);
  });

  it('leaves out the fields that the API did not send', async () => {
    const missing = ['type', 'email_id', 'user_ads_count', 'user_reviews_count'];
    const sparse = Object.fromEntries(Object.entries(adDetail).filter(([key]) => !missing.includes(key)));
    expect(Object.keys(await detail(sparse))).toEqual(detailKeys.filter((key) => !missing.includes(key)));
  });

  it('returns TOP for a topped ad in the search', async () => {
    expect((await searchOne({ ...searchAd, topped: 'true' })).from).toBe('TOP');
  });

  it('returns TOP for a topped ad in the detail', async () => {
    expect((await detail({ ...adDetail, topped: true })).from).toBe('TOP');
  });

  it.each([
    ['a winter date', 'Tue, 01 Dec 2026 10:13:24 +0100', '2026-12-01 10:13:24'],
    ['a summer date', 'Wed, 01 Jul 2026 10:13:24 +0200', '2026-07-01 10:13:24'],
    ['a time after midnight', 'Thu, 01 Jan 2026 00:05:00 +0100', '2026-01-01 00:05:00'],
    ['a time before midnight', 'Thu, 31 Dec 2026 23:59:59 +0100', '2026-12-31 23:59:59'],
    ['an unknown month', 'Tue, 01 Xyz 2026 10:13:24 +0100', 'Tue, 01 Xyz 2026 10:13:24 +0100'],
    ['an unknown format', 'yesterday', 'yesterday'],
  ])('converts %s in the detail and the ratings', async (_, sent, shown) => {
    expect((await detail({ ...adDetail, from: sent })).from).toBe(shown);
    const [first] = JSON.parse(await call('get_user_ratings', [{ ...rating, from: sent }]));
    expect(first.from).toBe(shown);
  });

  it('returns no phone number or email_id of a reviewer', async () => {
    const text = await call('get_user_ratings', [rating], { phone: 'phone-id-1' });
    expect(Object.keys(JSON.parse(text)[0])).toEqual(['name', 'type', 'from', 'message']);
    expect(text).not.toContain(rating.phone);
    expect(text).not.toContain(rating.email_id);
  });

  it('offers include_images and no compact argument', async () => {
    const { tools } = await client.listTools();
    const args = Object.fromEntries(tools.map((tool) => [tool.name, Object.keys(tool.inputSchema.properties!)]));
    expect(args.get_ad_detail).toEqual(['domain', 'ad_id', 'include_images']);
    expect(args.search_ads).not.toContain('compact');
  });
});
