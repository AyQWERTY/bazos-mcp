// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2024 Andrij David <andrijdavid@gmail.com>

import { DOMAINS, API_PATHS, DEFAULTS } from './config.js';
import type { Domain } from './config.js';
import { RateLimiter } from './rate-limiter.js';
import { generateUserAgent } from './user-agent.js';
import { buildSearchUrl, buildAdDetailUrl, parseLocationSuggestions } from './utils.js';
import type { Ad, AdDetail, LocationSuggestion, SearchParams, UserRating } from './types.js';

export class BazosClient {
  private readonly rateLimiter: RateLimiter;

  constructor() {
    this.rateLimiter = new RateLimiter({
      minDelayMs: DEFAULTS.minDelayMs,
      maxJitterMs: DEFAULTS.maxJitterMs,
    });
  }

  private async request(url: string, init?: Parameters<typeof fetch>[1]): Promise<Response> {
    await this.rateLimiter.throttle();

    const { userAgent, deviceId } = generateUserAgent();

    const response = await fetch(url, {
      ...init,
      headers: {
        'user-agent': userAgent,
        'x-deviceid': deviceId,
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText} for ${url}`);
    }

    return response;
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const response = await this.request(url);
    const data = (await response.json()) as T;
    return data;
  }

  getBaseUrl(domain: Domain): string {
    return DOMAINS[domain];
  }

  async searchAds(domain: Domain, params: SearchParams): Promise<Ad[]> {
    const baseUrl = this.getBaseUrl(domain);
    const url = buildSearchUrl(baseUrl, API_PATHS.ads, params);
    return this.fetchJson<Ad[]>(url);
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
    const response = await this.request(url, {
      method: 'POST',
      body: new URLSearchParams({ qnaspsc: term }),
    });
    return parseLocationSuggestions(await response.text());
  }

  async getUserRatings(domain: Domain, params: SearchParams): Promise<UserRating[]> {
    const baseUrl = this.getBaseUrl(domain);
    const url = buildSearchUrl(baseUrl, API_PATHS.ratings, {
      offset: params.offset,
      limit: params.limit,
      phone: params.phone,
      email: params.email,
    });
    return this.fetchJson<UserRating[]>(url);
  }
}
