import type { RecordEntry, RecordType } from '../../types/record';
import { CalendarView } from '../calendar/CalendarView';
import { FinancePage } from '../finance/FinancePage';
import { MaterialsPage } from '../materials/MaterialsPage';
import { RecordPage } from '../record/RecordPage';
import { LifeStatusPage } from '../review/status/LifeStatusPage';
import { ServerScriptPage } from '../script/ServerScriptPage';
import { StudyPage } from '../study/StudyPage';
import { TaskPage } from '../task/TaskPage';
import type { SidebarFeatureId } from './sidebarFeatures';

interface FeatureWorkspaceViewProps {
  activeFeature: Exclude<SidebarFeatureId, 'chat'>;
  recordTarget: RecordEntry | null | undefined;
  recordInitialType: RecordType;
  existingSessionIds: Set<string>;
  onOpenSession: (sessionId: string) => void;
  onOpenSettings: (tab: string) => void;
  onAnalyzeWithAgent?: (prompt: string) => void;
}

export function FeatureWorkspaceView({
  activeFeature,
  recordTarget,
  recordInitialType,
  existingSessionIds,
  onOpenSession,
  onOpenSettings,
  onAnalyzeWithAgent,
}: FeatureWorkspaceViewProps) {
  switch (activeFeature) {
    case 'task':
      return <TaskPage onOpenSettings={() => onOpenSettings('task')} />;
    case 'script':
      return (
        <ServerScriptPage
          onOpenSettings={() => onOpenSettings('backend')}
          onAnalyzeWithAgent={onAnalyzeWithAgent}
        />
      );
    case 'status':
      return <LifeStatusPage onOpenSettings={(tab = 'review') => onOpenSettings(tab)} />;
    case 'calendar':
      return <CalendarView />;
    case 'finance':
      return <FinancePage onAnalyzeWithAgent={onAnalyzeWithAgent} />;
    case 'record':
      return <RecordPage initialEntry={recordTarget} initialType={recordInitialType} onAnalyzeWithAgent={onAnalyzeWithAgent} />;
    case 'materials':
      return <MaterialsPage existingSessionIds={existingSessionIds} onOpenSession={onOpenSession} />;
    case 'study':
      return <StudyPage />;
  }
}
