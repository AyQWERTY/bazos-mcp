// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2024 Andrij David <andrijdavid@gmail.com>

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { BazosClient } from './bazos-client.js';
import { DOMAINS, SECTIONS, SORT_TYPES, AD_TYPES, DEFAULTS, LIMITS } from './config.js';
import {
  CATEGORY_FIELDS,
  LOCATION_FIELDS,
  RATING_FIELDS,
  SEARCH_FIELDS,
  selectAdDetail,
  selectRating,
  selectSearchAd,
} from './fields.js';
import { toFieldLines, toTsv } from './format.js';
import {
  validateOffset,
  validateLimit,
  isValidSection,
  isValidCategory,
  isValidSort,
  isValidAdType,
  isValidDomain,
} from './utils.js';

const client = new BazosClient();

const SECTION_DESCRIPTION = Object.entries(SECTIONS)
  .map(([code, name]) => `${code} = ${name}`)
  .join('\n');

const SORT_DESCRIPTION = SORT_TYPES.join(', ');

const DOMAIN_CODES = Object.keys(DOMAINS);

const SECTION_CODES = Object.keys(SECTIONS);

const SECTION_SCHEMA = {
  type: 'string',
  enum: SECTION_CODES,
  description: `Section code. Available:\n${SECTION_DESCRIPTION}`,
};

const OR_LIST = new Intl.ListFormat('en', { type: 'disjunction' });

const FROM_DESCRIPTION =
  'The from field is the publication date. TOP means a topped ad, for which Bazos gives no publication date.';

const TSV_DESCRIPTION =
  'The result is TSV: a header row with the field names, then one row per item. Only a header row means no results.';

function textResult(text: string, notices: string[] = []) {
  return { content: [...notices, text].map((block) => ({ type: 'text' as const, text: block })) };
}

function errorResult(text: string) {
  return { ...textResult(text), isError: true };
}

function invalidValueResult(argument: string, values: readonly string[]) {
  const list = OR_LIST.format(values.map((value) => `"${value}"`));
  return errorResult(`Invalid ${argument}. Use ${list}.`);
}

const INVALID_DOMAIN_RESULT = invalidValueResult('domain', DOMAIN_CODES);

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
            'Returns a list of ads matching the criteria. ' +
            `${TSV_DESCRIPTION} ${FROM_DESCRIPTION}`,
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                enum: DOMAIN_CODES,
                description: 'Domain to search: cz, sk, at, or pl',
              },
              section: SECTION_SCHEMA,
              category: {
                type: 'string',
                description:
                  'Subcategory id, digits only. Get it from list_categories for the same domain, because the ids differ between domains. ' +
                  'With the section argument, a category of another section gives no ads.',
              },
              type: {
                type: 'string',
                enum: AD_TYPES,
                description: 'Real estate ads to return: sell or rent. Requires section RE, even if category is a real estate category. Ignored without section RE.',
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
                enum: SORT_TYPES,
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
            },
            required: ['domain'],
          },
        },
        {
          name: 'suggest_locations',
          description:
            'Find postcodes by place name, or check a postcode, on Bazos.cz, Bazos.sk, Bazos.at, or Bazos.pl. ' +
            'Returns postcodes with labels. Use a postcode as location in search_ads. ' +
            'Matches can be partial, and the best one is not always first, so check the label. ' +
            TSV_DESCRIPTION,
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                enum: DOMAIN_CODES,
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
          name: 'list_categories',
          description:
            'List the subcategories of a section, for example the car makes in AU, on Bazos.cz, Bazos.sk, Bazos.at, or Bazos.pl. ' +
            'Use an id as category in search_ads on the same domain. ' +
            TSV_DESCRIPTION,
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                enum: DOMAIN_CODES,
                description: 'Domain: cz, sk, at, or pl',
              },
              section: SECTION_SCHEMA,
            },
            required: ['domain', 'section'],
          },
        },
        {
          name: 'get_ad_detail',
          description:
            'Get detailed information about a specific ad by its ID. ' +
            'images_count gives the number of photos, and include_images returns the links. ' +
            'The result has one "field: value" line per field. The description comes last, on the lines after "description:". ' +
            FROM_DESCRIPTION,
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                enum: DOMAIN_CODES,
                description: 'Domain: cz, sk, at, or pl',
              },
              ad_id: {
                type: 'string',
                description: 'The ad ID',
              },
              include_images: {
                type: 'boolean',
                description: 'Return the links to the photos in images, one per line. Default: false.',
              },
            },
            required: ['domain', 'ad_id'],
          },
        },
        {
          name: 'get_user_ratings',
          description: `Get user ratings by phone ID and/or email ID. ${TSV_DESCRIPTION}`,
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                enum: DOMAIN_CODES,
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
        const domain = args?.domain as string;
        const section = (args?.section || undefined) as string | undefined;
        // A caller can send the id as a number. A truthiness check would drop 0 and search the whole section.
        const rawCategory = args?.category as string | number | undefined;
        const category = rawCategory === '' ? undefined : rawCategory?.toString();
        const query = args?.query as string | undefined;
        const priceFrom = args?.price_from as number | undefined;
        const priceTo = args?.price_to as number | undefined;
        const sort = (args?.sort || undefined) as string | undefined;
        const type = (args?.type || undefined) as string | undefined;
        const latitude = args?.latitude as number | undefined;
        const longitude = args?.longitude as number | undefined;
        const location = args?.location as string | undefined;
        const radiusKm = args?.radius_km as number | undefined;
        const offset = args?.offset as number | undefined;
        const limit = args?.limit as number | undefined;

        if (!isValidDomain(domain)) {
          return INVALID_DOMAIN_RESULT;
        }

        if (section !== undefined && !isValidSection(section)) {
          return invalidValueResult('section', SECTION_CODES);
        }

        if (category !== undefined && !isValidCategory(category)) {
          return errorResult('Invalid category. Use a numeric id from list_categories for the same domain.');
        }

        if (sort !== undefined && !isValidSort(sort)) {
          return invalidValueResult('sort', SORT_TYPES);
        }

        if (type !== undefined && !isValidAdType(type)) {
          return invalidValueResult('type', AD_TYPES);
        }

        const searchParams = {
          offset: offset !== undefined ? validateOffset(offset) : DEFAULTS.offset,
          limit: limit !== undefined ? validateLimit(limit) : DEFAULTS.limit,
          section,
          category,
          type,
          query,
          price_from: priceFrom,
          price_to: priceTo,
          sort,
          latitude,
          longitude,
          zip_code: location,
          distance: radiusKm,
        };

        const notices: string[] = [];
        if (!location) {
          if (radiusKm !== undefined) {
            notices.push('radius_km was ignored because no location was given.');
          }
        } else if (latitude !== undefined && longitude !== undefined) {
          notices.push(
            sort === 'distance'
              ? 'location was not used as the center. With sort distance, Bazos measures the radius from latitude and longitude, or applies no radius if it does not know the location.'
              : 'latitude and longitude were ignored because sort is not distance. The radius is measured from location, if Bazos knows it.'
          );
        }
        if (sort === 'distance' && (latitude === undefined || longitude === undefined)) {
          notices.push('sort distance was not applied because it needs both latitude and longitude. The ads come in the order of sort date.');
        }
        if (type && section !== 'RE') {
          notices.push('type was ignored because it works only with section RE.');
        }

        const ads = (await client.searchAds(domain, searchParams)).map(selectSearchAd);
        return textResult(toTsv(SEARCH_FIELDS, ads), notices);
      }

      if (name === 'suggest_locations') {
        const domain = args?.domain as string;
        const query = String(args?.query ?? '').trim();

        if (!isValidDomain(domain)) {
          return INVALID_DOMAIN_RESULT;
        }

        if (!query) {
          return errorResult('Missing query.');
        }

        const locations = await client.suggestLocations(domain, query);
        return textResult(toTsv(LOCATION_FIELDS, locations));
      }

      if (name === 'list_categories') {
        const domain = args?.domain as string;
        const section = args?.section as string;

        if (!isValidDomain(domain)) {
          return INVALID_DOMAIN_RESULT;
        }

        if (!isValidSection(section)) {
          return invalidValueResult('section', SECTION_CODES);
        }

        const categories = await client.getCategories(domain, section);
        return textResult(toTsv(CATEGORY_FIELDS, categories));
      }

      if (name === 'get_ad_detail') {
        const domain = args?.domain as string;
        const adId = args?.ad_id as string;

        if (!isValidDomain(domain)) {
          return INVALID_DOMAIN_RESULT;
        }

        if (!adId) {
          return errorResult('Missing ad_id.');
        }

        const detail = await client.getAdDetail(domain, adId);
        const fields = selectAdDetail(detail, args?.include_images === true);
        return textResult(toFieldLines(fields));
      }

      if (name === 'get_user_ratings') {
        const domain = args?.domain as string;
        const phone = args?.phone as string | undefined;
        const email = args?.email as string | undefined;
        const offset = args?.offset as number | undefined;
        const limit = args?.limit as number | undefined;

        if (!isValidDomain(domain)) {
          return INVALID_DOMAIN_RESULT;
        }

        const ratings = await client.getUserRatings(domain, {
          offset: offset !== undefined ? validateOffset(offset) : DEFAULTS.offset,
          limit: limit !== undefined ? validateLimit(limit) : DEFAULTS.limit,
          phone_id: phone,
          email_id: email,
        });
        return textResult(toTsv(RATING_FIELDS, ratings.map(selectRating)));
      }

      return errorResult(`Unknown tool: ${name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return errorResult(`Error: ${message}`);
    }
  });

  return server;
}

export async function startServer(): Promise<void> {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
