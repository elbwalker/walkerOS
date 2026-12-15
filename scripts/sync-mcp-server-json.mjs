#!/usr/bin/env node
/**
 * Sets every MCP server's server.json (packages/mcps/*) to its package's
 * version: the top-level version and the entry of its own npm package, so the
 * MCP Registry entry names the release that ships it.
 *
 * Run by release.yml right after `changeset version`; --check exits 1 when a
 * server.json differs from its package, before the registry publish.
 *
 * Usage: node scripts/sync-mcp-server-json.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mcpsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'packages',
  'mcps',
);
const check = process.argv.includes('--check');
let stale = 0;

for (const dir of fs.readdirSync(mcpsDir)) {
  const serverPath = path.join(mcpsDir, dir, 'server.json');
  if (!fs.existsSync(serverPath)) continue;
  const { name, version } = JSON.parse(
    fs.readFileSync(path.join(mcpsDir, dir, 'package.json'), 'utf8'),
  );
  const server = JSON.parse(fs.readFileSync(serverPath, 'utf8'));
  const own = (server.packages ?? []).filter((p) => p.identifier === name);
  if (own.length === 0) {
    console.error(`${serverPath} lists no npm package ${name}`);
    process.exit(1);
  }
  if (server.version === version && own.every((p) => p.version === version))
    continue;
  stale++;
  if (check) {
    console.error(`${serverPath} is ${server.version}, ${name} is ${version}`);
    continue;
  }
  server.version = version;
  for (const p of own) p.version = version;
  fs.writeFileSync(serverPath, `${JSON.stringify(server, null, 2)}\n`);
  console.log(`${serverPath} -> ${version}`);
}

if (check && stale > 0) process.exit(1);
