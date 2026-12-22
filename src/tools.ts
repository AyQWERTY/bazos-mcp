// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2024 Andrij David <andrijdavid@gmail.com>

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { BazosClient } from './bazos-client.js';
import { SECTIONS, SORT_TYPES, DEFAULTS, LIMITS } from './config.js';
import type { Domain } from './config.js';
import type { Ad } from './types.js';
import { validateOffset, validateLimit, isValidSection, isValidSort } from './utils.js';

const client = new BazosClient();

const SECTION_DESCRIPTION = Object.entries(SECTIONS)
  .map(([code, name]) => `${code} = ${name}`)
  .join('\n');

const SORT_DESCRIPTION = SORT_TYPES.join(', ');

export function createServer(): Server {
  const server = new Server(
    {
      name: '@ay_qwerty/bazos-mcp',
      version: '0.1.4',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: [
        {
          name: 'search_ads',
          description:
            'Search ads on Bazos.cz, Bazos.sk, Bazos.at, or Bazos.pl. ' +
            'Returns a list of ads matching the criteria.',
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                enum: ['cz', 'sk', 'at', 'pl'],
                description: 'Domain to search: cz, sk, at, or pl',
              },
              section: {
                type: 'string',
                description: `Section code. Available:\n${SECTION_DESCRIPTION}`,
              },
              query: {
                type: 'string',
                description: 'Search query string',
              },
              price_from: {
                type: 'number',
                description: 'Minimum price',
              },
              price_to: {
                type: 'number',
                description: 'Maximum price',
              },
              sort: {
                type: 'string',
                description: `Sort type. Available: ${SORT_DESCRIPTION}. For distance, provide latitude and longitude. A location does not replace them.`,
              },
              latitude: {
                type: 'number',
                description: 'Latitude. Required when sort is distance, even if location is set. Ignored for any other sort.',
              },
              longitude: {
                type: 'number',
                description: 'Longitude. Required when sort is distance, even if location is set. Ignored for any other sort.',
              },
              location: {
                type: 'string',
                description:
                  'Search within a radius of this place: a postcode or a city name. ' +
                  'Use suggest_locations to find or check a place. ' +
                  'An unknown place is ignored, and the result then covers the whole country. ' +
                  'With sort distance and coordinates, the radius is measured from latitude and longitude instead.',
              },
              radius_km: {
                type: 'number',
                description: `Radius around location in whole km. Default: ${DEFAULTS.radiusKm}. 0 means the exact postcode only.`,
              },
              offset: {
                type: 'number',
                description: `Offset for pagination. Default: ${DEFAULTS.offset}. Must be a multiple of 20.`,
              },
              limit: {
                type: 'number',
                description: `Limit for pagination. Default: ${DEFAULTS.limit}. Must be a multiple of 20 up to ${LIMITS.maxLimit}.`,
              },
              format: {
                type: 'string',
                enum: ['json', 'markdown'],
                description: 'Output format. Default: json. Use markdown for a table.',
              },
              compact: {
                type: 'boolean',
                description: 'Show only essential columns (id, title, price, currency, locality, url). Default: false.',
              },
            },
            required: ['domain'],
          },
        },
        {
          name: 'suggest_locations',
          description:
            'Find postcodes by place name, or check a postcode, on Bazos.cz, Bazos.sk, Bazos.at, or Bazos.pl. ' +
            'Returns a list of postcodes with labels. Use a postcode as location in search_ads. ' +
            'Matches can be partial, and the best one is not always first, so check the label.',
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                enum: ['cz', 'sk', 'at', 'pl'],
                description: 'Domain: cz, sk, at, or pl',
              },
              query: {
                type: 'string',
                description: 'Place name or postcode',
              },
            },
            required: ['domain', 'query'],
          },
        },
        {
          name: 'get_ad_detail',
          description: 'Get detailed information about a specific ad by its ID.',
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                enum: ['cz', 'sk', 'at', 'pl'],
                description: 'Domain: cz, sk, at, or pl',
              },
              ad_id: {
                type: 'string',
                description: 'The ad ID',
              },
              compact: {
                type: 'boolean',
                description: 'Show only essential columns (id, from, title, description, price, currency, locality, url, name, phone_id, email_id, views, reviews_count). Default: false.',
              },
            },
            required: ['domain', 'ad_id'],
          },
        },
        {
          name: 'get_user_ratings',
          description: 'Get user ratings by phone ID and/or email ID.',
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                enum: ['cz', 'sk', 'at', 'pl'],
                description: 'Domain: cz, sk, at, or pl',
              },
              phone: {
                type: 'string',
                description: 'Phone ID of the user',
              },
              email: {
                type: 'string',
                description: 'Email ID of the user',
              },
              offset: {
                type: 'number',
                description: `Offset for pagination. Default: ${DEFAULTS.offset}.`,
              },
              limit: {
                type: 'number',
                description: `Limit for pagination. Default: ${DEFAULTS.limit}.`,
              },
            },
            required: ['domain'],
          },
        },
      ],
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    try {
      if (name === 'search_ads') {
        const domain = (args?.domain as string) as Domain;
        const section = args?.section as string | undefined;
        const query = args?.query as string | undefined;
        const priceFrom = args?.price_from as number | undefined;
        const priceTo = args?.price_to as number | undefined;
        const sort = args?.sort as string | undefined;
        const latitude = args?.latitude as number | undefined;
        const longitude = args?.longitude as number | undefined;
        const location = args?.location as string | undefined;
        const radiusKm = args?.radius_km as number | undefined;
        const offset = args?.offset as number | undefined;
        const limit = args?.limit as number | undefined;

        if (!domain || !['cz', 'sk', 'at', 'pl'].includes(domain)) {
          return {
            content: [
              {
                type: 'text',
                text: 'Invalid domain. Use "cz", "sk", "at", or "pl".',
              },
            ],
            isError: true,
          };
        }

        const searchParams = {
          offset: offset !== undefined ? validateOffset(offset) : DEFAULTS.offset,
          limit: limit !== undefined ? validateLimit(limit) : DEFAULTS.limit,
          query,
          price_from: priceFrom,
          price_to: priceTo,
          latitude,
          longitude,
          zip_code: location,
          distance: radiusKm,
        };

        if (section && isValidSection(section)) {
          Object.assign(searchParams, { section });
        }

        if (sort && isValidSort(sort)) {
          Object.assign(searchParams, { sort });
        }

        let notice: string | undefined;
        if (!location) {
          if (radiusKm !== undefined) {
            notice = 'radius_km was ignored because no location was given.';
          }
        } else if (latitude !== undefined && longitude !== undefined) {
          notice =
            sort === 'distance'
              ? 'location was not used as the center. With sort distance, Bazos measures the radius from latitude and longitude, or applies no radius if it does not know the location.'
              : 'latitude and longitude were ignored because sort is not distance. The radius is measured from location, if Bazos knows it.';
        }
        const noticeBlocks = notice ? [{ type: 'text' as const, text: notice }] : [];

        const ads = await client.searchAds(domain, searchParams);
        const format = (args?.format as string | undefined) ?? 'json';
        const compact = args?.compact === true;

        const columns: (keyof Ad)[] = compact
          ? ['id', 'title', 'price_formatted', 'currency', 'locality', 'url']
          : ['id', 'from', 'title', 'price_formatted', 'currency', 'locality', 'topped', 'url', 'views', 'image_thumbnail', 'favourite'];
        const filteredAds = ads.map((ad) => {
          const result: Partial<Ad> = {};
          for (const col of columns) {
            result[col] = ad[col];
          }
          return result as Ad;
        });

        if (format === 'markdown') {
          const header = '| ' + columns.join(' | ') + ' |';
          const sep = '|' + columns.map(() => '---').join('|') + '|';
          const rows = filteredAds.map((ad) =>
            '| ' + columns.map((c) => (ad[c] ?? '').toString()).join(' | ') + ' |'
          );
          return {
            content: [
              ...noticeBlocks,
              {
                type: 'text',
                text: [header, sep, ...rows].join('\n'),
              },
            ],
          };
        }

        return {
          content: [
            ...noticeBlocks,
            {
              type: 'text',
              text: JSON.stringify(filteredAds, null, 2),
            },
          ],
        };
      }

      if (name === 'suggest_locations') {
        const domain = (args?.domain as string) as Domain;
        const query = String(args?.query ?? '').trim();

        if (!domain || !['cz', 'sk', 'at', 'pl'].includes(domain)) {
          return {
            content: [
              {
                type: 'text',
                text: 'Invalid domain. Use "cz", "sk", "at", or "pl".',
              },
            ],
            isError: true,
          };
        }

        if (!query) {
          return {
            content: [
              {
                type: 'text',
                text: 'Missing query.',
              },
            ],
            isError: true,
          };
        }

        const locations = await client.suggestLocations(domain, query);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(locations, null, 2),
            },
          ],
        };
      }

      if (name === 'get_ad_detail') {
        const domain = (args?.domain as string) as Domain;
        const adId = args?.ad_id as string;

        if (!domain || !['cz', 'sk', 'at', 'pl'].includes(domain)) {
          return {
            content: [
              {
                type: 'text',
                text: 'Invalid domain. Use "cz", "sk", "at", or "pl".',
              },
            ],
            isError: true,
          };
        }

        if (!adId) {
          return {
            content: [
              {
                type: 'text',
                text: 'Missing ad_id.',
              },
            ],
            isError: true,
          };
        }

        const detail = await client.getAdDetail(domain, adId);
        const compact = args?.compact === true;
        if (compact) {
          const compactDetail = {
            id: detail.id,
            from: detail.from,
            title: detail.title,
            description: detail.description,
            price_formatted: detail.price_formatted,
            currency: detail.currency,
            locality: detail.locality,
            url: detail.url,
            name: detail.name,
            phone_id: detail.phone_id,
            email_id: detail.email_id,
            views: detail.views,
            user_reviews_count: detail.user_reviews_count,
          };
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(compactDetail, null, 2),
              },
            ],
          };
        }
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(detail, null, 2),
            },
          ],
        };
      }

      if (name === 'get_user_ratings') {
        const domain = (args?.domain as string) as Domain;
        const phone = args?.phone as string | undefined;
        const email = args?.email as string | undefined;
        const offset = args?.offset as number | undefined;
        const limit = args?.limit as number | undefined;

        if (!domain || !['cz', 'sk', 'at', 'pl'].includes(domain)) {
          return {
            content: [
              {
                type: 'text',
                text: 'Invalid domain. Use "cz", "sk", "at", or "pl".',
              },
            ],
            isError: true,
          };
        }

        const ratings = await client.getUserRatings(domain, {
          offset: offset !== undefined ? validateOffset(offset) : DEFAULTS.offset,
          limit: limit !== undefined ? validateLimit(limit) : DEFAULTS.limit,
          phone,
          email,
        });
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(ratings, null, 2),
            },
          ],
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: `Unknown tool: ${name}`,
          },
        ],
        isError: true,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        content: [
          {
            type: 'text',
            text: `Error: ${message}`,
          },
        ],
        isError: true,
      };
    }
  });

  return server;
}

export async function startServer(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
