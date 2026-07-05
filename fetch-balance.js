#!/usr/bin/env node

/**
 * DeepSeek Balance HUD Plugin
 * ============================
 *
 * Fetches your DeepSeek API account balance and writes it to a snapshot file
 * that Claude Code HUD can display in the status bar. Also works as a
 * standalone CLI tool.
 *
 * Usage:
 *   node fetch-balance.js              # Silent — write snapshot for HUD
 *   node fetch-balance.js --quiet      # Same as above
 *   node fetch-balance.js --verbose    # Print balance to stdout
 *   node fetch-balance.js --json       # Output full balance data as JSON
 *   node fetch-balance.js --help       # Show help
 *   node fetch-balance.js -o /path     # Write snapshot to custom path
 *
 * API Key Discovery (checked in order):
 *   1. DEEPSEEK_API_KEY env var
 *   2. ANTHROPIC_AUTH_TOKEN env var (common when using DeepSeek as Anthropic provider)
 *   3. ~/.claude/settings.json → env.ANTHROPIC_AUTH_TOKEN
 *   4. ~/.claude/settings.local.json → env.DEEPSEEK_API_KEY
 *
 * Integration:
 *   As a Claude Code SessionStart hook:
 *     "hooks": { "SessionStart": [{ "matcher": "*", "hooks": [{
 *       "type": "command",
 *       "command": "node ~/.claude/plugins/deepseek-balance-hud/fetch-balance.js"
 *     }]}]}
 *
 *   In Claude HUD config.json:
 *     "externalUsagePath": "~/.claude/plugins/deepseek-balance-hud/.snapshots/balance.json",
 *     "externalUsageFreshnessMs": 600000
 */

import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(`
  DeepSeek Balance HUD Plugin

  Usage:
    node fetch-balance.js [options]

  Options:
    --quiet         Silent mode — write snapshot and exit (default)
    --verbose, -v   Print balance to stdout
    --json, -j      Output full balance data as JSON to stdout
    --output, -o    Custom snapshot output path
    --help, -h      Show this help

  API Key (checked in order):
    1. DEEPSEEK_API_KEY env var
    2. ANTHROPIC_AUTH_TOKEN env var
    3. ~/.claude/settings.json
    4. ~/.claude/settings.local.json

  HUD Integration:
    Set Claude HUD's "externalUsagePath" to the snapshot file path.
    Default snapshot path: ~/.claude/plugins/deepseek-balance-hud/.snapshots/balance.json
`);
  process.exit(0);
}

const VERBOSE = args.includes('--verbose') || args.includes('-v');
const JSON_OUT = args.includes('--json') || args.includes('-j');

const outputIdx = Math.max(
  args.indexOf('--output'),
  args.indexOf('-o'),
);
const CUSTOM_OUTPUT = outputIdx >= 0 ? args[outputIdx + 1] : null;

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

const HOME = process.env.HOME || os.homedir();
const CONFIG_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(HOME, '.claude');
const DEFAULT_SNAPSHOT_DIR = path.join(CONFIG_DIR, 'plugins', 'deepseek-balance-hud', '.snapshots');
const DEFAULT_SNAPSHOT_PATH = path.join(DEFAULT_SNAPSHOT_DIR, 'balance.json');
const SNAPSHOT_PATH = CUSTOM_OUTPUT
  ? (path.isAbsolute(CUSTOM_OUTPUT) ? CUSTOM_OUTPUT : path.resolve(CUSTOM_OUTPUT))
  : DEFAULT_SNAPSHOT_PATH;

// ---------------------------------------------------------------------------
// API key discovery
// ---------------------------------------------------------------------------

function readSettingsJson(settingsPath) {
  try {
    const raw = fs.readFileSync(settingsPath, 'utf8');
    const config = JSON.parse(raw);
    return config.env || {};
  } catch (_) { return {}; }
}

function discoverApiKey() {
  // 1) DEEPSEEK_API_KEY env
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY;

  // 2) ANTHROPIC_AUTH_TOKEN env (common when using DeepSeek as Anthropic compat provider)
  if (process.env.ANTHROPIC_AUTH_TOKEN) return process.env.ANTHROPIC_AUTH_TOKEN;

  // 3) settings.json
  const env1 = readSettingsJson(path.join(CONFIG_DIR, 'settings.json'));
  if (env1.DEEPSEEK_API_KEY) return env1.DEEPSEEK_API_KEY;
  if (env1.ANTHROPIC_AUTH_TOKEN) return env1.ANTHROPIC_AUTH_TOKEN;

  // 4) settings.local.json
  const env2 = readSettingsJson(path.join(CONFIG_DIR, 'settings.local.json'));
  if (env2.DEEPSEEK_API_KEY) return env2.DEEPSEEK_API_KEY;
  if (env2.ANTHROPIC_AUTH_TOKEN) return env2.ANTHROPIC_AUTH_TOKEN;

  return null;
}

// ---------------------------------------------------------------------------
// Balance fetching
// ---------------------------------------------------------------------------

function fetchBalance(apiKey) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: 'api.deepseek.com',
      path: '/user/balance',
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'User-Agent': 'deepseek-balance-hud/1.0',
      },
      timeout: 15000,
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk.toString(); });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}: ${data}`));
          return;
        }
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error(`Parse error: ${e.message}`)); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.end();
  });
}

// ---------------------------------------------------------------------------
// Snapshot management
// ---------------------------------------------------------------------------

function writeSnapshot(balanceData) {
  const cny = balanceData.balance_infos?.find(b => b.currency === 'CNY');
  const total = cny ? parseFloat(cny.total_balance) : 0;

  const dir = path.dirname(SNAPSHOT_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const snapshot = {
    updated_at: new Date().toISOString(),
    balance_label: `¥${total.toFixed(2)}`,
    // five_hour and seven_day usage are reserved for future DeepSeek API support
    five_hour: { used_percentage: null, resets_at: null },
    seven_day: { used_percentage: null, resets_at: null },
  };

  const tmpPath = SNAPSHOT_PATH + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(snapshot) + '\n', { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, SNAPSHOT_PATH);
  return snapshot;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const apiKey = discoverApiKey();
  if (!apiKey) {
    console.error('[deepseek-balance] No API key found. Set DEEPSEEK_API_KEY or ANTHROPIC_AUTH_TOKEN.');
    process.exit(1);
  }

  try {
    const data = await fetchBalance(apiKey);
    const snapshot = writeSnapshot(data);

    if (JSON_OUT) {
      // Full JSON output — useful for scripting
      console.log(JSON.stringify({
        balance: snapshot.balance_label,
        updated_at: snapshot.updated_at,
        raw: data,
      }, null, 2));
    } else if (VERBOSE) {
      console.log(`[deepseek-balance] ${snapshot.balance_label}  (${snapshot.updated_at})`);
    }
    // Default: silent — snapshot file is all that matters
  } catch (err) {
    console.error(`[deepseek-balance] Error: ${err.message}`);
    process.exit(1);
  }
}

main();
