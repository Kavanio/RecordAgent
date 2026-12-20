import React, { useState } from 'react';
import type { FinanceChartRange, FinanceExpenseInsights } from '../../types/finance';
import { Button } from '../common/Button';
import { AccountCashflowChart } from './AccountCashflowChart';
import { ExpenseRankingChart } from './ExpenseRankingChart';
import { FinanceChartTabs } from './FinanceChartTabs';
import { FinancePeriodNavigator } from './FinancePeriodNavigator';
import styles from './ExpenseInsightsPanel.module.css';

const ranges: Array<{ value: FinanceChartRange; label: string; ariaLabel: string }> = [
  { value: 'week', label: '本周', ariaLabel: '分析本周' },
  { value: 'month', label: '本月', ariaLabel: '分析本月' },
  { value: 'year', label: '今年', ariaLabel: '分析今年' },
];

interface ExpenseInsightsPanelProps {
  insights: FinanceExpenseInsights | null;
  range: FinanceChartRange;
  offset?: number;
  loading: boolean;
  error: string | null;
  onRangeChange: (range: FinanceChartRange) => void;
  onOffsetChange?: (offset: number) => void;
  onRetry: () => void;
  categoryColors?: Record<string, string>;
  focusedCategory?: string | null;
  onSelectCategory?: (category: string) => void;
  onDrilldownDate?: (date: string) => void;
  onDrilldownCategory?: (category: string) => void;
}

/** 统一编排同一自然周期的账户收支与支出排行；支持历史周/月/年翻页，切换时隐藏旧周期数据。 */
export const ExpenseInsightsPanel: React.FC<ExpenseInsightsPanelProps> = ({
  insights,
  range,
  offset = 0,
  loading,
  error,
  onRangeChange,
  onOffsetChange,
  onRetry,
  categoryColors,
  focusedCategory,
  onSelectCategory,
  onDrilldownDate,
  onDrilldownCategory,
}) => {
  const [accountMode, setAccountMode] = useState<'expense' | 'income'>('expense');
  const [rankingMode, setRankingMode] = useState<'transactions' | 'categories'>('transactions');
  const visible = !loading && !error && insights?.range === range ? insights : null;
  return <section className={styles.section} aria-label="支出分析">
    <div className={styles.heading}>
      <div><h2>收支分析</h2><p>{visible ? `${visible.from.replaceAll('-', '.')} — ${visible.to.replaceAll('-', '.')}` : '按自然周、月、年查看账户收支与支出排行'}</p></div>
      <div className={styles.controls}>
        {onOffsetChange && (
          <FinancePeriodNavigator
            range={range}
            offset={offset}
            from={visible?.from}
            to={visible?.to}
            disabled={loading}
            labelPrefix="分析"
            onOffsetChange={onOffsetChange}
          />
        )}
        <FinanceChartTabs label="支出分析时间范围" value={range} options={ranges} onChange={onRangeChange} />
      </div>
    </div>
    {error ? <div className={styles.state} role="alert"><span>{error}</span><Button type="button" variant="ghost" size="sm" onClick={onRetry}>重新加载分析</Button></div> : <div className={styles.columns}>
      <AccountCashflowChart accounts={visible?.accounts ?? []} loading={!visible} mode={accountMode} onModeChange={setAccountMode} />
      <ExpenseRankingChart
        insights={visible}
        mode={rankingMode}
        onModeChange={setRankingMode}
        categoryColors={categoryColors}
        focusedCategory={focusedCategory}
        onSelectCategory={onSelectCategory}
        onDrilldownDate={onDrilldownDate}
        onDrilldownCategory={onDrilldownCategory}
      />
    </div>}
  </section>;
};
