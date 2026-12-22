import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createServer } from '../src/tools.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

const readJson = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

describe('version', () => {
  it('matches package.json in every place', async () => {
    const transports = InMemoryTransport.createLinkedPair();
    await createServer().connect(transports[0]);
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(transports[1]);

    const { version } = readJson('package.json');
    const lock = readJson('package-lock.json');
    const registry = readJson('server.json');
    const places = {
      'package-lock.json version': lock.version,
      'package-lock.json packages[""].version': lock.packages[''].version,
      'server.json version': registry.version,
      'server.json packages[0].version': registry.packages[0].version,
      'server version in src/tools.ts': client.getServerVersion()?.version,
    };
    for (const [place, found] of Object.entries(places)) {
      expect.soft(found, `${place} differs from package.json`).toBe(version);
    }
  });
});
