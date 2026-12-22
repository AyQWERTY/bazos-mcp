// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2024 Andrij David <andrijdavid@gmail.com>

// A tab or a line break inside a value would break a TSV row, or fake another field line.
function toOneLine(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function toTsv<F extends string>(fields: readonly F[], items: readonly Partial<Record<F, unknown>>[]): string {
  const rows = items.map((item) => fields.map((field) => toOneLine(item[field])));
  return [fields, ...rows].map((cells) => cells.join('\t')).join('\n');
}

export function toFieldLines(record: object): string {
  return Object.entries(record)
    .map(([field, value]) => {
      // The description keeps its line breaks, so it must be the last field of the record.
      // Otherwise its lines can pass for other fields.
      if (field === 'description') {
        return `${field}:\n${String(value ?? '').replace(/\r\n/g, '\n')}`;
      }
      if (Array.isArray(value)) {
        return [`${field}:`, ...value.map(toOneLine)].join('\n');
      }
      return `${field}: ${toOneLine(value)}`;
    })
    .join('\n');
}
