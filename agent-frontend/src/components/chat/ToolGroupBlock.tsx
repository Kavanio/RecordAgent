import React, { useMemo, useState } from 'react';
import { AlertCircle, ChevronDown, Layers, Loader2 } from 'lucide-react';
import type { ToolExecution } from '../../types/chat';
import { formatToolGroupSummary, toolExecutionToTraceNode } from '../../features/chat/messageBlocks';
import { ScriptRunCard } from './ScriptRunCard';
import { ToolCall, toolNodeToToolCallProps } from './ToolCall';
import styles from './ToolGroupBlock.module.css';

function isScriptRunTool(tool: ToolExecution): boolean {
  return tool.toolName === 'script_run' || tool.toolName === 'script_run_trusted';
}

export interface ToolGroupBlockProps {
  tools: ToolExecution[];
  isGenerating: boolean;
  /** 同阶段工具执行完后仍在继续思考分析时为 true，展示“正在分析结果…”。 */
  isAnalyzing?: boolean;
  defaultOpen?: boolean;
  resolveToolLabel?: (toolName: string) => string | undefined;
}

/**
 * 阶段活动折叠条：将同一工作阶段内连续的工具调用聚合为单行中文摘要（如“已读取文件、编辑文件、运行命令（5 项）”），点击展开查看各工具详情。
 */
export const ToolGroupBlock: React.FC<ToolGroupBlockProps> = ({
  tools,
  isGenerating,
  isAnalyzing = false,
  defaultOpen = false,
  resolveToolLabel,
}) => {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const hasStreamingScript = isGenerating && tools.some(
    (t) => t.status === 'running' && isScriptRunTool(t),
  );
  const open = userOpen !== null ? userOpen : defaultOpen || hasStreamingScript;
  const summary = useMemo(
    () => formatToolGroupSummary(tools, isGenerating, { analyzingAfterTools: isAnalyzing }),
    [tools, isGenerating, isAnalyzing],
  );

  if (tools.length === 0) return null;

  // 纯部署脚本执行组直接展示专属 ScriptRunCard，避免外层再套一层“已运行部署脚本”折叠框
  if (tools.every(isScriptRunTool)) {
    return (
      <div className={styles.container}>
        <div className={styles.list}>
          {tools.map((tool, index) => (
            <ScriptRunCard
              key={tool.toolCallId || index}
              tool={tool}
              defaultOpen={isGenerating || tool.status === 'running' || tools.length === 1}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <button
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        onClick={() => setUserOpen(!open)}
      >
        <span className={styles.iconWrap}>
          {summary.running ? (
            <Loader2 size={14} className={styles.spinner} aria-hidden="true" />
          ) : summary.failedCount > 0 ? (
            <AlertCircle size={14} className={styles.failedIcon} aria-hidden="true" />
          ) : (
            <Layers size={14} className={styles.doneIcon} aria-hidden="true" />
          )}
        </span>

        <span className={`${styles.label} ${summary.running ? styles.runningShimmer : ''}`}>
          {summary.label}
        </span>

        <ChevronDown
          size={13}
          aria-hidden="true"
          className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`}
        />
      </button>

      <div className={`${styles.channel} ${open ? styles.channelOpen : ''}`}>
        <div className={styles.channelInner}>
          <div className={styles.list}>
            {tools.map((tool, index) => (
              isScriptRunTool(tool) ? (
                <ScriptRunCard
                  key={tool.toolCallId || index}
                  tool={tool}
                  defaultOpen
                />
              ) : (
                <ToolCall
                  key={tool.toolCallId || index}
                  {...toolNodeToToolCallProps(toolExecutionToTraceNode(tool, resolveToolLabel))}
                />
              )
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
