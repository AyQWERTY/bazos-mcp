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

// The lines of adDetail up to the image links and the description.
const detailLines = [
  'id: 100',
  'title: Example flat',
  'price_formatted: 1 000 Kč',
  'type: rent',
  'section: Example section',
  'category: Example category',
  'locality: Example Town',
  'zip_code: 00000',
  'latitude: 50.0',
  'longitude: 14.0',
  'from: 2026-12-01 10:13:24',
  'views: 7',
  'url: https://example.com/ad/100',
  'name: Example Seller',
  'phone_id: phone-id-1',
  'email_id: email-id-1',
  'user_ads_count: 3',
  'user_reviews_count: 1',
  'images_count: 2',
];
const descriptionLines = ['description:', 'A made-up flat.'];

const searchHeader = ['id', 'title', 'price_formatted', 'locality', 'from', 'views', 'url'];
const searchRow = ['100', 'Example bike', '1 000 Kč', 'Example Town', '2026-12-01 10:13:24', '7', 'https://example.com/ad/100'];
const ratingHeader = ['name', 'type', 'from', 'message'];
const noPlaceHtml = '<table><tr><td onclick="getLocation();"><b>Near me</b></td></tr></table>';

function tsv(...rows: string[][]): string {
  return rows.map((cells) => cells.join('\t')).join('\n');
}

function placeRow(postcode: string, label: string): string {
  return `<tr><td onclick="document.getElementById('hlokalita').value='${postcode}'"><b>${postcode} - ${label}</b></td></tr>`;
}

describe('MCP tool responses', () => {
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

  // A string answer is sent as it is, and any other answer as JSON.
  async function call(name: string, answer: unknown, args: Record<string, unknown> = {}): Promise<string> {
    const body = typeof answer === 'string' ? answer : JSON.stringify(answer);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(body));
    const result = await client.callTool({ name, arguments: { domain: 'cz', ...args } });
    expect(result.isError).toBeFalsy();
    const blocks = result.content as TextContent[];
    expect(blocks).toHaveLength(1);
    return blocks[0].text;
  }

  function detail(answer: object, args: Record<string, unknown> = {}): Promise<string> {
    return call('get_ad_detail', answer, { ad_id: '100', ...args });
  }

  it('returns a TSV header and one row per ad', async () => {
    const second = { ...searchAd, id: '101', title: 'Bike | helmet', topped: 'true' };
    expect(await call('search_ads', [searchAd, second])).toBe(
      tsv(searchHeader, searchRow, ['101', 'Bike | helmet', '1 000 Kč', 'Example Town', 'TOP', '7', 'https://example.com/ad/100'])
    );
  });

  it('keeps an empty cell for a missing value', async () => {
    const sparse = { ...searchAd, locality: undefined, url: undefined };
    expect(await call('search_ads', [sparse])).toBe(
      tsv(searchHeader, ['100', 'Example bike', '1 000 Kč', '', '2026-12-01 10:13:24', '7', ''])
    );
  });

  it('returns ratings as TSV with each run of whitespace as one space', async () => {
    const messy = { ...rating, name: undefined, message: ' \tGood\tseller.\r\n\r\nWould  buy again.\n' };
    expect(await call('get_user_ratings', [rating, messy])).toBe(
      tsv(
        ratingHeader,
        ['Example Reviewer', 'positive', '2026-07-01 08:00:00', 'A made-up review.'],
        ['', 'positive', '2026-07-01 08:00:00', 'Good seller. Would buy again.']
      )
    );
  });

  it('returns locations as TSV', async () => {
    const html = `<table>${placeRow('11111', 'Example\n\tTown')}${placeRow('22222', 'Other Town')}</table>`;
    expect(await call('suggest_locations', html, { query: 'Town' })).toBe(
      tsv(['postcode', 'label'], ['11111', 'Example Town'], ['22222', 'Other Town'])
    );
  });

  it.each([
    ['search_ads', [], {}, searchHeader],
    ['get_user_ratings', [], {}, ratingHeader],
    ['suggest_locations', noPlaceHtml, { query: 'Nowhere' }, ['postcode', 'label']],
  ])('returns only the header row for an empty result of %s', async (name, answer, args, header) => {
    expect(await call(name, answer, args)).toBe(tsv(header));
  });

  it('returns the agreed detail fields in order, without the image links', async () => {
    expect(await detail(adDetail)).toBe([...detailLines, ...descriptionLines].join('\n'));
  });

  it('writes one image link per line before the description on request', async () => {
    expect(await detail(adDetail, { include_images: true })).toBe(
      [...detailLines, 'images:', ...adDetail.images, ...descriptionLines].join('\n')
    );
  });

  it('leaves out the image links when include_images is false', async () => {
    expect(await detail(adDetail, { include_images: false })).not.toContain('images:');
  });

  it('counts zero photos', async () => {
    expect(await detail({ ...adDetail, images: [] }, { include_images: true })).toContain(
      '\nimages_count: 0\nimages:\ndescription:\n'
    );
  });

  it('keeps the line breaks of the description and sends CRLF as LF', async () => {
    const text = await detail({ ...adDetail, description: 'First line\r\n\r\nphone_id: in the text\r\n\tLast  line' });
    expect(text).toBe(
      [...detailLines, 'description:', 'First line', '', 'phone_id: in the text', '\tLast  line'].join('\n')
    );
  });

  it('does not let a seller name with a line break add a field line', async () => {
    const text = await detail({ ...adDetail, name: 'Example\r\nphone_id:\tfake' });
    expect(text.split('\n')).toContain('name: Example phone_id: fake');
    expect(text.split('\n').filter((line) => line.startsWith('phone_id:'))).toEqual(['phone_id: phone-id-1']);
  });

  it('leaves out the fields that the API did not send', async () => {
    const missing = ['type', 'email_id', 'user_ads_count', 'user_reviews_count'];
    const sparse = Object.fromEntries(Object.entries(adDetail).filter(([key]) => !missing.includes(key)));
    const sent = detailLines.filter((line) => !missing.includes(line.split(':')[0]));
    expect(await detail(sparse)).toBe([...sent, ...descriptionLines].join('\n'));
  });

  it('returns TOP for a topped ad in the detail', async () => {
    expect((await detail({ ...adDetail, topped: true })).split('\n')).toContain('from: TOP');
  });

  it.each([
    ['a winter date', 'Tue, 01 Dec 2026 10:13:24 +0100', '2026-12-01 10:13:24'],
    ['a summer date', 'Wed, 01 Jul 2026 10:13:24 +0200', '2026-07-01 10:13:24'],
    ['a time after midnight', 'Thu, 01 Jan 2026 00:05:00 +0100', '2026-01-01 00:05:00'],
    ['a time before midnight', 'Thu, 31 Dec 2026 23:59:59 +0100', '2026-12-31 23:59:59'],
    ['an unknown month', 'Tue, 01 Xyz 2026 10:13:24 +0100', 'Tue, 01 Xyz 2026 10:13:24 +0100'],
    ['an unknown format', 'yesterday', 'yesterday'],
  ])('converts %s in the detail and the ratings', async (_, sent, shown) => {
    expect((await detail({ ...adDetail, from: sent })).split('\n')).toContain(`from: ${shown}`);
    const ratings = await call('get_user_ratings', [{ ...rating, from: sent }]);
    expect(ratings).toBe(tsv(ratingHeader, ['Example Reviewer', 'positive', shown, 'A made-up review.']));
  });

  it('returns no phone number or email_id of a reviewer', async () => {
    const text = await call('get_user_ratings', [rating], { phone: 'phone-id-1' });
    expect(text.split('\n')[0]).toBe(tsv(ratingHeader));
    expect(text).not.toContain(rating.phone);
    expect(text).not.toContain(rating.email_id);
  });

  it('offers include_images and no compact or format argument', async () => {
    const { tools } = await client.listTools();
    const args = Object.fromEntries(tools.map((tool) => [tool.name, Object.keys(tool.inputSchema.properties!)]));
    expect(args.get_ad_detail).toEqual(['domain', 'ad_id', 'include_images']);
    expect(args.search_ads).not.toContain('compact');
    expect(args.search_ads).not.toContain('format');
  });
});
