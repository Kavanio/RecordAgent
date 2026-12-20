import React from 'react';
import type { FinanceAccount } from '../../types/finance';
import { Select } from '../common/Select';
import { AccountTypeIcon } from './AccountTypeIcon';
import styles from './TransactionModal.module.css';

function money(value: number): string {
  return new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(value);
}

interface TransactionAccountStripProps {
  accounts: FinanceAccount[];
  accountId: string;
  entryType: 'expense' | 'income';
  parsedAmount: number | null;
  disabled: boolean;
  onSelect: (accountId: string) => void;
}

/** 资产账户直选条：6 个以内平铺胶囊直选并实时标记余额不足，超过 6 个回落下拉选择。 */
export const TransactionAccountStrip: React.FC<TransactionAccountStripProps> = ({
  accounts,
  accountId,
  entryType,
  parsedAmount,
  disabled,
  onSelect,
}) => {
  const usePills = accounts.length > 0 && accounts.length <= 6;
  return (
    <div className={styles.accountSection}>
      <span className={styles.fieldLabel}>资产账户</span>
      {usePills ? (
        <>
          <input type="hidden" name="accountId" value={accountId} />
          <div className={styles.accountGrid} role="radiogroup" aria-label="资产账户">
            {accounts.map((acc) => {
              const isSelected = acc.id === accountId;
              const lowBalance = entryType === 'expense' && parsedAmount !== null && acc.balance < parsedAmount;
              return (
                <button
                  key={acc.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`${styles.accountPill} ${isSelected ? styles.accountPillActive : ''} ${lowBalance ? styles.accountPillLow : ''}`}
                  onClick={() => onSelect(acc.id)}
                  disabled={disabled}
                >
                  <AccountTypeIcon type={acc.accountType} size={14} />
                  <span className={styles.accountName}>{acc.name}</span>
                  <span className={styles.accountBalance}>{money(acc.balance)}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <Select
          name="accountId"
          label="资产账户"
          options={accounts.map((account) => ({ value: account.id, label: `${account.name} · ${money(account.balance)}` }))}
          value={accountId}
          onChange={(event) => onSelect(event.target.value)}
          fieldSize="md"
          fullWidth
          required
        />
      )}
    </div>
  );
};
