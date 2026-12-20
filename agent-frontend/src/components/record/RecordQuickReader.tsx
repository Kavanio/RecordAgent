import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  CaretDownIcon,
  CaretUpIcon,
  HeartIcon,
  PaperclipIcon,
  PencilSimpleIcon,
  PushPinIcon,
  SparkleIcon,
  XIcon,
} from '@phosphor-icons/react';
import { attachmentContentUrl, fetchRecordAttachments } from '../../services/recordApi';
import type { RecordAttachment, RecordEntry, RecordTab, RecordType } from '../../types/record';
import {
  buildRecordAgentPrompt,
  estimateReadingMeta,
  type RecordAgentIntent,
} from '../../features/record/knowledgeStudioData';
import { RECORD_TYPES } from './recordTypes';
import styles from './RecordQuickReader.module.css';

const TYPE_LABELS = Object.fromEntries(RECORD_TYPES.map((item) => [item.value, item.label])) as Record<RecordType, string>;

interface RecordQuickReaderProps {
  entry: RecordEntry;
  tabs: RecordTab[];
  index: number;
  total: number;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onEdit: (entry: RecordEntry) => void;
  onTogglePin: (entry: RecordEntry) => void;
  onToggleFavorite: (entry: RecordEntry) => void;
  onSelectTag: (tag: string) => void;
  onAnalyzeWithAgent?: (prompt: string) => void;
}

/** 右侧极简速览阅读面板：支持沉浸式渲染、键盘上下篇翻阅、附件预览及一键 AI 伴学。 */
export const RecordQuickReader: React.FC<RecordQuickReaderProps> = ({
  entry,
  tabs,
  index,
  total,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onClose,
  onEdit,
  onTogglePin,
  onToggleFavorite,
  onSelectTag,
  onAnalyzeWithAgent,
}) => {
  const [attachments, setAttachments] = useState<RecordAttachment[]>([]);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    setAttachments([]);
    setAiMenuOpen(false);
    void fetchRecordAttachments(entry.id)
      .then((items) => { if (alive) setAttachments(items); })
      .catch(() => { if (alive) setAttachments([]); });
    return () => { alive = false; };
  }, [entry.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      else if (event.key === 'ArrowUp' && hasPrev) { event.preventDefault(); onPrev(); }
      else if (event.key === 'ArrowDown' && hasNext) { event.preventDefault(); onNext(); }
      else if ((event.key === 'e' || event.key === 'E') && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        onEdit(entry);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [entry, hasNext, hasPrev, onClose, onEdit, onNext, onPrev]);

  const reading = estimateReadingMeta(entry.contentText);
  const tabName = tabs.find((tab) => tab.id === entry.tabId)?.name;
  const title = entry.title?.trim() || entry.contentText.split('\n')[0] || '无标题资料';

  const triggerAgent = (intent: RecordAgentIntent) => {
    setAiMenuOpen(false);
    onAnalyzeWithAgent?.(buildRecordAgentPrompt(entry, intent));
  };

  return (
    <aside className={styles.reader} aria-label="资料速览面板">
      <div className={styles.toolbar}>
        <div className={styles.navGroup}>
          <button type="button" className={styles.iconBtn} disabled={!hasPrev} onClick={onPrev} aria-label="上一篇资料" title="上一篇 (↑)">
            <CaretUpIcon size={14} weight="bold" />
          </button>
          <button type="button" className={styles.iconBtn} disabled={!hasNext} onClick={onNext} aria-label="下一篇资料" title="下一篇 (↓)">
            <CaretDownIcon size={14} weight="bold" />
          </button>
          <span className={styles.navCounter}>{index + 1} / {total}</span>
        </div>

        <div className={styles.actionGroup}>
          <button
            type="button"
            className={`${styles.iconBtn} ${entry.pinned ? styles.pinnedBtn : ''}`}
            onClick={() => onTogglePin(entry)}
            aria-label={entry.pinned ? '取消置顶' : '置顶资料'}
            aria-pressed={entry.pinned}
            title={entry.pinned ? '取消置顶' : '置顶'}
          >
            <PushPinIcon size={14} weight={entry.pinned ? 'fill' : 'regular'} />
          </button>
          <button
            type="button"
            className={`${styles.iconBtn} ${entry.favorite ? styles.favoriteBtn : ''}`}
            onClick={() => onToggleFavorite(entry)}
            aria-label={entry.favorite ? '速览取消收藏' : '速览收藏'}
            aria-pressed={entry.favorite}
            title={entry.favorite ? '取消收藏' : '收藏'}
          >
            <HeartIcon size={14} weight={entry.favorite ? 'fill' : 'regular'} />
          </button>

          {onAnalyzeWithAgent && (
            <div className={styles.aiMenuWrap}>
              <button
                type="button"
                className={styles.aiTrigger}
                onClick={() => setAiMenuOpen((prev) => !prev)}
                aria-expanded={aiMenuOpen}
              >
                <SparkleIcon size={12} weight="fill" aria-hidden="true" />问 Agent
              </button>
              {aiMenuOpen && (
                <div className={styles.aiDropdown} role="menu" aria-label="AI 伴学动作">
                  <button type="button" role="menuitem" onClick={() => triggerAgent('quiz')}>
                    <strong>出题考考我</strong>
                    <span>按这篇笔记生成 3 道渐进追问</span>
                  </button>
                  <button type="button" role="menuitem" onClick={() => triggerAgent('outline')}>
                    <strong>提炼核心框架</strong>
                    <span>总结骨架、易忘点与口述结论</span>
                  </button>
                  <button type="button" role="menuitem" onClick={() => triggerAgent('extend')}>
                    <strong>延伸与反方视角</strong>
                    <span>激发更深一层思考</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <button type="button" className={styles.editBtn} onClick={() => onEdit(entry)} title="进入编辑器 (E)">
            <PencilSimpleIcon size={12} weight="bold" aria-hidden="true" />编辑
          </button>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="关闭速览面板" title="关闭 (Esc)">
            <XIcon size={14} />
          </button>
        </div>
      </div>

      <div className={styles.scrollBody}>
        <header className={styles.articleHeader}>
          <div className={styles.metaLine}>
            <span className={styles.typePill} data-type={entry.type}>{TYPE_LABELS[entry.type]}</span>
            {tabName && <span className={styles.tabPill}>{tabName}</span>}
            <span className={styles.dateMeta}>{entry.recordDate}</span>
            <span className={styles.lengthMeta}>{reading.chars} 字 · {reading.minutesLabel}</span>
          </div>
          <h2 className={styles.title}>{title}</h2>
          {entry.tags.length > 0 && (
            <div className={styles.tags}>
              {entry.tags.map((tag) => (
                <button key={tag} type="button" className={styles.tagChip} onClick={() => onSelectTag(tag)}>
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </header>

        <article className={styles.markdownBody}>
          {entry.contentText?.trim() ? (
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{entry.contentText}</ReactMarkdown>
          ) : (
            <p className={styles.emptyBody}>这篇资料暂无正文，点击右上角「编辑」开始书写。</p>
          )}
        </article>

        {attachments.length > 0 && (
          <section className={styles.attachments} aria-label="资料附件">
            <h4>附件（{attachments.length}）</h4>
            <div className={styles.attachmentGrid}>
              {attachments.map((file) => (
                <a
                  key={file.id}
                  href={attachmentContentUrl(entry.id, file.id)}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.attachmentItem}
                >
                  {file.mediaType.startsWith('image/') ? (
                    <img src={attachmentContentUrl(entry.id, file.id)} alt={file.originalName} />
                  ) : (
                    <PaperclipIcon size={14} aria-hidden="true" />
                  )}
                  <span>{file.originalName}</span>
                </a>
              ))}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
};
