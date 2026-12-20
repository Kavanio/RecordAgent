import React from 'react';
import type {
  ChartAnnotation,
  NetWorthPoint,
  NetWorthSeries,
  WealthChartMode,
} from '../../features/finance/wealthTerminalData';
import styles from './SpendingTrendChart.module.css';

const compactPrice = (value: number) => {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 10000) return `${sign}${Number((abs / 10000).toFixed(2))}万`;
  return `${sign}${Math.round(abs).toLocaleString('zh-CN')}`;
};

interface SpendingTrendMainLayerProps {
  mode: WealthChartMode;
  series: NetWorthSeries;
  points: NetWorthPoint[];
  width: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  mainHeight: number;
  candleWidth: number;
  x: (index: number) => number;
  yAsset: (value: number) => number;
  yCashflow: (amount: number) => number;
  activeIndex: number | null;
  brushBounds: { min: number; max: number } | null;
  showMa: boolean;
  showAnnotations: boolean;
  annotations: ChartAnnotation[];
  spotlightCategory: string | null;
  focusCategoryPath: string;
  categoryColor: (category: string) => string;
  lineClipId: string;
  equityGradId: string;
  equityStroke: string;
}

/** 趋势图 SVG 主图层：渲染资产 K 线、净值曲线、现价参考线、MA 末端微标、聚焦曲线与拐点微光点。 */
export const SpendingTrendMainLayer: React.FC<SpendingTrendMainLayerProps> = ({
  mode,
  series,
  points,
  width,
  marginLeft,
  marginRight,
  marginTop,
  mainHeight,
  candleWidth,
  x,
  yAsset,
  yCashflow,
  activeIndex,
  brushBounds,
  showMa,
  showAnnotations,
  annotations,
  spotlightCategory,
  focusCategoryPath,
  categoryColor,
  lineClipId,
  equityGradId,
  equityStroke,
}) => {
  const isWealthMode = mode === 'candle' || mode === 'equity';
  const closeLinePath = points.map((p, i) => `${i ? 'L' : 'M'} ${x(i)} ${yAsset(p.close)}`).join(' ');
  const maLinePath = points.map((p, i) => `${i ? 'L' : 'M'} ${x(i)} ${yAsset(p.ma)}`).join(' ');
  const equityAreaPath = points.length
    ? `${closeLinePath} L ${x(points.length - 1)} ${marginTop + mainHeight} L ${x(0)} ${marginTop + mainHeight} Z`
    : '';
  const cashflowExpensePath = points.map((p, i) => `${i ? 'L' : 'M'} ${x(i)} ${yCashflow(p.expense)}`).join(' ');
  const cashflowIncomePath = points.map((p, i) => `${i ? 'L' : 'M'} ${x(i)} ${yCashflow(p.income)}`).join(' ');

  const lastPoint = points.length > 0 ? points[points.length - 1] : null;
  const lastCloseY = lastPoint ? yAsset(lastPoint.close) : null;
  const lastMaY = lastPoint ? yAsset(lastPoint.ma) : null;
  // 若 MA 末端与最新收盘线靠得太近，轻轻错开垂直位置避免文字重叠
  const maTagY = lastMaY !== null && lastCloseY !== null && Math.abs(lastMaY - lastCloseY) < 15
    ? (lastMaY >= lastCloseY ? lastCloseY + 15 : lastCloseY - 15)
    : lastMaY;

  return (
    <>
      {/* 专业盘面灵魂锚点：横贯全图的最新收盘总资产参考虚线 + 右侧高亮现价胶囊 */}
      {isWealthMode && lastPoint && lastCloseY !== null && (
        <g aria-hidden="true" className={activeIndex !== null ? styles.lastPriceMuted : styles.lastPriceGroup}>
          <line
            x1={marginLeft}
            x2={width - marginRight}
            y1={lastCloseY}
            y2={lastCloseY}
            className={styles.lastPriceLine}
          />
          {activeIndex === null && (
            <g transform={`translate(${width - marginRight + 2}, ${lastCloseY - 9})`}>
              <rect x={0} y={0} width={58} height={18} rx={4} className={styles.lastPriceBadgeBg} />
              <text x={29} y={12} textAnchor="middle" className={styles.lastPriceBadgeText}>
                {compactPrice(lastPoint.close)}
              </text>
            </g>
          )}
        </g>
      )}

      <g clipPath={`url(#${lineClipId})`} aria-hidden="true">
        {mode === 'candle' && points.map((point, index) => {
          const cx = x(index);
          const yOpen = yAsset(point.open);
          const yClose = yAsset(point.close);
          const yHigh = yAsset(point.high);
          const yLow = yAsset(point.low);
          const bodyTop = Math.min(yOpen, yClose);
          const bodyHeight = Math.max(2, Math.abs(yClose - yOpen));
          const isFlat = Math.abs(point.delta) < 0.01 && point.income === 0 && point.expense === 0;
          const isUp = point.delta >= 0;
          const isActive = activeIndex === index;
          const isDimmed = (activeIndex !== null && !isActive && !brushBounds)
            || (brushBounds !== null && (index < brushBounds.min || index > brushBounds.max));

          return (
            <g
              key={point.date}
              data-finance-candle={point.date}
              className={isDimmed ? styles.candleDimmed : styles.candle}
            >
              <line
                x1={cx}
                x2={cx}
                y1={yHigh}
                y2={yLow}
                className={isFlat ? styles.wickFlat : isUp ? styles.wickUp : styles.wickDown}
              />
              {isFlat ? (
                <line
                  x1={cx - candleWidth / 2}
                  x2={cx + candleWidth / 2}
                  y1={yClose}
                  y2={yClose}
                  className={styles.dojiLine}
                />
              ) : (
                <rect
                  x={cx - candleWidth / 2}
                  y={bodyTop}
                  width={candleWidth}
                  height={bodyHeight}
                  rx={Math.min(2.5, candleWidth / 4)}
                  className={isUp ? styles.candleUp : styles.candleDown}
                  data-active={isActive || undefined}
                />
              )}
            </g>
          );
        })}

        {mode === 'equity' && points.length > 0 && (
          <>
            <path d={equityAreaPath} fill={`url(#${equityGradId})`} />
            <path d={closeLinePath} className={styles.equityLine} style={{ stroke: equityStroke }} />
            {series.projectedEndAssets !== null && points.length > 1 && (
              <line
                x1={x(points.length - 1)}
                y1={yAsset(points[points.length - 1].close)}
                x2={width - marginRight - 2}
                y2={yAsset(series.projectedEndAssets)}
                className={styles.projectionLine}
              />
            )}
            {points.map((point, index) => (points.length <= 12 || activeIndex === index) && (
              <circle
                key={point.date}
                cx={x(index)}
                cy={yAsset(point.close)}
                r={activeIndex === index ? 4.2 : 2.5}
                className={styles.equityPoint}
                style={{ stroke: equityStroke }}
              />
            ))}
          </>
        )}

        {isWealthMode && showMa && points.length > 1 && (
          <path d={maLinePath} className={styles.maLine} />
        )}

        {mode === 'cashflow' && points.length > 0 && (
          <>
            <path d={cashflowExpensePath} className={styles.expenseLine} />
            <path d={cashflowIncomePath} className={styles.incomeLine} />
            {points.map((point, index) => (points.length <= 12 || activeIndex === index) && (
              <g key={point.date}>
                <circle cx={x(index)} cy={yCashflow(point.expense)} r={activeIndex === index ? 4 : 2.5} className={styles.expensePoint} />
                <rect
                  x={x(index) - (activeIndex === index ? 3.5 : 2)}
                  y={yCashflow(point.income) - (activeIndex === index ? 3.5 : 2)}
                  width={activeIndex === index ? 7 : 4}
                  height={activeIndex === index ? 7 : 4}
                  className={styles.incomePoint}
                />
              </g>
            ))}
          </>
        )}

        {spotlightCategory && focusCategoryPath && (
          <path
            d={focusCategoryPath}
            className={styles.focusCategoryLine}
            style={{ stroke: categoryColor(spotlightCategory) }}
          />
        )}
      </g>

      {/* MA 均线末端直接标注名称与数值，一眼看懂平滑虚线含义 */}
      {isWealthMode && showMa && points.length > 1 && lastPoint && maTagY !== null && activeIndex === null && (
        <text
          x={width - marginRight - 4}
          y={Math.max(marginTop + 10, Math.min(marginTop + mainHeight - 4, maTagY - 5))}
          textAnchor="end"
          className={styles.maEndLabel}
          aria-hidden="true"
        >
          MA{series.maWindow} {compactPrice(lastPoint.ma)}
        </text>
      )}

      {isWealthMode && showAnnotations && (
        <g aria-hidden="true">
          {annotations.map((ann) => {
            const point = points[ann.index];
            if (!point) return null;
            const cx = x(ann.index);
            const cy = Math.max(marginTop + 6, yAsset(point.high) - 10);
            const isSelected = activeIndex === ann.index;
            return (
              <g key={`${ann.kind}-${ann.date}`} className={styles.annotationMarker} data-kind={ann.kind}>
                <circle cx={cx} cy={cy} r={isSelected ? 7.5 : 5.5} className={styles.annotationHalo} />
                <circle cx={cx} cy={cy} r={2.8} className={styles.annotationDot} />
              </g>
            );
          })}
        </g>
      )}
    </>
  );
};
