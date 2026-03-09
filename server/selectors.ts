// =============================================================================
// Portfolio Selectors — Derived calculations from portfolio data
// =============================================================================

import type { Holding, Portfolio, BudgetLimit } from './types';
import { calculateTargetDelta, roundToPennies, calculateProfitLoss } from './calculations';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface HoldingDerived {
  holding: Holding;
  value: number;
  liveValue: number;
  manualValue: number;
  dayChangeValue: number;
  usedLivePrice: boolean;
  pctOfTotal: number;
  pctOfSection: number;
  sectionTotal: number;
  pctOfTheme: number;
  targetValue?: number;
  targetValueDiff?: number;
  targetPctDiff?: number;
  profitLoss?: {
    totalGain: number;
    totalGainPercent: number;
    dayChangeValue: number;
    dayChangePercent: number;
    costBasis: number;
    marketValue: number;
  };
}

export interface BreakdownEntry {
  label: string;
  value: number;
  percentage: number;
}

export interface BudgetRemaining {
  label: string;
  used: number;
  percentage: number;
  amountLimit?: number;
  amountRemaining?: number;
  percentLimit?: number;
  percentRemaining?: number;
  section?: string;
  sectionPercentLimit?: number;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

interface HoldingValueResult {
  value: number;
  liveValue: number;
  manualValue: number;
  dayChangeValue: number;
  usedLivePrice: boolean;
}

interface LivePortfolioTotals {
  totalAllocatedValue: number;
  sectionTotals: Map<string, number>;
  themeTotals: Map<string, number>;
}

const calculateHoldingValue = (holding: Holding): HoldingValueResult => {
  const livePrice = holding.livePrice;
  const manualPrice = holding.price;
  const qty = holding.qty;
  const manualValue = manualPrice * qty;
  const usedLivePrice = livePrice !== undefined;
  const effectivePrice = usedLivePrice ? livePrice : manualPrice;
  const liveValue = effectivePrice * qty;
  const value = liveValue;
  const dayChangeValue = usedLivePrice ? liveValue - manualValue : 0;
  return { value, liveValue, manualValue, dayChangeValue, usedLivePrice };
};

const filterIncludedHoldings = (holdings: Holding[]): Holding[] =>
  holdings.filter((h) => h.include);

const calculateLivePortfolioTotals = (holdings: Holding[]): LivePortfolioTotals => {
  const included = filterIncludedHoldings(holdings);
  const sectionTotals = new Map<string, number>();
  const themeTotals = new Map<string, number>();
  let totalAllocatedValue = 0;

  included.forEach((holding) => {
    const { liveValue } = calculateHoldingValue(holding);
    totalAllocatedValue += liveValue;
    sectionTotals.set(holding.section, (sectionTotals.get(holding.section) ?? 0) + liveValue);
    themeTotals.set(holding.theme, (themeTotals.get(holding.theme) ?? 0) + liveValue);
  });

  return { totalAllocatedValue, sectionTotals, themeTotals };
};

// ---------------------------------------------------------------------------
// Budget normalization
// ---------------------------------------------------------------------------

const normalizeBudgetCollection = (collection?: Record<string, BudgetLimit | number>) => {
  const next: Record<string, BudgetLimit> = {};
  if (!collection) return next;

  Object.entries(collection).forEach(([key, value]) => {
    if (typeof value === 'number') {
      next[key] = { amount: value };
    } else if (value) {
      next[key] = {
        amount: value.amount !== undefined && Number.isFinite(value.amount) ? Math.max(value.amount, 0) : undefined,
        percent: value.percent !== undefined && Number.isFinite(value.percent) ? Math.max(value.percent, 0) : undefined,
        percentOfSection: value.percentOfSection !== undefined && Number.isFinite(value.percentOfSection) ? Math.max(value.percentOfSection, 0) : undefined,
      };
    }
  });
  return next;
};

const normalizeBudgets = (budgets?: Portfolio['budgets']) => ({
  sections: normalizeBudgetCollection(budgets?.sections),
  accounts: normalizeBudgetCollection(budgets?.accounts),
  themes: normalizeBudgetCollection(budgets?.themes),
});

// ---------------------------------------------------------------------------
// Public selectors
// ---------------------------------------------------------------------------

export const selectTotalValue = (portfolio: Portfolio): number => {
  return calculateLivePortfolioTotals(portfolio.holdings).totalAllocatedValue;
};

export const selectHoldingsWithDerived = (portfolio: Portfolio): HoldingDerived[] => {
  const liveTotals = calculateLivePortfolioTotals(portfolio.holdings);
  const normalizedBudgets = normalizeBudgets(portfolio.budgets);

  // Build theme targets for target allocation calculations
  const portfolioTarget = portfolio.settings.targetPortfolioValue;
  const themeTargetValues = new Map<string, number>();

  if (portfolioTarget && portfolioTarget > 0) {
    const sectionTargets = new Map<string, number>();
    portfolio.lists.sections.forEach((section) => {
      const sectionBudget = normalizedBudgets.sections[section];
      const pct = sectionBudget?.percent ?? 0;
      sectionTargets.set(section, (pct / 100) * portfolioTarget);
    });

    portfolio.lists.themes.forEach((theme) => {
      const themeBudget = normalizedBudgets.themes[theme];
      const section = portfolio.lists.themeSections?.[theme];
      if (section && themeBudget?.percentOfSection) {
        const sectionTarget = sectionTargets.get(section) ?? 0;
        themeTargetValues.set(theme, (themeBudget.percentOfSection / 100) * sectionTarget);
      }
    });
  }

  return portfolio.holdings.map((holding) => {
    const holdingValue = calculateHoldingValue(holding);

    const pctOfTotal = holding.include && liveTotals.totalAllocatedValue > 0
      ? (holdingValue.liveValue / liveTotals.totalAllocatedValue) * 100 : 0;

    const sectionTotal = holding.include ? liveTotals.sectionTotals.get(holding.section) ?? 0 : 0;
    const pctOfSection = holding.include && sectionTotal > 0
      ? (holdingValue.liveValue / sectionTotal) * 100 : 0;

    const themeTarget = themeTargetValues.get(holding.theme);
    const pctOfTheme = holding.include && themeTarget && themeTarget > 0
      ? (holdingValue.liveValue / themeTarget) * 100 : 0;

    // Target allocation
    let targetValue: number | undefined;
    let targetValueDiff: number | undefined;
    let targetPctDiff: number | undefined;

    if (holding.include && typeof holding.targetPct === 'number') {
      if (portfolioTarget && portfolioTarget > 0 && themeTarget && themeTarget > 0) {
        targetValue = (holding.targetPct / 100) * themeTarget;
        const delta = calculateTargetDelta({
          value: holdingValue.liveValue,
          total: themeTarget,
          targetPct: holding.targetPct,
        });
        if (delta) {
          targetValueDiff = delta.valueDiff;
          targetPctDiff = delta.pctDiff;
        }
      } else {
        const themeTotal = liveTotals.themeTotals.get(holding.theme) ?? 0;
        if (themeTotal > 0) {
          targetValue = (holding.targetPct / 100) * themeTotal;
          const delta = calculateTargetDelta({
            value: holdingValue.liveValue,
            total: themeTotal,
            targetPct: holding.targetPct,
          });
          if (delta) {
            targetValueDiff = delta.valueDiff;
            targetPctDiff = delta.pctDiff;
          }
        }
      }
    }

    // Profit/loss
    let profitLoss: HoldingDerived['profitLoss'];
    if (holding.avgCost !== undefined && holding.qty > 0) {
      const currentPrice = holding.livePrice ?? holding.price;
      profitLoss = calculateProfitLoss({
        currentPrice,
        avgCost: holding.avgCost,
        quantity: holding.qty,
        dayChange: holding.dayChange,
        dayChangePercent: holding.dayChangePercent,
      });
    }

    return {
      holding,
      value: holdingValue.value,
      liveValue: holdingValue.liveValue,
      manualValue: holdingValue.manualValue,
      dayChangeValue: holdingValue.dayChangeValue,
      usedLivePrice: holdingValue.usedLivePrice,
      pctOfTotal,
      pctOfSection,
      sectionTotal,
      pctOfTheme,
      profitLoss,
      targetValue,
      targetValueDiff,
      targetPctDiff,
    };
  });
};

// ---------------------------------------------------------------------------
// Breakdown selectors
// ---------------------------------------------------------------------------

const buildBreakdown = (portfolio: Portfolio, field: keyof Holding): BreakdownEntry[] => {
  const liveTotals = calculateLivePortfolioTotals(portfolio.holdings);
  const total = liveTotals.totalAllocatedValue;

  let aggregates: Map<string, number>;
  if (field === 'section') {
    aggregates = liveTotals.sectionTotals;
  } else if (field === 'theme') {
    aggregates = liveTotals.themeTotals;
  } else {
    const included = filterIncludedHoldings(portfolio.holdings);
    aggregates = new Map<string, number>();
    included.forEach((holding) => {
      const key = String(holding[field]);
      aggregates.set(key, (aggregates.get(key) ?? 0) + calculateHoldingValue(holding).liveValue);
    });
  }

  return Array.from(aggregates.entries())
    .map(([label, value]) => ({
      label,
      value,
      percentage: total > 0 ? (value / total) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);
};

export const selectBreakdownBySection = (portfolio: Portfolio): BreakdownEntry[] =>
  buildBreakdown(portfolio, 'section');

export const selectBreakdownByAccount = (portfolio: Portfolio): BreakdownEntry[] =>
  buildBreakdown(portfolio, 'account');

export const selectBreakdownByTheme = (portfolio: Portfolio): BreakdownEntry[] =>
  buildBreakdown(portfolio, 'theme');

// ---------------------------------------------------------------------------
// Budget remaining
// ---------------------------------------------------------------------------

const resolveBudgetAmount = (
  limit: BudgetLimit | undefined,
  total: number | undefined,
): number | undefined => {
  if (!limit) return undefined;
  if (limit.amount !== undefined && Number.isFinite(limit.amount)) return Math.max(limit.amount, 0);
  if (limit.percent !== undefined && Number.isFinite(limit.percent) && total && total > 0) {
    return Math.max((limit.percent / 100) * total, 0);
  }
  return undefined;
};

const buildBudgetRemaining = (
  breakdown: BreakdownEntry[],
  budgets: Record<string, BudgetLimit | number>,
  options: string[],
  computePercentage: (label: string, entry?: BreakdownEntry) => number,
  getSection?: (label: string) => string | undefined,
  augment?: (label: string) => Partial<BudgetRemaining> | undefined,
): BudgetRemaining[] => {
  const normalizedBudgets = normalizeBudgetCollection(budgets);
  const entriesByLabel = new Map<string, BreakdownEntry>();
  breakdown.forEach((entry) => entriesByLabel.set(entry.label, entry));

  const labels = new Set<string>([
    ...options,
    ...breakdown.map((e) => e.label),
    ...Object.keys(normalizedBudgets ?? {}).filter((k) => options.includes(k)),
  ]);

  const orderedLabels = Array.from(labels);
  orderedLabels.sort((a, b) => {
    const iA = options.indexOf(a);
    const iB = options.indexOf(b);
    const sA = iA === -1 ? Number.MAX_SAFE_INTEGER : iA;
    const sB = iB === -1 ? Number.MAX_SAFE_INTEGER : iB;
    if (sA !== sB) return sA - sB;
    return a.localeCompare(b);
  });

  return orderedLabels.map((label) => {
    const entry = entriesByLabel.get(label);
    const used = entry?.value ?? 0;
    const percentage = computePercentage(label, entry);
    const limit = normalizedBudgets[label];
    let amountLimit = limit?.amount;
    const amountRemaining = amountLimit !== undefined ? roundToPennies(Math.max(amountLimit - used, 0)) : undefined;
    let percentLimit = limit?.percent;
    const percentRemaining = percentLimit !== undefined ? Math.max(percentLimit - percentage, 0) : undefined;
    const extra = augment ? augment(label) : undefined;
    if (extra?.amountLimit !== undefined) amountLimit = extra.amountLimit;
    const adjustedAmountRemaining = extra?.amountLimit !== undefined
      ? roundToPennies(Math.max(extra.amountLimit - used, 0)) : amountRemaining;
    if (extra?.percentLimit !== undefined) percentLimit = extra.percentLimit;
    const adjustedPercentRemaining = extra?.percentLimit !== undefined
      ? Math.max(extra.percentLimit - percentage, 0) : percentRemaining;

    return {
      label,
      used,
      percentage,
      amountLimit,
      amountRemaining: adjustedAmountRemaining,
      percentLimit,
      percentRemaining: adjustedPercentRemaining,
      section: getSection ? getSection(label) : undefined,
      sectionPercentLimit: extra?.sectionPercentLimit,
    };
  });
};

export const selectBudgetRemaining = (portfolio: Portfolio) => {
  const normalizedBudgets = normalizeBudgets(portfolio.budgets);
  const sectionBreakdown = selectBreakdownBySection(portfolio);
  const accountBreakdown = selectBreakdownByAccount(portfolio);
  const themeBreakdown = selectBreakdownByTheme(portfolio);
  const sectionTotals = new Map(sectionBreakdown.map((e) => [e.label, e.value]));
  const themeSections = portfolio.lists.themeSections ?? {};
  const totalValue = selectTotalValue(portfolio);

  return {
    sections: buildBudgetRemaining(
      sectionBreakdown,
      normalizedBudgets.sections,
      portfolio.lists.sections,
      (_label, entry) => entry?.percentage ?? 0,
    ),
    accounts: buildBudgetRemaining(
      accountBreakdown,
      normalizedBudgets.accounts,
      portfolio.lists.accounts,
      (_label, entry) => entry?.percentage ?? 0,
    ),
    themes: buildBudgetRemaining(
      themeBreakdown,
      normalizedBudgets.themes,
      portfolio.lists.themes,
      (label, entry) => {
        const section = themeSections[label];
        if (!section) return entry?.percentage ?? 0;
        const sectionValue = sectionTotals.get(section) ?? 0;
        if (!entry || sectionValue <= 0) return 0;
        return (entry.value / sectionValue) * 100;
      },
      (label) => themeSections[label],
      (label) => {
        const limit = normalizedBudgets.themes[label];
        const section = themeSections[label];
        if (!limit || !section) return undefined;

        const sectionLimit = normalizedBudgets.sections[section];
        const sectionValue = sectionTotals.get(section) ?? 0;
        const sectionTargetAmount = sectionLimit
          ? resolveBudgetAmount(sectionLimit, totalValue)
          : sectionValue;

        let amountLimit = limit.amount;
        let percentLimit = limit.percent;
        let sectionPercentLimit = limit.percentOfSection;

        if (sectionPercentLimit !== undefined && sectionTargetAmount !== undefined) {
          amountLimit = (sectionPercentLimit / 100) * sectionTargetAmount;
          percentLimit = totalValue > 0 ? (amountLimit / totalValue) * 100 : undefined;
        } else if (amountLimit !== undefined && sectionTargetAmount !== undefined && sectionTargetAmount > 0) {
          sectionPercentLimit = (amountLimit / sectionTargetAmount) * 100;
          percentLimit = totalValue > 0 ? (amountLimit / totalValue) * 100 : undefined;
        } else if (percentLimit !== undefined && totalValue > 0) {
          amountLimit = (percentLimit / 100) * totalValue;
          sectionPercentLimit = sectionTargetAmount && sectionTargetAmount > 0
            ? (amountLimit / sectionTargetAmount) * 100 : undefined;
        }

        return { amountLimit, percentLimit, sectionPercentLimit };
      },
    ),
  };
};
