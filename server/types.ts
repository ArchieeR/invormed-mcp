// =============================================================================
// Portfolio Domain Types
// =============================================================================

export type AssetType =
  | 'ETF'
  | 'Stock'
  | 'Crypto'
  | 'Cash'
  | 'Bond'
  | 'Fund'
  | 'Other';

export type Exchange = 'LSE' | 'NYSE' | 'NASDAQ' | 'AMS' | 'XETRA' | 'XC' | 'VI' | 'EURONEXT' | 'SIX' | 'TSE' | 'ASX' | 'Other';

export type TaxWrapper = 'GIA' | 'ISA' | 'LISA' | 'JISA' | 'SIPP' | 'SSAS' | 'Other';

export interface Account {
  id: string;
  name: string;
  provider: string;
  taxWrapper: TaxWrapper;
  currency: string;
  notes: string;
  openedDate?: string;
  holdings: Holding[];
  trades: Trade[];
}

export interface Tranche {
  id: string;
  date: string;
  price: number;
  qty: number;
}

export interface Holding {
  id: string;
  section: string;
  theme: string;
  assetType: AssetType;
  name: string;
  ticker: string;
  exchange: Exchange;
  isin?: string;
  account: string;
  price: number;
  qty: number;
  include: boolean;
  targetPct?: number;
  avgCost?: number;
  tranches?: Tranche[];
  livePrice?: number;
  livePriceUpdated?: Date;
  dayChange?: number;
  dayChangePercent?: number;
}

export type TradeType = 'buy' | 'sell';

export interface Trade {
  id: string;
  holdingId: string;
  type: TradeType;
  date: string;
  price: number;
  qty: number;
}

export interface Lists {
  sections: string[];
  themes: string[];
  accounts: string[];
  themeSections: Record<string, string>;
}

export interface Settings {
  currency: string;
  lockTotal: boolean;
  lockedTotal?: number;
  targetPortfolioValue?: number;
  enableLivePrices: boolean;
  livePriceUpdateInterval: number;
  visibleColumns: VisibleColumns;
}

export interface VisibleColumns {
  section: boolean;
  theme: boolean;
  assetType: boolean;
  name: boolean;
  ticker: boolean;
  exchange: boolean;
  account: boolean;
  price: boolean;
  livePrice: boolean;
  avgCost: boolean;
  qty: boolean;
  value: boolean;
  liveValue: boolean;
  costBasis: boolean;
  dayChange: boolean;
  dayChangePercent: boolean;
  pctOfPortfolio: boolean;
  pctOfSection: boolean;
  pctOfTheme: boolean;
  targetPct: boolean;
  targetDelta: boolean;
  include: boolean;
  actions: boolean;
}

export interface BudgetLimit {
  amount?: number;
  percent?: number;
  percentOfSection?: number;
}

export interface Budgets {
  sections: Record<string, BudgetLimit>;
  accounts: Record<string, BudgetLimit>;
  themes: Record<string, BudgetLimit>;
}

export type PortfolioType = 'actual' | 'draft';

/** Stored shape — no holdings/trades (those live on Account) */
export interface PortfolioData {
  id: string;
  name: string;
  type: PortfolioType;
  parentId?: string;
  lists: Lists;
  settings: Settings;
  budgets: Budgets;
  createdAt: Date;
  updatedAt: Date;
}

/** Enriched shape — holdings/trades derived from linked accounts */
export interface Portfolio extends PortfolioData {
  holdings: Holding[];
  trades: Trade[];
}

export interface Filters {
  section?: string;
  theme?: string;
  account?: string;
}

export interface PlaygroundState {
  enabled: boolean;
  snapshot?: {
    portfolio: PortfolioData;
    accountSnapshots: Account[];
  };
}

export interface AppState {
  accounts: Account[];
  portfolios: PortfolioData[];
  activePortfolioId: string;
  playground: PlaygroundState;
  filters: Filters;
}
