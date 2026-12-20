import React from 'react';
import {
  FileTextIcon,
  HeartIcon,
  PencilSimpleIcon,
  PushPinIcon,
  SparkleIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import type { RecordEntry, RecordType } from '../../types/record';
import {
  buildRecordAgentPrompt,
  cleanRecordExcerpt,
  estimateReadingMeta,
  type RecordSectionGroup,
  type RecordViewMode,
} from '../../features/record/knowledgeStudioData';
import { Button } from '../common/Button';
import { Skeleton } from '../common/Skeleton';
import { RECORD_TYPES } from './recordTypes';
import styles from './RecordCardList.module.css';

const TYPE_LABELS = Object.fromEntries(RECORD_TYPES.map((item) => [item.value, item.label])) as Record<RecordType, string>;

function displayTitle(entry: RecordEntry) {
  return entry.title?.trim() || cleanRecordExcerpt(entry.contentText, 36) || '无标题资料';
}

interface RecordCardListProps {
  groups: RecordSectionGroup[];
  viewMode: RecordViewMode;
  loading: boolean;
  canShowRecords: boolean;
  hasActiveFilters: boolean;
  selectedId: string | null;
  confirmDeleteId: string | null;
  deletingId: string | null;
  onSelect: (entry: RecordEntry) => void;
  onEdit: (entry: RecordEntry) => void;
  onTogglePin: (entry: RecordEntry) => void;
  onToggleFavorite: (entry: RecordEntry) => void;
  onDelete: (entry: RecordEntry) => void;
  onSelectTag: (tag: string) => void;
  onDragRecordStart: (entry: RecordEntry) => void;
  onDragRecordEnd: () => void;
  onAnalyzeWithAgent?: (prompt: string) => void;
  onClearFilters: () => void;
  onCreate: () => void;
}

/** 资料库双视图展示层：支持按时间流分组的极简列表与书架索引卡片流，支持单击速览、双击编辑与拖拽归类。 */
export const RecordCardList: React.FC<RecordCardListProps> = ({
  groups,
  viewMode,
  loading,
  canShowRecords,
  hasActiveFilters,
  selectedId,
  confirmDeleteId,
  deletingId,
  onSelect,
  onEdit,
  onTogglePin,
  onToggleFavorite,
  onDelete,
  onSelectTag,
  onDragRecordStart,
  onDragRecordEnd,
  onAnalyzeWithAgent,
  onClearFilters,
  onCreate,
}) => {
  if (loading && !canShowRecords) {
    return <Skeleton variant="document" label="正在整理资料列表…" />;
  }
  if (!canShowRecords) return null;

  const totalCount = groups.reduce((sum, group) => sum + group.entries.length, 0);
  if (totalCount === 0) {
    return (
      <div className={styles.empty}>
        <FileTextIcon size={22} weight="light" aria-hidden="true" />
        <strong>{hasActiveFilters ? '没有找到匹配的资料' : '从第一篇记录开始'}</strong>
        <span>{hasActiveFilters ? '试试调整搜索词、标签或日期筛选条件。' : '一个想法、一段心得，都值得留下。'}</span>
        <Button size="sm" variant="primary" onClick={hasActiveFilters ? onClearFilters : onCreate}>
          {hasActiveFilters ? '清空筛选' : '新增第一篇资料'}
        </Button>
      </div>
    );
  }

  return (
    <div className={styles.groups}>
      {groups.map((group) => (
        <div key={group.key} className={styles.group}>
          {groups.length > 1 && (
            <div className={styles.groupHeading}>
              <span>{group.label}</span>
              <em>{group.entries.length}</em>
            </div>
          )}

          <div className={viewMode === 'grid' ? styles.cardGrid : styles.listRows}>
            {group.entries.map((entry) => {
              const reading = estimateReadingMeta(entry.contentText);
              const excerpt = cleanRecordExcerpt(entry.contentText, viewMode === 'grid' ? 140 : 100);
              const isSelected = selectedId === entry.id;
              return (
                <article
                  key={entry.id}
                  className={viewMode === 'grid' ? styles.cardItem : styles.listItem}
                  data-selected={isSelected || undefined}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData('text/plain', entry.id);
                    event.dataTransfer.effectAllowed = 'move';
                    onDragRecordStart(entry);
                  }}
                  onDragEnd={onDragRecordEnd}
                  onDoubleClick={() => onEdit(entry)}
                >
                  {viewMode === 'list' && (
                    <div className={styles.dateColumn} aria-hidden="true">
                      <strong>{entry.recordDate.slice(8)}</strong>
                      <span>{Number(entry.recordDate.slice(5, 7))}月</span>
                    </div>
                  )}

                  <div className={styles.itemBody}>
                    <div className={styles.titleLine}>
                      <button
                        type="button"
                        className={styles.openTrigger}
                        onClick={() => onSelect(entry)}
                      >
                        {displayTitle(entry)}
                      </button>
                      {entry.pinned && <span className={styles.pinTag}>置顶</span>}
                    </div>
                    <p className={viewMode === 'grid' ? styles.cardExcerpt : styles.listExcerpt}>{excerpt}</p>
                    <footer className={styles.itemFooter}>
                      <span className={styles.typeBadge} data-type={entry.type}>{TYPE_LABELS[entry.type]}</span>
                      {viewMode === 'grid' && <span className={styles.metaText}>{entry.recordDate.slice(5)}</span>}
                      {reading.chars > 0 && <span className={styles.metaText}>{reading.chars}字 · {reading.minutesLabel}</span>}
                      {entry.tags.slice(0, 4).map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          className={styles.inlineTag}
                          onClick={(event) => { event.stopPropagation(); onSelectTag(tag); }}
                        >
                          #{tag}
                        </button>
                      ))}
                    </footer>
                  </div>

                  <div className={styles.itemActions}>
                    <button
                      type="button"
                      className={entry.pinned ? styles.pinned : undefined}
                      aria-pressed={entry.pinned}
                      aria-label={entry.pinned ? '取消置顶' : '置顶'}
                      title={entry.pinned ? '取消置顶' : '置顶'}
                      onClick={(event) => { event.stopPropagation(); onTogglePin(entry); }}
                    >
                      <PushPinIcon size={13} weight={entry.pinned ? 'fill' : 'regular'} />
                    </button>
                    <button
                      type="button"
                      className={entry.favorite ? styles.favorite : undefined}
                      aria-pressed={entry.favorite}
                      aria-label={entry.favorite ? '取消收藏' : '收藏'}
                      title={entry.favorite ? '取消收藏' : '收藏'}
                      onClick={(event) => { event.stopPropagation(); onToggleFavorite(entry); }}
                    >
                      <HeartIcon size={13} weight={entry.favorite ? 'fill' : 'regular'} />
                    </button>
                    {onAnalyzeWithAgent && (
                      <button
                        type="button"
                        aria-label="让 Agent 考考我"
                        title="让 Agent 基于这篇资料出题考考我"
                        onClick={(event) => {
                          event.stopPropagation();
                          onAnalyzeWithAgent(buildRecordAgentPrompt(entry, 'quiz'));
                        }}
                      >
                        <SparkleIcon size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="编辑资料"
                      title="进入编辑器"
                      onClick={(event) => { event.stopPropagation(); onEdit(entry); }}
                    >
                      <PencilSimpleIcon size={13} />
                    </button>
                    <button
                      type="button"
                      aria-label={confirmDeleteId === entry.id ? '确认删除资料' : '删除资料'}
                      className={confirmDeleteId === entry.id ? styles.confirmDelete : ''}
                      disabled={deletingId === entry.id}
                      onClick={(event) => { event.stopPropagation(); onDelete(entry); }}
                    >
                      {confirmDeleteId === entry.id ? (deletingId === entry.id ? '删除中…' : '确认删除') : <TrashIcon size={13} />}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};
