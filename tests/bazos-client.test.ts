import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BazosClient } from '../src/bazos-client.js';

describe('BazosClient', () => {
  let client: BazosClient;
  const noMatch =
    '<table cellpadding="3" cellspacing="0" class="tablenaspsc"><tr><td class="act" onclick="getLocation();"><b>Inzeráty v okolí</b></td></tr></table>';

  beforeEach(() => {
    client = new BazosClient();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('getBaseUrl returns correct domain URLs', () => {
    expect(client.getBaseUrl('cz')).toBe('https://www.bazos.cz');
    expect(client.getBaseUrl('sk')).toBe('https://www.bazos.sk');
    expect(client.getBaseUrl('at')).toBe('https://www.bazos.at');
    expect(client.getBaseUrl('pl')).toBe('https://www.bazos.pl');
  });

  it('applies rate limiting between requests', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify([{ id: '1' }]), { status: 200 }))
    );

    // First request should go immediately (no previous request)
    await client.searchAds('cz', {});
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Second request should wait
    const promise = client.searchAds('cz', {});
    // Fast-forward past the delay
    vi.advanceTimersByTime(2000);
    await promise;

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    fetchSpy.mockRestore();
  });

  it('throws on HTTP error', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response('Not Found', { status: 404, statusText: 'Not Found' })
    );

    await expect(client.searchAds('cz', {})).rejects.toThrow('HTTP 404');
  });

  it('injects random user-agent and device-id headers', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([]), { status: 200 })
    );

    await client.searchAds('cz', {});

    const call = fetchSpy.mock.calls[0];
    const init = call[1] as { headers?: Record<string, string> };
    const headers = init.headers ?? {};

    expect(headers['user-agent']).toContain('bazos');
    expect(headers['x-deviceid']).toMatch(/^\d{8}$/);

    fetchSpy.mockRestore();
  });

  it('posts the location query as a form with the client headers', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(new Response(noMatch));

    await client.suggestLocations('pl', 'Warszawa');

    const [url, init] = fetchSpy.mock.lastCall!;
    const request = new Request(url, init);
    expect(request.url).toBe('https://www.bazos.pl/suggestpsc.php');
    expect(request.method).toBe('POST');
    expect(request.headers.get('content-type')).toContain('application/x-www-form-urlencoded');
    expect(request.headers.get('user-agent')).toContain('bazos');
    expect(request.headers.get('x-deviceid')).toMatch(/^\d{8}$/);
    expect(await request.text()).toBe('qnaspsc=Warszawa');

    fetchSpy.mockRestore();
  });

  it.each([
    ['110 00', '11000'],
    ['00-002', '00-002'],
    ['Ceske Budejovice', 'Ceske Budejovice'],
    ['Praha 1', 'Praha 1'],
  ])('searches the location query "%s" as "%s"', async (query, sent) => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(new Response(noMatch));

    await client.suggestLocations('cz', query);

    const body = fetchSpy.mock.lastCall![1]?.body as URLSearchParams;
    expect(body.get('qnaspsc')).toBe(sent);

    fetchSpy.mockRestore();
  });

  it('throws on HTTP error from the location autocomplete', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response('', { status: 500, statusText: 'Server Error' })
    );

    await expect(client.suggestLocations('cz', 'Brno')).rejects.toThrow('HTTP 500');

    fetchSpy.mockRestore();
  });
});
