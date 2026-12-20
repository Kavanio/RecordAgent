import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FinanceChartRange, FinanceExpenseChart } from '../../types/finance';
import {
  buildFinanceAgentPrompt,
  buildNetWorthSeries,
  detectChartAnnotations,
  type NetWorthPoint,
  type WealthChartMode,
} from '../../features/finance/wealthTerminalData';
import { Button } from '../common/Button';
import { AnimatedNumber } from '../common/AnimatedNumber';
import { ChartSkeleton } from '../common/ChartSkeleton';
import { FinancePeriodNavigator } from './FinancePeriodNavigator';
import { hasOutlier } from './spendingTrendData';
import { financeCategoryColor } from './financeCategoryColors';
import { SpendingTrendCanvas, type BrushSelection } from './SpendingTrendCanvas';
import {
  PeriodNetWorthSummary,
  TerminalStatusStrip,
  TrendBrushBar,
  TrendFocusBar,
  type BrushSummaryData,
} from './SpendingTrendOverlays';
import styles from './SpendingTrendChart.module.css';

const RANGE_OPTIONS: Array<{ value: FinanceChartRange; label: string }> = [
  { value: 'week', label: '本周' }, { value: 'month', label: '本月' }, { value: 'year', label: '今年' },
];
const MODE_OPTIONS: Array<{ value: WealthChartMode; label: string }> = [
  { value: 'candle', label: '资产 K 线' },
  { value: 'equity', label: '净值曲线' },
  { value: 'cashflow', label: '收支构成' },
];
const money = (value: number) => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(value);

interface SpendingTrendChartProps {
  chart: FinanceExpenseChart | null;
  range: FinanceChartRange;
  offset?: number;
  loading: boolean;
  error: string | null;
  onRangeChange: (range: FinanceChartRange) => void;
  onOffsetChange?: (offset: number) => void;
  onRetry: () => void;
  categoryColors?: Record<string, string>;
  totalAssets?: number | null;
  externalFocusDate?: string | null;
  focusedCategory?: string | null;
  onFocusCategoryChange?: (category: string | null) => void;
  onInspectPoint?: (point: NetWorthPoint | null) => void;
  onDrilldownDate?: (date: string) => void;
  onAnalyzeWithAgent?: (prompt: string) => void;
}

/** 极简个人财富终端主图：三态专业盘面、周期翻页、零遮挡固定终端读数栏、拖拽框选问 Agent 与图例聚焦。 */
export const SpendingTrendChart: React.FC<SpendingTrendChartProps> = ({
  chart,
  range,
  offset = 0,
  loading,
  error,
  onRangeChange,
  onOffsetChange,
  onRetry,
  categoryColors,
  totalAssets = null,
  externalFocusDate = null,
  focusedCategory: controlledFocusCategory,
  onFocusCategoryChange,
  onInspectPoint,
  onDrilldownDate,
  onAnalyzeWithAgent,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const helpId = useId();
  const [width, setWidth] = useState(0);
  const [mode, setMode] = useState<WealthChartMode>('candle');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [pointerY, setPointerY] = useState<number | null>(null);
  const [isManualEnhanced, setIsManualEnhanced] = useState<boolean | null>(null);
  const [showMa, setShowMa] = useState(true);
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [internalFocusCategory, setInternalFocusCategory] = useState<string | null>(null);
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);
  const [brush, setBrush] = useState<BrushSelection | null>(null);
  const draggingStartRef = useRef<number | null>(null);
  const didDragBrushRef = useRef(false);

  const focusedCategory = controlledFocusCategory !== undefined ? controlledFocusCategory : internalFocusCategory;
  const setFocusedCategory = (next: string | null) => {
    if (onFocusCategoryChange) onFocusCategoryChange(next);
    else setInternalFocusCategory(next);
  };

  const pending = loading || (!error && chart?.range !== range);
  const displayedChart = !pending && !error && chart?.range === range ? chart : null;
  const series = useMemo(
    () => buildNetWorthSeries(displayedChart, range, totalAssets, offset),
    [displayedChart, range, totalAssets, offset],
  );
  const points = series.points;
  const annotations = useMemo(() => detectChartAnnotations(points), [points]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const update = () => setWidth(Math.floor(host.clientWidth));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setActiveIndex(null);
    setPointerY(null);
    setBrush(null);
    setIsManualEnhanced(null);
    draggingStartRef.current = null;
  }, [chart, range, offset]);

  useEffect(() => {
    if (!externalFocusDate || !points.length) return;
    const idx = points.findIndex((item) => item.date === externalFocusDate);
    if (idx >= 0) setActiveIndex(idx);
  }, [externalFocusDate, points]);

  const activePoint = activeIndex === null ? null : points[activeIndex] ?? null;
  useEffect(() => { onInspectPoint?.(activePoint); }, [activePoint, onInspectPoint]);

  const categoryTotals = useMemo(() => {
    const map = new Map<string, number>();
    points.forEach((p) => p.categories.forEach((item) => map.set(item.category, (map.get(item.category) ?? 0) + item.amount)));
    return map;
  }, [points]);
  const categories = useMemo(
    () => [...categoryTotals.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name),
    [categoryTotals],
  );

  const categoryColor = (category: string) => financeCategoryColor(category, 'expense', displayedChart?.categoryColors ?? categoryColors);
  const hasData = points.some((point) => point.expense > 0 || point.income > 0);
  const interactive = Boolean(displayedChart) && hasData;
  const isWealthMode = mode === 'candle' || mode === 'equity';

  const allAmounts = useMemo(() => points.flatMap((point) => [point.expense, point.income]), [points]);
  const isOutlier = useMemo(() => hasOutlier(allAmounts), [allAmounts]);
  const isEnhanced = isManualEnhanced ?? isOutlier;

  const height = 308;
  const marginLeft = isWealthMode ? 16 : 58;
  const marginRight = isWealthMode ? 66 : 16;
  const plotWidth = Math.max(1, width - marginLeft - marginRight);
  const step = plotWidth / Math.max(1, points.length);

  const indexFromPointer = (event: React.PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const localX = ((event.clientX - bounds.left) * width) / Math.max(1, bounds.width);
    const localY = ((event.clientY - bounds.top) * height) / Math.max(1, bounds.height);
    return { index: Math.max(0, Math.min(points.length - 1, Math.floor((localX - marginLeft) / step))), localY };
  };

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive || event.button !== 0) return;
    const { index, localY } = indexFromPointer(event);
    setActiveIndex(index);
    setPointerY(localY);
    draggingStartRef.current = index;
    didDragBrushRef.current = false;
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const { index, localY } = indexFromPointer(event);
    setActiveIndex(index);
    setPointerY(localY);
    if (draggingStartRef.current !== null && index !== draggingStartRef.current) {
      didDragBrushRef.current = true;
      setBrush({ start: draggingStartRef.current, end: index });
    }
  };

  const handlePointerUp = () => {
    if (!interactive) return;
    const started = draggingStartRef.current;
    draggingStartRef.current = null;
    if (started !== null && !didDragBrushRef.current) {
      if (brush) setBrush(null);
      else if (range !== 'year' && onDrilldownDate && points[started]) onDrilldownDate(points[started].date);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<SVGSVGElement>) => {
    if (!interactive) return;
    let next = activeIndex ?? 0;
    if (event.key === 'ArrowRight') next += 1;
    else if (event.key === 'ArrowLeft') next -= 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = points.length - 1;
    else if (event.key === 'Enter' && activePoint && range !== 'year' && onDrilldownDate) {
      event.preventDefault();
      onDrilldownDate(activePoint.date);
      return;
    } else if (event.key === 'Escape') {
      setActiveIndex(null);
      setBrush(null);
      return;
    } else return;
    event.preventDefault();
    setActiveIndex(Math.max(0, Math.min(points.length - 1, next)));
  };

  const brushSummary = useMemo<BrushSummaryData | null>(() => {
    if (!brush || !points.length) return null;
    const start = Math.min(brush.start, brush.end);
    const end = Math.max(brush.start, brush.end);
    const slice = points.slice(start, end + 1);
    if (slice.length < 2) return null;
    const expense = slice.reduce((sum, item) => sum + item.expense, 0);
    const income = slice.reduce((sum, item) => sum + item.income, 0);
    return { from: slice[0].date, to: slice[slice.length - 1].date, count: slice.length, expense, income, net: income - expense, dailyAvg: expense / slice.length, slice };
  }, [brush, points]);

  const activeAnnotation = activeIndex !== null && showAnnotations
    ? annotations.find((item) => item.index === activeIndex) ?? null
    : null;
  const focusedTotal = focusedCategory ? (categoryTotals.get(focusedCategory) ?? 0) : 0;
  const focusedShare = displayedChart && displayedChart.totalExpense > 0 ? (focusedTotal / displayedChart.totalExpense) * 100 : 0;
  const periodKey = `${range}:${offset}`;

  return (
    <section className={styles.section} aria-labelledby={titleId} aria-busy={pending}>
      <div className={styles.heading}>
        <div>
          <div className={styles.titleRow}>
            <h2 id={titleId}>收支趋势</h2>
            {isWealthMode ? (
              <div className={styles.microToggles}>
                <button type="button" className={`${styles.scaleBadge} ${showMa ? styles.scaleBadgeActive : ''}`}
                  aria-pressed={showMa} onClick={() => setShowMa((prev) => !prev)} title={`显隐 ${series.maWindow} 期资产移动均线`}>
                  MA{series.maWindow}
                </button>
                {annotations.length > 0 && (
                  <button type="button" className={`${styles.scaleBadge} ${showAnnotations ? styles.scaleBadgeActive : ''}`}
                    aria-pressed={showAnnotations} onClick={() => setShowAnnotations((prev) => !prev)} title="显隐关键波动拐点标注">
                    拐点
                  </button>
                )}
              </div>
            ) : isOutlier ? (
              <button type="button" className={`${styles.scaleBadge} ${isEnhanced ? styles.scaleBadgeActive : ''}`}
                onClick={() => setIsManualEnhanced((prev) => (prev === null ? !isOutlier : !prev))}
                title={isEnhanced ? '当前已开启对比增强，小额起伏更清晰；点击切换为普通刻度' : '当前为标准刻度；点击开启对比增强'}>
                {isEnhanced ? '已增强小额对比' : '标准刻度'}
              </button>
            ) : null}
          </div>
          <p>
            {displayedChart ? `${displayedChart.from.replaceAll('-', '/')} — ${displayedChart.to.replaceAll('-', '/')}` : RANGE_OPTIONS.find((option) => option.value === range)?.label ?? '今日'}
            {' · '}{range === 'year' ? '按月汇总' : '按日统计'}
            {isWealthMode && !series.anchoredToAssets && displayedChart ? ' · 相对净变动' : ''}
          </p>
        </div>

        <div className={styles.controls}>
          <div className={styles.modeSwitch} role="group" aria-label="图表视图模式">
            {MODE_OPTIONS.map((option) => (
              <button type="button" key={option.value} aria-pressed={mode === option.value}
                className={mode === option.value ? styles.modeActive : ''} onClick={() => setMode(option.value)}>
                {option.label}
              </button>
            ))}
          </div>
          {onOffsetChange && (
            <FinancePeriodNavigator
              range={range}
              offset={offset}
              from={displayedChart?.from}
              to={displayedChart?.to}
              disabled={pending}
              labelPrefix="趋势"
              onOffsetChange={onOffsetChange}
            />
          )}
          <div className={styles.rangeSwitch} role="group" aria-label="收支趋势时间范围">
            {RANGE_OPTIONS.map((option) => (
              <button type="button" key={option.value} aria-pressed={range === option.value}
                className={range === option.value ? styles.rangeActive : ''} onClick={() => onRangeChange(option.value)}>
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={styles.summary}>
        <dl className={styles.periodTotals}>
          <div><dt><i className={styles.expenseSwatch} />区间支出</dt><dd className={styles.expenseText}><AnimatedNumber key={periodKey} value={displayedChart?.totalExpense ?? 0} ready={Boolean(displayedChart)} fractionDigits={2} format={money} /></dd></div>
          <div><dt><i className={styles.incomeSwatch} />区间收入</dt><dd className={styles.incomeText}><AnimatedNumber key={periodKey} value={displayedChart?.totalIncome ?? 0} ready={Boolean(displayedChart)} fractionDigits={2} format={money} /></dd></div>
          <div><dt>区间结余</dt><dd><AnimatedNumber key={periodKey} value={displayedChart ? displayedChart.totalIncome - displayedChart.totalExpense : 0} ready={Boolean(displayedChart)} fractionDigits={2} format={money} /></dd></div>
        </dl>
        {displayedChart && hasData && (
          <PeriodNetWorthSummary series={series} isWealthMode={isWealthMode} />
        )}
      </div>

      {displayedChart && hasData && (
        <TerminalStatusStrip
          activePoint={activePoint}
          series={series}
          range={range}
          isWealthMode={isWealthMode}
          annotation={activeAnnotation}
          categoryColor={categoryColor}
          canDrilldown={Boolean(range !== 'year' && onDrilldownDate)}
          onDrilldown={onDrilldownDate}
        />
      )}

      {brushSummary && (
        <TrendBrushBar
          summary={brushSummary}
          range={range}
          onClear={() => setBrush(null)}
          onAnalyze={onAnalyzeWithAgent ? () => onAnalyzeWithAgent(buildFinanceAgentPrompt({
            fromDate: brushSummary.from, toDate: brushSummary.to, points: brushSummary.slice, range, focusCategory: focusedCategory,
          })) : undefined}
        />
      )}

      {focusedCategory && displayedChart && (
        <TrendFocusBar
          category={focusedCategory}
          color={categoryColor(focusedCategory)}
          total={focusedTotal}
          share={focusedShare}
          onClear={() => setFocusedCategory(null)}
          onAnalyze={onAnalyzeWithAgent ? () => onAnalyzeWithAgent(buildFinanceAgentPrompt({
            fromDate: displayedChart.from, toDate: displayedChart.to, points, range, focusCategory: focusedCategory,
          })) : undefined}
        />
      )}

      <div className={styles.chartHost} ref={hostRef}
        onPointerLeave={() => { setActiveIndex(null); setPointerY(null); draggingStartRef.current = null; }}
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setActiveIndex(null); }}>
        {width > 0 && !pending && !error && (
          <SpendingTrendCanvas
            hostRef={hostRef} width={width} height={height} range={range} mode={mode} series={series}
            categories={categories} categoryColor={categoryColor} focusedCategory={focusedCategory}
            hoveredCategory={hoveredCategory} activeIndex={activeIndex} pointerY={pointerY} brush={brush}
            showMa={showMa} showAnnotations={showAnnotations} annotations={annotations} isEnhanced={isEnhanced}
            helpId={helpId} interactive={interactive} onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onKeyDown={handleKeyDown}
            onFocus={() => { if (interactive) setActiveIndex((current) => current ?? 0); }}
          />
        )}
        {pending ? <div className={styles.loadingState}><ChartSkeleton label="正在更新收支趋势…" /></div>
          : error ? <div className={`${styles.state} ${styles.error}`} role="alert"><strong>收支趋势加载失败</strong><span>{error}</span><Button type="button" variant="outline" size="sm" onClick={onRetry}>重新加载趋势</Button></div>
            : !hasData && <div className={styles.state}><strong>这个区间还没有收支记录</strong><span>可切换至其他周期，或记一笔后在此查看资产 K 线与趋势。</span></div>}
      </div>

      {categories.length > 0 && (
        <div className={styles.legend} aria-label="支出分类图例">
          {categories.map((category) => {
            const isActive = focusedCategory === category;
            return (
              <span key={category} role="button" tabIndex={0} aria-pressed={isActive}
                className={`${styles.legendItem} ${isActive ? styles.legendItemActive : ''} ${focusedCategory && !isActive ? styles.legendItemDimmed : ''}`}
                onClick={() => setFocusedCategory(isActive ? null : category)}
                onMouseEnter={() => setHoveredCategory(category)}
                onMouseLeave={() => setHoveredCategory(null)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setFocusedCategory(isActive ? null : category); }
                }}>
                <svg className={styles.categoryMarker} viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="4" fill={categoryColor(category)} /></svg>
                {category}
              </span>
            );
          })}
        </div>
      )}

      <div className={styles.chartFooter}>
        <span>点击分类图例可点亮并聚焦曲线 · 拖拽画布可框选区间问 Agent</span>
        <span>悬停或方向键浏览 · Enter 查看当日流水</span>
      </div>
      <p className={styles.visuallyHidden} id={helpId}>
        支持资产 K 线、净值曲线与收支构成三种视图及历史周期翻页，底部副图展示现金流量能。聚焦图表后，可用左右方向键切换日期，Enter 查看当日流水，Home 和 End 跳至首尾，Escape 关闭明细或清除框选。
      </p>
    </section>
  );
};
