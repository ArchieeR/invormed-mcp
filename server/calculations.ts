// =============================================================================
// Portfolio Calculations — Pure functions for financial math
// =============================================================================

export const roundToPennies = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
};

export const calculatePctOfTotal = (value: number, total: number): number => {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0 || value < 0) return 0;
  return (value / total) * 100;
};

export interface TargetDeltaInput {
  value?: number;
  total?: number;
  targetPct?: number;
}

export interface TargetDeltaResult {
  valueDiff: number;
  pctDiff: number;
}

export const calculateTargetDelta = (input: TargetDeltaInput): TargetDeltaResult | undefined => {
  const { value, total, targetPct } = input;

  if (
    !Number.isFinite(value) ||
    !Number.isFinite(total) ||
    value === undefined ||
    total === undefined ||
    value < 0 ||
    total <= 0 ||
    typeof targetPct !== 'number' ||
    !Number.isFinite(targetPct) ||
    targetPct < 0
  ) {
    return undefined;
  }

  const targetValue = (targetPct / 100) * total;
  const currentPct = calculatePctOfTotal(value, total);

  return {
    valueDiff: roundToPennies(value - targetValue),
    pctDiff: roundToPennies(currentPct - targetPct),
  };
};

export interface ProfitLossInput {
  currentPrice: number;
  avgCost: number;
  quantity: number;
  dayChange?: number;
  dayChangePercent?: number;
}

export interface ProfitLossResult {
  totalGain: number;
  totalGainPercent: number;
  dayChangeValue: number;
  dayChangePercent: number;
  costBasis: number;
  marketValue: number;
}

export const calculateProfitLoss = ({
  currentPrice,
  avgCost,
  quantity,
  dayChange = 0,
  dayChangePercent = 0,
}: ProfitLossInput): ProfitLossResult => {
  const safeCurrentPrice = Number.isFinite(currentPrice) && currentPrice >= 0 ? currentPrice : 0;
  const safeAvgCost = Number.isFinite(avgCost) && avgCost >= 0 ? avgCost : 0;
  const safeQuantity = Number.isFinite(quantity) && quantity >= 0 ? quantity : 0;
  const safeDayChange = Number.isFinite(dayChange) ? dayChange : 0;
  const safeDayChangePercent = Number.isFinite(dayChangePercent) ? dayChangePercent : 0;

  const costBasis = safeAvgCost * safeQuantity;
  const marketValue = safeCurrentPrice * safeQuantity;
  const totalGain = marketValue - costBasis;
  const totalGainPercent = costBasis > 0 ? (totalGain / costBasis) * 100 : 0;
  const dayChangeValue = safeDayChange * safeQuantity;

  return {
    totalGain: roundToPennies(totalGain),
    totalGainPercent: roundToPennies(totalGainPercent),
    dayChangeValue: roundToPennies(dayChangeValue),
    dayChangePercent: safeDayChangePercent,
    costBasis: roundToPennies(costBasis),
    marketValue: roundToPennies(marketValue),
  };
};
