import React, { useMemo, useState } from 'react';
import type { FinanceExpenseInsights } from '../../types/finance';
import { buildCashflowSankey } from '../../features/finance/cashflowAnalytics';
import { financeCategoryColor } from './financeCategoryColors';
import styles from './CashflowFlowCard.module.css';

const money = (value: number) => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(value);
const truncate = (text: string, max = 7) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

interface CashflowFlowCardProps {
  insights: FinanceExpenseInsights | null;
  categoryColors?: Record<string, string>;
  focusedCategory?: string | null;
  onSelectCategory?: (category: string | null) => void;
  onDrilldownCategory?: (category: string) => void;
}

/** 极简三列资金流向桑基图：支出账户 -> 本期支出池 -> 核心消费去向；悬停点亮整条链路，点击分类联动主图。 */
export const CashflowFlowCard: React.FC<CashflowFlowCardProps> = ({
  insights,
  categoryColors,
  focusedCategory = null,
  onSelectCategory,
  onDrilldownCategory,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const width = 560;
  const height = 236;
  const leftX = 104;
  const hubX = width / 2;
  const rightX = width - 104;
  const nodeW = 8;

  const sankey = useMemo(
    () => buildCashflowSankey(
      insights,
      (cat) => financeCategoryColor(cat, 'expense', categoryColors),
      width,
      height,
    ),
    [insights, categoryColors],
  );

  if (!sankey) return null;

  const activeId = hoveredId ?? (focusedCategory ? `cat:${focusedCategory}` : null);
  const activeNode = [sankey.hub, ...sankey.accounts, ...sankey.categories].find((item) => item.id === activeId) ?? null;
  const activeLink = sankey.links.find((item) => item.id === activeId) ?? null;

  const isLinkLit = (sourceId: string, targetId: string, linkId: string) => {
    if (!activeId) return true;
    return activeId === linkId || activeId === sourceId || activeId === targetId || activeId === sankey.hub.id;
  };

  return (
    <section className={styles.card} aria-label="资金流向视图">
      <div className={styles.header}>
        <div>
          <h3>资金流向</h3>
          <p>
            {activeLink
              ? `${activeLink.label} · ${money(activeLink.amount)}（占 ${activeLink.share.toFixed(1)}%）`
              : activeNode
                ? `${activeNode.label} · ${money(activeNode.amount)}（占本期支出 ${activeNode.share.toFixed(1)}%）`
                : '从支出账户到消费去向的实时路径 · 点击右侧分类聚焦主图'}
          </p>
        </div>
        <span className={styles.totalPill}>支出池 {money(sankey.totalExpense)}</span>
      </div>

      <div className={styles.canvasWrap} onMouseLeave={() => setHoveredId(null)}>
        <svg viewBox={`0 0 ${width} ${height}`} className={styles.svg} role="img" aria-label="资金流向桑基图">
          {/* 贝塞尔流向丝带 */}
          <g>
            {sankey.links.map((link) => {
              const lit = isLinkLit(link.sourceId, link.targetId, link.id);
              return (
                <path
                  key={link.id}
                  d={link.path}
                  fill="none"
                  stroke={link.color}
                  strokeWidth={link.thickness}
                  strokeOpacity={activeId ? (lit ? 0.52 : 0.08) : 0.24}
                  className={styles.ribbon}
                  onMouseEnter={() => setHoveredId(link.id)}
                />
              );
            })}
          </g>

          {/* 左侧：支出账户节点 */}
          {sankey.accounts.map((node) => {
            const lit = !activeId || activeId === node.id || activeId.startsWith(`${node.id}->`) || activeId === sankey.hub.id;
            return (
              <g
                key={node.id}
                className={styles.nodeGroup}
                opacity={lit ? 1 : 0.35}
                onMouseEnter={() => setHoveredId(node.id)}
              >
                <rect x={leftX} y={node.y} width={nodeW} height={node.height} rx={3} fill={node.color} />
                <text x={leftX - 8} y={node.y + node.height / 2 - 2} textAnchor="end" className={styles.nodeLabel}>
                  {truncate(node.label, 8)}
                </text>
                <text x={leftX - 8} y={node.y + node.height / 2 + 10} textAnchor="end" className={styles.nodeAmount}>
                  {node.share.toFixed(0)}%
                </text>
              </g>
            );
          })}

          {/* 中央：支出汇流节点 */}
          <g className={styles.nodeGroup} onMouseEnter={() => setHoveredId(sankey.hub.id)}>
            <rect x={hubX - nodeW / 2} y={sankey.hub.y} width={nodeW} height={sankey.hub.height} rx={4} fill={sankey.hub.color} />
            <text x={hubX} y={sankey.hub.y - 7} textAnchor="middle" className={styles.hubLabel}>支出池</text>
          </g>

          {/* 右侧：消费分类节点（可点击聚焦或下钻） */}
          {sankey.categories.map((node) => {
            const rawCategory = node.id.startsWith('cat:') && node.id !== 'cat:__others__' ? node.id.slice(4) : null;
            const lit = !activeId || activeId === node.id || activeId.endsWith(`->${node.id}`) || activeId === sankey.hub.id;
            const isSelected = Boolean(rawCategory && focusedCategory === rawCategory);
            return (
              <g
                key={node.id}
                className={rawCategory ? styles.interactiveNode : styles.nodeGroup}
                opacity={lit ? 1 : 0.35}
                role={rawCategory ? 'button' : undefined}
                tabIndex={rawCategory ? 0 : undefined}
                aria-label={rawCategory ? `聚焦分类 ${rawCategory}，支出 ${money(node.amount)}` : undefined}
                onMouseEnter={() => setHoveredId(node.id)}
                onFocus={() => setHoveredId(node.id)}
                onBlur={() => setHoveredId(null)}
                onClick={() => {
                  if (!rawCategory) return;
                  if (isSelected && onDrilldownCategory) onDrilldownCategory(rawCategory);
                  else onSelectCategory?.(isSelected ? null : rawCategory);
                }}
                onKeyDown={(event) => {
                  if (!rawCategory) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectCategory?.(isSelected ? null : rawCategory);
                  }
                }}
              >
                <rect x={rightX - nodeW} y={node.y} width={nodeW} height={node.height} rx={3} fill={node.color} />
                <text x={rightX + 6} y={node.y + node.height / 2 - 2} textAnchor="start" className={styles.nodeLabel} fontWeight={isSelected ? 700 : 500}>
                  {truncate(node.label, 8)}
                </text>
                <text x={rightX + 6} y={node.y + node.height / 2 + 10} textAnchor="start" className={styles.nodeAmount}>
                  {money(node.amount)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
};
