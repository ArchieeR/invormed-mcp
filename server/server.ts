// =============================================================================
// MCP Server — Tool registrations (7 read-only portfolio tools)
// =============================================================================

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { loadUserPortfolios, loadPortfolio } from './data';
import {
  selectTotalValue,
  selectHoldingsWithDerived,
  selectBreakdownBySection,
  selectBreakdownByAccount,
  selectBreakdownByTheme,
  selectBudgetRemaining,
} from './selectors';
import { roundToPennies } from './calculations';

/**
 * Create a new MCP server scoped to a specific user.
 * Each stateless request gets its own server instance with the uid captured in closures.
 */
export function createServer(uid: string): McpServer {
  const server = new McpServer({
    name: 'invormed-mcp',
    version: '1.0.0',
  });

  // -------------------------------------------------------------------------
  // Tool: list_portfolios
  // -------------------------------------------------------------------------

  server.tool(
    'list_portfolios',
    'List all portfolios for the authenticated user with basic stats. This is a read-only API — no tools exist to create or modify data.',
    {},
    async () => {
      const portfolios = await loadUserPortfolios(uid);
      const summaries = portfolios.map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        currency: p.settings.currency,
        holdingCount: p.holdings.length,
        accountCount: p.lists.accounts.length,
        totalValue: roundToPennies(selectTotalValue(p)),
      }));
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(summaries, null, 2) }],
      };
    },
  );

  // -------------------------------------------------------------------------
  // Tool: get_portfolio_summary
  // -------------------------------------------------------------------------

  server.tool(
    'get_portfolio_summary',
    'Get a detailed summary of a portfolio: total value, holding count, top holdings by value, allocation breakdown by section',
    { portfolioId: z.string().describe('The portfolio ID') },
    async ({ portfolioId }) => {
      const portfolio = await loadPortfolio(uid, portfolioId);
      if (!portfolio) {
        return { content: [{ type: 'text' as const, text: `Portfolio ${portfolioId} not found` }] };
      }

      const totalValue = selectTotalValue(portfolio);
      const derived = selectHoldingsWithDerived(portfolio);
      const sectionBreakdown = selectBreakdownBySection(portfolio);

      const topHoldings = [...derived]
        .filter((d) => d.holding.include)
        .sort((a, b) => b.liveValue - a.liveValue)
        .slice(0, 10)
        .map((d) => ({
          name: d.holding.name,
          ticker: d.holding.ticker,
          value: roundToPennies(d.liveValue),
          pctOfTotal: roundToPennies(d.pctOfTotal),
          pctOfSection: roundToPennies(d.pctOfSection),
        }));

      const summary = {
        portfolioId: portfolio.id,
        name: portfolio.name,
        type: portfolio.type,
        currency: portfolio.settings.currency,
        totalValue: roundToPennies(totalValue),
        holdingCount: portfolio.holdings.filter((h) => h.include).length,
        accountCount: portfolio.lists.accounts.length,
        sections: sectionBreakdown.map((s) => ({
          label: s.label,
          value: roundToPennies(s.value),
          percentage: roundToPennies(s.percentage),
        })),
        topHoldings,
      };

      return {
        content: [{ type: 'text' as const, text: JSON.stringify(summary, null, 2) }],
      };
    },
  );

  // -------------------------------------------------------------------------
  // Tool: get_holdings_breakdown
  // -------------------------------------------------------------------------

  server.tool(
    'get_holdings_breakdown',
    'Get portfolio breakdown by section, account, or theme. Shows value and percentage for each group.',
    {
      portfolioId: z.string().describe('The portfolio ID'),
      groupBy: z
        .enum(['section', 'account', 'theme'])
        .describe('How to group holdings: section, account, or theme'),
    },
    async ({ portfolioId, groupBy }) => {
      const portfolio = await loadPortfolio(uid, portfolioId);
      if (!portfolio) {
        return { content: [{ type: 'text' as const, text: `Portfolio ${portfolioId} not found` }] };
      }

      const totalValue = selectTotalValue(portfolio);
      let breakdown;
      switch (groupBy) {
        case 'section':
          breakdown = selectBreakdownBySection(portfolio);
          break;
        case 'account':
          breakdown = selectBreakdownByAccount(portfolio);
          break;
        case 'theme':
          breakdown = selectBreakdownByTheme(portfolio);
          break;
      }

      const result = {
        portfolioId: portfolio.id,
        name: portfolio.name,
        groupBy,
        totalValue: roundToPennies(totalValue),
        currency: portfolio.settings.currency,
        breakdown: breakdown.map((b) => ({
          label: b.label,
          value: roundToPennies(b.value),
          percentage: roundToPennies(b.percentage),
        })),
      };

      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  // -------------------------------------------------------------------------
  // Tool: get_budget_remaining
  // -------------------------------------------------------------------------

  server.tool(
    'get_budget_remaining',
    'Get budget utilisation across sections, accounts, and themes. Shows how much of each budget limit has been used.',
    { portfolioId: z.string().describe('The portfolio ID') },
    async ({ portfolioId }) => {
      const portfolio = await loadPortfolio(uid, portfolioId);
      if (!portfolio) {
        return { content: [{ type: 'text' as const, text: `Portfolio ${portfolioId} not found` }] };
      }

      const budgetData = selectBudgetRemaining(portfolio);

      const formatBudgets = (items: typeof budgetData.sections) =>
        items.map((b) => ({
          label: b.label,
          used: roundToPennies(b.used),
          percentage: roundToPennies(b.percentage),
          ...(b.amountLimit !== undefined && {
            amountLimit: roundToPennies(b.amountLimit),
            amountRemaining: b.amountRemaining !== undefined ? roundToPennies(b.amountRemaining) : undefined,
          }),
          ...(b.percentLimit !== undefined && {
            percentLimit: roundToPennies(b.percentLimit),
            percentRemaining: b.percentRemaining !== undefined ? roundToPennies(b.percentRemaining) : undefined,
          }),
          ...(b.section && { section: b.section }),
          ...(b.sectionPercentLimit !== undefined && {
            sectionPercentLimit: roundToPennies(b.sectionPercentLimit),
          }),
        }));

      const result = {
        portfolioId: portfolio.id,
        name: portfolio.name,
        currency: portfolio.settings.currency,
        sections: formatBudgets(budgetData.sections),
        accounts: formatBudgets(budgetData.accounts),
        themes: formatBudgets(budgetData.themes),
      };

      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  // -------------------------------------------------------------------------
  // Tool: get_holding_detail
  // -------------------------------------------------------------------------

  server.tool(
    'get_holding_detail',
    'Get detailed view of a single holding including value, target allocation, tranches, and position within portfolio',
    {
      portfolioId: z.string().describe('The portfolio ID'),
      holdingId: z.string().describe('The holding ID'),
    },
    async ({ portfolioId, holdingId }) => {
      const portfolio = await loadPortfolio(uid, portfolioId);
      if (!portfolio) {
        return { content: [{ type: 'text' as const, text: `Portfolio ${portfolioId} not found` }] };
      }

      const derived = selectHoldingsWithDerived(portfolio);
      const holdingDerived = derived.find((d) => d.holding.id === holdingId);

      if (!holdingDerived) {
        return { content: [{ type: 'text' as const, text: `Holding ${holdingId} not found` }] };
      }

      const h = holdingDerived.holding;
      const result = {
        id: h.id,
        name: h.name,
        ticker: h.ticker,
        exchange: h.exchange,
        assetType: h.assetType,
        section: h.section,
        theme: h.theme,
        account: h.account,
        included: h.include,
        manualPrice: h.price,
        livePrice: h.livePrice,
        usedLivePrice: holdingDerived.usedLivePrice,
        quantity: h.qty,
        avgCost: h.avgCost,
        value: roundToPennies(holdingDerived.value),
        pctOfTotal: roundToPennies(holdingDerived.pctOfTotal),
        pctOfSection: roundToPennies(holdingDerived.pctOfSection),
        pctOfTheme: roundToPennies(holdingDerived.pctOfTheme),
        targetPct: h.targetPct,
        targetValue: holdingDerived.targetValue ? roundToPennies(holdingDerived.targetValue) : undefined,
        targetValueDiff: holdingDerived.targetValueDiff ? roundToPennies(holdingDerived.targetValueDiff) : undefined,
        targetPctDiff: holdingDerived.targetPctDiff ? roundToPennies(holdingDerived.targetPctDiff) : undefined,
        tranches: h.tranches,
      };

      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  // -------------------------------------------------------------------------
  // Tool: search_holdings
  // -------------------------------------------------------------------------

  server.tool(
    'search_holdings',
    'Search holdings in a portfolio by name or ticker. Returns matching holdings with their IDs, values, and allocations. Use this to find a holding ID before calling get_holding_detail or get_holding_trades.',
    {
      portfolioId: z.string().describe('The portfolio ID'),
      query: z.string().describe('Search term to match against holding name or ticker (case-insensitive)'),
    },
    async ({ portfolioId, query }) => {
      const portfolio = await loadPortfolio(uid, portfolioId);
      if (!portfolio) {
        return { content: [{ type: 'text' as const, text: `Portfolio ${portfolioId} not found` }] };
      }

      const q = query.toLowerCase();
      const derived = selectHoldingsWithDerived(portfolio);
      const matches = derived
        .filter((d) =>
          d.holding.name.toLowerCase().includes(q) ||
          d.holding.ticker.toLowerCase().includes(q),
        )
        .map((d) => ({
          id: d.holding.id,
          name: d.holding.name,
          ticker: d.holding.ticker,
          section: d.holding.section,
          theme: d.holding.theme,
          account: d.holding.account,
          value: roundToPennies(d.liveValue),
          pctOfTotal: roundToPennies(d.pctOfTotal),
          included: d.holding.include,
        }));

      const result = {
        portfolioId: portfolio.id,
        query,
        matchCount: matches.length,
        holdings: matches,
      };

      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  // -------------------------------------------------------------------------
  // Tool: get_holding_trades
  // -------------------------------------------------------------------------

  server.tool(
    'get_holding_trades',
    'Get trade history for a specific holding. Shows buy/sell transactions with date, price, and quantity.',
    {
      portfolioId: z.string().describe('The portfolio ID'),
      holdingId: z.string().describe('The holding ID'),
    },
    async ({ portfolioId, holdingId }) => {
      const portfolio = await loadPortfolio(uid, portfolioId);
      if (!portfolio) {
        return { content: [{ type: 'text' as const, text: `Portfolio ${portfolioId} not found` }] };
      }

      const holding = portfolio.holdings.find((h) => h.id === holdingId);
      if (!holding) {
        return { content: [{ type: 'text' as const, text: `Holding ${holdingId} not found` }] };
      }

      const trades = portfolio.trades
        .filter((t) => t.holdingId === holdingId)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

      const result = {
        holdingId,
        name: holding.name,
        ticker: holding.ticker,
        tradeCount: trades.length,
        trades: trades.map((t) => ({
          id: t.id,
          type: t.type,
          date: t.date,
          price: roundToPennies(t.price),
          qty: t.qty,
          value: roundToPennies(t.price * t.qty),
        })),
      };

      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
      };
    },
  );

  return server;
}
