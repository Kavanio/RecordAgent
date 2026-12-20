import { formatLocalDate } from '../../services/dailyEvents';
import { readPreference, writePreference } from '../../services/desktopPreferences';

const LAST_ACCOUNT_PREF_KEY = 'butvan.finance.quickEntry.lastAccountId';

/** 安全求值的结果：支持两位小数常规金额与 + - * / () 算术表达式。 */
export interface AmountEvalResult {
  valid: boolean;
  value: number | null;
  isExpression: boolean;
  error?: string;
}

/** 将全角数字与常见中文/全角运算符号归一化。 */
function normalizeNumericText(raw: string): string {
  return raw
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[＋]/g, '+')
    .replace(/[－—–]/g, '-')
    .replace(/[×xX＊]/g, '*')
    .replace(/[÷／]/g, '/')
    .replace(/[（]/g, '(')
    .replace(/[）]/g, ')')
    .replace(/[。．]/g, '.')
    .replace(/[¥￥,\s]/g, '');
}

/** 递归下降求值，仅允许数字、小数点与 + - * / ()，无 eval 风险。 */
export function evaluateAmountExpression(raw: string): AmountEvalResult {
  const normalized = normalizeNumericText(raw);
  if (!normalized) return { valid: false, value: null, isExpression: false };
  if (!/^[0-9+\-*/().]+$/.test(normalized)) {
    return { valid: false, value: null, isExpression: false, error: '金额格式不正确' };
  }

  const isExpression = /[+\-*/()]/.test(normalized);
  if (!isExpression) {
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { valid: false, value: null, isExpression: false, error: '金额需大于 0' };
    }
    return { valid: true, value: Math.round(parsed * 100) / 100, isExpression: false };
  }

  let index = 0;
  const parseExpr = (): number => {
    let left = parseTerm();
    while (index < normalized.length && (normalized[index] === '+' || normalized[index] === '-')) {
      const op = normalized[index++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };
  const parseTerm = (): number => {
    let left = parseFactor();
    while (index < normalized.length && (normalized[index] === '*' || normalized[index] === '/')) {
      const op = normalized[index++];
      const right = parseFactor();
      if (op === '/') {
        if (right === 0) throw new Error('除数不能为 0');
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  };
  const parseFactor = (): number => {
    if (normalized[index] === '+') {
      index++;
      return parseFactor();
    }
    if (normalized[index] === '-') {
      index++;
      return -parseFactor();
    }
    if (normalized[index] === '(') {
      index++;
      const value = parseExpr();
      if (normalized[index] !== ')') throw new Error('括号未闭合');
      index++;
      return value;
    }
    const start = index;
    let dotCount = 0;
    while (index < normalized.length && ((normalized[index] >= '0' && normalized[index] <= '9') || normalized[index] === '.')) {
      if (normalized[index] === '.') dotCount++;
      index++;
    }
    if (start === index || dotCount > 1) throw new Error('表达式格式有误');
    const num = Number(normalized.slice(start, index));
    if (!Number.isFinite(num)) throw new Error('数值超出范围');
    return num;
  };

  try {
    const result = parseExpr();
    if (index !== normalized.length) {
      return { valid: false, value: null, isExpression: true, error: '表达式不完整' };
    }
    if (!Number.isFinite(result) || result <= 0) {
      return { valid: false, value: null, isExpression: true, error: '计算结果需大于 0' };
    }
    return { valid: true, value: Math.round(result * 100) / 100, isExpression: true };
  } catch (err) {
    return {
      valid: false,
      value: null,
      isExpression: true,
      error: err instanceof Error ? err.message : '表达式格式有误',
    };
  }
}

/** 按相对天数偏移返回 YYYY-MM-DD。 */
export function shiftLocalDate(daysOffset: number, baseDate: Date = new Date()): string {
  const next = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + daysOffset);
  return formatLocalDate(next);
}

/** 记忆与读取上次记账使用的账户（经桌面统一偏好模块持久化）。 */
export function readLastUsedAccountId(): string | null {
  return readPreference(LAST_ACCOUNT_PREF_KEY);
}

export function rememberLastUsedAccountId(accountId: string): void {
  if (!accountId.trim()) return;
  writePreference(LAST_ACCOUNT_PREF_KEY, accountId.trim());
}
