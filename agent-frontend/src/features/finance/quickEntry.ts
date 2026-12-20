import { formatLocalDate } from '../../services/dailyEvents';
import type { FinanceAccount, FinanceTransaction } from '../../types/finance';
import { evaluateAmountExpression, shiftLocalDate } from './amountExpression';

export { evaluateAmountExpression, readLastUsedAccountId, rememberLastUsedAccountId, shiftLocalDate } from './amountExpression';
export type { AmountEvalResult } from './amountExpression';

/** 一句话速记的结构化解析结果。 */
export interface QuickEntryParseResult {
  matched: boolean;
  entryType?: 'expense' | 'income';
  amount?: number;
  amountExpression?: string;
  accountId?: string;
  accountName?: string;
  category?: string;
  note?: string;
  date?: string;
  dateLabel?: string;
  time?: string;
}

const DEFAULT_NOTES_BY_CATEGORY: Record<string, readonly string[]> = {
  餐饮: ['午餐', '晚餐', '早餐', '咖啡', '外卖', '奶茶'],
  交通: ['地铁', '打车', '公交', '高铁', '停车费', '加油'],
  购物: ['日用品', '超市采购', '服饰', '数码配件', '快递网购'],
  居住: ['房租', '电费', '水费', '宽带', '物业费', '话费'],
  娱乐: ['电影', '会员订阅', '聚餐', '游戏', '门票'],
  学习: ['买书', '在线课程', 'AI 订阅', '资料费', '文具'],
  医疗: ['买药', '挂号', '体检', '保健品'],
  其他: ['杂项支出', '人情往来', '临时消费'],
  工资: ['月度工资', '基础薪资', '补发工资'],
  奖金: ['绩效奖金', '年终奖', '项目奖金'],
  报销: ['差旅报销', '餐费报销', '交通报销'],
  转入: ['朋友转账', '家人转入', '退款到账'],
  兼职: ['副业收入', '外包结算', '稿费'],
};

const EXPENSE_KEYWORDS: Record<string, readonly string[]> = {
  餐饮: ['早饭', '早餐', '午饭', '午餐', '晚饭', '晚餐', '夜宵', '外卖', '咖啡', '奶茶', '星巴克', '瑞幸', '霸王茶姬', '喜茶', '火锅', '烧烤', '麦当劳', '肯德基', '食堂', '吃饭', '聚餐', '水果', '零食', '面包', '饮品'],
  交通: ['打车', '滴滴', '高德', '地铁', '公交', '高铁', '火车', '机票', '航班', '加油', '充电', '停车', '高速', '过路费', '单车', '骑行', '出租车', '通勤'],
  购物: ['超市', '淘宝', '京东', '拼多多', '山姆', '盒马', '美团买菜', '衣服', '鞋子', '日用', '纸巾', '洗发水', '数码', '快递', '买菜', '商场'],
  居住: ['房租', '水费', '电费', '燃气', '物业', '宽带', '话费', '网费', '房贷', '维修', '家政', '保洁'],
  娱乐: ['电影', '影院', '游戏', 'steam', '会员', '视频', '音乐', 'ktv', '剧本杀', '门票', '旅游', '酒店', '展览', '演出'],
  学习: ['买书', '图书', '书店', '课程', '学费', '考试', '报名', 'chatgpt', 'claude', 'cursor', '订阅', '文具', '笔记'],
  医疗: ['买药', '药店', '医院', '挂号', '体检', '看病', '牙科', '诊所', '口罩'],
};

const INCOME_KEYWORDS: Record<string, readonly string[]> = {
  工资: ['工资', '发薪', '薪水', '薪资', '底薪'],
  奖金: ['奖金', '绩效', '年终奖', '分红', '提成'],
  报销: ['报销', '垫付回款'],
  转入: ['转入', '退款', '红包', '返现', '回款', '利息', '收益'],
  兼职: ['兼职', '外包', '副业', '稿费', '咨询费'],
};

const ACCOUNT_ALIASES: Array<{ keywords: readonly string[]; accountTypes?: readonly string[]; nameHints?: readonly string[] }> = [
  { keywords: ['余额宝', '余利宝'], accountTypes: ['alipay_yuebao'], nameHints: ['余额宝'] },
  { keywords: ['零钱通'], accountTypes: ['wechat_yield'], nameHints: ['零钱通'] },
  { keywords: ['微信', 'wx', '零钱'], accountTypes: ['wechat_balance', 'wechat'], nameHints: ['微信'] },
  { keywords: ['支付宝', 'zfb', '花呗'], accountTypes: ['alipay_balance', 'alipay'], nameHints: ['支付宝'] },
  { keywords: ['招行', '招商'], nameHints: ['招商', '招行'] },
  { keywords: ['建行', '建设'], nameHints: ['建设', '建行'] },
  { keywords: ['农行', '农业'], nameHints: ['农业', '农行'] },
  { keywords: ['工行', '工商'], nameHints: ['工商', '工行'] },
  { keywords: ['中行', '中国银行'], nameHints: ['中国银行', '中行'] },
  { keywords: ['交行', '交通银行'], nameHints: ['交通银行', '交行'] },
  { keywords: ['银行卡', '储蓄卡'], accountTypes: ['bank'], nameHints: ['银行'] },
  { keywords: ['现金'], accountTypes: ['cash', 'other'], nameHints: ['现金'] },
];

/** 根据近期历史流水频次将最常用分类排到前面，保持所有分类不丢失。 */
export function sortCategoriesByUsage(
  categories: readonly string[],
  recentTransactions: readonly FinanceTransaction[] | undefined,
  entryType: 'expense' | 'income',
): string[] {
  if (!recentTransactions?.length) return [...categories];
  const counts = new Map<string, number>();
  for (const tx of recentTransactions) {
    if (tx.transactionType !== entryType) continue;
    counts.set(tx.category, (counts.get(tx.category) ?? 0) + 1);
  }
  if (counts.size === 0) return [...categories];
  const orderIndex = new Map(categories.map((cat, idx) => [cat, idx]));
  return [...categories].sort((a, b) => {
    const diff = (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
    return diff !== 0 ? diff : (orderIndex.get(a) ?? 999) - (orderIndex.get(b) ?? 999);
  });
}

/** 为指定分类生成高频常用说明胶囊（历史优先 + 内置补齐，最多 6 个）。 */
export function suggestNotesForCategory(
  category: string,
  entryType: 'expense' | 'income',
  recentTransactions: readonly FinanceTransaction[] | undefined,
  limit = 6,
): string[] {
  const normalizedCategory = category.trim();
  const freq = new Map<string, number>();
  const recency = new Map<string, number>();
  recentTransactions?.forEach((tx, index) => {
    if (tx.transactionType !== entryType || tx.category.trim() !== normalizedCategory) return;
    const note = tx.note.trim();
    if (!note || note.length > 20) return;
    freq.set(note, (freq.get(note) ?? 0) + 1);
    if (!recency.has(note)) recency.set(note, index);
  });
  const fromHistory = [...freq.keys()].sort((a, b) => {
    const diff = (freq.get(b) ?? 0) - (freq.get(a) ?? 0);
    return diff !== 0 ? diff : (recency.get(a) ?? 999) - (recency.get(b) ?? 999);
  });
  const defaults = DEFAULT_NOTES_BY_CATEGORY[normalizedCategory] ?? [];
  const merged: string[] = [];
  for (const item of [...fromHistory, ...defaults]) {
    if (!merged.includes(item)) merged.push(item);
    if (merged.length >= limit) break;
  }
  return merged;
}

function inferCategory(
  text: string,
  entryType: 'expense' | 'income',
  availableCategories: readonly string[],
  recentTransactions: readonly FinanceTransaction[] | undefined,
): string | undefined {
  const lower = text.toLowerCase();
  const direct = [...availableCategories]
    .sort((a, b) => b.length - a.length)
    .find((cat) => cat.trim() && lower.includes(cat.trim().toLowerCase()));
  if (direct) return direct;

  if (recentTransactions?.length && lower.length >= 2) {
    const score = new Map<string, number>();
    for (const tx of recentTransactions) {
      if (tx.transactionType !== entryType) continue;
      const note = tx.note.trim().toLowerCase();
      if (!note || note.length < 2) continue;
      if (lower.includes(note) || note.includes(lower)) {
        score.set(tx.category, (score.get(tx.category) ?? 0) + 1);
      }
    }
    const bestHistory = [...score.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (bestHistory && availableCategories.includes(bestHistory)) return bestHistory;
  }

  const dict = entryType === 'income' ? INCOME_KEYWORDS : EXPENSE_KEYWORDS;
  for (const [cat, keywords] of Object.entries(dict)) {
    if (availableCategories.includes(cat) && keywords.some((kw) => lower.includes(kw))) return cat;
  }
  return undefined;
}

function matchAccountFromText(
  text: string,
  accounts: readonly FinanceAccount[],
): { account: FinanceAccount; token: string } | null {
  if (!accounts.length) return null;
  const lower = text.toLowerCase();
  const byName = [...accounts].sort((a, b) => b.name.length - a.name.length);
  for (const acc of byName) {
    if (acc.name && lower.includes(acc.name.toLowerCase())) return { account: acc, token: acc.name };
  }
  for (const rule of ACCOUNT_ALIASES) {
    const hitKeyword = rule.keywords.find((kw) => lower.includes(kw));
    if (!hitKeyword) continue;
    const matched = accounts.find((acc) => {
      const accLower = acc.name.toLowerCase();
      return Boolean(
        rule.nameHints?.some((hint) => accLower.includes(hint.toLowerCase()))
        || rule.accountTypes?.includes(acc.accountType),
      );
    });
    if (matched) return { account: matched, token: hitKeyword };
  }
  return null;
}

/** 一句话本地速记解析器（毫秒级、零网络开销）。 */
export function parseQuickEntry(
  rawInput: string,
  context: {
    accounts: readonly FinanceAccount[];
    expenseCategories: readonly string[];
    incomeCategories: readonly string[];
    recentTransactions?: readonly FinanceTransaction[];
    now?: Date;
  },
): QuickEntryParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) return { matched: false };

  const now = context.now ?? new Date();
  let working = trimmed;
  const result: QuickEntryParseResult = { matched: false };

  if (/^\+\s*/.test(working) || /(收入|进账|收到|工资|奖金|报销|兼职|退款|返现)/.test(working)) {
    result.entryType = 'income';
    working = working.replace(/^\+\s*/, '').replace(/(^|\s)(收入|支出)(\s|$)/g, ' ');
  } else if (/^-\s*/.test(working) || /(^|\s)(支出|花了|消费|付款)(\s|$)/.test(working)) {
    result.entryType = 'expense';
    working = working.replace(/^-\s*/, '').replace(/(^|\s)(支出|花了|消费|付款)(\s|$)/g, ' ');
  }

  const timeMatch = working.match(/(?:^|\s)([01]?\d|2[0-3])[:：]([0-5]\d)(?=\s|$)/);
  if (timeMatch) {
    result.time = `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`;
    working = working.replace(timeMatch[0], ' ');
  }

  const relativeDates: Array<[RegExp, number, string]> = [
    [/(大前天)/, -3, '大前天'],
    [/(前天)/, -2, '前天'],
    [/(昨天|昨晚|昨日)/, -1, '昨天'],
    [/(今天|今晚|今日|刚刚)/, 0, '今天'],
  ];
  for (const [regex, offset, label] of relativeDates) {
    if (regex.test(working)) {
      result.date = shiftLocalDate(offset, now);
      result.dateLabel = label;
      working = working.replace(regex, ' ');
      break;
    }
  }
  if (!result.date) {
    const mdMatch = working.match(/(?:^|\s)(0?[1-9]|1[0-2])[月/-](0?[1-9]|[12]\d|3[01])日?(?=\s|$)/);
    if (mdMatch) {
      const m = Number(mdMatch[1]);
      const d = Number(mdMatch[2]);
      const candidate = new Date(now.getFullYear(), m - 1, d);
      if (candidate.getMonth() === m - 1 && candidate.getDate() === d) {
        result.date = formatLocalDate(candidate);
        result.dateLabel = `${m}/${d}`;
        working = working.replace(mdMatch[0], ' ');
      }
    }
  }

  const amountRegex = /(?:[¥￥]\s*)?(\d+(?:\.\d+)?(?:\s*[+\-*/×÷＋－＊／]\s*\d+(?:\.\d+)?)+|\d+(?:\.\d{1,2})?)\s*(?:元|块|rmb|cny)?/gi;
  const amountMatches = [...working.matchAll(amountRegex)];
  if (amountMatches.length > 0) {
    const picked = amountMatches[amountMatches.length - 1];
    const expr = picked[1];
    const evaluated = evaluateAmountExpression(expr);
    if (evaluated.valid && evaluated.value !== null) {
      result.amount = evaluated.value;
      if (evaluated.isExpression) result.amountExpression = expr.replace(/\s+/g, '');
      const matchStart = picked.index ?? 0;
      working = `${working.slice(0, matchStart)} ${working.slice(matchStart + picked[0].length)}`;
    }
  }

  const accountHit = matchAccountFromText(working, context.accounts);
  if (accountHit) {
    result.accountId = accountHit.account.id;
    result.accountName = accountHit.account.name;
    const escaped = accountHit.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    working = working.replace(new RegExp(escaped, 'i'), ' ');
  }

  const cleanedNote = working.replace(/\s+/g, ' ').trim();
  const resolvedType = result.entryType ?? 'expense';
  const targetCategories = resolvedType === 'income' ? context.incomeCategories : context.expenseCategories;
  const inferred = inferCategory(cleanedNote || trimmed, resolvedType, targetCategories, context.recentTransactions);
  if (inferred) result.category = inferred;
  if (cleanedNote) result.note = cleanedNote;
  else if (inferred) result.note = inferred;

  result.matched = Boolean(
    result.amount !== undefined || result.accountId || result.category || result.date || result.time || result.note,
  );
  return result;
}
