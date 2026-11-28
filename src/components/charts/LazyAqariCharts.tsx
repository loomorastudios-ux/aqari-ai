import React, { Suspense } from 'react';
import type { DealFinderDeal } from '../../types';
import type { MarketCompareItem } from './AqariRecharts';

const LazyIrrNoiDscrChart = React.lazy(() =>
  import('./AqariRecharts').then((m) => ({ default: m.IrrNoiDscrChart }))
);
const LazyMarketComparisonChart = React.lazy(() =>
  import('./AqariRecharts').then((m) => ({ default: m.MarketComparisonChart }))
);
const LazyRiskScenarioChart = React.lazy(() =>
  import('./AqariRecharts').then((m) => ({ default: m.RiskScenarioChart }))
);
const LazyMonteCarloDistributionChart = React.lazy(() =>
  import('./AqariRecharts').then((m) => ({ default: m.MonteCarloDistributionChart }))
);
const LazyForecastTrajectoryChart = React.lazy(() =>
  import('./AqariRecharts').then((m) => ({ default: m.ForecastTrajectoryChart }))
);

function ChartSkeleton({ height = 240 }: { height?: number }) {
  return (
    <div
      className="w-full rounded-2xl border border-white/10 bg-white/[0.03] p-4 animate-pulse flex flex-col justify-between"
      style={{ minHeight: height }}
    >
      <div className="h-3 w-40 rounded bg-white/10" />
      <div className="flex items-end gap-2 h-36 pt-4">
        <div className="flex-1 h-16 rounded-t bg-[#D4AF37]/20" />
        <div className="flex-1 h-28 rounded-t bg-emerald-400/20" />
        <div className="flex-1 h-20 rounded-t bg-[#D4AF37]/20" />
        <div className="flex-1 h-32 rounded-t bg-emerald-400/20" />
        <div className="flex-1 h-24 rounded-t bg-purple-400/20" />
      </div>
    </div>
  );
}

export function mapDealsToCompareItems(deals: DealFinderDeal[]): MarketCompareItem[] {
  return deals.slice(0, 5).map((d, idx) => ({
    name: `#${idx + 1} ${d.name.split(' ').slice(0, 2).join(' ')}`,
    capRate: d.capRate,
    cashOnCash: d.cashOnCash,
  }));
}

export const IrrNoiDscrChart: React.FC<
  React.ComponentProps<typeof LazyIrrNoiDscrChart>
> = (props) => (
  <Suspense fallback={<ChartSkeleton height={240} />}>
    <LazyIrrNoiDscrChart {...props} />
  </Suspense>
);

export const MarketComparisonChart: React.FC<
  React.ComponentProps<typeof LazyMarketComparisonChart>
> = (props) => (
  <Suspense fallback={<ChartSkeleton height={240} />}>
    <LazyMarketComparisonChart {...props} />
  </Suspense>
);

export const RiskScenarioChart: React.FC<
  React.ComponentProps<typeof LazyRiskScenarioChart>
> = (props) => (
  <Suspense fallback={<ChartSkeleton height={240} />}>
    <LazyRiskScenarioChart {...props} />
  </Suspense>
);

export const MonteCarloDistributionChart: React.FC<
  React.ComponentProps<typeof LazyMonteCarloDistributionChart>
> = (props) => (
  <Suspense fallback={<ChartSkeleton height={240} />}>
    <LazyMonteCarloDistributionChart {...props} />
  </Suspense>
);

export const ForecastTrajectoryChart: React.FC<
  React.ComponentProps<typeof LazyForecastTrajectoryChart>
> = (props) => (
  <Suspense fallback={<ChartSkeleton height={240} />}>
    <LazyForecastTrajectoryChart {...props} />
  </Suspense>
);
