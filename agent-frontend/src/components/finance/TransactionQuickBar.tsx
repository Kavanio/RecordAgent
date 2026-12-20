import React, { useMemo } from 'react';
import { CornerDownLeft, Sparkles, X } from 'lucide-react';
import { parseQuickEntry, type QuickEntryParseResult } from '../../features/finance/quickEntry';
import type { FinanceAccount, FinanceTransaction } from '../../types/finance';
import styles from './TransactionQuickBar.module.css';

interface TransactionQuickBarProps {
  value: string;
  onChange: (value: string) => void;
  accounts: FinanceAccount[];
  expenseCategories: readonly string[];
  incomeCategories: readonly string[];
  recentTransactions?: readonly FinanceTransaction[];
  disabled?: boolean;
  onApply: (parsed: QuickEntryParseResult) => void;
  onApplyAndSubmit?: (parsed: QuickEntryParseResult) => void;
}

function formatShortMoney(amount: number): string {
  return `¥${amount.toLocaleString('zh-CN', { minimumFractionDigits: amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** 顶部一句话速记输入栏：本地规则实时拆解日期、账户、分类、说明与算术金额。 */
export const TransactionQuickBar: React.FC<TransactionQuickBarProps> = ({
  value,
  onChange,
  accounts,
  expenseCategories,
  incomeCategories,
  recentTransactions,
  disabled = false,
  onApply,
  onApplyAndSubmit,
}) => {
  const parsed = useMemo(
    () => parseQuickEntry(value, { accounts, expenseCategories, incomeCategories, recentTransactions }),
    [value, accounts, expenseCategories, incomeCategories, recentTransactions],
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    if (!parsed.matched) return;
    event.preventDefault();
    event.stopPropagation();
    if ((event.metaKey || event.ctrlKey) && onApplyAndSubmit) {
      onApplyAndSubmit(parsed);
      return;
    }
    onApply(parsed);
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.inputRow}>
        <Sparkles size={14} className={styles.icon} aria-hidden="true" />
        <input
          type="text"
          className={styles.input}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          aria-label="一句话速记"
          placeholder="一句话速记：如「昨天 微信 午饭 28.5」或「咖啡 18+12」，回车填入"
        />
        {value && (
          <button
            type="button"
            className={styles.clearBtn}
            onClick={() => onChange('')}
            disabled={disabled}
            aria-label="清空速记"
            title="清空速记"
          >
            <X size={12} />
          </button>
        )}
        {parsed.matched && (
          <button
            type="button"
            className={styles.applyBtn}
            onClick={() => onApply(parsed)}
            disabled={disabled}
          >
            <span>填入</span>
            <CornerDownLeft size={11} aria-hidden="true" />
          </button>
        )}
      </div>
      {parsed.matched && (
        <div className={styles.previewRow} role="status" aria-live="polite">
          <span className={styles.previewHint}>识别结果</span>
          {parsed.entryType && (
            <span className={`${styles.chip} ${parsed.entryType === 'income' ? styles.chipIncome : styles.chipExpense}`}>
              {parsed.entryType === 'income' ? '收入' : '支出'}
            </span>
          )}
          {parsed.amount !== undefined && (
            <span className={`${styles.chip} ${styles.chipStrong}`}>
              {formatShortMoney(parsed.amount)}
              {parsed.amountExpression ? ` (${parsed.amountExpression})` : ''}
            </span>
          )}
          {parsed.accountName && <span className={styles.chip}>{parsed.accountName}</span>}
          {parsed.category && <span className={styles.chip}>{parsed.category}</span>}
          {parsed.note && <span className={styles.chip}>「{parsed.note}」</span>}
          {parsed.dateLabel && <span className={styles.chip}>{parsed.dateLabel}</span>}
          {parsed.time && <span className={styles.chip}>{parsed.time}</span>}
        </div>
      )}
    </div>
  );
};
