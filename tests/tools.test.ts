import { describe, it, expect, beforeEach } from 'vitest';
import { createServer } from '../src/tools.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult, TextContent } from '@modelcontextprotocol/sdk/types.js';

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
  });

  it('search_ads returns error for invalid domain', async () => {
    const result = await client.callTool({
      name: 'search_ads',
      arguments: { domain: 'de' },
    });
    expect(result.isError).toBe(true);
    expect(((result.content as CallToolResult['content'])[0] as TextContent).text).toContain('Invalid domain');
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

  it('search_ads with compact=true returns fewer fields in JSON', async () => {
    const result = await client.callTool({
      name: 'search_ads',
      arguments: { domain: 'sk', query: 'test', limit: 5, compact: true },
    });
    expect(result.isError).toBeFalsy();
    const ads = JSON.parse(((result.content as CallToolResult['content'])[0] as TextContent).text);
    expect(ads[0]).not.toHaveProperty('image_thumbnail');
    expect(ads[0]).not.toHaveProperty('views');
    expect(ads[0]).toHaveProperty('id');
    expect(ads[0]).toHaveProperty('title');
  });

  it('search_ads with format=markdown returns a markdown table', async () => {
    const result = await client.callTool({
      name: 'search_ads',
      arguments: { domain: 'sk', query: 'test', limit: 5, format: 'markdown', compact: true },
    });
    expect(result.isError).toBeFalsy();
    const text = ((result.content as CallToolResult['content'])[0] as TextContent).text;
    expect(text).toContain('| id | title | price_formatted | currency | locality | url |');
    expect(text).toContain('|---|---|---|---|---|---|');
  });

  it('get_ad_detail returns full details', async () => {
    const search = await client.callTool({
      name: 'search_ads',
      arguments: { domain: 'sk', query: 'test', limit: 1 },
    });
    expect(search.isError).toBeFalsy();
    const ads = JSON.parse(((search.content as CallToolResult['content'])[0] as TextContent).text);
    if (ads.length === 0) {
      expect(true).toBe(true); // skip if no results
      return;
    }
    const adId = ads[0].id;

    const result = await client.callTool({
      name: 'get_ad_detail',
      arguments: { domain: 'sk', ad_id: adId },
    });
    expect(result.isError).toBeFalsy();
    const detail = JSON.parse(((result.content as CallToolResult['content'])[0] as TextContent).text);
    expect(detail.id).toBe(adId);
    expect(detail.title).toBeDefined();
    expect(detail.description).toBeDefined();
  });

  it('get_ad_detail with compact=true returns fewer fields', async () => {
    const search = await client.callTool({
      name: 'search_ads',
      arguments: { domain: 'sk', query: 'test', limit: 1 },
    });
    expect(search.isError).toBeFalsy();
    const ads = JSON.parse(((search.content as CallToolResult['content'])[0] as TextContent).text);
    if (ads.length === 0) {
      expect(true).toBe(true); // skip if no results
      return;
    }
    const adId = ads[0].id;

    const result = await client.callTool({
      name: 'get_ad_detail',
      arguments: { domain: 'sk', ad_id: adId, compact: true },
    });
    expect(result.isError).toBeFalsy();
    const detail = JSON.parse(((result.content as CallToolResult['content'])[0] as TextContent).text);
    expect(detail.id).toBe(adId);
    expect(detail.title).toBeDefined();
    expect(detail.images).toBeUndefined();
    expect(detail.category).toBeUndefined();
  });
});
