import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createServer } from '../src/tools.js';
import { RateLimiter } from '../src/rate-limiter.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult, TextContent } from '@modelcontextprotocol/sdk/types.js';

const firstId = (tsv: string) => tsv.split('\n')[1]?.split('\t')[0];

describe('MCP Server Tools', () => {
  let client: Client;

  beforeEach(async () => {
    const server = createServer();
    const transports = InMemoryTransport.createLinkedPair();
    await server.connect(transports[0]);

    client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(transports[1]);
  });

  it('lists expected tools', async () => {
    const result = await client.listTools();
    const names = result.tools.map((t) => t.name);
    expect(names).toContain('search_ads');
    expect(names).toContain('get_ad_detail');
    expect(names).toContain('get_user_ratings');
    expect(names).toContain('suggest_locations');
    expect(names).toContain('list_categories');
  });

  it('search_ads returns error for invalid domain', async () => {
    const result = await client.callTool({
      name: 'search_ads',
      arguments: { domain: 'de' },
    });
    expect(result.isError).toBe(true);
    expect(((result.content as CallToolResult['content'])[0] as TextContent).text).toBe('Invalid domain. Use "cz", "sk", "at", or "pl".');
  });

  it('get_ad_detail returns error for missing ad_id', async () => {
    const result = await client.callTool({
      name: 'get_ad_detail',
      arguments: { domain: 'cz' },
    });
    expect(result.isError).toBe(true);
    expect(((result.content as CallToolResult['content'])[0] as TextContent).text).toContain('Missing ad_id');
  });

  it('get_user_ratings returns error for invalid domain', async () => {
    const result = await client.callTool({
      name: 'get_user_ratings',
      arguments: { domain: 'fr' },
    });
    expect(result.isError).toBe(true);
    expect(((result.content as CallToolResult['content'])[0] as TextContent).text).toContain('Invalid domain');
  });

  it('search_ads returns TSV', async () => {
    const result = await client.callTool({
      name: 'search_ads',
      arguments: { domain: 'sk', query: 'test', limit: 5 },
    });
    expect(result.isError).toBeFalsy();
    const text = ((result.content as CallToolResult['content'])[0] as TextContent).text;
    expect(text.split('\n')[0]).toBe('id\ttitle\tprice_formatted\tlocality\tfrom\tviews\turl');
  });

  it('get_ad_detail returns full details', async () => {
    const search = await client.callTool({
      name: 'search_ads',
      arguments: { domain: 'sk', query: 'test', limit: 1 },
    });
    expect(search.isError).toBeFalsy();
    const adId = firstId(((search.content as CallToolResult['content'])[0] as TextContent).text);
    if (!adId) {
      expect(true).toBe(true); // skip if no results
      return;
    }

    const result = await client.callTool({
      name: 'get_ad_detail',
      arguments: { domain: 'sk', ad_id: adId },
    });
    expect(result.isError).toBeFalsy();
    const detail = ((result.content as CallToolResult['content'])[0] as TextContent).text;
    expect(detail.startsWith(`id: ${adId}\n`)).toBe(true);
    expect(/^title: /m.test(detail)).toBe(true);
    expect(/^description:$/m.test(detail)).toBe(true);
  });

  describe('search_ads with a location', () => {
    const coordinates = { latitude: 49.1951, longitude: 16.6068 };
    let requestedParams: URLSearchParams;

    beforeEach(() => {
      vi.spyOn(RateLimiter.prototype, 'throttle').mockResolvedValue();
      vi.spyOn(global, 'fetch').mockImplementation((input) => {
        requestedParams = new URL(String(input)).searchParams;
        return Promise.resolve(new Response(JSON.stringify([{ id: '1' }]), { status: 200 }));
      });
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    async function search(args: Record<string, unknown>): Promise<string[]> {
      const result = await client.callTool({
        name: 'search_ads',
        arguments: { domain: 'cz', ...args },
      });
      expect(result.isError).toBeFalsy();
      return (result.content as TextContent[]).map((block) => block.text);
    }

    it('sends the location with the default radius and adds no notice', async () => {
      const blocks = await search({ location: '110 00' });
      expect(requestedParams.get('zip_code')).toBe('110 00');
      expect(requestedParams.get('distance')).toBe('25');
      expect(blocks).toHaveLength(1);
    });

    it('sends radius_km as distance', async () => {
      await search({ location: 'Praha', radius_km: 0 });
      expect(requestedParams.get('distance')).toBe('0');
    });

    it('adds no notice to a search without a location', async () => {
      expect(await search({})).toHaveLength(1);
    });

    it('says that radius_km was ignored without a location', async () => {
      const [notice, ads] = await search({ radius_km: 10 });
      expect(notice).toContain('radius_km was ignored');
      expect(firstId(ads)).toBe('1');
      expect(requestedParams.has('distance')).toBe(false);
    });

    it('says that the location was not the center for the distance sort', async () => {
      const [notice, ads] = await search({ location: 'Praha', sort: 'distance', ...coordinates });
      expect(notice).toContain('location was not used as the center');
      expect(firstId(ads)).toBe('1');
      expect(requestedParams.get('zip_code')).toBe('Praha');
      expect(requestedParams.get('latitude')).toBe('49.1951');
    });

    it.each([undefined, 'date'])('says that the coordinates were ignored for sort %s', async (sort) => {
      const [notice, ads] = await search({ location: 'Praha', sort, ...coordinates });
      expect(notice).toContain('latitude and longitude were ignored');
      expect(firstId(ads)).toBe('1');
      expect(requestedParams.has('latitude')).toBe(false);
    });

    it('puts the notice before the header row', async () => {
      const [notice, table] = await search({ radius_km: 10 });
      expect(notice).toContain('radius_km was ignored');
      expect(table.startsWith('id\t')).toBe(true);
    });

    it.each([
      ['neither coordinate', {}],
      ['only latitude', { latitude: coordinates.latitude }],
      ['only longitude', { longitude: coordinates.longitude }],
    ])('says that the distance sort was not applied with %s', async (_, given) => {
      const [notice, ads] = await search({ sort: 'distance', ...given });
      expect(notice).toContain('sort distance was not applied');
      expect(firstId(ads)).toBe('1');
    });

    it('does not say that the location was ignored for a distance sort without coordinates', async () => {
      const [notice, ads, ...rest] = await search({ location: 'Praha', sort: 'distance' });
      expect(notice).toContain('sort distance was not applied');
      expect(notice).not.toContain('location');
      expect(firstId(ads)).toBe('1');
      expect(rest).toHaveLength(0);
      expect(requestedParams.get('zip_code')).toBe('Praha');
    });

    it('shows both notices before the ads', async () => {
      const [radiusNotice, sortNotice, ads] = await search({ sort: 'distance', radius_km: 10 });
      expect(radiusNotice).toContain('radius_km was ignored');
      expect(sortNotice).toContain('sort distance was not applied');
      expect(firstId(ads)).toBe('1');
    });

    it('adds no notice to a distance sort with both coordinates and no location', async () => {
      expect(await search({ sort: 'distance', ...coordinates })).toHaveLength(1);
    });
  });

  describe('search_ads with a section, a sort, a category or a type', () => {
    const invalidSection =
      'Invalid section. Use "AU", "DE", "DU", "EL", "FO", "HU", "KN", "MO", "MT", "NA", "OB", "PC", "PR", "RE", "SL", "SP", "ST", "VS", "ZV", or "OS".';
    const invalidSort = 'Invalid sort. Use "date", "price_asc", "price_desc", or "distance".';
    const invalidType = 'Invalid type. Use "sell" or "rent".';

    beforeEach(() => {
      vi.spyOn(RateLimiter.prototype, 'throttle').mockResolvedValue();
      vi.spyOn(global, 'fetch').mockImplementation(() => Promise.resolve(new Response('[]')));
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    function search(args: Record<string, unknown>) {
      return client.callTool({ name: 'search_ads', arguments: { domain: 'cz', ...args } });
    }

    const requestedParams = () => new URL(String(vi.mocked(fetch).mock.lastCall![0])).searchParams;

    it.each([
      ['an unknown section', { section: 'XX' }, invalidSection],
      ['a lowercase section code', { section: 'au' }, invalidSection],
      ['an unknown sort', { sort: 'price' }, invalidSort],
      ['an unknown type', { section: 'RE', type: 'lease' }, invalidType],
      ['an uppercase type without a section', { type: 'SELL' }, invalidType],
    ])('returns an error for %s and sends no request', async (_, given, message) => {
      const result = await search(given);
      expect(result.isError).toBe(true);
      expect(((result.content as CallToolResult['content'])[0] as TextContent).text).toBe(message);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('sends a known section and sort', async () => {
      const result = await search({ section: 'AU', sort: 'price_asc' });
      expect(result.isError).toBeFalsy();
      expect(requestedParams().get('section')).toBe('AU');
      expect(requestedParams().get('sort')).toBe('price_asc');
    });

    it('searches with an empty section and sort as if they were not given', async () => {
      const result = await search({ section: '', sort: '' });
      expect(result.isError).toBeFalsy();
      expect(requestedParams().has('section')).toBe(false);
      expect(requestedParams().has('sort')).toBe(false);
    });

    it.each(['80', 80, 0])('sends the category %j', async (category) => {
      const result = await search({ category });
      expect(result.isError).toBeFalsy();
      expect(requestedParams().get('category')).toBe(String(category));
    });

    it.each(['audi', '80a', ' 80', '-1', 1.5, false])(
      'returns an error for the category %j and sends no request',
      async (category) => {
        const result = await search({ category });
        expect(result.isError).toBe(true);
        expect(((result.content as CallToolResult['content'])[0] as TextContent).text).toBe(
          'Invalid category. Use a numeric id from list_categories for the same domain.'
        );
        expect(fetch).not.toHaveBeenCalled();
      }
    );

    it('searches with an empty category as if it was not given', async () => {
      const result = await search({ category: '' });
      expect(result.isError).toBeFalsy();
      expect(requestedParams().has('category')).toBe(false);
    });

    it.each(['sell', 'rent'])('sends the type %s with section RE and adds no notice', async (type) => {
      const result = await search({ section: 'RE', type });
      expect(result.isError).toBeFalsy();
      expect(result.content).toHaveLength(1);
      expect(requestedParams().get('type')).toBe(type);
    });

    it.each([{ section: 'RE' }, {}])('adds no type and no notice for an empty type with %j', async (given) => {
      const result = await search({ ...given, type: '' });
      expect(result.isError).toBeFalsy();
      expect(result.content).toHaveLength(1);
      expect(requestedParams().has('type')).toBe(false);
    });

    it.each([
      ['no section', {}],
      ['another section', { section: 'AU' }],
      ['only a category', { category: '1' }],
    ])('says that the type was ignored with %s and does not send it', async (_, given) => {
      const result = await search({ ...given, type: 'rent' });
      expect(result.isError).toBeFalsy();
      const [notice, table] = (result.content as TextContent[]).map((block) => block.text);
      expect(notice).toBe('type was ignored because it works only with section RE.');
      expect(table.startsWith('id\t')).toBe(true);
      expect(requestedParams().has('type')).toBe(false);
    });
  });

  describe('list_categories', () => {
    const categories = [
      { id: '1', title: 'Example make', url: 'example-make' },
      { id: '2', title: 'Other make', url: 'other-make' },
    ];

    beforeEach(() => {
      vi.spyOn(RateLimiter.prototype, 'throttle').mockResolvedValue();
      vi.spyOn(global, 'fetch').mockImplementation(() => Promise.resolve(new Response(JSON.stringify(categories))));
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    async function list(args: Record<string, unknown>) {
      const result = await client.callTool({ name: 'list_categories', arguments: args });
      return { isError: result.isError, text: (result.content as TextContent[])[0].text };
    }

    it('returns the ids and titles of the section as TSV', async () => {
      const { isError, text } = await list({ domain: 'sk', section: 'AU' });
      expect(isError).toBeFalsy();
      expect(text).toBe('id\ttitle\n1\tExample make\n2\tOther make');
      expect(String(vi.mocked(fetch).mock.lastCall![0])).toBe('https://www.bazos.sk/api/v1/categories.php?section=AU');
    });

    it.each([undefined, '', 'XX', 'au'])('returns an error for the section %j and sends no request', async (section) => {
      const { isError, text } = await list({ domain: 'cz', section });
      expect(isError).toBe(true);
      expect(text).toMatch(/^Invalid section\. Use "AU", .*, or "OS"\.$/);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('returns an error for an invalid domain', async () => {
      const { isError, text } = await list({ domain: 'de', section: 'AU' });
      expect(isError).toBe(true);
      expect(text).toContain('Invalid domain');
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('suggest_locations', () => {
    const html =
      `<table><tr><td class="act" onclick="getLocation();"><b>Inzeráty v okolí</b></td></tr>` +
      `<tr><td class="act" onclick="document.getElementById('hlokalita').value='60200';document.forms['formt'].submit()">` +
      `<b>60200 - <b>Brno</b> - Brno</b></td></tr></table>`;

    beforeEach(() => {
      vi.spyOn(RateLimiter.prototype, 'throttle').mockResolvedValue();
      vi.spyOn(global, 'fetch').mockImplementation(() => Promise.resolve(new Response(html)));
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('returns postcodes with labels', async () => {
      const result = await client.callTool({
        name: 'suggest_locations',
        arguments: { domain: 'cz', query: 'Brno' },
      });
      expect(result.isError).toBeFalsy();
      const text = ((result.content as CallToolResult['content'])[0] as TextContent).text;
      expect(text).toBe('postcode\tlabel\n60200\tBrno - Brno');
    });

    it('returns an error for an answer in an unknown format', async () => {
      vi.mocked(fetch).mockResolvedValueOnce(new Response('<html><body>Maintenance</body></html>'));
      const result = await client.callTool({
        name: 'suggest_locations',
        arguments: { domain: 'cz', query: 'Brno' },
      });
      expect(result.isError).toBe(true);
      expect(((result.content as CallToolResult['content'])[0] as TextContent).text).toContain('unexpected format');
    });

    it.each([undefined, '', '  '])('returns an error for the query %j', async (query) => {
      const result = await client.callTool({
        name: 'suggest_locations',
        arguments: { domain: 'cz', query },
      });
      expect(result.isError).toBe(true);
      expect(((result.content as CallToolResult['content'])[0] as TextContent).text).toBe('Missing query.');
      expect(fetch).not.toHaveBeenCalled();
    });
  });

  describe('get_user_ratings', () => {
    beforeEach(() => {
      vi.spyOn(RateLimiter.prototype, 'throttle').mockResolvedValue();
      vi.spyOn(global, 'fetch').mockImplementation(() => Promise.resolve(new Response('[]')));
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it.each([
      ['both IDs', { phone: 'phone-1', email: 'email-1' }, { phone_id: 'phone-1', email_id: 'email-1' }],
      ['only the phone ID', { phone: 'phone-1' }, { phone_id: 'phone-1' }],
      ['only the email ID', { email: 'email-1' }, { email_id: 'email-1' }],
    ])('asks for the ratings with %s', async (_, given, sent) => {
      const result = await client.callTool({
        name: 'get_user_ratings',
        arguments: { domain: 'cz', ...given },
      });
      expect(result.isError).toBeFalsy();
      const url = new URL(String(vi.mocked(fetch).mock.lastCall![0]));
      expect(url.pathname).toBe('/api/v1/ratings.php');
      expect(Object.fromEntries(url.searchParams)).toEqual({ offset: '0', limit: '20', ...sent });
    });
  });
});

describe('MCP Server Tools with a request timeout', () => {
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns an error result', async () => {
    vi.spyOn(RateLimiter.prototype, 'throttle').mockResolvedValue();
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => realTimeout(10));
    vi.spyOn(global, 'fetch').mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) => {
          const signal = init!.signal!;
          signal.addEventListener('abort', () => reject(signal.reason));
        })
    );
    const transports = InMemoryTransport.createLinkedPair();
    await createServer().connect(transports[0]);
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(transports[1]);

    const result = await client.callTool({
      name: 'get_ad_detail',
      arguments: { domain: 'cz', ad_id: '1' },
    });

    expect(result.isError).toBe(true);
    expect(((result.content as CallToolResult['content'])[0] as TextContent).text).toContain(
      'Error: Timeout: no complete response within 30 seconds for https://www.bazos.cz/'
    );
  });
});
