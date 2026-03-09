// =============================================================================
// Firestore Data Loading for MCP — Firebase Admin SDK
// =============================================================================
//
// This file loads portfolio data from Firestore using the Firebase Admin SDK.
// To self-host, you need:
//   1. A Firebase project with Firestore
//   2. A service account key (FIREBASE_SERVICE_ACCOUNT_KEY env var)
//   3. Data in the schema: users/{uid}/portfolios/*, users/{uid}/accounts/*
//
// The hosted version at invormed.com/api/mcp handles all of this for you.
// =============================================================================

import type { Account, Holding, Portfolio, PortfolioData, Trade, Tranche, Settings, VisibleColumns, AppState } from './types';

// ---------------------------------------------------------------------------
// NOTE: Replace this import with your own Firebase Admin initialisation.
// Example:
//   import { getFirestore } from 'firebase-admin/firestore';
//   const adminDb = getFirestore();
// ---------------------------------------------------------------------------
declare const adminDb: {
  collection(path: string): { get(): Promise<{ empty: boolean; docs: any[] }> };
  doc(path: string): { get(): Promise<{ exists: boolean; id: string; data(): any }> };
};

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

const createDefaultVisibleColumns = (): VisibleColumns => ({
  section: true, theme: true, assetType: true, name: true, ticker: true,
  exchange: true, account: true, price: false, livePrice: true, avgCost: true,
  qty: true, value: false, liveValue: true, costBasis: false, dayChange: true,
  dayChangePercent: true, pctOfPortfolio: true, pctOfSection: false,
  pctOfTheme: true, targetPct: true, targetDelta: true, include: true, actions: true,
});

const defaultSettings: Settings = {
  currency: 'GBP',
  lockTotal: false,
  enableLivePrices: true,
  livePriceUpdateInterval: 10,
  visibleColumns: createDefaultVisibleColumns(),
};

// ---------------------------------------------------------------------------
// Timestamp helper
// ---------------------------------------------------------------------------

function toDate(value: unknown): Date {
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as any).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') return new Date(value);
  return new Date();
}

function toDateOrUndefined(value: unknown): Date | undefined {
  if (value === null || value === undefined) return undefined;
  return toDate(value);
}

// ---------------------------------------------------------------------------
// Enrich portfolio with holdings from linked accounts
// ---------------------------------------------------------------------------

const enrichPortfolio = (state: AppState, portfolioData: PortfolioData): Portfolio => {
  const linked = state.accounts.filter((a) => portfolioData.lists.accounts.includes(a.name));
  return {
    ...portfolioData,
    holdings: linked.flatMap((a) => a.holdings),
    trades: linked.flatMap((a) => a.trades),
  };
};

// ---------------------------------------------------------------------------
// Load all portfolios as enriched Portfolio objects
// ---------------------------------------------------------------------------

export async function loadUserPortfolios(uid: string): Promise<Portfolio[]> {
  const portfoliosSnap = await adminDb.collection(`users/${uid}/portfolios`).get();
  if (portfoliosSnap.empty) return [];

  const portfolios: PortfolioData[] = portfoliosSnap.docs.map((snap: any) =>
    buildPortfolioData(snap.id, snap.data()),
  );

  const accounts = await loadAccounts(uid);

  const state: AppState = {
    accounts,
    portfolios,
    activePortfolioId: portfolios[0].id,
    playground: { enabled: false },
    filters: {},
  };

  return portfolios.map((p) => enrichPortfolio(state, p));
}

// ---------------------------------------------------------------------------
// Load a single portfolio (enriched with account data)
// ---------------------------------------------------------------------------

export async function loadPortfolio(uid: string, portfolioId: string): Promise<Portfolio | null> {
  const portfolioSnap = await adminDb.doc(`users/${uid}/portfolios/${portfolioId}`).get();
  if (!portfolioSnap.exists) return null;

  const portfolioData = buildPortfolioData(portfolioId, portfolioSnap.data()!);
  const accounts = await loadAccounts(uid);

  const state: AppState = {
    accounts,
    portfolios: [portfolioData],
    activePortfolioId: portfolioData.id,
    playground: { enabled: false },
    filters: {},
  };

  return enrichPortfolio(state, portfolioData);
}

// ---------------------------------------------------------------------------
// Build PortfolioData from Firestore document
// ---------------------------------------------------------------------------

function buildPortfolioData(portfolioId: string, d: Record<string, any>): PortfolioData {
  return {
    id: portfolioId,
    name: d.name,
    type: d.type ?? 'actual',
    parentId: d.parentId ?? undefined,
    lists: {
      sections: d.lists?.sections ?? ['Core'],
      themes: d.lists?.themes ?? ['All'],
      accounts: d.lists?.accounts ?? [],
      themeSections: d.lists?.themeSections ?? {},
    },
    settings: { ...defaultSettings, ...(d.settings ?? {}) },
    budgets: d.budgets ?? { sections: {}, accounts: {}, themes: {} },
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

// ---------------------------------------------------------------------------
// Load accounts from users/{uid}/accounts
// ---------------------------------------------------------------------------

async function loadAccounts(uid: string): Promise<Account[]> {
  const accountsSnap = await adminDb.collection(`users/${uid}/accounts`).get();
  if (accountsSnap.empty) return [];

  const accounts = await Promise.all(
    accountsSnap.docs.map(async (accountSnap: any) => {
      const ad = accountSnap.data();
      const accountId = accountSnap.id;
      const accountName = ad.name ?? '';

      const [holdingsSnap, tradesSnap] = await Promise.all([
        adminDb.collection(`users/${uid}/accounts/${accountId}/holdings`).get(),
        adminDb.collection(`users/${uid}/accounts/${accountId}/trades`).get(),
      ]);

      const holdings = holdingsSnap.docs.map((h: any) =>
        buildHolding(h.id, h.data(), accountName),
      );

      const trades: Trade[] = tradesSnap.docs.map((t: any) => {
        const td = t.data();
        return {
          id: t.id,
          holdingId: td.holdingId,
          type: td.type,
          date: toDate(td.date).toISOString(),
          price: td.price,
          qty: td.qty,
        };
      });

      return {
        id: accountId,
        name: accountName,
        provider: ad.provider ?? '',
        taxWrapper: ad.taxWrapper ?? 'GIA',
        currency: ad.currency ?? 'GBP',
        notes: ad.notes ?? '',
        openedDate: ad.openedDate ?? undefined,
        holdings,
        trades,
      } satisfies Account;
    }),
  );

  return accounts;
}

// ---------------------------------------------------------------------------
// Build a Holding from Firestore data
// ---------------------------------------------------------------------------

function buildHolding(holdingId: string, hd: Record<string, any>, accountName: string): Holding {
  const tranches: Tranche[] = (hd.trades ?? hd.tranches ?? []).map((t: Record<string, unknown>) => ({
    id: t.id as string,
    date: t.date as string,
    price: t.price as number,
    qty: t.qty as number,
  }));

  return {
    id: holdingId,
    section: hd.section,
    theme: hd.theme,
    assetType: hd.assetType,
    name: hd.name,
    ticker: hd.ticker,
    exchange: hd.exchange || 'Other',
    account: accountName,
    price: hd.price,
    qty: hd.qty,
    include: hd.include ?? true,
    targetPct: hd.targetPct ?? undefined,
    avgCost: hd.avgCost || undefined,
    tranches: tranches.length > 0 ? tranches : undefined,
    livePrice: hd.livePrice ?? undefined,
    livePriceUpdated: toDateOrUndefined(hd.livePriceUpdated),
    dayChange: hd.dayChange ?? undefined,
    dayChangePercent: hd.dayChangePercent ?? undefined,
  };
}
