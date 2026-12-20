import React, { useId, useLayoutEffect, useMemo } from 'react';
import { gsap } from 'gsap';
import type { FinanceChartRange } from '../../types/finance';
import type {
  ChartAnnotation,
  NetWorthPoint,
  NetWorthSeries,
  WealthChartMode,
} from '../../features/finance/wealthTerminalData';
import { createTrendScale, trendCeiling, trendTicks } from './spendingTrendData';
import { SpendingTrendMainLayer } from './SpendingTrendMainLayer';
import styles from './SpendingTrendChart.module.css';

const compactMoney = (value: number) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 10000) return `${sign}${Number((abs / 10000).toFixed(2))}万`;
  return `${sign}${Number(abs.toFixed(abs >= 100 ? 0 : 2))}`;
};

const dateLabel = (date: string, range: FinanceChartRange) => range === 'year'
  ? `${Number(date.slice(5, 7))}月`
  : `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;

export interface BrushSelection {
  start: number;
  end: number;
}

interface SpendingTrendCanvasProps {
  hostRef: React.RefObject<HTMLDivElement | null>;
  width: number; height: number; range: FinanceChartRange; mode: WealthChartMode;
  series: NetWorthSeries; categories: string[]; categoryColor: (category: string) => string;
  focusedCategory: string | null; hoveredCategory: string | null; activeIndex: number | null;
  pointerY: number | null; brush: BrushSelection | null; showMa: boolean; showAnnotations: boolean;
  annotations: ChartAnnotation[]; isEnhanced: boolean; helpId: string; interactive: boolean;
  onPointerDown: (event: React.PointerEvent<SVGSVGElement>) => void;
  onPointerMove: (event: React.PointerEvent<SVGSVGElement>) => void;
  onPointerUp: (event: React.PointerEvent<SVGSVGElement>) => void;
  onKeyDown: (event: React.KeyboardEvent<SVGSVGElement>) => void;
  onFocus: () => void;
}

/** 极简金融终端 SVG 画布：编排坐标轴、独立比例克制副图、主图层、磁吸十字准星与入场动效。 */
export const SpendingTrendCanvas: React.FC<SpendingTrendCanvasProps> = ({
  hostRef, width, height, range, mode, series, categories, categoryColor,
  focusedCategory, hoveredCategory, activeIndex, pointerY, brush, showMa, showAnnotations,
  annotations, isEnhanced, helpId, interactive,
  onPointerDown, onPointerMove, onPointerUp, onKeyDown, onFocus,
}) => {
  const barClipId = useId();
  const lineClipId = useId();
  const equityGradId = useId();
  const points = series.points;
  const spotlightCategory = hoveredCategory ?? focusedCategory;

  const isWealthMode = mode === 'candle' || mode === 'equity';
  const margin = isWealthMode
    ? { top: 18, right: 66, bottom: 28, left: 16 }
    : { top: 18, right: 16, bottom: 28, left: 58 };

  const plotWidth = Math.max(1, width - margin.left - margin.right);
  const totalPlotHeight = height - margin.top - margin.bottom;
  const mainHeight = isWealthMode ? Math.round(totalPlotHeight * 0.68) : totalPlotHeight;
  const volumeGap = isWealthMode ? 18 : 0;
  const volumeTop = margin.top + mainHeight + volumeGap;
  const volumeHeight = isWealthMode ? Math.max(36, totalPlotHeight - mainHeight - volumeGap) : 0;

  const step = plotWidth / Math.max(1, points.length);
  const x = (index: number) => margin.left + step * (index + 0.5);
  const barWidth = Math.min(26, Math.max(4, step * 0.54));
  const candleWidth = Math.min(20, Math.max(4, step * 0.46));

  const assetBounds = useMemo(() => {
    const rawMin = series.projectedEndAssets !== null && mode === 'equity'
      ? Math.min(series.minAsset, series.projectedEndAssets)
      : series.minAsset;
    const rawMax = series.projectedEndAssets !== null && mode === 'equity'
      ? Math.max(series.maxAsset, series.projectedEndAssets)
      : series.maxAsset;
    const span = rawMax - rawMin;
    const pad = span > 0 ? span * 0.14 : Math.max(50, Math.abs(rawMax) * 0.08);
    const min = rawMin - pad;
    const max = rawMax + pad;
    const ticks = [0, 0.33, 0.67, 1].map((ratio) => ({ ratio, value: min + (max - min) * ratio }));
    return { min, max, ticks };
  }, [mode, series.maxAsset, series.minAsset, series.projectedEndAssets]);

  const yAsset = (value: number) => {
    const span = Math.max(0.01, assetBounds.max - assetBounds.min);
    const ratio = (value - assetBounds.min) / span;
    return margin.top + mainHeight * (1 - Math.max(0, Math.min(1, ratio)));
  };

  const cashflowAmounts = useMemo(
    () => points.flatMap((point) => [point.expense, point.income]),
    [points],
  );
  const cashflowCeiling = useMemo(() => trendCeiling(Math.max(0, ...cashflowAmounts)), [cashflowAmounts]);
  const cashflowScale = useMemo(() => createTrendScale(cashflowCeiling, isEnhanced), [cashflowCeiling, isEnhanced]);
  const yCashflow = (amount: number) => margin.top + totalPlotHeight * (1 - cashflowScale.map(amount));

  // 副图支出与收入各自独立定标，防止大额入账压扁日常消费柱，并严格限幅在副图槽内。
  const expenseCeiling = useMemo(() => Math.max(1, ...points.map((point) => point.expense)), [points]);
  const incomeCeiling = useMemo(() => Math.max(1, ...points.map((point) => point.income)), [points]);
  const yVolumeExpense = (amount: number) => {
    const ratio = Math.max(0, Math.min(1, amount / expenseCeiling));
    return volumeTop + volumeHeight * (1 - ratio * 0.88);
  };
  const yVolumeIncome = (amount: number) => {
    const ratio = Math.max(0, Math.min(1, amount / incomeCeiling));
    return volumeTop + volumeHeight * (1 - ratio * 0.88);
  };

  const focusCategoryPath = useMemo(() => {
    if (!spotlightCategory || !points.length) return '';
    const values = points.map((p) => p.categories.find((c) => c.category === spotlightCategory)?.amount ?? 0);
    const maxVal = Math.max(1, ...values);
    return values.map((val, i) => {
      const px = margin.left + step * (i + 0.5);
      const py = isWealthMode
        ? margin.top + mainHeight * (1 - (val / maxVal) * 0.72)
        : margin.top + totalPlotHeight * (1 - cashflowScale.map(val));
      return `${i ? 'L' : 'M'} ${px} ${py}`;
    }).join(' ');
  }, [spotlightCategory, points, isWealthMode, mainHeight, margin.left, margin.top, step, totalPlotHeight, cashflowScale]);

  const equityStroke = series.periodDelta >= 0 ? '#059669' : '#111827';
  const activePoint: NetWorthPoint | null = activeIndex !== null ? points[activeIndex] ?? null : null;
  const brushBounds = brush ? { min: Math.min(brush.start, brush.end), max: Math.max(brush.start, brush.end) } : null;

  const crosshairY = interactive && activeIndex !== null && activePoint
    ? (pointerY !== null && pointerY >= margin.top && pointerY <= margin.top + (isWealthMode ? mainHeight : totalPlotHeight)
      ? pointerY
      : (isWealthMode ? yAsset(activePoint.close) : yCashflow(activePoint.expense)))
    : null;

  const crosshairValue = crosshairY === null ? null : isWealthMode
    ? assetBounds.min + (assetBounds.max - assetBounds.min) * Math.max(0, Math.min(1, 1 - (crosshairY - margin.top) / Math.max(1, mainHeight)))
    : (cashflowScale.isEnhanced
      ? Math.pow(Math.max(0, Math.min(1, 1 - (crosshairY - margin.top) / Math.max(1, totalPlotHeight))), 2) * cashflowCeiling
      : Math.max(0, Math.min(1, 1 - (crosshairY - margin.top) / Math.max(1, totalPlotHeight))) * cashflowCeiling);

  const annotationMap = useMemo(() => {
    const map = new Map<number, ChartAnnotation>();
    annotations.forEach((item) => map.set(item.index, item));
    return map;
  }, [annotations]);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || !points.length || width <= 0) return;
    const bars = host.querySelectorAll<SVGRectElement>('[data-finance-bar-reveal]');
    bars.forEach((bar) => {
      bar.setAttribute('y', bar.dataset.financeBarTop!);
      bar.setAttribute('height', bar.dataset.financeBarHeight!);
    });
    const reveal = host.querySelector<SVGRectElement>('[data-finance-line-reveal]');
    reveal?.setAttribute('width', String(plotWidth + 16));

    const media = gsap.matchMedia();
    media.add('(prefers-reduced-motion: no-preference)', () => {
      bars.forEach((bar, index) => {
        const top = Number(bar.dataset.financeBarTop);
        const barHeight = Number(bar.dataset.financeBarHeight);
        gsap.fromTo(bar, { attr: { y: top + barHeight, height: 0 } }, {
          attr: { y: top, height: barHeight },
          duration: 0.45,
          delay: index * 0.01,
          ease: 'power2.out',
        });
      });
      if (reveal) {
        gsap.fromTo(reveal, { attr: { width: 0 } }, {
          attr: { width: plotWidth + 16 },
          duration: 0.68,
          ease: 'power2.inOut',
        });
      }
    }, host);
    return () => media.revert();
  }, [hostRef, points, width, plotWidth, mode, isEnhanced]);

  return (
    <svg
      width="100%"
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="group"
      tabIndex={interactive ? 0 : -1}
      aria-label="收支趋势图"
      aria-describedby={helpId}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
    >
      <defs>
        <linearGradient id={equityGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={equityStroke} stopOpacity="0.14" />
          <stop offset="100%" stopColor={equityStroke} stopOpacity="0" />
        </linearGradient>
        <clipPath id={lineClipId}>
          <rect data-finance-line-reveal x={margin.left - 6} y={0} width={plotWidth + 16} height={height} />
        </clipPath>
      </defs>

      {isWealthMode ? (
        <g aria-hidden="true">
          {assetBounds.ticks.map((tick) => {
            const lineY = margin.top + mainHeight * (1 - tick.ratio);
            return (
              <g key={tick.ratio}>
                <line x1={margin.left} x2={width - margin.right} y1={lineY} y2={lineY} className={styles.gridLine} />
                <text x={width - margin.right + 8} y={lineY + 3} textAnchor="start" className={styles.axisLabel}>
                  {compactMoney(tick.value)}
                </text>
              </g>
            );
          })}
          <line x1={margin.left} x2={width - margin.right} y1={volumeTop - 6} y2={volumeTop - 6} className={styles.baseline} />
          <text x={margin.left} y={volumeTop + 6} className={styles.subChartLabel}>现金流量能</text>
        </g>
      ) : (
        <g aria-hidden="true">
          {cashflowScale.ticks.map((tick) => {
            const lineY = margin.top + totalPlotHeight * (1 - tick.ratio);
            return (
              <g key={tick.ratio}>
                <line x1={margin.left} x2={width - margin.right} y1={lineY} y2={lineY} className={tick.ratio === 0 ? styles.baseline : styles.gridLine} />
                <text x={margin.left - 10} y={lineY + 3} textAnchor="end" className={styles.axisLabel}>
                  {compactMoney(tick.value)}{tick.ratio === 1 ? '元' : ''}
                </text>
              </g>
            );
          })}
        </g>
      )}

      {brushBounds && (
        <rect
          x={x(brushBounds.min) - step / 2}
          y={margin.top}
          width={(brushBounds.max - brushBounds.min + 1) * step}
          height={totalPlotHeight}
          rx={6}
          className={styles.brushRegion}
          aria-hidden="true"
        />
      )}

      <g aria-hidden="true">
        {points.map((point, index) => {
          let accumulated = 0;
          const segments = [...point.categories]
            .filter((item) => item.amount > 0)
            .sort((a, b) => categories.indexOf(a.category) - categories.indexOf(b.category));
          const total = segments.reduce((sum, item) => sum + item.amount, 0);
          const barBase = isWealthMode ? volumeTop + volumeHeight : yCashflow(0);
          const barTop = isWealthMode ? yVolumeExpense(total) : yCashflow(total);
          const barHeight = Math.max(0, barBase - barTop);
          const isDayLit = activeIndex === index
            || Boolean(spotlightCategory && segments.some((s) => s.category === spotlightCategory))
            || (brushBounds !== null && index >= brushBounds.min && index <= brushBounds.max);
          const isDimmed = (activeIndex !== null && activeIndex !== index && !brushBounds)
            || (brushBounds !== null && (index < brushBounds.min || index > brushBounds.max));
          const volumeClass = isWealthMode
            ? (isDayLit ? styles.volumeBarLit : isDimmed ? styles.barDimmed : styles.volumeBarMuted)
            : (isDimmed ? styles.barDimmed : styles.bar);
          const incomeTop = isWealthMode && point.income > 0 ? yVolumeIncome(point.income) : barBase;
          const incomeBarH = Math.max(0, barBase - incomeTop);

          return (
            <g key={point.date} className={volumeClass}>
              <defs>
                <clipPath id={`${barClipId}-${index}`}>
                  <rect
                    x={x(index) - barWidth / 2}
                    y={barTop}
                    data-finance-bar-reveal
                    data-finance-bar-top={barTop}
                    data-finance-bar-height={barHeight}
                    width={barWidth}
                    height={barHeight}
                    rx={Math.min(3, barWidth / 4)}
                  />
                </clipPath>
              </defs>
              <g clipPath={`url(#${barClipId}-${index})`}>
                {segments.map((item) => {
                  const prev = accumulated;
                  accumulated += item.amount;
                  const segTop = isWealthMode ? yVolumeExpense(accumulated) : yCashflow(accumulated);
                  const segBottom = isWealthMode ? yVolumeExpense(prev) : yCashflow(prev);
                  const segHeight = Math.max(0, segBottom - segTop);
                  const mutedByFilter = Boolean(spotlightCategory && spotlightCategory !== item.category);
                  return (
                    <rect
                      key={item.category}
                      x={x(index) - barWidth / 2}
                      y={segTop}
                      width={barWidth}
                      height={segHeight}
                      fill={categoryColor(item.category)}
                      fillOpacity={mutedByFilter ? 0.14 : 0.92}
                      data-finance-category={item.category}
                    />
                  );
                })}
              </g>
              {/* 副图内柔和翡翠绿收入细柱，严密限制在副图底槽内不越界 */}
              {isWealthMode && incomeBarH > 0 && (
                <rect
                  x={x(index) + barWidth / 2 + 1.5}
                  y={incomeTop}
                  width={3}
                  height={Math.max(3, incomeBarH)}
                  rx={1.5}
                  className={styles.volumeIncomeBar}
                />
              )}
            </g>
          );
        })}
      </g>

      <SpendingTrendMainLayer
        mode={mode}
        series={series}
        points={points}
        width={width}
        marginLeft={margin.left}
        marginRight={margin.right}
        marginTop={margin.top}
        mainHeight={mainHeight}
        candleWidth={candleWidth}
        x={x}
        yAsset={yAsset}
        yCashflow={yCashflow}
        activeIndex={activeIndex}
        brushBounds={brushBounds}
        showMa={showMa}
        showAnnotations={showAnnotations}
        annotations={annotations}
        spotlightCategory={spotlightCategory}
        focusCategoryPath={focusCategoryPath}
        categoryColor={categoryColor}
        lineClipId={lineClipId}
        equityGradId={equityGradId}
        equityStroke={equityStroke}
      />

      {interactive && activePoint && activeIndex !== null && (
        <g aria-hidden="true">
          <line x1={x(activeIndex)} x2={x(activeIndex)} y1={margin.top} y2={height - margin.bottom} className={styles.cursorLine} />
          {crosshairY !== null && (
            <line x1={margin.left} x2={width - margin.right} y1={crosshairY} y2={crosshairY} className={styles.cursorLine} />
          )}
          {crosshairY !== null && crosshairValue !== null && isWealthMode && (
            <g transform={`translate(${width - margin.right + 2}, ${crosshairY - 9})`}>
              <rect x={0} y={0} width={58} height={18} rx={4} className={styles.axisBadgeBg} />
              <text x={29} y={12} textAnchor="middle" className={styles.axisBadgeText}>{compactMoney(crosshairValue)}</text>
            </g>
          )}
          <g transform={`translate(${Math.max(margin.left, Math.min(width - margin.right - 46, x(activeIndex) - 23))}, ${height - margin.bottom + 4})`}>
            <rect x={0} y={0} width={46} height={18} rx={4} className={styles.axisBadgeBg} />
            <text x={23} y={12} textAnchor="middle" className={styles.axisBadgeText}>{dateLabel(activePoint.date, range)}</text>
          </g>
          {annotationMap.has(activeIndex) && isWealthMode && showAnnotations && (
            <text
              x={Math.max(margin.left + 44, Math.min(width - margin.right - 44, x(activeIndex)))}
              y={margin.top - 4}
              textAnchor="middle"
              className={styles.annotationInlineTag}
            >
              {annotationMap.get(activeIndex)!.badge}
            </text>
          )}
        </g>
      )}

      {trendTicks(points.length, plotWidth).map((index) => (
        <text
          key={points[index].date}
          x={x(index)}
          y={height - 9}
          textAnchor="middle"
          className={activeIndex === index ? styles.axisLabelHidden : styles.axisLabel}
        >
          {dateLabel(points[index].date, range)}
        </text>
      ))}
    </svg>
  );
};
