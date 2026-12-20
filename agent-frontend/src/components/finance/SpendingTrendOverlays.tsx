import React from 'react';
import { ArrowSquareOutIcon, ChartLineUpIcon, SparkleIcon, XIcon } from '@phosphor-icons/react';
import type { FinanceChartRange } from '../../types/finance';
import type {
  ChartAnnotation,
  NetWorthPoint,
  NetWorthSeries,
} from '../../features/finance/wealthTerminalData';
import styles from './SpendingTrendChart.module.css';

const money = (value: number) => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(value);
const signedMoney = (value: number) => `${value > 0 ? '+' : value < 0 ? '-' : ''}${money(Math.abs(value))}`;
const fullDateLabel = (date: string, range: FinanceChartRange) => range === 'year'
  ? `${date.slice(0, 4)}年${Number(date.slice(5, 7))}月`
  : `${date.slice(0, 4)}年${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`;

export interface BrushSummaryData {
  from: string;
  to: string;
  count: number;
  expense: number;
  income: number;
  net: number;
  dailyAvg: number;
  slice: NetWorthPoint[];
}

/** 置于统计行右侧的极简无边框净值摘要：期初/期末、涨跌分色胶囊与月末预计。 */
export const PeriodNetWorthSummary: React.FC<{
  series: NetWorthSeries;
  isWealthMode: boolean;
}> = ({ series, isWealthMode }) => {
  if (!isWealthMode || !series.points.length) return null;
  const isUp = series.periodDelta >= 0;
  return (
    <div className={styles.netWorthMeta}>
      <div className={styles.netWorthPair}>
        <span className={styles.metaItem}>
          <em className={styles.metaLabel}>期初</em>
          <b className={styles.valOpen}>{money(series.startAssets)}</b>
        </span>
        <span className={styles.metaArrow} aria-hidden="true">→</span>
        <span className={styles.metaItem}>
          <em className={styles.metaLabel}>期末</em>
          <b className={styles.valClose}>{money(series.endAssets)}</b>
        </span>
        <span className={`${styles.deltaPill} ${isUp ? styles.deltaPillUp : styles.deltaPillDown}`}>
          {signedMoney(series.periodDelta)}
          {series.periodDeltaPercent !== null
            ? ` (${series.periodDeltaPercent >= 0 ? '+' : ''}${series.periodDeltaPercent.toFixed(1)}%)`
            : ''}
        </span>
      </div>
      {series.projectedEndAssets !== null && (
        <span className={styles.projectionTag}>
          <ChartLineUpIcon size={12} aria-hidden="true" />
          月末预计 <b>{money(series.projectedEndAssets)}</b>
        </span>
      )}
    </div>
  );
};

/** 紧贴画布顶部的无边框极简语义分色读数条：平常态展示微图例，悬停/键盘态原地切为全分色 OHLC 与分类明细。 */
export const TerminalStatusStrip: React.FC<{
  activePoint: NetWorthPoint | null;
  series: NetWorthSeries;
  range: FinanceChartRange;
  isWealthMode: boolean;
  annotation: ChartAnnotation | null;
  categoryColor: (category: string) => string;
  canDrilldown: boolean;
  onDrilldown?: (date: string) => void;
}> = ({
  activePoint,
  series,
  range,
  isWealthMode,
  annotation,
  categoryColor,
  canDrilldown,
  onDrilldown,
}) => {
  const topCategories = activePoint
    ? [...activePoint.categories].sort((a, b) => b.amount - a.amount).slice(0, 4)
    : [];

  return (
    <div
      className={styles.terminalStrip}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-active={activePoint ? 'true' : undefined}
    >
      {activePoint ? (
        <div className={styles.stripInspect}>
          <div className={styles.stripRow}>
            <strong className={styles.stripDate}>{fullDateLabel(activePoint.date, range)}</strong>
            {isWealthMode ? (
              <>
                <span className={styles.metricToken}>开 <b className={styles.valOpen}>{money(activePoint.open)}</b></span>
                <span className={styles.metricToken}>高 <b className={styles.valHigh}>{money(activePoint.high)}</b></span>
                <span className={styles.metricToken}>低 <b className={styles.valLow}>{money(activePoint.low)}</b></span>
                <span className={styles.metricToken}>收 <b className={styles.valClose}>{money(activePoint.close)}</b></span>
                <span className={styles.metricToken}>
                  <i className={styles.maLabel}>MA{series.maWindow}</i> <b className={styles.valMa}>{money(activePoint.ma)}</b>
                </span>
                <span className={`${styles.deltaPill} ${activePoint.delta >= 0 ? styles.deltaPillUp : styles.deltaPillDown}`}>
                  {signedMoney(activePoint.delta)}
                </span>
              </>
            ) : (
              <>
                <span className={styles.metricToken}>支出 <b className={styles.valLow}>{money(activePoint.expense)}</b></span>
                <span className={styles.metricToken}>收入 <b className={styles.valHigh}>{money(activePoint.income)}</b></span>
              </>
            )}
            {annotation && (
              <span className={styles.stripAnnotation}>
                <SparkleIcon size={11} weight="fill" aria-hidden="true" />
                {annotation.headline}
              </span>
            )}
          </div>
          <div className={styles.stripSubRow}>
            <div className={styles.stripFlows}>
              <span>支出 <b className={styles.valLow}>{money(activePoint.expense)}</b></span>
              <span>收入 <b className={styles.valHigh}>{money(activePoint.income)}</b></span>
              {topCategories.length > 0 && <i className={styles.stripDivider} aria-hidden="true" />}
              {topCategories.map((item) => (
                <span key={item.category} className={styles.stripCatChip}>
                  <i className={styles.stripCatDot} style={{ background: categoryColor(item.category) }} />
                  {item.category} <b>{money(item.amount)}</b>
                </span>
              ))}
              {!topCategories.length && <span className={styles.stripMuted}>当日无支出分类</span>}
            </div>
            {canDrilldown && onDrilldown && (
              <button
                type="button"
                className={styles.stripDrillButton}
                onClick={() => onDrilldown(activePoint.date)}
              >
                <ArrowSquareOutIcon size={11} aria-hidden="true" />查看流水
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className={styles.stripIdle}>
          {isWealthMode ? (
            <div className={styles.microLegend}>
              <span className={styles.legendUp}><i className={styles.swatchUp} />净流入</span>
              <span className={styles.legendDown}><i className={styles.swatchDown} />净流出</span>
              <span className={styles.legendMa}><i className={styles.swatchMa} />MA{series.maWindow} 均线</span>
              <span className={styles.legendRef}><i className={styles.swatchRef} />最新净值</span>
            </div>
          ) : (
            <div className={styles.microLegend}>
              <span className={styles.legendDown}><i className={styles.swatchDown} />每日支出构成</span>
              <span className={styles.legendUp}><i className={styles.swatchUp} />每日收入</span>
            </div>
          )}
          <span className={styles.stripMuted}>悬停看每日 OHLC · 横向拖拽框选问 Agent</span>
        </div>
      )}
    </div>
  );
};

export const TrendBrushBar: React.FC<{
  summary: BrushSummaryData;
  range: FinanceChartRange;
  onAnalyze?: () => void;
  onClear: () => void;
}> = ({ summary, range, onAnalyze, onClear }) => (
  <div className={styles.brushBar} role="region" aria-label="已框选区间统计">
    <div className={styles.brushMetrics}>
      <strong>{summary.from.slice(5)} — {summary.to.slice(5)}</strong>
      <span>共 {summary.count}{range === 'year' ? '个月' : '天'}</span>
      <span>支出 <b className={styles.valLow}>{money(summary.expense)}</b></span>
      <span>收入 <b className={styles.valHigh}>{money(summary.income)}</b></span>
      <span>净变 <b className={summary.net >= 0 ? styles.valHigh : styles.valLow}>{signedMoney(summary.net)}</b></span>
      <span>日均 <b className={styles.valClose}>{money(summary.dailyAvg)}</b></span>
    </div>
    <div className={styles.brushActions}>
      {onAnalyze && (
        <button type="button" className={styles.askAgentButton} onClick={onAnalyze}>
          <SparkleIcon size={12} weight="fill" aria-hidden="true" />问 Agent 分析
        </button>
      )}
      <button type="button" className={styles.brushClose} onClick={onClear} aria-label="清除框选区间">
        <XIcon size={12} />
      </button>
    </div>
  </div>
);

export const TrendFocusBar: React.FC<{
  category: string;
  color: string;
  total: number;
  share: number;
  onAnalyze?: () => void;
  onClear: () => void;
}> = ({ category, color, total, share, onAnalyze, onClear }) => (
  <div className={styles.focusPillBar}>
    <span>
      <i className={styles.focusDot} style={{ background: color }} />
      已聚焦分类 <strong style={{ color }}>{category}</strong> · 合计 <b className={styles.valClose}>{money(total)}</b>（占 {share.toFixed(1)}%）
    </span>
    <div className={styles.brushActions}>
      {onAnalyze && (
        <button type="button" className={styles.askAgentGhost} onClick={onAnalyze}>
          <SparkleIcon size={12} aria-hidden="true" />让 Agent 点评该分类
        </button>
      )}
      <button type="button" className={styles.clearFocusButton} onClick={onClear}>
        恢复全部分类
      </button>
    </div>
  </div>
);
