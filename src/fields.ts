// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2024 Andrij David <andrijdavid@gmail.com>

import type { Ad, AdDetail, UserRating } from './types.js';

export const SEARCH_FIELDS = ['id', 'title', 'price_formatted', 'locality', 'from', 'views', 'url'] as const;

const DETAIL_FIELDS = [
  'id', 'title', 'price_formatted', 'type', 'section', 'category',
  'locality', 'zip_code', 'latitude', 'longitude', 'from', 'views', 'url',
  'name', 'phone_id', 'email_id', 'user_ads_count', 'user_reviews_count',
  'images_count', 'images', 'description',
] as const;

export const RATING_FIELDS = ['name', 'type', 'from', 'message'] as const;

export const LOCATION_FIELDS = ['postcode', 'label'] as const;

export const CATEGORY_FIELDS = ['id', 'title'] as const;

const LONG_DATE = /^[A-Z][a-z]{2}, (\d{2}) ([A-Z][a-z]{2}) (\d{4}) (\d{2}:\d{2}:\d{2}) [+-]\d{4}$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Uses no Date object, because it would convert the time to UTC or to the time zone of the host.
function toSearchDate(date: string): string {
  const [, day, monthName, year, time] = LONG_DATE.exec(date) ?? [];
  const month = MONTHS.indexOf(monthName) + 1;
  return month ? `${year}-${String(month).padStart(2, '0')}-${day} ${time}` : date;
}

function publicationDate(from: string, topped: string | boolean): string {
  // For a topped ad, Bazos sends the time of the request instead of the publication date.
  return String(topped) === 'true' ? 'TOP' : toSearchDate(from);
}

function pick<T, K extends keyof T>(source: T, fields: readonly K[]): Partial<Pick<T, K>> {
  const picked: Partial<Pick<T, K>> = {};
  for (const field of fields) {
    if (source[field] !== undefined) {
      picked[field] = source[field];
    }
  }
  return picked;
}

export function selectSearchAd(ad: Ad) {
  return pick({ ...ad, from: publicationDate(ad.from, ad.topped) }, SEARCH_FIELDS);
}

export function selectAdDetail(detail: AdDetail, includeImages: boolean) {
  const shown = {
    ...detail,
    section: detail.section?.title,
    category: detail.category?.title,
    from: publicationDate(detail.from, detail.topped),
    images_count: detail.images?.length ?? 0,
    images: includeImages ? detail.images : undefined,
  };
  return pick(shown, DETAIL_FIELDS);
}

export function selectRating(rating: UserRating) {
  return pick({ ...rating, from: rating.from && toSearchDate(rating.from) }, RATING_FIELDS);
}
