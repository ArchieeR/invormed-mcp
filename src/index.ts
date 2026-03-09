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

const MCP_URL = 'https://invormed.com/api/mcp';
const SERVER_KEY = 'invormed';

interface McpConfig {
  mcpServers?: Record<string, { type: string; url: string }>;
}

function parseArgs(argv: string[]): { global: boolean; remove: boolean } {
  const args = argv.slice(2);
  return {
    global: args.includes('--global') || args.includes('-g'),
    remove: args.includes('--remove') || args.includes('--uninstall'),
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
  const { global, remove } = parseArgs(process.argv);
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

  // Add or update
  if (!config.mcpServers) {
    config.mcpServers = {};
  }

  config.mcpServers[SERVER_KEY] = {
    type: 'url',
    url: MCP_URL,
  };

  writeConfig(configPath, config);

  console.log(`
\u2705 Invormed MCP server configured!

  Config: ${configPath}
  URL:    ${MCP_URL}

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
