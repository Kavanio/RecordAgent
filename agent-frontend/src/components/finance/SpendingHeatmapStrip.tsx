import React, { useMemo, useState } from 'react';
import type { FinanceChartRange, FinanceExpenseChart } from '../../types/finance';
import { buildSpendingHeatmap, type HeatmapCell } from '../../features/finance/cashflowAnalytics';
import styles from './SpendingHeatmapStrip.module.css';

const money = (value: number) => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(value);

interface SpendingHeatmapStripProps {
  chart: FinanceExpenseChart | null;
  range: FinanceChartRange;
  selectedDate?: string | null;
  onSelectDate?: (date: string) => void;
  onDrilldownDate?: (date: string) => void;
}

/** 消费节律热力点阵与周几消费倾向条；点击格子同步锁定主图日期，再次点击或按 Enter 可下钻流水。 */
export const SpendingHeatmapStrip: React.FC<SpendingHeatmapStripProps> = ({
  chart,
  range,
  selectedDate = null,
  onSelectDate,
  onDrilldownDate,
}) => {
  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);
  const { cells, weekdays } = useMemo(() => buildSpendingHeatmap(chart), [chart]);

  if (!chart || range === 'year' || !cells.length) return null;

  const activeCell = hoveredCell ?? cells.find((item) => item.date === selectedDate) ?? null;
  const peakWeekday = weekdays.reduce((best, item) => (item.average > best.average ? item : best), weekdays[0]);

  return (
    <section className={styles.card} aria-label="消费节律热力">
      <div className={styles.header}>
        <div>
          <h3>消费节律</h3>
          <p>
            {activeCell
              ? `${activeCell.date.replaceAll('-', '/')} · 支出 ${money(activeCell.expense)}${activeCell.income > 0 ? ` · 收入 ${money(activeCell.income)}` : ''}`
              : peakWeekday && peakWeekday.average > 0
                ? `周${peakWeekday.label}日均支出最高（${money(peakWeekday.average)}）· 点击日期联动主图`
                : '按日展示支出强度与星期分布'}
          </p>
        </div>
        <div className={styles.scaleLegend} aria-hidden="true">
          <span>低</span>
          {[0, 1, 2, 3, 4].map((lv) => <i key={lv} className={styles.legendCell} data-level={lv} />)}
          <span>高</span>
        </div>
      </div>

      <div className={styles.body}>
        <div className={styles.matrix} role="grid" aria-label="每日消费强度点阵">
          {cells.map((cell) => {
            const isSelected = selectedDate === cell.date;
            return (
              <button
                key={cell.date}
                type="button"
                className={styles.cell}
                data-level={cell.level}
                data-selected={isSelected || undefined}
                aria-label={`${cell.date}，支出 ${money(cell.expense)}`}
                aria-pressed={isSelected}
                onMouseEnter={() => setHoveredCell(cell)}
                onMouseLeave={() => setHoveredCell(null)}
                onFocus={() => setHoveredCell(cell)}
                onBlur={() => setHoveredCell(null)}
                onClick={() => {
                  if (isSelected && onDrilldownDate) onDrilldownDate(cell.date);
                  else onSelectDate?.(cell.date);
                }}
              >
                <span>{cell.dayOfMonth}</span>
              </button>
            );
          })}
        </div>

        <div className={styles.weekdayRail} aria-label="星期日均支出倾向">
          {weekdays.map((day) => (
            <div
              key={day.weekday}
              className={styles.weekdayCol}
              title={`周${day.label} 日均支出 ${money(day.average)}`}
            >
              <div className={styles.weekdayTrack}>
                <span
                  className={styles.weekdayBar}
                  style={{ height: `${Math.max(day.average > 0 ? 12 : 4, Math.round(day.ratio * 100))}%` }}
                  data-peak={peakWeekday?.weekday === day.weekday && day.average > 0 ? 'true' : undefined}
                />
              </div>
              <span className={styles.weekdayLabel}>{day.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
