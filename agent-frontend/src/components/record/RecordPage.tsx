import { TopBarAction } from '../common/TopBarAction';
import { readPreference, writePreference } from '../../services/desktopPreferences';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowCounterClockwiseIcon, DownloadSimpleIcon, FileTextIcon, HeartIcon, ListBulletsIcon,
  MagnifyingGlassIcon, PlusIcon, ShuffleIcon, SquaresFourIcon, TrashIcon, UploadSimpleIcon, XIcon,
} from '@phosphor-icons/react';
import {
  clearRecordTrash, createRecord, createRecordTab, deleteRecordTab, exportRecordBackup, fetchRecords,
  fetchRecordTabs, fetchRecordTrash, importRecordBackup, reorderRecordTabs, restoreRecord, trashRecord,
  updateRecord, updateRecordFlags,
} from '../../services/recordApi';
import type { RecordEntry, RecordTab, RecordType, SaveRecordInput } from '../../types/record';
import {
  buildWritingPulse, computeKnowledgeStats, extractTopTags, filterAndGroupRecords,
  pickRecallCandidate, type RecordSortMode, type RecordViewMode,
} from '../../features/record/knowledgeStudioData';
import { RecordEditor } from './RecordEditor';
import { RecordPulseHeader } from './RecordPulseHeader';
import { RecordTabBar } from './RecordTabBar';
import { RecordCardList } from './RecordCardList';
import { RecordQuickReader } from './RecordQuickReader';
import { Skeleton } from '../common/Skeleton';
import { TopBar } from '../common/TopBar';
import { Button } from '../common/Button';
import { TextInput } from '../common/TextInput';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { useMessage } from '../common/Message';
import { Modal } from '../common/Modal';
import styles from './RecordPage.module.css';

type EditorTarget = { entry?: RecordEntry; tabId?: string; type: RecordType };
const SUMMARY_COPY_KEY = 'butvan-record-summary-copy';
const DEFAULT_SUMMARY_COPY = '持续积累八股文和面试题，把零散记忆变成可以表达的答案。';
const SORT_OPTIONS: Array<{ value: RecordSortMode; label: string }> = [
  { value: 'date', label: '日期' }, { value: 'updated', label: '更新' }, { value: 'length', label: '篇幅' },
];

function formatDate(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
function displayTitle(entry: RecordEntry) { return entry.title || entry.contentText.split('\n')[0] || '无标题资料'; }
function typeForTab(tab?: RecordTab): RecordType {
  if (tab?.systemKey === 'weekly_review') return 'weekly_review';
  if (tab?.systemKey === 'journal') return 'journal';
  if (tab?.systemKey === 'reading') return 'reading';
  if (tab?.systemKey === 'knowledge' || tab?.systemKey === 'interview') return 'learning';
  return 'quick';
}

interface RecordPageProps {
  initialEntry?: RecordEntry | null;
  initialType?: RecordType;
  onAnalyzeWithAgent?: (prompt: string) => void;
}

/** 极简私人知识书房：知识脉搏、可拖拽 Tab 归类、多维快筛、双视图清单、右侧沉浸速览与 AI 伴学。 */
export function RecordPage({ initialEntry, initialType = 'quick', onAnalyzeWithAgent }: RecordPageProps) {
  const { showMessage } = useMessage();
  const today = useMemo(() => new Date(), []);
  const todayKey = formatDate(today);
  const [records, setRecords] = useState<RecordEntry[]>([]);
  const [tabs, setTabs] = useState<RecordTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<RecordSortMode>('date');
  const [viewMode, setViewMode] = useState<RecordViewMode>('list');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editing, setEditing] = useState<EditorTarget | null>(() => initialEntry === undefined ? null : { entry: initialEntry ?? undefined, type: initialEntry?.type ?? initialType });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestId = useRef(0);
  const [summaryCopy, setSummaryCopy] = useState(() => readPreference(SUMMARY_COPY_KEY) || DEFAULT_SUMMARY_COPY);
  const [summaryDraft, setSummaryDraft] = useState(summaryCopy);
  const [editingSummaryCopy, setEditingSummaryCopy] = useState(false);
  const [newTabName, setNewTabName] = useState('');
  const [isNewTabModalOpen, setIsNewTabModalOpen] = useState(false);
  const [creatingTab, setCreatingTab] = useState(false);
  const [draggingRecord, setDraggingRecord] = useState<RecordEntry | null>(null);
  const [reorderingTabs, setReorderingTabs] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const newTabInputRef = useRef<HTMLInputElement>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [trashEntries, setTrashEntries] = useState<RecordEntry[] | null>(null);
  const [clearingTrash, setClearingTrash] = useState(false);
  const [confirmClearTrash, setConfirmClearTrash] = useState(false);
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);
  const [importingBackup, setImportingBackup] = useState(false);
  const [deleteTabTarget, setDeleteTabTarget] = useState<RecordTab | null>(null);
  const [deletingTab, setDeletingTab] = useState(false);

  const range = useMemo(() => {
    const from = new Date(today); from.setFullYear(from.getFullYear() - 1);
    const to = new Date(today); to.setFullYear(to.getFullYear() + 1);
    return { from: formatDate(from), to: formatDate(to) };
  }, [today]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true); setLoadError(null);
    try {
      const [recordItems, tabItems] = await Promise.all([fetchRecords(range.from, range.to, { query: query.trim() }), fetchRecordTabs()]);
      if (id === requestId.current) { setRecords(recordItems); setTabs(tabItems); setLoadedQuery(query.trim()); }
    } catch (reason) {
      if (id === requestId.current) setLoadError(reason instanceof Error ? reason.message : '资料加载失败');
    } finally { if (id === requestId.current) setLoading(false); }
  }, [query, range.from, range.to]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), query ? 250 : 0);
    return () => { window.clearTimeout(timer); requestId.current += 1; };
  }, [load, query]);

  useEffect(() => {
    if (!isNewTabModalOpen) return;
    const frame = window.requestAnimationFrame(() => newTabInputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [isNewTabModalOpen]);

  const canShowRecords = loadedQuery === query.trim();
  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  const tabRecords = useMemo(
    () => (activeTabId === 'all' ? records : records.filter((entry) => entry.tabId === activeTabId)),
    [activeTabId, records],
  );
  const stats = useMemo(() => computeKnowledgeStats(records, today), [records, today]);
  const pulseCells = useMemo(() => buildWritingPulse(records, today, 12), [records, today]);
  const topTags = useMemo(() => extractTopTags(tabRecords, 8), [tabRecords]);
  const { flat: visibleRecords, groups } = useMemo(
    () => filterAndGroupRecords(tabRecords, { onlyFavorites, selectedTag, selectedDate, sortBy, today }),
    [tabRecords, onlyFavorites, selectedTag, selectedDate, sortBy, today],
  );

  const previewIndex = previewId ? visibleRecords.findIndex((item) => item.id === previewId) : -1;
  const previewEntry = previewIndex >= 0 ? visibleRecords[previewIndex] : (previewId ? records.find((item) => item.id === previewId) ?? null : null);
  const hasActiveFilters = Boolean(query.trim() || onlyFavorites || selectedTag || selectedDate);

  const clearAllFilters = () => { setQuery(''); setOnlyFavorites(false); setSelectedTag(null); setSelectedDate(null); };

  const save = async (input: SaveRecordInput) => {
    if (!input.tabId) throw new Error('请选择这篇资料所属的 Tab');
    setSaving(true);
    try {
      if (editing?.entry) await updateRecord(editing.entry.id, editing.entry.version, input);
      else await createRecord(input);
      setEditing(null); await load(); showMessage('success', '资料已保存');
    } catch (reason) { showMessage('error', reason instanceof Error ? reason.message : '保存失败'); throw reason; }
    finally { setSaving(false); }
  };

  const togglePin = async (entry: RecordEntry) => {
    try { await updateRecordFlags(entry.id, entry.version, { pinned: !entry.pinned }); await load(); showMessage('success', entry.pinned ? '已取消置顶' : '已置顶到精选区'); }
    catch (reason) { showMessage('error', reason instanceof Error ? reason.message : '置顶操作失败'); }
  };
  const toggleFavorite = async (entry: RecordEntry) => {
    try { await updateRecordFlags(entry.id, entry.version, { favorite: !entry.favorite }); await load(); }
    catch (reason) { showMessage('error', reason instanceof Error ? reason.message : '收藏失败'); }
  };
  const moveRecordToTab = async (entry: RecordEntry, targetTab: RecordTab) => {
    if (entry.tabId === targetTab.id) return;
    try {
      await updateRecord(entry.id, entry.version, {
        recordDate: entry.recordDate, type: entry.type, title: entry.title ?? undefined,
        contentHtml: entry.contentHtml, contentText: entry.contentText, tags: entry.tags, tabId: targetTab.id,
      });
      await load(); showMessage('success', `已移入「${targetTab.name}」`);
    } catch (reason) { showMessage('error', reason instanceof Error ? reason.message : '移动分类失败'); }
  };
  const triggerRecall = () => {
    const picked = pickRecallCandidate(records, today, previewId);
    if (!picked) { showMessage('info', '还没有可供重温的资料'); return; }
    setPreviewId(picked.id); showMessage('info', `随机重温：${displayTitle(picked)}`);
  };

  const beginCreate = () => setEditing({ tabId: activeTab?.id, type: typeForTab(activeTab) });
  const remove = async (entry: RecordEntry) => {
    if (confirmDeleteId !== entry.id) { setConfirmDeleteId(entry.id); return; }
    setDeletingId(entry.id);
    try {
      await trashRecord(entry.id, entry.version);
      if (previewId === entry.id) setPreviewId(null);
      setConfirmDeleteId(null); await load(); showMessage('success', '资料已移入回收站');
    } catch (reason) { showMessage('error', reason instanceof Error ? reason.message : '删除失败'); }
    finally { setDeletingId(null); }
  };

  const handleConfirmImport = async () => {
    if (!pendingImportFile) return;
    setImportingBackup(true);
    try { const count = await importRecordBackup(pendingImportFile); await load(); showMessage('success', `已恢复 ${count} 条资料`); setPendingImportFile(null); }
    catch (reason) { showMessage('error', reason instanceof Error ? reason.message : '导入失败'); }
    finally { setImportingBackup(false); }
  };
  const handleConfirmDeleteTab = async () => {
    if (!deleteTabTarget) return;
    setDeletingTab(true);
    try { await deleteRecordTab(deleteTabTarget.id); setActiveTabId('all'); await load(); showMessage('success', `已删除分类“${deleteTabTarget.name}”`); setDeleteTabTarget(null); }
    catch (reason) { showMessage('error', reason instanceof Error ? reason.message : '删除失败'); }
    finally { setDeletingTab(false); }
  };
  const clearTrash = async () => {
    if (clearingTrash) return;
    if (!confirmClearTrash) { setConfirmClearTrash(true); return; }
    setClearingTrash(true);
    try { const count = await clearRecordTrash(); setTrashEntries([]); showMessage('success', count ? `已永久删除 ${count} 条资料` : '回收站已经是空的'); }
    catch (reason) { showMessage('error', reason instanceof Error ? reason.message : '清空回收站失败'); }
    finally { setClearingTrash(false); setConfirmClearTrash(false); }
  };
  const submitNewTab = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newTabName.trim();
    if (!name || creatingTab) return;
    setCreatingTab(true);
    try { const tab = await createRecordTab(name); setIsNewTabModalOpen(false); setNewTabName(''); await load(); setActiveTabId(tab.id); showMessage('success', 'Tab 已创建'); }
    catch (reason) { showMessage('error', reason instanceof Error ? reason.message : 'Tab 创建失败'); }
    finally { setCreatingTab(false); }
  };
  const moveTab = async (tabId: string, targetIndex: number) => {
    if (reorderingTabs) return;
    const sourceIndex = tabs.findIndex((tab) => tab.id === tabId);
    if (sourceIndex < 0 || targetIndex < 0 || targetIndex >= tabs.length || sourceIndex === targetIndex) return;
    const previousTabs = tabs; const nextTabs = [...tabs];
    const [movedTab] = nextTabs.splice(sourceIndex, 1); nextTabs.splice(targetIndex, 0, movedTab);
    setTabs(nextTabs); setReorderingTabs(true);
    try { setTabs(await reorderRecordTabs(nextTabs.map((tab) => tab.id))); }
    catch (reason) { setTabs(previousTabs); showMessage('error', reason instanceof Error ? reason.message : 'Tab 排序保存失败'); }
    finally { setReorderingTabs(false); }
  };

  if (editing && loadedQuery === null && tabs.length === 0) return <main className={styles.workspace}><div className={styles.editorLoading}><h1>准备资料编辑器</h1>
    {loading ? <Skeleton variant="document" label="正在读取资料分类…" /> : <div className={styles.loadError} role="alert"><span>{loadError}</span><Button variant="outline" onClick={() => void load()}>重新加载资料</Button><Button variant="ghost" onClick={() => setEditing(null)}>返回资料</Button></div>}
  </div></main>;

  if (editing) return <RecordEditor date={editing.entry?.recordDate ?? todayKey} entry={editing.entry}
    initialType={editing.entry?.type ?? editing.type} initialTabId={editing.entry?.tabId ?? editing.tabId ?? (editing.type === 'journal' ? tabs.find((tab) => tab.systemKey === 'journal')?.id : undefined)}
    tabs={tabs} saving={saving} onSave={save} onBack={() => setEditing(null)} />;

  return (
    <main className={styles.workspace}>
      <TopBar title="资料" subtitle="个人知识书房" icon={<FileTextIcon size={16} />} search={
        <div className={styles.search}><MagnifyingGlassIcon size={15} /><input value={query} onChange={(event) => { setLoading(true); setLoadError(null); setQuery(event.target.value); }} aria-label="搜索资料" placeholder="搜索标题、正文或标签…" /></div>
      } actions={<>
        <TopBarAction iconOnly aria-label="随机重温" title="随机抽出一篇历史资料重温" disabled={!records.length} onClick={triggerRecall}><ShuffleIcon size={14} /></TopBarAction>
        <TopBarAction iconOnly aria-label="导出备份" onClick={() => void exportRecordBackup()} title="导出备份"><DownloadSimpleIcon size={14} /></TopBarAction>
        <TopBarAction iconOnly aria-label="导入备份" title="导入备份" onClick={() => importInputRef.current?.click()}><UploadSimpleIcon size={14} /></TopBarAction>
        <input ref={importInputRef} hidden type="file" aria-label="导入备份" accept=".zip,application/zip" onChange={(event) => { const file = event.target.files?.[0]; if (file) setPendingImportFile(file); event.target.value = ''; }} />
        <TopBarAction iconOnly aria-label="回收站" onClick={() => void fetchRecordTrash().then(setTrashEntries)} title="回收站"><TrashIcon size={14} /></TopBarAction>
        <TopBarAction variant="primary" onClick={beginCreate} icon={<PlusIcon size={15} weight="bold" />}>新增资料</TopBarAction>
      </>} />

      <div className={styles.studioShell} data-split={previewEntry ? 'true' : undefined}>
        <div className={styles.dashboard}>
          <RecordPulseHeader
            stats={stats} pulseCells={pulseCells} canShowRecords={canShowRecords} loading={loading}
            selectedDate={selectedDate} summaryCopy={summaryCopy} summaryDraft={summaryDraft}
            editingSummaryCopy={editingSummaryCopy} onStartEditCopy={() => setEditingSummaryCopy(true)}
            onSummaryDraftChange={setSummaryDraft} onSelectDate={setSelectedDate}
            onCommitSummaryCopy={() => {
              const nextCopy = summaryDraft.trim() || DEFAULT_SUMMARY_COPY;
              setSummaryCopy(nextCopy); setSummaryDraft(nextCopy); writePreference(SUMMARY_COPY_KEY, nextCopy); setEditingSummaryCopy(false);
            }}
            onCancelSummaryCopy={() => { setSummaryDraft(summaryCopy); setEditingSummaryCopy(false); }}
          />

          <section className={styles.library}>
            <div className={styles.libraryHeader}>
              <div>
                <h2>{activeTab?.name ?? '全部资料'}</h2>
                <span>{canShowRecords ? `${visibleRecords.length} 篇` : loading ? '正在读取…' : '— 篇'}</span>
                {loading && canShowRecords && <span role="status">正在更新资料…</span>}
              </div>
              <div className={styles.libraryHeaderRight}>
                {activeTab && !activeTab.systemKey && <button type="button" className={styles.deleteTabButton} onClick={() => setDeleteTabTarget(activeTab)}>删除 Tab</button>}
              </div>
            </div>

            <RecordTabBar
              tabs={tabs} activeTabId={activeTabId} reordering={reorderingTabs} draggingRecord={draggingRecord}
              onSelectTab={setActiveTabId} onMoveTab={(id, idx) => void moveTab(id, idx)}
              onDropRecordToTab={(entry, tab) => void moveRecordToTab(entry, tab)}
              onOpenNewTabModal={() => setIsNewTabModalOpen(true)}
            />

            <div className={styles.filterBar} aria-label="资料筛选与视图控制">
              <div className={styles.tagFilters}>
                {selectedDate && (
                  <button type="button" className={styles.activeChip} onClick={() => setSelectedDate(null)}>
                    日期 {selectedDate.slice(5)} <XIcon size={10} />
                  </button>
                )}
                {topTags.map(({ tag, count }) => (
                  <button key={tag} type="button" aria-pressed={selectedTag === tag}
                    className={selectedTag === tag ? styles.activeChip : styles.tagChip}
                    onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}>
                    #{tag} <em>{count}</em>
                  </button>
                ))}
              </div>

              <div className={styles.viewControls}>
                <button type="button" aria-label="仅看收藏" aria-pressed={onlyFavorites}
                  className={`${styles.favToggle} ${onlyFavorites ? styles.favToggleActive : ''}`}
                  onClick={() => setOnlyFavorites((prev) => !prev)}>
                  <HeartIcon size={12} weight={onlyFavorites ? 'fill' : 'regular'} />仅看收藏
                </button>
                <div className={styles.segmented} role="group" aria-label="排序方式">
                  {SORT_OPTIONS.map((opt) => (
                    <button key={opt.value} type="button" aria-pressed={sortBy === opt.value}
                      className={sortBy === opt.value ? styles.segActive : ''} onClick={() => setSortBy(opt.value)}>
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className={styles.segmented} role="group" aria-label="展示视图">
                  <button type="button" aria-label="列表视图" aria-pressed={viewMode === 'list'}
                    className={viewMode === 'list' ? styles.segActive : ''} onClick={() => setViewMode('list')}>
                    <ListBulletsIcon size={13} />
                  </button>
                  <button type="button" aria-label="卡片视图" aria-pressed={viewMode === 'grid'}
                    className={viewMode === 'grid' ? styles.segActive : ''} onClick={() => setViewMode('grid')}>
                    <SquaresFourIcon size={13} />
                  </button>
                </div>
              </div>
            </div>

            {loadError && <div className={styles.loadError} role="alert"><span>{loadError}{canShowRecords && '，当前显示上次读取的资料。'}</span><Button variant="outline" size="sm" onClick={() => void load()}>重新加载资料</Button></div>}

            <div key={activeTabId} aria-busy={loading}>
              <RecordCardList
                groups={groups} viewMode={viewMode} loading={loading} canShowRecords={canShowRecords}
                hasActiveFilters={hasActiveFilters} selectedId={previewEntry?.id ?? null}
                confirmDeleteId={confirmDeleteId} deletingId={deletingId}
                onSelect={(entry) => setPreviewId((prev) => (prev === entry.id ? null : entry.id))}
                onEdit={(entry) => setEditing({ entry, type: entry.type })}
                onTogglePin={(entry) => void togglePin(entry)}
                onToggleFavorite={(entry) => void toggleFavorite(entry)}
                onDelete={(entry) => void remove(entry)}
                onSelectTag={(tag) => setSelectedTag((prev) => (prev === tag ? null : tag))}
                onDragRecordStart={setDraggingRecord}
                onDragRecordEnd={() => setDraggingRecord(null)}
                onAnalyzeWithAgent={onAnalyzeWithAgent}
                onClearFilters={clearAllFilters}
                onCreate={beginCreate}
              />
            </div>
          </section>
        </div>

        {previewEntry && (
          <div className={styles.readerPane}>
            <RecordQuickReader
              entry={previewEntry} tabs={tabs}
              index={previewIndex >= 0 ? previewIndex : 0}
              total={Math.max(1, visibleRecords.length)}
              hasPrev={previewIndex > 0}
              hasNext={previewIndex >= 0 && previewIndex < visibleRecords.length - 1}
              onPrev={() => { if (previewIndex > 0) setPreviewId(visibleRecords[previewIndex - 1].id); }}
              onNext={() => { if (previewIndex >= 0 && previewIndex < visibleRecords.length - 1) setPreviewId(visibleRecords[previewIndex + 1].id); }}
              onClose={() => setPreviewId(null)}
              onEdit={(entry) => setEditing({ entry, type: entry.type })}
              onTogglePin={(entry) => void togglePin(entry)}
              onToggleFavorite={(entry) => void toggleFavorite(entry)}
              onSelectTag={(tag) => setSelectedTag((prev) => (prev === tag ? null : tag))}
              onAnalyzeWithAgent={onAnalyzeWithAgent}
            />
          </div>
        )}
      </div>

      {trashEntries && <div className={styles.trashPage}><div className={styles.trashHeader}><div><h2>回收站</h2><span>{trashEntries.length} 条资料</span></div><div>{trashEntries.length > 0 && <button type="button" className={confirmClearTrash ? styles.confirmClear : ''} disabled={clearingTrash} onClick={() => void clearTrash()}>{clearingTrash ? '清空中…' : confirmClearTrash ? '确认清空' : '清空'}</button>}<button type="button" disabled={clearingTrash} onClick={() => { setConfirmClearTrash(false); setTrashEntries(null); }} aria-label="关闭回收站"><XIcon size={16} /></button></div></div>
        <div className={styles.trashList}>{trashEntries.length ? trashEntries.map((entry) => <article key={entry.id}><div><strong>{displayTitle(entry)}</strong><span>{entry.recordDate}</span></div><button type="button" onClick={async () => { await restoreRecord(entry.id, entry.version); setTrashEntries(await fetchRecordTrash()); await load(); }}><ArrowCounterClockwiseIcon size={14} />恢复</button></article>) : <div className={styles.empty}>回收站是空的</div>}</div></div>}

      <Modal open={isNewTabModalOpen} title="新建 Tab" onClose={() => { if (!creatingTab) { setIsNewTabModalOpen(false); setNewTabName(''); } }} width={420} centered>
        <form className={styles.newTabDialog} onSubmit={submitNewTab}>
          <label htmlFor="new-record-tab">Tab 名称</label>
          <TextInput ref={newTabInputRef} id="new-record-tab" value={newTabName} onChange={(event) => setNewTabName(event.target.value)} placeholder="例如：项目复盘" maxLength={20} required disabled={creatingTab} />
          <span className={styles.inputHint}>最多 20 个字符</span>
          <div className={styles.dialogActions}>
            <Button type="button" variant="outline" onClick={() => { if (!creatingTab) { setIsNewTabModalOpen(false); setNewTabName(''); } }} disabled={creatingTab}>取消</Button>
            <Button type="submit" variant="primary" disabled={!newTabName.trim() || creatingTab}>{creatingTab ? '创建中…' : '创建'}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog open={Boolean(pendingImportFile)} title="确认恢复资料备份" tone="warning" confirmText="确认覆盖导入" confirmVariant="primary" busy={importingBackup}
        description="导入将使用备份文件内容合并与替换当前资料库，建议提前导出备份以防丢失。确定要继续导入吗？"
        onClose={() => { if (!importingBackup) setPendingImportFile(null); }} onConfirm={() => void handleConfirmImport()} />
      <ConfirmDialog open={Boolean(deleteTabTarget)} title="确认删除分类" tone="danger" confirmText="删除分类" confirmVariant="danger" busy={deletingTab}
        description={`确定要删除 Tab“${deleteTabTarget?.name}”吗？分类下的全部资料仍会保留在“全部”中，不会被丢弃。`}
        onClose={() => { if (!deletingTab) setDeleteTabTarget(null); }} onConfirm={() => void handleConfirmDeleteTab()} />
    </main>
  );
}
