// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2024 Andrij David <andrijdavid@gmail.com>

import {
  AD_TYPES,
  DEFAULTS,
  DOMAINS,
  LIMITS,
  SECTIONS,
  SORT_TYPES,
  type AdType,
  type Domain,
  type SectionCode,
  type SortType,
} from './config.js';
import type { LocationSuggestion, SearchParams } from './types.js';

export function buildSearchUrl(
  baseUrl: string,
  path: string,
  params: SearchParams
): string {
  const url = new URL(path, baseUrl);

  const offset = params.offset ?? 0;
  const limit = params.limit ?? LIMITS.limitIncrement;

  url.searchParams.set('offset', String(offset));
  url.searchParams.set('limit', String(limit));

  if (params.section) {
    url.searchParams.set('section', params.section);
  }

  if (params.category) {
    url.searchParams.set('category', params.category);
  }

  if (params.type && params.section === 'RE') {
    url.searchParams.set('type', params.type);
  }

  if (params.query) {
    url.searchParams.set('query', params.query);
  }

  if (params.price_from !== undefined && params.price_from >= 0) {
    url.searchParams.set('price_from', String(params.price_from));
  }

  if (params.price_to !== undefined && params.price_to >= 0) {
    url.searchParams.set('price_to', String(params.price_to));
  }

  if (params.sort) {
    url.searchParams.set('sort', params.sort);
  }

  if (params.sort === 'distance' && params.latitude !== undefined && params.longitude !== undefined) {
    url.searchParams.set('latitude', String(params.latitude));
    url.searchParams.set('longitude', String(params.longitude));
  }

  if (params.zip_code) {
    url.searchParams.set('zip_code', params.zip_code);
    // Without distance, the API matches only the exact postcode, so always send it.
    url.searchParams.set('distance', String(validateRadius(params.distance ?? DEFAULTS.radiusKm)));
  }

  if (params.phone_id) {
    url.searchParams.set('phone_id', params.phone_id);
  }

  if (params.email_id) {
    url.searchParams.set('email_id', params.email_id);
  }

  return url.toString();
}

export function buildAdDetailUrl(baseUrl: string, adId: string): string {
  const url = new URL('/api/v1/ad-detail-2.php', baseUrl);
  url.searchParams.set('ad_id', adId);
  url.searchParams.set('edit', 'false');
  return url.toString();
}

// The whole answer without a match: one table that holds only the "near me" row.
// The row text depends on the language of the site.
const NO_LOCATION_MATCH =
  /^\s*(<\/table>\s*)?<table[^>]*>\s*<tr>\s*<td[^>]*onclick="getLocation\(\);"[^>]*>\s*<b>[^<]*<\/b>\s*<\/td>\s*<\/tr>\s*<\/table>\s*$/;

export function parseLocationSuggestions(html: string): LocationSuggestion[] {
  const suggestions = new Map<string, LocationSuggestion>();
  // Only a place row sets a value. This skips the "near me" row, which is not a place.
  for (const [, postcode, cell] of html.matchAll(/\.value='([^']*)'[^>]*>([\s\S]*?)<\/td>/g)) {
    const text = cell.replace(/<[^>]*>/g, '').trim();
    const label = text.startsWith(postcode)
      ? text.slice(postcode.length).replace(/^\s*-\s*/, '')
      : text;
    suggestions.set(JSON.stringify([postcode, label]), { postcode, label });
  }
  // An empty result for changed markup or an unrelated page would say that the place does not exist.
  if (suggestions.size === 0 && !NO_LOCATION_MATCH.test(html)) {
    throw new Error('Bazos answered in an unexpected format, so the lookup cannot tell whether the place exists.');
  }
  return [...suggestions.values()];
}

export function validateOffset(value: number): number {
  return Math.max(0, Math.floor(value));
}

export function validateLimit(value: number): number {
  const v = Math.max(LIMITS.limitIncrement, Math.floor(value));
  const clamped = Math.min(v, LIMITS.maxLimit);
  return Math.floor(clamped / LIMITS.limitIncrement) * LIMITS.limitIncrement;
}

export function validateRadius(value: number): number {
  // The API returns wrong results for a fractional distance.
  const radius = Math.floor(value);
  return Number.isFinite(radius) ? Math.max(0, radius) : DEFAULTS.radiusKm;
}

export function isValidSection(section: string): section is SectionCode {
  const validSections: readonly string[] = Object.keys(SECTIONS);
  return validSections.includes(section);
}

export function isValidCategory(category: string): boolean {
  // Bazos ignores a category that is not a number and returns the whole section.
  return /^\d+$/.test(category);
}

export function isValidSort(sort: string): sort is SortType {
  const validSorts: readonly string[] = SORT_TYPES;
  return validSorts.includes(sort);
}

export function isValidAdType(type: string): type is AdType {
  const validTypes: readonly string[] = AD_TYPES;
  return validTypes.includes(type);
}

export function isValidDomain(domain: string): domain is Domain {
  const validDomains: readonly string[] = Object.keys(DOMAINS);
  return validDomains.includes(domain);
}
