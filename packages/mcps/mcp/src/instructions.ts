export const SERVER_INSTRUCTIONS = `walkerOS is an open-source, privacy-first event data collection platform. Define event pipelines as code using JSON flow configurations.

## Rules

- **Never guess package names.** Always use \`package_search\` first to find exact names, then \`package_get\` for details.
- **Never construct flow configs from memory.** Read \`walkeros://reference/flow-schema\` and use \`package_get\` for package-specific schemas.
- **For a common task, start from a recipe.** Read the recipes index (\`https://www.walkeros.io/docs/recipes/\`) and the recipe's Markdown twin (\`https://www.walkeros.io/docs/recipes/<id>.md\`). Each need is a role: find the step in your flow that plays it by kind and meaning, since names differ. Merge each part where its chain placement says, then validate with \`strict: true\`.
- **Always validate.** Run \`flow_validate\` after every config change. If validation fails, fix and re-validate. By default it checks every flow and step, package settings included; a valid result can still list \`details.skipped\` checks, so read them before trusting it (\`strict: true\` turns warnings and skips into failures: \`valid\` is false).
- **Simulate before you build.** Use \`flow_simulate\` to test with mocked API calls before \`flow_bundle\` or \`flow_push\`.

## Two walkerOS MCP servers

This server runs on your machine and works on flow files. Its tools read a file path, an http(s) URL or inline JSON, and validate, simulate, bundle and push flows here. It needs no account and no token.

What the walkerOS app stores (projects, saved flows, deployments, previews, Observe, frames, release history, secrets, feedback) is served by the hosted walkerOS MCP server at \`https://app.walkeros.io/api/mcp\`. Add it to your MCP client as a remote server; it signs you in with OAuth. Both servers offer \`flow_validate\`, \`flow_examples\`, \`flow_load\`, \`package_search\` and \`package_get\`: use the hosted one for a saved flow and this one for a file.

To simulate, bundle or push a saved flow here, save its config to a file with the walkerOS CLI, \`walkeros api GET /api/projects/{projectId}/flows/{flowId} | jq .config > flow.json\` (\`--project <id>\` fills \`{projectId}\`; put the flow's id in place of \`{flowId}\`), and pass that file as the input of \`flow_load\`, \`flow_simulate\`, \`flow_bundle\` or \`flow_push\`.

## Workflow

1. \`flow_load({ platform: "web" })\` or \`flow_load({ source: "./flow.json" })\`: create or load
2. \`package_search({ type: "destination", platform: "web" })\`: discover packages
3. \`package_get({ package: "..." })\`: read schemas, hints, examples
4. Use the \`add-step\` prompt: guided step addition
5. Use the \`setup-mapping\` prompt: event transformation config
6. \`flow_validate({ type: "flow", input: "flow.json" })\`: verify
7. \`flow_simulate({ configPath: "flow.json", step: "destination.<name>", event: { ... } })\`: test
8. \`flow_bundle({ configPath: "flow.json" })\`: build

## Architecture: Source → Collector → Destination(s)

Every component in a flow is a **step**: sources capture events, transformers process them, destinations deliver them, stores provide shared state. Steps connect via chains: \`source.next\` runs before the collector, \`collector.next\` runs once per event before the destination fan-out (all destinations), and \`destination.before\` runs for one destination.

## Flow Config Structure

\`\`\`json
{
  "version": 4,
  "flows": {
    "default": {
      "config": { "platform": "web" },
      "sources": { "<name>": { "package": "<npm-package>", "config": {} } },
      "destinations": { "<name>": { "package": "<npm-package>", "config": { "settings": {} } } }
    }
  }
}
\`\`\`

- \`version: 4\` is required
- Each flow declares its target via \`config.platform\` (\`"web"\` or \`"server"\`)
- Destination settings go inside \`config.settings\`, not directly on the destination
- Event format: \`{ name: "entity action", data: {...}, entity: "...", action: "..." }\`

## Key Concepts

- **Mapping** transforms events using data/map/loop/set/condition rules. Same syntax on sources and destinations. Mapping rules use NESTED entity → action keying: event name "product add" maps to \`{ "product": { "add": Rule } }\`. Wildcards: \`{ "*": { "view": Rule } }\`.
- **Contracts** define event schemas using entity-action keying. Can generate FROM mappings or scaffold mappings FROM contracts.
- **Variables** (\$var, \$env, \$secret, \$code, \$store) enable DRY, environment-aware config. \`$var.name\` is a reusable flow variable from the top-level \`variables\` block; whole-string refs preserve native type (object/array/scalar), inline interpolation requires a scalar, deep paths via \`$var.name.deep.path\`. \`$env.NAME[:default]\` is an environment variable resolved at bundle/deploy time (non-secret config only). \`$secret.NAME\` is a managed secret the deploy pipeline injects into the server runner at runtime; credentials, tokens, and private keys must use \`$secret\`, not \`$env\`.
- **Consent** gates destinations (\`config.consent\`), the events a mapping rule matches (the rule's \`consent\`, on top of the destination's) and individual fields (a value's \`consent\`). Privacy-first by design.
- **Routing** uses one grammar in every chain field (\`source.before\`, \`source.next\`, \`transformer.before\`, \`transformer.next\`, \`collector.next\`, \`destination.before\`, \`destination.next\`). A route is a string ID, a sequence (\`["a", "b"]\`), or a RouteConfig: \`{ match?, next }\`, \`{ match?, one: [...] }\` (first match wins), \`{ match?, many: [...] }\` (every match becomes its own copy of the event with its own id and finishes the rest of the path on its own, never merged), or \`{ match?, stop: true }\` (ends that copy). In a sequence, a member's own \`next\` runs right after it, then the sequence continues. \`match\` reads \`{ ingest, event }\` and each route is evaluated when the event reaches it. A \`stop\` in \`collector.next\` drops the event for every destination; per-destination filtering belongs in \`destination.before\`. An array of only route configs is an implicit \`one\`. The optional \`match\` field is omitted to mean always-match (no wildcard literal).
- **Pass-through steps** are transformer entries with no \`code\` and no \`package\`. The runtime synthesizes the push for them automatically. Three flavors share this shape: a \`before\` / \`next\`-only step (named hop reusable across destinations), a \`cache\`-only step (dedup, rate-limit), and a \`mapping\`-only step (declarative event-to-event transform). A pass-through must declare at least one of \`before\`, \`next\`, \`cache\`, or \`mapping\`.
- **Mapping at the transformer position** uses the same \`Mapping.Config\` shape as destinations, but the semantic is event-to-event: only config-level \`policy\` and a rule's \`condition\`, \`policy\`, \`name\` (rename) and \`ignore\` (drop from chain) apply. Everything that shapes a vendor payload or gates a destination is a no-op there: config-level \`consent\`, \`include\`, \`data\`, and a rule's \`consent\`, \`include\`, \`remove\`, \`batch\`, \`settings\`, \`extend\`, \`data\`, \`silent\`. At a source only config-level \`consent\` and \`policy\` and a rule's \`condition\`, \`consent\`, \`policy\`, \`name\` and \`ignore\` apply (edit the event there with \`policy\`); at a destination a rule's \`extend\` applies only inside a package's own \`settings.mapping\`. Validation and the bundle reject these keys (\`MAPPING_NO_OP\`). A \`config.mapping\` wins over a step-level \`mapping\`.
- **Closed-schema rule on transformer entries:** known keys only. Operative keys are \`code\`, \`package\`, \`before\`, \`next\`, \`cache\`, \`mapping\`. Combined with structural keys (\`config\`, \`env\`, \`validate\`, \`disabled\`, \`id\`, etc.). Unknown top-level keys on a transformer step are errors (catches typos like \`dedup: {}\` instead of nested under \`cache\`). \`code\` + \`package\` together is a conflict.
- **Cache** memoizes step output on a configured store. Set \`cache.stop: true\` to short-circuit the chain on HIT (sources default to stop-on-HIT); in a source chain or \`collector.next\` that halts the event for all destinations. Set \`cache.namespace\` to prefix keys; omit it to write keys directly. \`CacheRule.match\` is optional, omit for always-match.

## Simulation Tips

- Destinations with \`require: ["consent"]\` stay **pending** until a \`"walker consent"\` event fires. Simulation will error "not found" for pending destinations, remove \`require\` from config when testing with \`flow_simulate\`.
- Destinations with \`consent: { marketing: true }\` silently skip events that lack matching consent. Include \`consent\` in the event: \`{ name: "page view", data: {...}, consent: { marketing: true } }\`.
- **Mapping** transforms event names and data at the destination level. Events without a matching mapping rule pass through unmodified.
- **Policy** shapes the event before its data is mapped (inject computed fields, redact sensitive data). A destination selects its rule as the event enters it, before policy and its \`before\` chain.

## Reference Resources

Read these before constructing configs manually: \`walkeros://reference/flow-schema\`, \`walkeros://reference/mapping\`, \`walkeros://reference/event-model\`, \`walkeros://reference/consent\`, \`walkeros://reference/variables\`, \`walkeros://reference/contract\`, \`walkeros://reference/examples\`.`;
