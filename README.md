# Bazos-MCP

[![npm version](https://img.shields.io/npm/v/@ay_qwerty/bazos-mcp.svg)](https://www.npmjs.com/package/@ay_qwerty/bazos-mcp)
[![npm downloads](https://img.shields.io/npm/dm/@ay_qwerty/bazos-mcp.svg)](https://www.npmjs.com/package/@ay_qwerty/bazos-mcp)
[![License: AGPL-3.0](https://img.shields.io/npm/l/@ay_qwerty/bazos-mcp.svg)](./LICENSE)
[![Release](https://github.com/AyQWERTY/bazos-mcp/actions/workflows/release.yml/badge.svg)](https://github.com/AyQWERTY/bazos-mcp/actions/workflows/release.yml)
[![Node.js](https://img.shields.io/node/v/@ay_qwerty/bazos-mcp.svg)](https://nodejs.org)

MCP server for interacting with [Bazos.cz](https://www.bazos.cz), [Bazos.sk](https://www.bazos.sk), [Bazos.at](https://www.bazos.at), and [Bazos.pl](https://www.bazos.pl).



## Features

- Search ads across all sections on Czech, Slovak, Austrian, and Polish Bazos.
- Search within a subcategory, such as a car make, flats, or mountain bikes.
- Show only real estate for sale or only for rent.
- Search within a radius of a postcode or a city.
- Find postcodes by place name.
- Retrieve detailed ad information.
- Fetch user ratings by phone/email ID.

## Installation

```bash
npm install -g @ay_qwerty/bazos-mcp
```

## Usage

Add to your MCP client configuration (e.g. Claude Desktop):

```json
{
  "mcpServers": {
    "bazos": {
      "command": "npx",
      "args": ["-y", "@ay_qwerty/bazos-mcp"]
    }
  }
}
```

## Tools

`search_ads`, `list_categories`, `suggest_locations`, and `get_user_ratings` return lists as TSV. The first row has the field names, and each other row is one item. Only a header row means no results. `get_ad_detail` returns a list of `field: value` lines, with the description last.

### search_ads

Search ads with filters.

Arguments:
- `domain`: `"cz"`, `"sk"`, `"at"`, or `"pl"`
- `section`: Section code (e.g. `AU` for Auto)
- `category`: Subcategory id from `list_categories` for the same `domain`, digits only. With `section`, a category of another section gives no ads.
- `type`: `sell` or `rent`, for real estate. Requires section `RE`, even if `category` is a real estate category. Without section `RE`, the search ignores `type` and the answer starts with a notice.
- `query`: Search query string
- `price_from`: Minimum price
- `price_to`: Maximum price
- `sort`: `date`, `price_asc`, `price_desc`, `distance`
- `latitude` / `longitude`: Required when sort is `distance`, even if `location` is set. Ignored for any other sort.
- `location`: A postcode or a city name to search around. Use `suggest_locations` to find or check a place. Bazos ignores an unknown place, and the result then covers the whole country. With sort `distance` and coordinates, the radius starts at the coordinates.
- `radius_km`: Radius around `location` in whole km (default 25). `0` means the exact postcode only.
- `offset`: Pagination offset (multiples of 20)
- `limit`: Page size (multiples of 20, max 180)

An unknown `section`, `sort`, or `type` returns an error that lists the valid values. A `category` that is not a number also returns an error.

Each ad has `id`, `title`, `price_formatted`, `locality`, `from`, `views`, and `url`. `from` is the publication date. For a topped ad, `from` is `TOP` because Bazos gives no publication date.

### list_categories

List the subcategories of a section, for example the car makes in `AU`. Each result has an `id` and a `title`. The ids differ between domains.

Arguments:
- `domain`: `"cz"`, `"sk"`, `"at"`, or `"pl"`
- `section`: Section code

### suggest_locations

Find postcodes by place name, or check a postcode. Each result has a `postcode` and a `label`. Matches can be partial, and the best one is not always first, so check the label.

Arguments:
- `domain`: `"cz"`, `"sk"`, `"at"`, or `"pl"`
- `query`: Place name or postcode

### get_ad_detail

Get the details of an ad. `images_count` is the number of photos. `from` is the publication date, or `TOP` for a topped ad.

Arguments:
- `domain`: `"cz"`, `"sk"`, `"at"`, or `"pl"`
- `ad_id`: The ad ID
- `include_images`: Also return the links to the photos in `images`, one per line (default `false`)

### get_user_ratings

Get user ratings. Each rating has `name`, `type`, `from`, and `message`.

Arguments:
- `domain`: `"cz"`, `"sk"`, `"at"`, or `"pl"`
- `phone`: Phone ID
- `email`: Email ID
- `offset`: Pagination offset
- `limit`: Page size

## Sections

| Code | Name |
|------|------|
| AU | Auto |
| DE | Deti |
| DU | Dum a Zahrada |
| EL | Elektro |
| FO | Foto |
| HU | Hudba |
| KN | Knihy |
| MO | Mobily |
| MT | Motorky |
| NA | Nabytek |
| OB | Obleceni |
| PC | PC |
| PR | Prace |
| RE | Reality |
| SL | Sluzby |
| SP | Sport |
| ST | Stroje |
| VS | Vstupenky |
| ZV | Zvirata |
| OS | Ostatni |

## Disclaimer

This project is not affiliated with or endorsed by Bazos.cz, Bazos.sk, Bazos.at, or Bazos.pl. The author is not responsible for any consequences arising from use of this software. The code is provided "as is", without warranty of any kind.

## License

GNU AGPL-3.0. See [LICENSE](./LICENSE).
