# Invormed MCP — Portfolio Intelligence Tools

Use these tools to access the user's investment portfolio data from Invormed. All tools are **read-only** — you cannot create, modify, or delete any data.

## Data Model

```
User
 └── Portfolios (1+)
      ├── Settings (currency, budgets, targets)
      ├── Sections (e.g. Core, Satellite, Cash)
      ├── Themes (e.g. Global Equity, UK Bonds, Tech)
      └── Accounts (e.g. ISA, SIPP, GIA)
           ├── Holdings (individual assets)
           │    ├── name, ticker, exchange
           │    ├── price, livePrice, quantity
           │    ├── section, theme, account
           │    └── targetPct (target allocation %)
           └── Trades (buy/sell history)
```

- **Sections** are high-level allocation buckets (Core/Satellite/Cash)
- **Themes** are investment themes within sections (e.g. "Global Equity" in Core)
- **Accounts** are tax wrapper types (ISA, SIPP, GIA, LISA)
- Holdings belong to an account but are grouped by section/theme for analysis

## Tools Reference

### list_portfolios
List all portfolios with basic stats. **Always call this first** to get portfolio IDs.

| Param | Type | Description |
|-------|------|-------------|
| *(none)* | | |

Returns: Array of `{ id, name, type, currency, holdingCount, accountCount, totalValue }`

### get_portfolio_summary
Detailed portfolio summary with section breakdown and top 10 holdings.

| Param | Type | Description |
|-------|------|-------------|
| `portfolioId` | string | The portfolio ID |

Returns: `{ name, totalValue, holdingCount, sections[], topHoldings[] }`

### get_holdings_breakdown
Group holdings by section, account, or theme. Shows value and percentage for each group.

| Param | Type | Description |
|-------|------|-------------|
| `portfolioId` | string | The portfolio ID |
| `groupBy` | `"section"` \| `"account"` \| `"theme"` | Grouping dimension |

Returns: `{ breakdown: [{ label, value, percentage }] }`

### get_budget_remaining
Budget utilisation — how much of each budget limit has been used across sections, accounts, and themes.

| Param | Type | Description |
|-------|------|-------------|
| `portfolioId` | string | The portfolio ID |

Returns: `{ sections[], accounts[], themes[] }` each with `{ label, used, percentage, amountLimit?, amountRemaining?, percentLimit?, percentRemaining? }`

### get_holding_detail
Full detail for a single holding: pricing, allocation percentages, target delta, and tranches.

| Param | Type | Description |
|-------|------|-------------|
| `portfolioId` | string | The portfolio ID |
| `holdingId` | string | The holding ID (get from search_holdings) |

Returns: Complete holding data including `pctOfTotal`, `pctOfSection`, `pctOfTheme`, `targetPct`, `targetValueDiff`, `tranches`

### search_holdings
Search holdings by name or ticker (case-insensitive). **Use this to find holding IDs** before calling `get_holding_detail` or `get_holding_trades`.

| Param | Type | Description |
|-------|------|-------------|
| `portfolioId` | string | The portfolio ID |
| `query` | string | Search term (matches name or ticker) |

Returns: `{ holdings: [{ id, name, ticker, section, theme, account, value, pctOfTotal }] }`

### get_holding_trades
Trade history for a specific holding, sorted newest first.

| Param | Type | Description |
|-------|------|-------------|
| `portfolioId` | string | The portfolio ID |
| `holdingId` | string | The holding ID |

Returns: `{ trades: [{ type, date, price, qty, value }] }`

## Query Patterns

### "What's in my portfolio?"
1. `list_portfolios` → get portfolio IDs and total values
2. `get_portfolio_summary(portfolioId)` → top holdings and section breakdown

### "How is my portfolio allocated?"
1. `list_portfolios` → get ID
2. `get_holdings_breakdown(portfolioId, "section")` → section allocation
3. `get_holdings_breakdown(portfolioId, "theme")` → theme allocation
4. `get_holdings_breakdown(portfolioId, "account")` → account allocation

### "Tell me about a specific holding"
1. `search_holdings(portfolioId, "vanguard")` → find the holding ID
2. `get_holding_detail(portfolioId, holdingId)` → full details
3. `get_holding_trades(portfolioId, holdingId)` → trade history

### "Am I within my budget limits?"
1. `list_portfolios` → get ID
2. `get_budget_remaining(portfolioId)` → all budget data in one call

### "What are my top holdings?"
1. `get_portfolio_summary(portfolioId)` → includes top 10 by value

### "How much do I have in ISA vs SIPP?"
1. `get_holdings_breakdown(portfolioId, "account")` → breakdown by tax wrapper

## Notes

- All monetary values are in the portfolio's base currency (usually GBP)
- Percentages are 0-100 (not 0-1)
- `livePrice` comes from market data feeds when available; falls back to manual price
- Holdings with `include: false` are excluded from portfolio totals
- A holding's `pctOfTheme` is relative to the theme's target value (if set), not the theme's current value
- Trade values are calculated as `price * qty` — no fees or commissions are tracked
