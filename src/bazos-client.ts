// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2024 Andrij David <andrijdavid@gmail.com>

import { DOMAINS, API_PATHS, DEFAULTS } from './config.js';
import type { Domain, SectionCode } from './config.js';
import { RateLimiter } from './rate-limiter.js';
import { generateUserAgent } from './user-agent.js';
import { buildSearchUrl, buildAdDetailUrl, parseLocationSuggestions } from './utils.js';
import type { Ad, AdDetail, Category, LocationSuggestion, SearchParams, UserRating } from './types.js';

export class BazosClient {
  private readonly rateLimiter: RateLimiter;

  constructor() {
    this.rateLimiter = new RateLimiter({
      minDelayMs: DEFAULTS.minDelayMs,
      maxJitterMs: DEFAULTS.maxJitterMs,
    });
  }

  // The body is read here so that the timeout also covers a body that never ends.
  private async request<T>(
    url: string,
    bodyType: 'json' | 'text',
    init?: Parameters<typeof fetch>[1]
  ): Promise<T> {
    await this.rateLimiter.throttle();

    const { userAgent, deviceId } = generateUserAgent();
    const signal = AbortSignal.timeout(DEFAULTS.timeoutMs);

    try {
      const response = await fetch(url, {
        ...init,
        signal,
        headers: {
          'user-agent': userAgent,
          'x-deviceid': deviceId,
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText} for ${url}`);
      }

      return (await response[bodyType]()) as T;
    } catch (error) {
      // Node 20.0 reports a timeout during the body as AbortError, not TimeoutError, so ask the signal.
      if (signal.aborted) {
        const seconds = DEFAULTS.timeoutMs / 1000;
        throw new Error(`Timeout: no complete response within ${seconds} seconds for ${url}`, { cause: error });
      }
      throw error;
    }
  }

  private fetchJson<T>(url: string): Promise<T> {
    return this.request<T>(url, 'json');
  }

  getBaseUrl(domain: Domain): string {
    return DOMAINS[domain];
  }

  async searchAds(domain: Domain, params: SearchParams): Promise<Ad[]> {
    const baseUrl = this.getBaseUrl(domain);
    const url = buildSearchUrl(baseUrl, API_PATHS.ads, params);
    return this.fetchJson<Ad[]>(url);
  }

  async getCategories(domain: Domain, section: SectionCode): Promise<Category[]> {
    const url = new URL(API_PATHS.categories, this.getBaseUrl(domain));
    url.searchParams.set('section', section);
    return this.fetchJson<Category[]>(url.toString());
  }

  async getAdDetail(domain: Domain, adId: string): Promise<AdDetail> {
    const baseUrl = this.getBaseUrl(domain);
    const url = buildAdDetailUrl(baseUrl, adId);
    return this.fetchJson<AdDetail>(url);
  }

  async suggestLocations(domain: Domain, query: string): Promise<LocationSuggestion[]> {
    const url = new URL(API_PATHS.suggestLocations, this.getBaseUrl(domain)).toString();
    // The autocomplete finds no postcode that contains a space, for example "110 00".
    const term = /^[\d\s]+$/.test(query) ? query.replace(/\s/g, '') : query;
    const html = await this.request<string>(url, 'text', {
      method: 'POST',
      body: new URLSearchParams({ qnaspsc: term }),
    });
    return parseLocationSuggestions(html);
  }

  async getUserRatings(domain: Domain, params: SearchParams): Promise<UserRating[]> {
    const baseUrl = this.getBaseUrl(domain);
    const url = buildSearchUrl(baseUrl, API_PATHS.ratings, {
      offset: params.offset,
      limit: params.limit,
      phone_id: params.phone_id,
      email_id: params.email_id,
    });
    return this.fetchJson<UserRating[]>(url);
  }
}
