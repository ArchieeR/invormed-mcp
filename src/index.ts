#!/usr/bin/env node

// =============================================================================
// invormed-mcp CLI — Auto-configure MCP connection to Invormed
// =============================================================================
//
// Usage:
//   npx invormed-mcp            → adds config to .mcp.json in current directory
//   npx invormed-mcp --global   → adds config to ~/.claude.json
//   npx invormed-mcp --remove   → removes the config entry
// =============================================================================

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const MCP_BASE_URL = 'https://invormed.com/api/mcp';
const SERVER_KEY = 'invormed';

interface McpConfig {
  mcpServers?: Record<string, { type: string; url: string }>;
}

function parseArgs(argv: string[]): { global: boolean; remove: boolean; key: string | null } {
  const args = argv.slice(2);
  let key: string | null = null;
  for (const arg of args) {
    if (arg.startsWith('--key=')) {
      key = arg.slice(6);
    }
  }
  // Also check positional: npx invormed-mcp inv_abc123
  const positional = args.find(a => a.startsWith('inv_') && !a.startsWith('--'));
  if (!key && positional) key = positional;

  return {
    global: args.includes('--global') || args.includes('-g'),
    remove: args.includes('--remove') || args.includes('--uninstall'),
    key,
  };
}

function getConfigPath(global: boolean): string {
  if (global) {
    return join(homedir(), '.claude.json');
  }
  return join(process.cwd(), '.mcp.json');
}

function readConfig(path: string): McpConfig {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf-8'));
  } catch {
    return {};
  }
}

function writeConfig(path: string, config: McpConfig): void {
  writeFileSync(path, JSON.stringify(config, null, 2) + '\n', 'utf-8');
}

function main(): void {
  const { global, remove, key } = parseArgs(process.argv);
  const configPath = getConfigPath(global);
  const config = readConfig(configPath);

  if (remove) {
    if (config.mcpServers?.[SERVER_KEY]) {
      delete config.mcpServers[SERVER_KEY];
      if (Object.keys(config.mcpServers).length === 0) {
        delete config.mcpServers;
      }
      writeConfig(configPath, config);
      console.log(`\u2705 Removed Invormed MCP server from ${configPath}`);
    } else {
      console.log(`Nothing to remove — Invormed MCP not found in ${configPath}`);
    }
    return;
  }

  if (!key) {
    console.log(`
Usage: npx invormed-mcp <API_KEY> [options]

  Get your API key from: https://invormed.com/settings → MCP Access

Examples:
  npx invormed-mcp inv_abc123           → configure in current project
  npx invormed-mcp inv_abc123 --global  → configure globally for Claude Code
  npx invormed-mcp --remove             → remove configuration

Options:
  --global, -g    Write to ~/.claude.json instead of .mcp.json
  --remove        Remove Invormed MCP configuration
  --key=<key>     API key (alternative to positional argument)
`);
    process.exit(1);
  }

  const mcpUrl = `${MCP_BASE_URL}?key=${key}`;

  // Add or update
  if (!config.mcpServers) {
    config.mcpServers = {};
  }

  config.mcpServers[SERVER_KEY] = {
    type: 'http',
    url: mcpUrl,
  };

  writeConfig(configPath, config);

  console.log(`
\u2705 Invormed MCP server configured!

  Config: ${configPath}
  URL:    ${MCP_BASE_URL}?key=***${key.slice(-6)}

Available tools (7):
  \u2022 list_portfolios        — List all portfolios with basic stats
  \u2022 get_portfolio_summary  — Detailed portfolio summary with top holdings
  \u2022 get_holdings_breakdown — Breakdown by section, account, or theme
  \u2022 get_budget_remaining   — Budget utilisation and remaining limits
  \u2022 get_holding_detail     — Full detail for a single holding
  \u2022 search_holdings        — Search holdings by name or ticker
  \u2022 get_holding_trades     — Trade history for a holding

Restart Claude Code to pick up the new configuration.
`);
}

main();
