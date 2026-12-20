import React, { useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { PlusIcon } from '@phosphor-icons/react';
import type { RecordEntry, RecordTab } from '../../types/record';
import styles from './RecordPage.module.css';

const IS_MAC = navigator.platform.toLowerCase().includes('mac');
const TAB_SHORTCUT_LABEL = IS_MAC ? 'Command + 左右方向键' : 'Ctrl + 左右方向键';

interface RecordTabBarProps {
  tabs: RecordTab[];
  activeTabId: string;
  reordering: boolean;
  draggingRecord: RecordEntry | null;
  onSelectTab: (tabId: string) => void;
  onMoveTab: (tabId: string, targetIndex: number) => void;
  onDropRecordToTab: (entry: RecordEntry, tab: RecordTab) => void;
  onOpenNewTabModal: () => void;
}

/** 资料分类导航栏：支持指针拖拽排序、快捷键调整顺序以及接收拖入资料一键归类。 */
export const RecordTabBar: React.FC<RecordTabBarProps> = ({
  tabs,
  activeTabId,
  reordering,
  draggingRecord,
  onSelectTab,
  onMoveTab,
  onDropRecordToTab,
  onOpenNewTabModal,
}) => {
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null);
  const [dragOverTabId, setDragOverTabId] = useState<string | null>(null);
  const [dropTargetTabId, setDropTargetTabId] = useState<string | null>(null);
  const tabPointerDragRef = useRef<{ tabId: string; pointerId: number; startX: number; startY: number; dragging: boolean } | null>(null);
  const suppressTabClickRef = useRef(false);

  const resetTabPointerDrag = () => {
    tabPointerDragRef.current = null;
    setDraggedTabId(null);
    setDragOverTabId(null);
  };

  const tabIdAtPoint = (clientX: number, clientY: number) => (
    (document.elementFromPoint(clientX, clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-record-tab-id]')?.dataset.recordTabId ?? null
  );

  const handleTabPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, tabId: string) => {
    if (event.button !== 0 || reordering) return;
    tabPointerDragRef.current = { tabId, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, dragging: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleTabPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = tabPointerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.dragging && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) return;
    drag.dragging = true;
    setDraggedTabId(drag.tabId);
    setDragOverTabId(tabIdAtPoint(event.clientX, event.clientY));
    event.preventDefault();
  };

  const handleTabPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = tabPointerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (drag.dragging) {
      const targetId = tabIdAtPoint(event.clientX, event.clientY);
      if (targetId) onMoveTab(drag.tabId, tabs.findIndex((tab) => tab.id === targetId));
      suppressTabClickRef.current = true;
      window.setTimeout(() => { suppressTabClickRef.current = false; }, 0);
    }
    resetTabPointerDrag();
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, tabId: string) => {
    const mod = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    if (!mod || event.altKey || event.shiftKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    onMoveTab(tabId, tabs.findIndex((tab) => tab.id === tabId) + (event.key === 'ArrowLeft' ? -1 : 1));
  };

  return (
    <nav className={styles.tabs} aria-label="资料分类">
      <button
        type="button"
        aria-pressed={activeTabId === 'all'}
        className={activeTabId === 'all' ? styles.activeTab : ''}
        onClick={() => onSelectTab('all')}
      >
        全部
      </button>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-pressed={activeTabId === tab.id}
          data-record-tab-id={tab.id}
          className={`${styles.tabButton} ${activeTabId === tab.id ? styles.activeTab : ''} ${draggedTabId === tab.id ? styles.draggingTab : ''} ${dragOverTabId === tab.id && draggedTabId !== tab.id ? styles.dragTarget : ''} ${dropTargetTabId === tab.id ? styles.recordDropTarget : ''}`}
          aria-label={`${tab.name}，可拖拽排序`}
          title={`拖拽排序（${TAB_SHORTCUT_LABEL}）；也可把资料拖入归类`}
          onClick={() => { if (!suppressTabClickRef.current) onSelectTab(tab.id); }}
          onKeyDown={(event) => handleTabKeyDown(event, tab.id)}
          onPointerDown={(event) => handleTabPointerDown(event, tab.id)}
          onPointerMove={handleTabPointerMove}
          onPointerUp={handleTabPointerUp}
          onPointerCancel={resetTabPointerDrag}
          onDragOver={(event) => { if (draggingRecord) { event.preventDefault(); setDropTargetTabId(tab.id); } }}
          onDragLeave={() => { if (dropTargetTabId === tab.id) setDropTargetTabId(null); }}
          onDrop={(event) => {
            event.preventDefault();
            setDropTargetTabId(null);
            if (draggingRecord) onDropRecordToTab(draggingRecord, tab);
          }}
        >
          {tab.name}
        </button>
      ))}
      <button type="button" className={styles.addTab} onClick={onOpenNewTabModal}>
        <PlusIcon size={13} weight="bold" />新建分类
      </button>
    </nav>
  );
};
