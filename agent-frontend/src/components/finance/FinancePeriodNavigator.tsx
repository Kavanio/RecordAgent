import React from 'react';
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react';
import type { FinanceChartRange } from '../../types/finance';
import styles from './FinancePeriodNavigator.module.css';

interface FinancePeriodNavigatorProps {
  range: FinanceChartRange;
  offset: number;
  from?: string;
  to?: string;
  disabled?: boolean;
  labelPrefix?: string;
  onOffsetChange: (nextOffset: number) => void;
}

const unitName = (range: FinanceChartRange) => (
  range === 'week' ? '周' : range === 'year' ? '年' : '月'
);

const currentButtonLabel = (range: FinanceChartRange) => (
  range === 'week' ? '回本周' : range === 'year' ? '回今年' : '回本月'
);

function formatPeriodBadge(range: FinanceChartRange, offset: number, from?: string, to?: string): string {
  if (from && to) {
    if (range === 'year') return `${from.slice(0, 4)}年`;
    if (range === 'month') return `${from.slice(0, 4)}年${Number(from.slice(5, 7))}月`;
    return `${Number(from.slice(5, 7))}/${Number(from.slice(8))}–${Number(to.slice(5, 7))}/${Number(to.slice(8))}`;
  }
  if (offset === 0) return range === 'week' ? '本周' : range === 'year' ? '今年' : '本月';
  return `${Math.abs(offset)}${unitName(range)}前`;
}

/** 极简周期翻页器：支持按周、月、年回看历史周期，并提供一键回到当前周期。 */
export const FinancePeriodNavigator: React.FC<FinancePeriodNavigatorProps> = ({
  range,
  offset,
  from,
  to,
  disabled = false,
  labelPrefix = '',
  onOffsetChange,
}) => {
  const unit = unitName(range);
  const canGoPrev = offset > -120 && !disabled;
  const canGoNext = offset < 0 && !disabled;

  return (
    <div className={styles.navigator} role="group" aria-label={`${labelPrefix}周期翻页`}>
      <button
        type="button"
        className={styles.stepButton}
        disabled={!canGoPrev}
        onClick={() => onOffsetChange(offset - 1)}
        aria-label={`${labelPrefix}上一${unit}`}
        title={`上一${unit}`}
      >
        <CaretLeftIcon size={12} weight="bold" aria-hidden="true" />
      </button>
      <span className={styles.periodLabel} title={from && to ? `${from} 至 ${to}` : undefined}>
        {formatPeriodBadge(range, offset, from, to)}
      </span>
      <button
        type="button"
        className={styles.stepButton}
        disabled={!canGoNext}
        onClick={() => onOffsetChange(Math.min(0, offset + 1))}
        aria-label={`${labelPrefix}下一${unit}`}
        title={canGoNext ? `下一${unit}` : `已是当前${unit}`}
      >
        <CaretRightIcon size={12} weight="bold" aria-hidden="true" />
      </button>
      {offset < 0 && (
        <button
          type="button"
          className={styles.resetButton}
          disabled={disabled}
          onClick={() => onOffsetChange(0)}
          aria-label={`${labelPrefix}${currentButtonLabel(range)}`}
        >
          {currentButtonLabel(range)}
        </button>
      )}
    </div>
  );
};
