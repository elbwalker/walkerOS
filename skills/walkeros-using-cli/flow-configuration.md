# Flow.Json Configuration Reference

Complete reference for Flow.Json JSON configuration format.

---

## Structure Overview

```json
{
  "version": 4,
  "flows": {
    "<flowName>": {
      "config": {
        "platform": "web" | "server",
        "url": "",
        "settings": {},
        "bundle": {
          "packages": {},
          "overrides": {},
          "traceInclude": [],
          "env": {},
          "flows": {}
        }
      },
      "sources": {},
      "destinations": {},
      "transformers": {},
      "stores": {},
      "collector": {},
      "variables": {}
    }
  }
}
```

Mappings live on each step (`config.mapping`), not at the flow level. Validate
drops an unknown key at the file root or on a flow without a message, so a
misspelt `"destinaitons"` passes; an unknown key in a flow's `config` fails with
`UNKNOWN_KEY`.

---

## Platform Selection

Every flow must specify exactly one platform via `config.platform`:

```json
{
  "version": 4,
  "flows": {
    "myFlow": {
      "config": {
        "platform": "web"
      }
    }
  }
}
```

Or:

```json
{
  "version": 4,
  "flows": {
    "myFlow": {
      "config": {
        "platform": "server"
      }
    }
  }
}
```

Platform-specific options live under `config.settings` (for example, server
runtime options or web bootstrap behavior).

---

## Packages

Bundle-time packages live under `flow.<name>.config.bundle.packages`. Pacote
installs them transparently. **You do NOT run `npm install` for step packages;
flow.json is the single source of truth.**

### NPM Packages

```json
{
  "config": {
    "platform": "web",
    "bundle": {
      "packages": {
        "@walkeros/web-destination-gtag": {},
        "@walkeros/destination-demo": {}
      }
    }
  }
}
```

Pin a version for reproducible builds (`{ "version": "^4" }`); an entry without
one is a warning, and `walkeros validate --strict` fails on it.

### With Specific Imports

```json
{
  "config": {
    "platform": "web",
    "bundle": {
      "packages": {
        "@walkeros/core": {
          "imports": ["getId", "clone"]
        }
      }
    }
  }
}
```

`imports` adds utility functions as named imports. It does not choose a step's
code: a step runs its package's default export, or the export its `import` names
(`"import": "destinationBigQuery"`).

### Local Packages

```json
{
  "config": {
    "platform": "web",
    "bundle": {
      "packages": {
        "my-custom-destination": {
          "path": "./local/my-destination"
        },
        "another-package": {
          "path": "/absolute/path/to/package"
        }
      }
    }
  }
}
```

A local package whose `main`, `module`, `exports` or `bin` points outside
`dist/` is copied whole; one with every entry in `dist/` is copied as
`package.json` plus `dist/`. A whole copy leaves out `node_modules` and `.env`
or `.env.*` files at any depth and a top-level `.turbo` and `.git`; type
declarations and `.json` leaves of `exports` do not trigger it.

### Collector observe

`collector.observe` starts the Observe reporter. It takes `usage`, `preview` and
`shape`, each `{ url, token }` with `usage` also `interval` (10 to 300 seconds,
default 60). `url` is an absolute http or https URL, or a `$env.` or `$var.`
reference; the token of `usage` and `preview` is sent as a Bearer header, so
back it with `$secret.NAME`. The token of `shape` stands in the page and is
public. Any other key fails validate at its path. The usage part may leave
`token` out under a paired `runneros`, which signs each report with its
credential's key; without either, the part logs one ERROR line naming
`observe.usage.token`.

```json
{
  "collector": {
    "observe": {
      "usage": {
        "url": "https://ingest.example.com/usage",
        "token": "$secret.USAGE_TOKEN"
      }
    }
  }
}
```

`usage.shape: true` (default off) also sends event shapes beside the usage
counters: names, key paths, value types and counts, never values. A value used
as an event name or key is sent with them.

`observe.shape` (`{ url, token, consent }`, default off) is for browsers: it
counts events with that consent and sends their shapes as the page is left, the
token public. Only a bundle that names it carries its code.

```json
{
  "collector": {
    "observe": {
      "shape": {
        "url": "https://ingest.example.com/shape",
        "token": "public-shape-token",
        "consent": { "analytics": true }
      }
    }
  }
}
```

A production web bundle carries no `usage` or `preview` reporter and ignores
those blocks (with their tokens in the bundle bytes), a preview build takes
`observe.preview` from the wrap, and `push` and simulate send nothing. The
complete example has no `collector.observe` section: its reporter needs an
ingest endpoint and a token, and the example posts to none.

### Overrides

`flow.<name>.config.bundle.overrides` pins transitive dependency versions
(npm-style):

```json
{
  "config": {
    "platform": "web",
    "bundle": {
      "packages": { "@walkeros/web-destination-amplitude": {} },
      "overrides": {
        "@amplitude/analytics-types": "2.11.1"
      }
    }
  }
}
```

### traceInclude (server flows only)

Server flows are bundled with `@vercel/nft`. nft statically discovers files
reachable from the entry. For the rare case it cannot reach a runtime asset
(typically `require()` of a path constructed from a runtime variable), declare
the file explicitly under `flow.<name>.config.bundle.traceInclude`. Paths and
globs both work, resolved against the install root (where pacote put files):

```json
{
  "config": {
    "platform": "server",
    "bundle": {
      "packages": { "@walkeros/server-destination-gcp": {} },
      "traceInclude": [
        "node_modules/some-pkg/data/*.json",
        "node_modules/another-pkg/lib/runtime-loaded.js"
      ]
    }
  }
}
```

### flows (server flows only)

A server flow lists the web flows it serves under
`flow.<name>.config.bundle.flows`: the key is a web flow of the same file, the
value is the file's path in the server's output folder. One `walkeros bundle`
builds the server and writes each web file at its path (or packs it into the
archive). Routes and stores stay in the server flow, see
[Serving files](https://www.walkeros.io/docs/apps/runtime#serving-files).

```json
{
  "config": {
    "platform": "server",
    "bundle": {
      "flows": { "casamoda": "casamoda/walker.js" }
    }
  }
}
```

---

## Destinations

```json
{
  "destinations": {
    "gtag": {
      "package": "@walkeros/web-destination-gtag",
      "config": {
        "loadScript": true,
        "settings": { "ga4": { "measurementId": "G-XXXXXX" } },
        "mapping": {
          "product": {
            "view": { "name": "view_item" }
          }
        }
      }
    }
  }
}
```

### Destination Properties

| Property  | Type                               | Description                                                                                                                                                                   |
| --------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package` | `string`                           | NPM package or local package name                                                                                                                                             |
| `import`  | `string`                           | Named export of `package` to run (packages without a default export, or several exports)                                                                                      |
| `config`  | `object`                           | `settings` (package-specific), `mapping` (event transformation rules), `consent` (required consent levels), `loadScript` (load the vendor script; without it gtag loads none) |
| `before`  | `string \| Route[] \| RouteConfig` | Destination chain: runs for this destination only (a `stop` skips only it)                                                                                                    |

**Route shape** (used wherever the type column shows `Route[]` or `RouteConfig`,
and by `collector.next`). A `RouteConfig` is a **disjoint union**: set at most
one of `next` (gated link), `one` (first-match dispatch), `many` (all-match
fan-out), or `stop` (drop), never more than one:

```json
// Sequence form (chained, no dispatch). A member's own `next` runs right
// after that member, then the array continues:
"before": ["validate", "enrich"]

// Gated link:
"before": {
  "match": { "key": "ingest.path", "operator": "prefix", "value": "/api" },
  "next": "apiHandler"
}

// First-match dispatch (one):
"before": {
  "one": [
    { "match": { "key": "ingest.method", "operator": "eq", "value": "POST" }, "next": "postChain" },
    { "next": "default" }
  ]
}

// All-match fan-out (many, allowed in every chain field):
"next": {
  "many": [
    { "match": { "key": "event.consent.marketing", "operator": "eq", "value": "true" }, "next": "ga4Pipeline" },
    { "next": "auditLog" }
  ]
}

// Drop (stop), here for one destination only:
"before": [
  { "match": { "key": "event.name", "operator": "eq", "value": "product visible" }, "stop": true },
  "redact"
]
```

`one` entries evaluate in order, first match wins. An entry with no `match`
always matches (use it as a fallback). The match object reads the root
`{ ingest, event }` at every position (e.g. `ingest.path`, `event.name`), and
each route is evaluated only when the event reaches it. Besides `_meta`,
`ingest` holds only what the source's `config.ingest` maps and what earlier
steps write into it, so the `ingest.path` and `ingest.method` routes above need
`{ "map": { "path": "path", "method": "method" } }` in that config. A consent
value is a boolean, and `eq` compares it as text, so a granted consent matches
`"true"`. No matching entry means the event passes through unchanged. An array
made only of route configs is an implicit `one` (first match wins). `many` turns
every matching entry into its own copy of the event with a derived `event.id`;
each copy finishes the rest of the path (collector and destinations included) on
its own, and copies are never merged. `stop` ends the running copy: in
`collector.next` no destination gets the event, in `destination.before` only
that destination skips it.

For mapping syntax, see
[walkeros-understanding-mapping](../walkeros-understanding-mapping/SKILL.md).

---

## Sources

```json
{
  "sources": {
    "browser": {
      "package": "@walkeros/web-source-browser",
      "config": {
        "settings": { "pageview": true }
      }
    }
  }
}
```

### Source Properties

| Property  | Type                               | Description                                                                                                 |
| --------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `package` | `string`                           | Source package name                                                                                         |
| `config`  | `object`                           | Source-specific configuration                                                                               |
| `before`  | `string \| Route[] \| RouteConfig` | Runs before the source turns the request into events (request decoders such as `@walkeros/transformer-ga4`) |
| `next`    | `string \| Route[] \| RouteConfig` | Source chain: runs before the collector (a `stop` drops the event)                                          |

`Route` shape: see [Destination Properties](#destination-properties) above.

---

## Transformers

```json
{
  "transformers": {
    "fingerprint": {
      "package": "@walkeros/server-transformer-fingerprint",
      "config": { "settings": { "salt": "$secret.FINGERPRINT_SALT" } },
      "next": "bot"
    },
    "bot": {
      "package": "@walkeros/server-transformer-bot"
    }
  }
}
```

### Transformer Properties

| Property  | Type                               | Description                                                                                                                            |
| --------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `package` | `string`                           | Transformer package name                                                                                                               |
| `config`  | `object`                           | Transformer-specific configuration                                                                                                     |
| `code`    | `object`                           | Inline code (`push`, `init`) with `$code:`                                                                                             |
| `before`  | `string \| Route[] \| RouteConfig` | First transformer to run before this step's push (conditional via `one`)                                                               |
| `next`    | `string \| Route[] \| RouteConfig` | Next transformer in the chain (conditional via `one`)                                                                                  |
| `cache`   | `object`                           | Cache config (dedup, halt). With `cache.stop: true` in a source chain or `collector.next`, a hit halts the event for all destinations. |
| `mapping` | `Mapping.Config`                   | Event-to-event mapping (same shape as `Destination.mapping`, different position semantic)                                              |

`Route` shape: see [Destination Properties](#destination-properties) above.

A transformer entry with no `code` and no `package` is a **pass-through step**
(short: **pass**): a single step within a path that the runtime synthesizes from
its operative fields. Three variants ship:

- **Chain-only:** only `before` / `next` set. A named hop that shares a chain
  across multiple call sites.
- **Cache-only:** only `cache` set. Dedup or pipeline halt.
- **Mapping-only:** only `mapping` set. Declarative event-to-event mutation.

`mapping` here uses the same `Mapping.Config` shape as on a destination, but the
position semantic differs: on a destination it produces a vendor payload; on a
transformer step it mutates the event itself. Only event-mutating fields apply
(`policy`, and per rule `condition`, `policy`, `name`, `ignore`); `consent`,
`include`, `data` and per rule `remove`, `batch`, `settings`, `extend`, `silent`
do nothing there: validate and the bundle reject them (`MAPPING_NO_OP`), and the
collector logs one ERROR line when it registers the step. A `config.mapping`
wins over the step-level `mapping`; next to `code` or `package`, a mapping never
runs (also `MAPPING_NO_OP`). See
[walkeros-understanding-mapping](../walkeros-understanding-mapping/SKILL.md) for
full mapping syntax.

Transformer step entries follow a **closed schema**: unknown top-level keys are
validation errors, and a step must declare at least one of `code`, `package`,
`before`, `next`, `cache`, or `mapping`.

### Transformer Chaining

Use `next` to chain transformers:

```
fingerprint → bot → [destinations]
```

---

## Collector Configuration

```json
{
  "collector": {
    "consent": { "functional": true },
    "globals": { "version": "1.0" },
    "next": ["bot", "validate"]
  }
}
```

`bot` and `validate` name transformers declared under `transformers`; a name
that is not declared fails validate (`UNKNOWN_ROUTE_TARGET`). `collector.next`
is the collector chain: a `Route` that runs once per event, after the collector
completed it and before the destination fan-out. Every destination receives its
output, and a `stop` there reaches no destination. Keep per-destination
filtering on `destination.before`.

---

## Inline Code ($code: Prefix)

Embed JavaScript in JSON for mappings:

```json
{
  "mapping": {
    "product": {
      "view": {
        "name": "view_item",
        "data": {
          "map": {
            "value": { "fn": "$code:(event) => event.data.price * 100" },
            "currency": { "value": "USD" }
          }
        }
      }
    }
  }
}
```

### Supported Contexts

| Property    | Signature                     |
| ----------- | ----------------------------- |
| `fn`        | `(value, context) => result`  |
| `condition` | `(value, context) => boolean` |
| `validate`  | `(value, context) => boolean` |

`context` is a `Mapping.Context` object with `event`, `mapping`, `collector`,
`logger`, and optional `consent`. One-arg signatures still work. A `$code:`
string goes under one of these keys. Written directly as a mapping value
(`"value": "$code:..."`), it passes validate, and at runtime the value is
dropped without an error.

---

## Multi-Flow Configs

```json
{
  "version": 4,
  "flows": {
    "analytics": {
      "config": {
        "platform": "web",
        "bundle": {
          "packages": {
            "@walkeros/web-destination-gtag": { "version": "^4" }
          }
        }
      },
      "destinations": {
        /* ... */
      }
    },
    "marketing": {
      "config": {
        "platform": "web",
        "bundle": {
          "packages": {
            "@walkeros/web-destination-meta": { "version": "^4" }
          }
        }
      },
      "destinations": {
        /* ... */
      }
    },
    "server": {
      "config": {
        "platform": "server",
        "bundle": {
          "packages": {
            "@walkeros/server-destination-api": { "version": "^4" }
          }
        }
      },
      "destinations": {
        /* ... */
      }
    }
  }
}
```

### Building Multi-Flow

```bash
# Build specific flow
walkeros bundle config.json --flow analytics

# Build all flows (--all needs an output directory)
walkeros bundle config.json --all -o dist/all
```

---

## Complete Example

```json
{
  "version": 4,
  "flows": {
    "ecommerce": {
      "config": {
        "platform": "web",
        "bundle": {
          "packages": {
            "@walkeros/web-source-browser": { "version": "^4" },
            "@walkeros/web-destination-gtag": { "version": "^4" }
          }
        }
      },
      "sources": {
        "browser": {
          "package": "@walkeros/web-source-browser",
          "config": { "settings": { "pageview": true } }
        }
      },
      "destinations": {
        "ga4": {
          "package": "@walkeros/web-destination-gtag",
          "config": {
            "loadScript": true,
            "settings": {
              "ga4": { "measurementId": "G-XXXXXX", "pageview": false }
            },
            "mapping": {
              "product": {
                "view": {
                  "name": "view_item",
                  "data": {
                    "map": {
                      "currency": { "value": "USD" },
                      "value": "data.price",
                      "items": {
                        "loop": [
                          "this",
                          {
                            "map": {
                              "item_id": "data.id",
                              "item_name": "data.name"
                            }
                          }
                        ]
                      }
                    }
                  }
                }
              },
              "order": {
                "complete": {
                  "name": "purchase",
                  "data": {
                    "map": {
                      "transaction_id": "data.orderId",
                      "value": "data.value"
                    }
                  }
                }
              }
            }
          }
        }
      },
      "collector": {
        "consent": { "functional": true }
      }
    }
  }
}
```

`"pageview": false` keeps the browser source's `page view` as the only page
view: gtag.js also sends one of its own when its `config` runs, and GA4 would
count the page twice.

---

## The tested example: flow-complete

[flow-complete.json](../../packages/cli/examples/flow-complete.json) holds three
flows (`web`, `server`, `warehouse`) and is taught in 15 chapters by its guide
[flow-complete.md](../../packages/cli/examples/flow-complete.md). The manifest
(`flowCompleteCli` from `@walkeros/cli/examples`) lists every command line the
guide runs against it, from the walkerOS repo root. The main ones, by chapter:

```bash
# tour: validate, then simulate one event
walkeros validate packages/cli/examples/flow-complete.json --strict
walkeros push packages/cli/examples/flow-complete.json -f web -e '{"name":"page view"}' --simulate source.browser

# contract: validate the contract section of the flow file
walkeros validate packages/cli/examples/flow-complete.json -t contract

# chains-routing: follow an impression through the server flow
walkeros push packages/cli/examples/flow-complete.json -f server -e '{"name":"product visible","trigger":"impression","data":{"id":"SKU-1"}}' --simulate collector.default

# state-stores: build walker.js into the folder the server flow serves
walkeros bundle packages/cli/examples/flow-complete.json -f web -o packages/cli/examples/shared/walker.js

# build-run: build every flow, build the server artifact, run it
walkeros bundle packages/cli/examples/flow-complete.json --all -o dist/all
walkeros bundle packages/cli/examples/flow-complete.json -f server -o dist/server.mjs --release 2026-09-26
runneros start dist/server.mjs -p 8080 --env-file .env
```

Chapters for this file's topics: `tour` and `step-envelope` (structure),
`references` (`$var`, `$env`, `$flow`, `$secret`, `$code`, `$contract`,
`$store`), `chains-routing` (`before`, `next`, routes), `state-stores` (stores,
`include`), `build-run` (bundle and run).

---

## Reference

- [packages/cli/examples/](../../packages/cli/examples/) - Example configs
- [website/docs/apps/cli.mdx](../../website/docs/apps/cli.mdx) - Full CLI docs
- [flow-complete.json](../../packages/cli/examples/flow-complete.json) - Tested
  example with three flows
- [flow-complete.md](../../packages/cli/examples/flow-complete.md) - Its guide,
  15 chapters
