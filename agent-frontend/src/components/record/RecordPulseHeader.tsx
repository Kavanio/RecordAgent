import React, { useState } from 'react';
import { CheckIcon } from '@phosphor-icons/react';
import {
  formatCompactChars,
  type KnowledgeStats,
  type WritingPulseCell,
} from '../../features/record/knowledgeStudioData';
import { Skeleton } from '../common/Skeleton';
import styles from './RecordPulseHeader.module.css';

interface RecordPulseHeaderProps {
  stats: KnowledgeStats;
  pulseCells: WritingPulseCell[];
  canShowRecords: boolean;
  loading: boolean;
  selectedDate: string | null;
  summaryCopy: string;
  summaryDraft: string;
  editingSummaryCopy: boolean;
  onStartEditCopy: () => void;
  onSummaryDraftChange: (value: string) => void;
  onCommitSummaryCopy: () => void;
  onCancelSummaryCopy: () => void;
  onSelectDate: (date: string | null) => void;
}

/** 极简知识脉搏头部：语义分色核心沉淀指标、可双击编辑座右铭与近 12 周写作活跃微热力点阵。 */
export const RecordPulseHeader: React.FC<RecordPulseHeaderProps> = ({
  stats,
  pulseCells,
  canShowRecords,
  loading,
  selectedDate,
  summaryCopy,
  summaryDraft,
  editingSummaryCopy,
  onStartEditCopy,
  onSummaryDraftChange,
  onCommitSummaryCopy,
  onCancelSummaryCopy,
  onSelectDate,
}) => {
  const [hoveredCell, setHoveredCell] = useState<WritingPulseCell | null>(null);
  const activeCell = hoveredCell ?? (selectedDate ? pulseCells.find((c) => c.date === selectedDate) ?? null : null);

  return (
    <section className={styles.pulseSection} aria-label="本周资料概况" aria-busy={loading}>
      {!canShowRecords ? (
        <div
          className={styles.loadingRow}
          role={loading ? 'status' : undefined}
          aria-label={loading ? '正在读取资料概况…' : undefined}
        >
          {loading ? (
            <>
              <Skeleton variant="text" decorative />
              <Skeleton variant="text" decorative />
              <Skeleton variant="text" decorative />
            </>
          ) : (
            <span>资料概况暂不可用</span>
          )}
        </div>
      ) : (
        <div className={styles.layout}>
          <div className={styles.leftColumn}>
            <dl className={styles.metrics}>
              <div className={styles.metricItem}>
                <dd className={styles.valTotal}>{stats.totalCount}</dd>
                <dt>沉淀篇数</dt>
              </div>
              <div className={styles.metricItem}>
                <dd className={styles.valChars}>{formatCompactChars(stats.totalChars)}</dd>
                <dt>累计字数</dt>
              </div>
              <div className={styles.metricItem}>
                <dd className={styles.valWeek}>{stats.weekCount}</dd>
                <dt>本周新增</dt>
              </div>
              <div className={styles.metricItem}>
                <dd className={stats.weekReviewCount ? styles.valReviewDone : styles.valReviewPending}>
                  {stats.weekReviewCount ? <CheckIcon size={18} weight="bold" aria-hidden="true" /> : '—'}
                </dd>
                <dt>{stats.weekReviewCount ? `已复盘 ${stats.weekReviewCount} 次` : '本周尚未复盘'}</dt>
              </div>
            </dl>

            <div className={styles.mottoRow}>
              {editingSummaryCopy ? (
                <input
                  className={styles.mottoInput}
                  value={summaryDraft}
                  autoFocus
                  maxLength={120}
                  aria-label="学习提示文案"
                  onChange={(event) => onSummaryDraftChange(event.target.value)}
                  onBlur={onCommitSummaryCopy}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                    if (event.key === 'Escape') onCancelSummaryCopy();
                  }}
                />
              ) : (
                <p
                  className={styles.mottoText}
                  tabIndex={0}
                  role="button"
                  aria-label="学习提示文案，双击编辑"
                  title="双击编辑座右铭"
                  onDoubleClick={onStartEditCopy}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === 'F2') onStartEditCopy();
                  }}
                >
                  {summaryCopy}
                </p>
              )}
            </div>
          </div>

          <div className={styles.pulseRight}>
            <div className={styles.pulseCaption}>
              {activeCell ? (
                <span className={styles.pulseReadout}>
                  <b>{activeCell.date.replaceAll('-', '/')}</b>
                  {' · '}
                  {activeCell.count > 0
                    ? `${activeCell.count} 篇 · ${formatCompactChars(activeCell.chars)} 字`
                    : '当日无记录'}
                </span>
              ) : (
                <span className={styles.pulseHint}>
                  近 12 周写作脉搏 · 近 14 天活跃 <b>{stats.activeDaysLast14}</b> 天
                </span>
              )}
              {selectedDate && (
                <button
                  type="button"
                  className={styles.clearDateBtn}
                  onClick={() => onSelectDate(null)}
                >
                  清除日期
                </button>
              )}
            </div>

            <div className={styles.pulseGrid} role="grid" aria-label="近 12 周写作活跃点阵">
              {pulseCells.map((cell) => {
                const isSelected = selectedDate === cell.date;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    className={styles.pulseCell}
                    data-level={cell.level}
                    data-selected={isSelected || undefined}
                    aria-label={`${cell.date}，${cell.count} 篇资料`}
                    aria-pressed={isSelected}
                    onMouseEnter={() => setHoveredCell(cell)}
                    onMouseLeave={() => setHoveredCell(null)}
                    onFocus={() => setHoveredCell(cell)}
                    onBlur={() => setHoveredCell(null)}
                    onClick={() => onSelectDate(isSelected ? null : (cell.count > 0 ? cell.date : null))}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
