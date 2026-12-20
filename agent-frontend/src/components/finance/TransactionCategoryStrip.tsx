import React, { useState } from 'react';
import { Check, Palette, Plus, X } from 'lucide-react';
import { financeCategoryColor } from './financeCategoryColors';
import { FinanceCategoryColorPicker } from './FinanceCategoryColorPicker';
import styles from './TransactionCategoryStrip.module.css';

interface TransactionCategoryStripProps {
  entryType: 'expense' | 'income';
  categories: readonly string[];
  value: string;
  selectedColor: string;
  savedColors?: Record<string, string>;
  draftColors: Record<string, string>;
  colorOpen: boolean;
  onToggleColorOpen: () => void;
  onSelectCategory: (category: string) => void;
  onSelectColor: (color: string) => void;
  disabled?: boolean;
}

/** 分类胶囊直选条：高频分类一键选中，支持内联新增自定义分类与按需展开配色面板。 */
export const TransactionCategoryStrip: React.FC<TransactionCategoryStripProps> = ({
  entryType,
  categories,
  value,
  selectedColor,
  savedColors,
  draftColors,
  colorOpen,
  onToggleColorOpen,
  onSelectCategory,
  onSelectColor,
  disabled = false,
}) => {
  const [addingCustom, setAddingCustom] = useState(false);
  const [customDraft, setCustomDraft] = useState('');

  const visibleCategories = value && !categories.includes(value) ? [...categories, value] : categories;

  const confirmCustom = () => {
    const next = customDraft.trim();
    if (!next) return;
    onSelectCategory(next);
    setCustomDraft('');
    setAddingCustom(false);
  };

  const cancelCustom = () => {
    setCustomDraft('');
    setAddingCustom(false);
  };

  return (
    <div className={styles.section}>
      <div className={styles.headerRow}>
        <span className={styles.label}>分类</span>
        <button
          type="button"
          className={`${styles.colorTrigger} ${colorOpen ? styles.colorTriggerActive : ''}`}
          onClick={onToggleColorOpen}
          disabled={disabled || !value.trim()}
          aria-expanded={colorOpen}
          aria-label="调整分类颜色"
        >
          <span className={styles.colorDot} style={{ backgroundColor: selectedColor }} aria-hidden="true" />
          <Palette size={12} aria-hidden="true" />
          <span>{colorOpen ? '收起配色' : '调整配色'}</span>
        </button>
      </div>

      <div className={styles.grid} role="radiogroup" aria-label="选择分类">
        {visibleCategories.map((cat) => {
          const isSelected = value === cat;
          const catColor = draftColors[`${entryType}:${cat}`]
            ?? financeCategoryColor(cat, entryType, savedColors);
          return (
            <button
              key={cat}
              type="button"
              role="radio"
              aria-checked={isSelected}
              className={`${styles.pill} ${isSelected ? styles.pillActive : ''}`}
              style={isSelected ? { borderColor: catColor, backgroundColor: `${catColor}14` } : undefined}
              onClick={() => onSelectCategory(cat)}
              disabled={disabled}
            >
              <span className={styles.pillDot} style={{ backgroundColor: catColor }} aria-hidden="true" />
              <span className={styles.pillText}>{cat}</span>
            </button>
          );
        })}

        {addingCustom ? (
          <div className={styles.customInline}>
            <input
              type="text"
              className={styles.customInput}
              value={customDraft}
              onChange={(event) => setCustomDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  event.stopPropagation();
                  confirmCustom();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  cancelCustom();
                }
              }}
              maxLength={40}
              placeholder="输入分类名"
              aria-label="自定义分类"
              disabled={disabled}
              autoFocus
            />
            <button
              type="button"
              className={styles.customConfirmBtn}
              onClick={confirmCustom}
              disabled={disabled || !customDraft.trim()}
              aria-label="使用此分类"
              title="使用此分类"
            >
              <Check size={12} />
            </button>
            <button
              type="button"
              className={styles.customCancelBtn}
              onClick={cancelCustom}
              disabled={disabled}
              aria-label="取消自定义分类"
              title="取消"
            >
              <X size={12} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={styles.addBtn}
            onClick={() => setAddingCustom(true)}
            disabled={disabled}
          >
            <Plus size={12} aria-hidden="true" />
            <span>自定义</span>
          </button>
        )}
      </div>

      {colorOpen && (
        <div className={styles.colorPopover}>
          <FinanceCategoryColorPicker
            category={value}
            value={selectedColor}
            disabled={disabled || !value.trim()}
            onChange={onSelectColor}
          />
        </div>
      )}
    </div>
  );
};
