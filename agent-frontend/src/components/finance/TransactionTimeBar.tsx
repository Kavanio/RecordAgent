import React from 'react';
import { Calendar, Clock } from 'lucide-react';
import { formatLocalDate } from '../../services/dailyEvents';
import { shiftLocalDate } from '../../features/finance/amountExpression';
import styles from './TransactionModal.module.css';

function formatDateBadge(dateStr: string): string {
  const parts = dateStr.split('-');
  return parts.length === 3 ? `${parts[0]}/${parts[1]}/${parts[2]}` : dateStr;
}

interface TransactionTimeBarProps {
  dateInput: string;
  timeInput: string;
  expanded: boolean;
  disabled: boolean;
  onDateChange: (nextDate: string) => void;
  onTimeChange: (nextTime: string) => void;
  onToggleExpanded: () => void;
}

/** 紧凑日期/时间条：支持今天/昨天/前天一键切换，点击右侧时间戳按需展开精细选择。 */
export const TransactionTimeBar: React.FC<TransactionTimeBarProps> = ({
  dateInput,
  timeInput,
  expanded,
  disabled,
  onDateChange,
  onTimeChange,
  onToggleExpanded,
}) => {
  const todayStr = formatLocalDate(new Date());
  const yesterdayStr = shiftLocalDate(-1);
  const twoDaysAgoStr = shiftLocalDate(-2);

  return (
    <div className={styles.timeSection}>
      <div className={styles.timeBar}>
        <div className={styles.dateQuickGroup} role="group" aria-label="快捷日期">
          {[
            { label: '今天', value: todayStr },
            { label: '昨天', value: yesterdayStr },
            { label: '前天', value: twoDaysAgoStr },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              className={`${styles.dateChip} ${dateInput === item.value ? styles.dateChipActive : ''}`}
              onClick={() => onDateChange(item.value)}
              disabled={disabled}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`${styles.dateTimeToggle} ${expanded ? styles.dateTimeToggleActive : ''}`}
          onClick={onToggleExpanded}
          disabled={disabled}
          aria-expanded={expanded}
        >
          <Calendar size={12} aria-hidden="true" />
          <span>{formatDateBadge(dateInput)}</span>
          <Clock size={12} aria-hidden="true" />
          <span>{timeInput}</span>
        </button>
      </div>
      {expanded ? (
        <div className={styles.dateTimeInputs}>
          <label className={styles.dateTimeField}>
            <span>日期</span>
            <input
              name="date"
              type="date"
              className={styles.textInput}
              value={dateInput}
              onChange={(event) => onDateChange(event.target.value)}
              disabled={disabled}
              required
            />
          </label>
          <label className={styles.dateTimeField}>
            <span>时间</span>
            <input
              name="time"
              type="time"
              className={styles.textInput}
              value={timeInput}
              onChange={(event) => onTimeChange(event.target.value)}
              disabled={disabled}
              required
            />
          </label>
        </div>
      ) : (
        <>
          <input type="hidden" name="date" value={dateInput} />
          <input type="hidden" name="time" value={timeInput} />
        </>
      )}
    </div>
  );
};
