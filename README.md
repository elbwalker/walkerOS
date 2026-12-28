<p align="left">
  <a href="https://www.walkeros.io">
    <img alt="walkerOS" title="walkerOS" src="https://www.walkeros.io/img/walkerOS_logo.svg" width="256px"/>
  </a>
</p>

# Open-source tag management your agents can build

<div align="left">
  <a href="https://github.com/elbwalker/walkerOS/blob/main/LICENSE">
    <img src="https://img.shields.io/github/license/elbwalker/walkerOS" alt="License" />
  </a>
  <a href="https://www.npmjs.com/package/@walkeros/collector">
    <img src="https://img.shields.io/npm/v/@walkeros/collector" alt="npm version" />
  </a>
  <a href="https://www.walkeros.io/docs/">
    <img src="https://img.shields.io/badge/docs-walkeros.io-yellow" alt="Documentation" />
  </a>
  <a href="https://github.com/elbwalker/walkerOS/discussions">
    <img src="https://img.shields.io/badge/discussions-GitHub-blue" alt="GitHub Discussions" />
  </a>
</div>

walkerOS replaces your tag manager with code you own. Collect events, enforce
consent and route data to any tool, client- and server-side, first-party, on
your own infrastructure. Because it's all code, your agent can set it up.

- **MIT-licensed**: the full pipeline, free forever
- **Client- and server-side**: one config for the browser and your server
- **First-party, on your infrastructure**: your domain, your cloud, your data
- **Fully typed**: TypeScript packages, a JSON schema and `walkeros validate`

[Website](https://www.walkeros.io) · [Docs](https://www.walkeros.io/docs/) ·
[Quickstart](https://www.walkeros.io/docs/getting-started/quickstart/) ·
[Playground](https://www.walkeros.io/playground/) ·
[Comparison with GTM](https://www.walkeros.io/docs/comparisons/gtm)

## Why walkerOS?

Your tag manager shouldn't be a black box.

| The problem                                                                                                       | With walkerOS                                        |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| **Your data gets worse, and nothing warns you.** Events stop arriving or go unmatched, and you find out later.    | Config in git, validated and tested before it ships. |
| **Nobody can see what the server does.** A container you can't inspect, no npm, no real way to keep it in git.    | Data flows anyone can read, as plain code.           |
| **Setup takes days.** Cloud, DNS and a second container before a single event is right.                           | Your agent sets it up. You review the diff.          |
| **Costs you can't fully control.** Setup, logging and pricing are decided by a cloud template or hosting partner. | Your infrastructure, sized your way.                 |

## Get started

### With your agent

In Claude Code, install the walkerOS plugin. It adds the walkerOS MCP servers
and agent skills:

```
/plugin marketplace add elbwalker/walkerOS
/plugin install walkeros@elbwalker
```

Then ask:

> Set up walkerOS for GA4 and Meta. Both need marketing consent. Validate the
> flow and simulate a purchase.

In other MCP clients, add the local server `npx @walkeros/mcp`. See the
[MCP docs](https://www.walkeros.io/docs/apps/mcp).

### By hand

A flow is one JSON file: where events come from, the rules they pass, and where
they go.

```json
{
  "$schema": "https://walkeros.io/schema/flow/v4.json",
  "version": 4,
  "flows": {
    "web": {
      "config": { "platform": "web" },
      "sources": {
        "browser": {
          "package": "@walkeros/web-source-browser",
          "primary": true,
          "config": { "settings": { "pageview": true } }
        }
      },
      "destinations": {
        "ga4": {
          "package": "@walkeros/web-destination-gtag",
          "config": {
            "loadScript": true,
            "consent": { "marketing": true },
            "settings": {
              "como": {
                "marketing": [
                  "ad_storage",
                  "ad_user_data",
                  "ad_personalization",
                  "analytics_storage"
                ]
              },
              "ga4": {
                "measurementId": "$env.GA4_MEASUREMENT_ID",
                "pageview": false
              }
            },
            "mapping": {
              "order": {
                "complete": {
                  "name": "purchase",
                  "data": {
                    "map": {
                      "transaction_id": "data.id",
                      "value": "data.value",
                      "currency": "data.currency"
                    }
                  }
                }
              }
            }
          }
        },
        "meta": {
          "package": "@walkeros/web-destination-meta",
          "config": {
            "consent": { "marketing": true },
            "settings": { "pixelId": "$env.META_PIXEL_ID" },
            "mapping": {
              "order": {
                "complete": {
                  "name": "Purchase",
                  "data": {
                    "map": {
                      "value": "data.value",
                      "currency": "data.currency"
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}
```

GA4 and Meta wait for marketing consent, and `como` tells Google that this
[consent covers GA4](https://www.walkeros.io/docs/guides/consent#ga4-and-marketing-consent).
`"loadScript": true` adds gtag.js to the page. `"pageview": false` stops gtag
from sending a page view of its own, which would go out as denied even right
after a yes; the browser source sends the page view instead.

GA4 gets each order's id, value and currency, Meta its value and currency. To
send the order's products to GA4 as well, see
[Send purchases with items to GA4](https://www.walkeros.io/docs/recipes/send-purchases-with-items-to-ga4).

Validate it, test an event, and build it:

```sh
npx @walkeros/cli validate flow.json
npx @walkeros/cli push flow.json -e event.json --simulate destination.meta
npx @walkeros/cli bundle flow.json -o dist/
```

Prefer TypeScript? Import the same packages into your app with `startFlow` from
`@walkeros/collector`. See
[Operating modes](https://www.walkeros.io/docs/getting-started/modes/).

Already on GTM? Start with
[walker.js](https://www.walkeros.io/docs/getting-started/quickstart/walkerjs),
one script tag that sends clean events into your existing dataLayer.

## How it works

![walkerOS Architecture](https://raw.githubusercontent.com/elbwalker/walkerOS/main/website/static/diagrams/walkeros_readme.png)

- **Collect**: events from the browser, your dataLayer, your server or your
  apps. Tag components declaratively with `data-elb` attributes, or send from
  the backend.
- **Process**: one collector for consent, mapping and enrichment. Events wait
  until consent is granted, and every rule is code you can review.
- **Deliver**: GA4, Meta, Google Ads, BigQuery and many more, from the browser
  or the server. A new vendor is a mapping, not a rebuild.

Server-side, the same pipeline runs on Express, AWS Lambda or GCP Functions:
your cloud, with no hosting partner in between.

## Switch at your own pace

Nobody does a big-bang migration. Every step works on its own:

1. **Keep GTM, enhance the dataLayer.** walker.js replaces gtag and manual
   pushes. GTM keeps firing your tags.
2. **Move destinations one by one.** Send GA4 or Meta directly from walkerOS and
   compare.
3. **Run next to sGTM.** Route one destination server-side while sGTM keeps
   running.
4. **Switch off when you're ready.** Or keep GTM as a destination for good.

## Packages

| Area                 | Packages                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core                 | [`collector`](packages/collector), [`core`](packages/core), [`cli`](packages/cli)                                                                                                                                                                                                                                                                                                                                                                        |
| Browser sources      | [browser](packages/web/sources/browser) (`data-elb`), [dataLayer](packages/web/sources/dataLayer), [session](packages/web/sources/session), consent tools ([Cookiebot](packages/web/sources/cmps/cookiebot), [Usercentrics](packages/web/sources/cmps/usercentrics) and [more](packages/web/sources/cmps))                                                                                                                                               |
| Server sources       | [Express](packages/server/sources/express), [Fetch](packages/server/sources/fetch), [AWS Lambda and SQS](packages/server/sources/aws), [GCP Functions and Pub/Sub](packages/server/sources/gcp)                                                                                                                                                                                                                                                          |
| Browser destinations | [GA4, Google Ads, Floodlight and GTM](packages/web/destinations/gtag), [Meta](packages/web/destinations/meta), [TikTok](packages/web/destinations/tiktok), [Pinterest](packages/web/destinations/pinterest), [LinkedIn](packages/web/destinations/linkedin) and [many more](https://www.walkeros.io/docs/destinations/)                                                                                                                                  |
| Server destinations  | [GA4](packages/server/destinations/ga4), [Google Ads](packages/server/destinations/datamanager), [Meta](packages/server/destinations/meta), [TikTok](packages/server/destinations/tiktok), [Pinterest](packages/server/destinations/pinterest), [LinkedIn](packages/server/destinations/linkedin), [BigQuery](packages/server/destinations/gcp), [Kafka](packages/server/destinations/kafka) and [many more](https://www.walkeros.io/docs/destinations/) |
| Agents               | [`mcp`](packages/mcps/mcp), [`mcp-source-browser`](packages/mcps/source-browser), [Claude Code plugin](https://www.walkeros.io/docs/apps/mcp#claude-code-plugin)                                                                                                                                                                                                                                                                                         |

All packages are published under
[`@walkeros`](https://www.npmjs.com/org/walkeros) on npm.

## Community and support

- Questions and ideas:
  [GitHub Discussions](https://github.com/elbwalker/walkerOS/discussions)
- Bugs: [GitHub Issues](https://github.com/elbwalker/walkerOS/issues)
- Contributing: see the
  [contributing guide](https://www.walkeros.io/docs/contributing)
- Talks and slides: [elbwalker/talks](https://github.com/elbwalker/talks)

⭐️ If walkerOS is useful to you, star the repo. It helps others find it.

## Need more?

walkerOS is built by [elbwalker](https://www.elbwalker.com), the analytics
engineers from Hamburg.

- **Support packages**: fixed response times and ongoing maintenance, from the
  people who build walkerOS. See [Services](https://www.walkeros.io/#plans).
- **walkerOS app**: collaboration, governance and an optional managed service in
  the EU, on top of the same open-source pipeline.
  [Book a demo](https://calendar.google.com/calendar/u/0/appointments/schedules/AcZssZ25Wb2VGGd0tgYcvwjx2bliKtzcI4u5cnwHoU83E0wUlulyTkldeWyt-7-NfoDj3t8k7PhSZ3ME).

## License

[MIT](./LICENSE). Use it, fork it, self-host it.
