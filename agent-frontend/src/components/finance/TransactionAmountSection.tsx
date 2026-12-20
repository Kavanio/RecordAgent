import React from 'react';
import { AlertCircle, ArrowRight } from 'lucide-react';
import type { AmountEvalResult } from '../../features/finance/amountExpression';
import type { FinanceAccount } from '../../types/finance';
import styles from './TransactionModal.module.css';

function money(value: number): string {
  return new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(value);
}

interface TransactionAmountSectionProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  entryType: 'expense' | 'income';
  amountInput: string;
  amountEval: AmountEvalResult;
  selectedAccount: FinanceAccount | null;
  projectedBalance: number | null;
  isInsufficient: boolean;
  fallbackAccount: FinanceAccount | null;
  disabled: boolean;
  onChangeAmount: (next: string) => void;
  onSettleExpression: () => void;
  onSwitchAccount: (accountId: string) => void;
}

/** 金额输入、算术表达式实时预览与账户余额变动预警区。 */
export const TransactionAmountSection: React.FC<TransactionAmountSectionProps> = ({
  inputRef,
  entryType,
  amountInput,
  amountEval,
  selectedAccount,
  projectedBalance,
  isInsufficient,
  fallbackAccount,
  disabled,
  onChangeAmount,
  onSettleExpression,
  onSwitchAccount,
}) => (
  <div className={styles.amountBlock}>
    <div className={styles.amountLabelRow}>
      <label htmlFor="tx-amount-input" className={styles.fieldLabel}>金额</label>
      <span className={styles.amountTip}>支持算术式，如 38.5+12 或 128/2</span>
    </div>
    <div className={`${styles.amountInputWrap} ${isInsufficient ? styles.amountInsufficient : ''}`}>
      <b className={entryType === 'income' ? styles.currencyIncome : styles.currencyExpense}>¥</b>
      <input
        id="tx-amount-input"
        ref={inputRef}
        name="amount"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={amountInput}
        onChange={(event) => onChangeAmount(event.target.value)}
        onBlur={onSettleExpression}
        onKeyDown={(event) => {
          if (event.key === '=' || (event.key === 'Enter' && amountEval.isExpression && !event.metaKey && !event.ctrlKey)) {
            event.preventDefault();
            onSettleExpression();
          }
        }}
        placeholder="0.00"
        disabled={disabled}
        autoFocus
      />
      {amountEval.isExpression && amountEval.valid && amountEval.value !== null && (
        <button
          type="button"
          className={styles.exprPreviewBtn}
          onClick={onSettleExpression}
          title="点击结算表达式"
        >
          = {money(amountEval.value)}
        </button>
      )}
    </div>

    {selectedAccount && (
      <div className={styles.balancePreviewRow}>
        {isInsufficient ? (
          <div className={styles.insufficientBanner} role="alert">
            <span className={styles.insufficientText}>
              <AlertCircle size={13} aria-hidden="true" />
              {selectedAccount.name}余额不足（还差 {money(Math.abs(projectedBalance ?? 0))}）
            </span>
            {fallbackAccount && (
              <button
                type="button"
                className={styles.switchAccountBtn}
                onClick={() => onSwitchAccount(fallbackAccount.id)}
                disabled={disabled}
              >
                切至 {fallbackAccount.name} ({money(fallbackAccount.balance)})
                <ArrowRight size={11} aria-hidden="true" />
              </button>
            )}
          </div>
        ) : (
          <div className={styles.balanceHint}>
            <span>{selectedAccount.name} 当前 {money(selectedAccount.balance)}</span>
            {projectedBalance !== null && (
              <span className={styles.balanceAfter}>
                <ArrowRight size={11} aria-hidden="true" />
                记账后 <strong>{money(projectedBalance)}</strong>
              </span>
            )}
          </div>
        )}
      </div>
    )}
  </div>
);
