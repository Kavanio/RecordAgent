import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, PlusCircle } from 'lucide-react';
import type {
  CreateFinanceTransactionInput,
  FinanceAccount,
  FinanceCategoryOptions,
  FinanceTransaction,
} from '../../types/finance';
import { formatLocalDate } from '../../services/dailyEvents';
import {
  evaluateAmountExpression,
  readLastUsedAccountId,
  rememberLastUsedAccountId,
  sortCategoriesByUsage,
  suggestNotesForCategory,
  type QuickEntryParseResult,
} from '../../features/finance/quickEntry';
import { Button } from '../common/Button';
import { mergeCategoryOptions } from '../common/categoryOptions';
import { Modal } from '../common/Modal';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './financeCategories';
import { financeCategoryColor } from './financeCategoryColors';
import { TransactionAccountStrip } from './TransactionAccountStrip';
import { TransactionAmountSection } from './TransactionAmountSection';
import { TransactionCategoryStrip } from './TransactionCategoryStrip';
import { TransactionQuickBar } from './TransactionQuickBar';
import { TransactionTimeBar } from './TransactionTimeBar';
import styles from './TransactionModal.module.css';

const nowTime = (): string => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};

const money = (value: number): string =>
  new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(value);

export interface TransactionSubmitOptions {
  keepOpen?: boolean;
}

interface TransactionModalProps {
  open: boolean;
  accounts: FinanceAccount[];
  categories: FinanceCategoryOptions;
  recentTransactions?: FinanceTransaction[];
  categoriesError?: string | null;
  categoriesLoading?: boolean;
  onRetryCategories?: () => void;
  defaultDate?: string;
  transaction?: FinanceTransaction | null;
  onClose: () => void;
  onSubmit: (input: CreateFinanceTransactionInput, options?: TransactionSubmitOptions) => Promise<void>;
}

/** 统一的快速收支记账弹框：支持一句话速记、算术金额、余额预警、分类胶囊直选、按需配色与连记。 */
export const TransactionModal: React.FC<TransactionModalProps> = ({
  open, accounts, categories, recentTransactions, categoriesError, categoriesLoading,
  onRetryCategories, defaultDate, transaction, onClose, onSubmit,
}) => {
  const isEditing = Boolean(transaction);
  const [entryType, setEntryType] = useState<'expense' | 'income'>('expense');
  const [accountId, setAccountId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [noteInput, setNoteInput] = useState('');
  const [dateInput, setDateInput] = useState(() => defaultDate ?? formatLocalDate(new Date()));
  const [timeInput, setTimeInput] = useState(() => nowTime());
  const [quickInput, setQuickInput] = useState('');
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showDateTimeEditor, setShowDateTimeEditor] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftColors, setDraftColors] = useState<Record<string, string>>({});
  const [sessionStats, setSessionStats] = useState({ count: 0, total: 0 });

  const formRef = useRef<HTMLFormElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const noteInputRef = useRef<HTMLInputElement>(null);

  const expenseOptions = useMemo(
    () => sortCategoriesByUsage(mergeCategoryOptions(EXPENSE_CATEGORIES, categories.expense), recentTransactions, 'expense'),
    [categories.expense, recentTransactions],
  );
  const incomeOptions = useMemo(
    () => sortCategoriesByUsage(mergeCategoryOptions(INCOME_CATEGORIES, categories.income), recentTransactions, 'income'),
    [categories.income, recentTransactions],
  );
  const availableCategories = entryType === 'expense' ? expenseOptions : incomeOptions;
  const colorKey = `${entryType}:${category.trim()}`;
  const selectedColor = draftColors[colorKey] ?? financeCategoryColor(category, entryType, categories.colors?.[entryType]);
  const suggestedNotes = useMemo(
    () => suggestNotesForCategory(category, entryType, recentTransactions),
    [category, entryType, recentTransactions],
  );

  useEffect(() => {
    if (!open) return;
    const nextType = transaction?.transactionType === 'income' ? 'income' : 'expense';
    const nextList = nextType === 'expense' ? expenseOptions : incomeOptions;
    const lastAccount = readLastUsedAccountId();
    const resolvedAccount = transaction?.accountId
      ?? (lastAccount && accounts.some((acc) => acc.id === lastAccount) ? lastAccount : accounts[0]?.id ?? '');

    setEntryType(nextType);
    setAccountId(resolvedAccount);
    setAmountInput(transaction ? String(transaction.amount) : '');
    setCategory(transaction?.category ?? nextList[0] ?? (nextType === 'expense' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]));
    setNoteInput(transaction?.note ?? '');
    setDateInput(transaction?.date ?? defaultDate ?? formatLocalDate(new Date()));
    setTimeInput(transaction?.time.slice(0, 5) ?? nowTime());
    setQuickInput('');
    setShowColorPicker(false);
    setShowDateTimeEditor(Boolean(transaction));
    setError(null);
    setDraftColors({});
    setSessionStats({ count: 0, total: 0 });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, transaction, defaultDate]);

  useEffect(() => {
    if (!open || !accounts.length) return;
    setAccountId((current) => (current && accounts.some((acc) => acc.id === current) ? current : accounts[0].id));
  }, [open, accounts]);

  const selectedAccount = useMemo(
    () => accounts.find((acc) => acc.id === accountId) ?? accounts[0] ?? null,
    [accounts, accountId],
  );
  const amountEval = useMemo(() => evaluateAmountExpression(amountInput), [amountInput]);
  const effectiveBalance = useMemo(() => {
    if (!selectedAccount) return null;
    if (!transaction || transaction.accountId !== selectedAccount.id) return selectedAccount.balance;
    return transaction.transactionType === 'expense'
      ? selectedAccount.balance + transaction.amount
      : selectedAccount.balance - transaction.amount;
  }, [selectedAccount, transaction]);
  const projectedBalance = useMemo(() => {
    if (effectiveBalance === null || !amountEval.valid || amountEval.value === null) return null;
    return Math.round((effectiveBalance + (entryType === 'expense' ? -amountEval.value : amountEval.value)) * 100) / 100;
  }, [effectiveBalance, amountEval, entryType]);
  const isInsufficient = entryType === 'expense' && projectedBalance !== null && projectedBalance < 0;
  const fallbackAccount = useMemo(() => {
    if (!isInsufficient || !amountEval.value) return null;
    return accounts
      .filter((acc) => acc.id !== selectedAccount?.id && acc.balance >= amountEval.value!)
      .sort((a, b) => b.balance - a.balance)[0] ?? null;
  }, [isInsufficient, amountEval.value, accounts, selectedAccount]);

  const closeModal = () => { if (!isSaving) { setError(null); onClose(); } };
  const switchEntryType = (nextType: 'expense' | 'income') => {
    if (nextType === entryType) return;
    setEntryType(nextType);
    const list = nextType === 'expense' ? expenseOptions : incomeOptions;
    setCategory(list[0] ?? (nextType === 'expense' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]));
    setError(null);
  };
  const settleAmountExpression = () => {
    if (amountEval.valid && amountEval.isExpression && amountEval.value !== null) setAmountInput(String(amountEval.value));
  };

  const applyQuickEntry = (parsed: QuickEntryParseResult) => {
    const nextType = parsed.entryType ?? entryType;
    const nextAccountId = parsed.accountId ?? accountId;
    const nextList = nextType === 'expense' ? expenseOptions : incomeOptions;
    const nextCategory = parsed.category ?? (nextType !== entryType ? (nextList[0] ?? category) : category);
    const nextAmountStr = parsed.amount !== undefined ? String(parsed.amount) : amountInput;
    const nextNote = parsed.note ?? noteInput;
    const nextDate = parsed.date ?? dateInput;
    const nextTime = parsed.time ?? timeInput;

    setEntryType(nextType);
    if (parsed.accountId) setAccountId(parsed.accountId);
    setCategory(nextCategory);
    if (parsed.amount !== undefined) setAmountInput(nextAmountStr);
    if (parsed.note) setNoteInput(nextNote);
    if (parsed.date) setDateInput(nextDate);
    if (parsed.time) setTimeInput(nextTime);
    setQuickInput('');
    setError(null);
    requestAnimationFrame(() => {
      if (!nextAmountStr.trim()) amountInputRef.current?.focus();
      else if (!nextNote.trim()) noteInputRef.current?.focus();
    });
    return { entryType: nextType, accountId: nextAccountId, category: nextCategory, amountRaw: nextAmountStr, noteRaw: nextNote, date: nextDate, time: nextTime };
  };

  const executeSubmit = async (keepOpen: boolean, override?: ReturnType<typeof applyQuickEntry>) => {
    if (isSaving) return;
    const q = <T extends HTMLElement>(sel: string) => formRef.current?.querySelector<T>(sel);
    const domAmount = q<HTMLInputElement>('[name="amount"]')?.value ?? '';
    const domNote = q<HTMLInputElement>('[name="note"]')?.value ?? '';
    const domAccount = q<HTMLInputElement | HTMLSelectElement>('[name="accountId"]')?.value ?? '';
    const domDate = q<HTMLInputElement>('[name="date"]')?.value ?? '';
    const domTime = q<HTMLInputElement>('[name="time"]')?.value ?? '';

    const resolvedType = override?.entryType ?? entryType;
    const resolvedCategory = (override?.category ?? category).trim();
    const resolvedAccountId = override?.accountId ?? (domAccount || accountId || selectedAccount?.id || '');
    const resolvedAmountRaw = override?.amountRaw ?? (domAmount !== amountInput && domAmount ? domAmount : amountInput);
    const resolvedNote = (override?.noteRaw ?? (domNote !== noteInput && domNote ? domNote : noteInput)).trim();
    const resolvedDate = override?.date ?? (domDate || dateInput);
    const resolvedTime = override?.time ?? (domTime || timeInput);
    if (resolvedAmountRaw !== amountInput) setAmountInput(resolvedAmountRaw);
    if (resolvedNote !== noteInput) setNoteInput(resolvedNote);

    const evaluated = evaluateAmountExpression(resolvedAmountRaw);
    if (!evaluated.valid || evaluated.value === null) {
      setError(evaluated.error ?? '请输入大于 0 的有效金额');
      amountInputRef.current?.focus();
      return;
    }
    if (!resolvedAccountId) { setError('请选择资产账户'); return; }
    if (!resolvedCategory) { setError('请选择或输入分类'); return; }
    if (!resolvedNote) {
      setError('请填写说明，或点击下方常用词一键填入');
      noteInputRef.current?.focus();
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await onSubmit({
        accountId: resolvedAccountId,
        transactionType: resolvedType,
        category: resolvedCategory,
        categoryColor: draftColors[`${resolvedType}:${resolvedCategory}`],
        note: resolvedNote,
        amount: evaluated.value,
        date: resolvedDate,
        time: resolvedTime,
      }, { keepOpen });
      rememberLastUsedAccountId(resolvedAccountId);
      if (keepOpen && !isEditing) {
        setSessionStats((prev) => ({ count: prev.count + 1, total: Math.round((prev.total + evaluated.value!) * 100) / 100 }));
        setAmountInput('');
        setNoteInput('');
        setQuickInput('');
        setTimeInput(nowTime());
        setShowColorPicker(false);
        setDraftColors({});
        requestAnimationFrame(() => amountInputRef.current?.focus());
      } else {
        onClose();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '流水保存失败，请检查填写内容。');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal open={open} title={isEditing ? '编辑流水' : '记一笔'} onClose={closeModal} width={620} centered busy={isSaving} busyLabel="正在保存流水并同步账户…">
      <form
        ref={formRef}
        key={`${open}-${transaction?.id ?? defaultDate ?? 'today'}`}
        className={styles.transactionForm}
        onSubmit={(event) => { event.preventDefault(); void executeSubmit(false); }}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            event.preventDefault();
            void executeSubmit(Boolean(event.shiftKey && !isEditing));
          }
        }}
        noValidate
      >
        <div className={styles.topRow}>
          <div className={styles.typeSwitch} role="tablist" aria-label="流水类型">
            <button type="button" role="tab" aria-selected={entryType === 'expense'}
              className={entryType === 'expense' ? styles.typeExpenseActive : ''}
              onClick={() => switchEntryType('expense')} disabled={isSaving}>支出</button>
            <button type="button" role="tab" aria-selected={entryType === 'income'}
              className={entryType === 'income' ? styles.typeIncomeActive : ''}
              onClick={() => switchEntryType('income')} disabled={isSaving}>收入</button>
          </div>
          {sessionStats.count > 0 && (
            <div className={styles.sessionBadge} role="status" aria-live="polite">
              <CheckCircle2 size={12} aria-hidden="true" />
              <span>已连记 {sessionStats.count} 笔 · 合计 {money(sessionStats.total)}</span>
            </div>
          )}
        </div>

        {!isEditing && (
          <TransactionQuickBar
            value={quickInput} onChange={setQuickInput} accounts={accounts}
            expenseCategories={expenseOptions} incomeCategories={incomeOptions}
            recentTransactions={recentTransactions} disabled={isSaving}
            onApply={(parsed) => { applyQuickEntry(parsed); }}
            onApplyAndSubmit={(parsed) => { void executeSubmit(false, applyQuickEntry(parsed)); }}
          />
        )}

        {error && <div className={styles.modalError} role="alert">{error}</div>}
        {categoriesError && (
          <div className={styles.categoryNotice} role="alert">
            <span>历史分类加载失败，仍可使用默认分类或输入新分类。{categoriesError}</span>
            {onRetryCategories && (
              <Button type="button" variant="ghost" size="sm" onClick={onRetryCategories} disabled={categoriesLoading || isSaving}>重试分类</Button>
            )}
          </div>
        )}

        <TransactionAmountSection
          inputRef={amountInputRef} entryType={entryType} amountInput={amountInput} amountEval={amountEval}
          selectedAccount={selectedAccount} projectedBalance={projectedBalance} isInsufficient={isInsufficient}
          fallbackAccount={fallbackAccount} disabled={isSaving}
          onChangeAmount={(next) => { setAmountInput(next); if (error) setError(null); }}
          onSettleExpression={settleAmountExpression} onSwitchAccount={setAccountId}
        />

        <TransactionAccountStrip
          accounts={accounts} accountId={accountId} entryType={entryType}
          parsedAmount={amountEval.valid ? amountEval.value : null} disabled={isSaving} onSelect={setAccountId}
        />

        <TransactionCategoryStrip
          entryType={entryType} categories={availableCategories} value={category} selectedColor={selectedColor}
          savedColors={categories.colors?.[entryType]} draftColors={draftColors} colorOpen={showColorPicker}
          onToggleColorOpen={() => setShowColorPicker((prev) => !prev)}
          onSelectCategory={(nextCat) => { setCategory(nextCat); if (error) setError(null); }}
          onSelectColor={(color) => setDraftColors((current) => ({ ...current, [colorKey]: color }))}
          disabled={isSaving}
        />

        <div className={styles.noteSection}>
          <div className={styles.noteLabelRow}>
            <label htmlFor="tx-note-input" className={styles.fieldLabel}>说明</label>
            {!noteInput.trim() && category.trim() && (
              <button type="button" className={styles.fillCategoryBtn} onClick={() => setNoteInput(category.trim())} disabled={isSaving}>
                直接填入「{category.trim()}」
              </button>
            )}
          </div>
          <input
            id="tx-note-input" ref={noteInputRef} name="note" className={styles.textInput}
            value={noteInput} onChange={(event) => { setNoteInput(event.target.value); if (error) setError(null); }}
            required disabled={isSaving}
            placeholder={entryType === 'expense' ? '例如：午餐（或点下方常用词一键填入）' : '例如：月度工资'}
          />
          {suggestedNotes.length > 0 && (
            <div className={styles.noteChips} aria-label="常用说明快捷填入">
              {suggestedNotes.map((item) => (
                <button key={item} type="button"
                  className={`${styles.noteChip} ${noteInput.trim() === item ? styles.noteChipActive : ''}`}
                  onClick={() => { setNoteInput(item); if (error) setError(null); }} disabled={isSaving}>{item}</button>
              ))}
            </div>
          )}
        </div>

        <TransactionTimeBar
          dateInput={dateInput} timeInput={timeInput} expanded={showDateTimeEditor} disabled={isSaving}
          onDateChange={setDateInput} onTimeChange={setTimeInput}
          onToggleExpanded={() => setShowDateTimeEditor((prev) => !prev)}
        />

        <div className={styles.modalActions}>
          <span className={styles.shortcutHint}>⌘↵ 保存{!isEditing ? ' · ⌘⇧↵ 连记' : ''}</span>
          <div className={styles.actionButtons}>
            <Button type="button" variant="outline" onClick={closeModal} disabled={isSaving}>取消</Button>
            {!isEditing && (
              <Button type="button" variant="outline" onClick={() => { void executeSubmit(true); }} disabled={isSaving || !category.trim()}>
                <PlusCircle size={13} aria-hidden="true" />保存并继续
              </Button>
            )}
            <Button type="submit" variant="primary" disabled={isSaving || !category.trim()}>
              {isSaving ? '保存中…' : isEditing ? '保存修改' : `保存${entryType === 'expense' ? '支出' : '收入'}`}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
};

export default TransactionModal;
