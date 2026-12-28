# CLI Commands Reference

Detailed reference for the walkerOS CLI commands. `setup`, `diagnostics` and
`telemetry` are covered in [SKILL.md](SKILL.md).

---

## bundle

Generate optimized JavaScript bundles from Flow.Json configurations.

### Usage

```bash
walkeros bundle <config> [options]
```

### Options

| Option                | Description                                                              |
| --------------------- | ------------------------------------------------------------------------ |
| `-o, --output <path>` | Write the bundle to a file or directory                                  |
| `-f, --flow <name>`   | Bundle one flow of a multi-flow config                                   |
| `--all`               | Bundle all flows in config (needs `-o`)                                  |
| `--stats`             | Show bundle size statistics                                              |
| `--json`              | Statistics as JSON (implies `--stats`); with `-o` it replaces the bundle |
| `--no-cache`          | Disable the package and build caches                                     |
| `--release <id>`      | Stamp a config release id on `event.source.release`                      |
| `--manifest [source]` | Build from a manifest (see SKILL.md, "Manifest builds")                  |
| `-v, --verbose`       | Verbose logging                                                          |
| `-s, --silent`        | Silent mode (errors only)                                                |

### Output

Without `-o` the bundle goes to stdout; for a server flow that is `flow.mjs`
alone, without the `node_modules/` it imports. Use `-o`:

- **Web flows**: `-o ./dist/walker.js` (single self-contained IIFE)
- **Server flows**: `-o ./dist/` (a directory: `flow.mjs`, `package.json`,
  `node_modules/` -- nft-traced)

### Examples

```bash
# Bundle a web flow to stdout
walkeros bundle flow.json

# Bundle a server flow into dist/
walkeros bundle flow.json -o dist/

# Bundle specific flow
walkeros bundle flow.json --flow analytics

# Bundle all flows with stats (writes dist/<flowName>/...)
walkeros bundle flow.json --all --stats -o dist/
```

---

## push

Execute flow with real API calls, or simulate specific steps with `--simulate`.

### Usage

```bash
walkeros push <config> [options]
```

Push takes a flow config and bundles it first; a file `walkeros bundle` wrote
fails as push input.

### Options

| Option                  | Description                                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-e, --event <source>`  | Event (required) - JSON string, file, or URL. A value that is none of them, such as a mistyped path, is read as the event name                             |
| `-f, --flow <name>`     | Flow to use                                                                                                                                                |
| `-p, --platform <type>` | Platform override                                                                                                                                          |
| `--simulate <step>`     | Simulate a step (repeatable for `destination.*`). Format: `source.NAME` \| `destination.NAME` \| `transformer.NAME` \| `collector.NAME`. Bare names error. |
| `--mock <step=value>`   | Mock a step with a specific return value (repeatable). Also `destination.NAME.before.ID=VALUE` and `collector.next.ID=VALUE` for chain members             |
| `--ingest <source>`     | Request context for a simulated transformer, collector or destination (JSON object, file, or URL)                                                          |
| `--consent <source>`    | Starting collector consent for a simulation, any step (JSON object of booleans, file, or URL)                                                              |
| `--command <name>`      | A simulated destination runs this collector command (`config`, `consent`, `user`, `run`) with the event as its data                                        |
| `--page-url <url>`      | Page URL of a simulated web source (absolute `http`/`https`)                                                                                               |
| `--snapshot <source>`   | JS file to eval before execution (sets global state)                                                                                                       |
| `-o, --output <path>`   | Write the result to a file                                                                                                                                 |
| `--json`                | JSON output                                                                                                                                                |
| `-v, --verbose`         | Verbose logging                                                                                                                                            |
| `-s, --silent`          | Silent mode                                                                                                                                                |

**Without `--simulate`:** A server flow makes real API calls. A web flow runs in
a simulated page that records its fetch, beacon and XHR requests instead of
sending them. Test with `--simulate` first.

### Examples

```bash
# Push event to production destinations
walkeros push flow.json -e '{"name":"order complete","data":{"id":"ORD-1"}}'

# Push from file
walkeros push flow.json -e ./events/purchase.json

# Simulate a destination (mock its push, capture API calls)
walkeros push flow.json -e event.json --simulate destination.ga4

# Simulate a source (capture events, disable all destinations); -e is the
# source input: content plus an optional trigger
walkeros push flow.json --simulate source.browser -e '{"content":"<button data-elb=\"cta\" data-elbaction=\"click\">Sign up</button>","trigger":{"type":"click","options":"button"}}'

# Mock a destination with a specific return value
walkeros push flow.json -e event.json --mock destination.ga4='{"status":"ok"}'

# Combine simulation flags
walkeros push flow.json -e event.json --simulate destination.ga4 --mock destination.piwik='null'

# Multi-target destination simulate (one flag per destination)
walkeros push flow.json -e event.json --simulate destination.ga4 --simulate destination.meta

# Simulate the collector step: enrichment, then collector.next
walkeros push flow.json -e event.json --simulate collector.default

# Mock one member of the collector chain
walkeros push flow.json -e event.json --simulate collector.default --mock collector.next.bot='{"name":"page view"}'
```

### `--simulate` rules

- Format is `<type>.<name>`. Bare names (`--simulate ga4`) error with
  `Invalid step format` and never bundle.
- `--simulate destination.*` is repeatable; every named destination is mocked,
  all others disabled.
- `--simulate source.*` and `--simulate transformer.*` are single-target.
  Multiple flags of those types error.
- All flags in one invocation must target the same type (no mixing
  destination/source/transformer/collector).
- `--simulate transformer.NAME` runs the transformer through its own `before`,
  its push, and its `next` route (and what follows), exactly as at runtime; the
  output is every finished copy.
- `--simulate collector.NAME` (any name, e.g. `collector.default`) runs the
  collector's enrichment, then `collector.next`. The output is every copy the
  destinations would receive: none when a `stop` drops the event, several when a
  `many` forks it.

---

## Running a built flow (not a CLI command)

The CLI has no `run` command. A built server flow runs with `runneros` from the
separate `@walkeros/runner` package (also the `walkeros/flow` image). It cannot
bundle: a local flow config is refused, one fed by URL or stdin fails at import.

### Usage

```bash
runneros start [artifact] [options]

Options:
  -p, --port <number>   Port (default: 8080)
  --env-file <path>     Load a dotenv file first (existing env wins; a group- or other-readable file is refused)
  --json                JSON output
  -v, --verbose         Verbose output
  -s, --silent          Silent mode
```

### Examples

```bash
# Build, then start the entry inside dist/
walkeros bundle flow.json -o dist/
runneros start dist/flow.mjs --port 3000

# Start a packed archive
walkeros bundle flow.json -o flow.tar.gz
runneros start flow.tar.gz
```

### Remote mode

```bash
runneros remote --cache <dir> [options]

Options:
  --cache <dir>         Release cache folder (required)
  --no-heartbeat        Send no counters, errors or lines in the check-in
  --heap <MB>           Heap of the flow in MB (default: from the memory granted)
  -p, --port <number>   Port (default: 8080)
  --json                JSON output
  -v, --verbose         Verbose output
  -s, --silent          Silent mode
```

Takes releases from the walkerOS app with `WALKEROS_CREDENTIAL` (a paired
deployment's credential), no `--env-file`. See
https://www.walkeros.io/docs/apps/remote.

---

## api

Send one authenticated request to the walkerOS app API and print the answer. The
CLI knows no app operation of its own: name the method and the path, and the app
validates the request. Projects, flows, deployments, previews, secrets and
Observe are all reached this way.

### Usage

```bash
walkeros api <METHOD> <path> [options]
walkeros api ls [filter] [--json]
```

The method is `GET`, `POST`, `PUT`, `PATCH` or `DELETE`. Query parameters ride
in the path. The answer body is printed on stdout unchanged as it arrives,
streamed answers included.

A `202` answer waits for a person's confirmation in walkerOS (deleting a project
or removing a deployment): nothing has changed yet. After the body, one stderr
line says `walkeros api: waiting for confirmation: <url>` with the body's
`pending.url`, or `walkeros api: waiting for confirmation` without one. The exit
code is 0.

### Options

| Option                  | Description                                                                |
| ----------------------- | -------------------------------------------------------------------------- |
| `-d, --data <body>`     | Request body: inline JSON, `@file.json`, or `-` for stdin (not on `GET`)   |
| `-H, --header <header>` | Extra header `'Name: value'`, repeatable (e.g. `Idempotency-Key`)          |
| `-p, --project <id>`    | Fills `{projectId}` in the path (default: `WALKEROS_PROJECT_ID`)           |
| `-y, --yes`             | Confirm a `DELETE`; without it a `DELETE` is a usage error and is not sent |

### Exit codes

| Code | Meaning                                                                        |
| ---- | ------------------------------------------------------------------------------ |
| 0    | Any 2xx answer                                                                 |
| 1    | Any other HTTP status: the error body on stdout, one line on stderr            |
| 2    | Usage error, nothing is sent                                                   |
| 3    | No credential, or the app answered 401                                         |
| 4    | The app could not be reached, or the connection broke while the answer arrived |

### api ls

`walkeros api ls [filter]` lists the public operations from the app's live
`/api/openapi.json`; the filter matches method, path and summary. `--json`
prints each operation with its parameters and the schemas it references. It
needs no sign-in.

### Examples

```bash
# Find the deployment operations
walkeros api ls deploy

# List the flows of a project
walkeros api GET /api/projects/{projectId}/flows --project proj_x7y8z9

# Save a flow's config to a file (WALKEROS_PROJECT_ID set)
walkeros api GET /api/projects/{projectId}/flows/flow_a1b2c3d4 | jq .config > flow.json
```

To deploy a saved flow from CI, see "Deploy from CI" in the
[CLI docs](https://www.walkeros.io/docs/apps/cli#deploy-from-ci).

---

## login and logout

`walkeros login` signs a person in with the walkerOS app (code plus PKCE). In a
browser on this machine it returns to a loopback listener on `127.0.0.1` and
finishes by itself. With `--no-browser` it prints an address to open on any
device, and the page after Allow shows a one-time code (it works once, within 5
minutes of Allow): pasted at the prompt, or, with no terminal to prompt in
(Remote Control, an agent), passed as `walkeros login --code <code>` within 15
minutes. `--port <n>` (or `WALKEROS_LOGIN_PORT`) fixes the loopback port, for a
container that forwards it. If the browser shows a connection error after Allow,
run `walkeros login --no-browser`.

The sign-in lives in `~/.config/walkeros/credentials.json` (0600), one per app
URL, used only for its own app URL and renewed by itself. walkerOS CLI shows up
once under Account, Connected apps. `walkeros logout` revokes this computer's
sign-in and removes it, and leaves the CLI listed there; Disconnect there signs
the CLI out on every computer. Offline, logout removes the sign-in anyway and
says it still works until the CLI is disconnected there.

## auth

The CLI sends `WALKEROS_CREDENTIAL` when it is set (an automation made under
Account in the app, `wos_cred_...`, shown once on the auth host), else the
`walkeros login` for the app URL. The credential names its own app and is sent
only there; an app URL set to another app stops the command with both named. It
buys a short-lived token for each run and is itself never sent. In CI, set
`WALKEROS_CREDENTIAL` from the secret store; in a shell, read it without echoing
it (`read -rs WALKEROS_CREDENTIAL; export WALKEROS_CREDENTIAL`), never inline;
set it only for the commands that call the app. Without either, `walkeros api`
exits 3 with
`not signed in: run walkeros login, or set WALKEROS_CREDENTIAL to an automation from Account in the walkerOS app`.
The CLI reads no credential from its config file,
`~/.config/walkeros/config.json`. If that file holds `token`, `accessToken`,
`accessTokenExpiresAt`, `refreshToken` or `email` fields, delete them.

| Subcommand | Purpose                                                                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `whoami`   | Show who the credential belongs to, and its source (`WALKEROS_CREDENTIAL` or `signed in to <app>`)                                                                                                   |
| `token`    | Print one bearer token of the automation in `WALKEROS_CREDENTIAL`, valid 1 hour, for `curl`; exits 1 with the fact without a credential, and with the auth server's answer for a runner's credential |

---

## validate

Validate flow configurations, events, mappings, or contracts.

### Usage

```bash
walkeros validate <input> [options]
```

Default: validates input as Flow.Json, every check on every flow and step
(schema, references, routes, root `contract`, bundle preflight, examples,
package settings). The text output starts with a `Scope:` line; skipped checks
are always listed.

### Options

| Option                | Description                                                          |
| --------------------- | -------------------------------------------------------------------- |
| `-t, --type <type>`   | Validation type (default: `flow`). See types below.                  |
| `--path <path>`       | Check one entry in every flow that has it (e.g. `stores.cache`)      |
| `-f, --flow <name>`   | Narrow per-flow checks to one flow; file-level checks still run      |
| `--strict`            | Contract violations exit 1; other warnings and skipped checks exit 2 |
| `--offline`           | Do not fetch package schemas; settings are not checked               |
| `--json`              | JSON output                                                          |
| `-o, --output <path>` | Write the result to a file                                           |
| `-v, --verbose`       | Verbose output                                                       |
| `-s, --silent`        | Suppress output                                                      |

### Validation types

| Type             | Input        | What it checks                                                         |
| ---------------- | ------------ | ---------------------------------------------------------------------- |
| `flow` (default) | Flow.Json    | Everything, see above                                                  |
| `event`          | Event object | Name format, schema, consent                                           |
| `mapping`        | Mapping      | Pattern format, rule structure                                         |
| `contract`       | Contract     | Named entries, extend, sections; on a flow file its `contract` section |

Flow validation checks each step's resolved `config.settings` against its
package schema at the pinned version (from the CDN, or from disk for a local
`path`). An unknown key is an error where the package closes its schema; other
findings are warnings. A step that imports a named export is checked against
that export's schema (`exportSchemas`); a package version without one is a skip
(`NO_SETTINGS_SCHEMA`). `$env.NAME:default` is checked as its default;
runtime-only values go to `details.deferred`. A mapping rule's `settings` are
not checked. Use `--path` for one entry (findings are errors there); it checks
every flow that has the entry:

```bash
walkeros validate flow.json --path destinations.snowplow
walkeros validate flow.json --path sources.browser
```

### Route checks

Every chain field (`source.before`, `source.next`, `transformer.before`,
`transformer.next`, `collector.next`, `destination.before`, `destination.next`)
is read with the runtime's route grammar:

| Check                                                     | Level                                            |
| --------------------------------------------------------- | ------------------------------------------------ |
| Route names a transformer that does not exist             | Error `UNKNOWN_ROUTE_TARGET`                     |
| Entries after an unconditional `stop` (sequence or `one`) | Warning `ROUTE_DEAD_CODE`                        |
| Array made only of route configs (implicit `one`)         | Warning `ROUTE_FIRST_MATCH`                      |
| `many` with no entry or a single entry                    | Warning `ROUTE_EMPTY_MANY` / `ROUTE_SINGLE_MANY` |

A `stop` inside `many` ends only its own copy, so its siblings are not dead
code. Repeated steps and member `next`s inside arrays are valid and not
reported.

### Exit codes

| Code | Meaning                                                                |
| ---- | ---------------------------------------------------------------------- |
| 0    | Valid (skips alone do not change it)                                   |
| 1    | Errors found, including contract violations under `--strict`           |
| 2    | No errors, but warnings or skips found (with `--strict` only)          |
| 3    | Could not run (missing file, invalid JSON, option that does not apply) |

### Examples

```bash
# Validate flow config (full check)
walkeros validate flow.json

# Narrow per-flow checks to one flow
walkeros validate flow.json --flow analytics

# Validate a single event
walkeros validate event.json --type event

# Validate mapping
walkeros validate mapping.json --type mapping

# Validate entry against package schema
walkeros validate flow.json --path destinations.snowplow

# CI/CD
walkeros validate flow.json --json --strict || exit 1
```

---

## inventory

Compare the names, keys and value types of captured events with the contract of
a flow file. Runs locally and prints no values.

```bash
walkeros inventory [file] --events <path> [options]
```

`[file]` defaults to `./flow.json`.

| Option              | Description                                                            |
| ------------------- | ---------------------------------------------------------------------- |
| `--events <path>`   | Required. A JSON array of events, or one event per line                |
| `-f, --flow <name>` | Flow of a multi-flow config                                            |
| `--rule <name>`     | Contract rule (default: the one a validate step links, else `default`) |
| `--fail-on <names>` | Exit 1 when one is present, comma-separated                            |
| `--json`            | `{ rule, overflow, events }`                                           |

`--fail-on` names: `planned-seen`, `planned-unseen`, `seen-unplanned`,
`types-differ`, `required-absent`, `undeclared`, `untyped`, `integer`,
`overflow`, `unjudged`. In CI use `--fail-on types-differ,overflow`: what goes
past the bounds is not compared.

Exit codes: 0 ran, 1 a `--fail-on` finding, 2 could not run.

---

## cache

Manage CLI caching for packages and builds.

### Subcommands

#### cache clear

Clear all cached packages and builds. `--packages` clears only the package
cache, `--builds` only the build caches; `--tmp-dir <dir>` points at a custom
temp directory, `--silent` suppresses output.

```bash
walkeros cache clear
```

#### cache info

Show cache statistics (`--tmp-dir <dir>` and `--silent` as above).

```bash
walkeros cache info
```

### Caching Behavior

- **Packages**: Daily cache for mutable versions, indefinite for exact versions
- **Builds**: Keyed by content hash + date; a local `path` package's built
  contents are part of the key, so rebuilding it needs no clear

### When to Clear Cache

- When experiencing stale bundle issues
- After npm package updates
