import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  CaretRightIcon,
  ClockCounterClockwiseIcon,
  SparkleIcon,
  WalletIcon,
} from '@phosphor-icons/react';
import type { FinanceOverview } from '../../types/finance';
import type { FinanceHealthMetrics, NetWorthPoint } from '../../features/finance/wealthTerminalData';
import { Button } from '../common/Button';
import { AnimatedNumber } from '../common/AnimatedNumber';
import { Skeleton } from '../common/Skeleton';
import styles from './FinanceSummary.module.css';

interface FinanceSummaryProps {
  overview: FinanceOverview | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenAssets: () => void;
  inspectedPoint?: NetWorthPoint | null;
  metrics?: FinanceHealthMetrics | null;
}

const money = (value: number) => new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(value);
const signedMoney = (value: number) => `${value > 0 ? '+' : value < 0 ? '-' : ''}${money(Math.abs(value))}`;

/** 资产与月度收支摘要；支持联动 K 线十字准星回溯历史净值，并展示极简财务体检指标带。 */
export function FinanceSummary({
  overview,
  loading,
  error,
  onRetry,
  onOpenAssets,
  inspectedPoint = null,
  metrics = null,
}: FinanceSummaryProps) {
  const monthNet = overview ? overview.monthIncome - overview.monthExpense : 0;

  return (
    <section className={styles.summary} aria-label="本月财务概览" aria-busy={loading}>
      {error && (
        <div className={styles.error} role="alert">
          <div>
            <strong>{overview ? '更新未完成，以下为上次读取的数据' : '财务概览加载失败'}</strong>
            <p>{error}</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={loading}>重新加载概览</Button>
        </div>
      )}
      {overview && loading && <span className={styles.refreshStatus} role="status">正在更新资产与收支…</span>}
      {!overview ? (
        !error && <Skeleton variant="metrics" label="正在读取资产与收支…" />
      ) : (
        <>
          <div className={styles.metrics}>
            <button type="button" className={styles.assets} onClick={onOpenAssets} aria-label="查看全部资产详情">
              <div className={styles.assetTop}>
                <span className={styles.label}><WalletIcon size={15} />总资产</span>
                <span className={`${styles.netBadge} ${monthNet >= 0 ? styles.netPositive : styles.netNegative}`}>
                  本月 {signedMoney(monthNet)}
                </span>
              </div>
              <strong className={styles.assetAmount}>
                <AnimatedNumber value={overview.totalAssets} fractionDigits={2} format={money} />
              </strong>
              {inspectedPoint ? (
                <span className={styles.timeTravelFoot}>
                  <ClockCounterClockwiseIcon size={12} aria-hidden="true" />
                  回溯 {inspectedPoint.date.slice(5)} 收盘 <b>{money(inspectedPoint.close)}</b>
                  <em className={inspectedPoint.delta >= 0 ? styles.netPositiveText : styles.netNegativeText}>
                    {signedMoney(inspectedPoint.delta)}
                  </em>
                </span>
              ) : (
                <span className={styles.assetFoot}>
                  {overview.accounts.length} 个资产账户
                  <span>查看详情<CaretRightIcon size={12} /></span>
                </span>
              )}
            </button>

            <dl className={styles.monthStats}>
              <div className={styles.income}>
                <dt><ArrowDownLeftIcon size={15} />本月收入</dt>
                <dd><AnimatedNumber value={overview.monthIncome} fractionDigits={2} format={money} /></dd>
                <small>含自动计提收益</small>
              </div>
              <div className={styles.expense}>
                <dt><ArrowUpRightIcon size={15} />本月支出</dt>
                <dd><AnimatedNumber value={overview.monthExpense} fractionDigits={2} format={money} /></dd>
                <small>日常消费与支出</small>
              </div>
              <div className={styles.yield}>
                <dt><SparkleIcon size={15} />理财收益</dt>
                <dd><AnimatedNumber value={overview.monthYield} fractionDigits={2} format={money} /></dd>
                <small>本月累计计提</small>
              </div>
            </dl>
          </div>

          {metrics && metrics.totalDays > 0 && (
            <div className={styles.healthStrip} aria-label="财务健康度指标">
              <div className={styles.healthItem} title="当前所选趋势周期的收入减去支出">
                <span>区间净现金流</span>
                <b className={metrics.netCashflow >= 0 ? styles.netPositiveText : styles.netNegativeText}>
                  {signedMoney(metrics.netCashflow)}
                </b>
              </div>
              <div className={styles.healthItem} title="（区间收入 - 区间支出）/ 区间收入">
                <span>储蓄率</span>
                <b>{metrics.savingsRate !== null ? `${metrics.savingsRate.toFixed(1)}%` : '—'}</b>
              </div>
              <div className={styles.healthItem} title={`按当前周期 ${metrics.totalDays} 天均摊的日均支出`}>
                <span>日均支出</span>
                <b>{money(metrics.dailyAvgExpense)}</b>
              </div>
              <div className={styles.healthItem} title="按当前日均支出测算，现有总资产可维持的天数">
                <span>资产安全跑道</span>
                <b>{metrics.runwayDays !== null ? `约 ${metrics.runwayDays} 天` : '充裕'}</b>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
