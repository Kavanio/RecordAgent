import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { loadModule, startHarness, stopHarness } from '../../testing/harness.mjs';

let evaluateAmountExpression, parseQuickEntry, sortCategoriesByUsage, suggestNotesForCategory;

const accounts = [
  { id: 'acc-wx', name: '微信余额', accountType: 'wechat_balance', currency: 'CNY', balance: 62.24, interestEnabled: false, annualRatePercent: 0, lastAccrualDate: '2026-12-20', version: 1 },
  { id: 'acc-ali', name: '支付宝余额宝', accountType: 'alipay_yuebao', currency: 'CNY', balance: 1850, interestEnabled: true, annualRatePercent: 1.5, lastAccrualDate: '2026-12-20', version: 1 },
  { id: 'acc-cmb', name: '招商银行储蓄卡', accountType: 'bank', currency: 'CNY', balance: 5000, interestEnabled: false, annualRatePercent: 0, lastAccrualDate: '2026-12-20', version: 1 },
];

const history = [
  { id: 't1', accountId: 'acc-wx', accountName: '微信余额', date: '2026-12-19', time: '12:10', transactionType: 'expense', category: '交通', note: '早高峰地铁', amount: 6, currency: 'CNY', source: 'manual', createdAt: '2026-12-19T12:10:00Z' },
  { id: 't2', accountId: 'acc-wx', accountName: '微信余额', date: '2026-12-19', time: '18:20', transactionType: 'expense', category: '交通', note: '晚高峰地铁', amount: 6, currency: 'CNY', source: 'manual', createdAt: '2026-12-19T18:20:00Z' },
  { id: 't3', accountId: 'acc-wx', accountName: '微信余额', date: '2026-12-20', time: '09:00', transactionType: 'expense', category: '餐饮', note: '瑞幸拿铁', amount: 15, currency: 'CNY', source: 'manual', createdAt: '2026-12-20T09:00:00Z' },
  { id: 't4', accountId: 'acc-wx', accountName: '微信余额', date: '2026-12-18', time: '09:00', transactionType: 'expense', category: '餐饮', note: '瑞幸拿铁', amount: 15, currency: 'CNY', source: 'manual', createdAt: '2026-12-18T09:00:00Z' },
];

before(async () => {
  await startHarness();
  ({
    evaluateAmountExpression,
    parseQuickEntry,
    sortCategoriesByUsage,
    suggestNotesForCategory,
  } = await loadModule('/src/features/finance/quickEntry.ts'));
});

after(async () => {
  await stopHarness();
});

test('安全算术金额求值支持四则运算、括号与全角符号，并拦截除零或非法输入', () => {
  assert.deepEqual(evaluateAmountExpression('38.5+12'), { valid: true, value: 50.5, isExpression: true });
  assert.deepEqual(evaluateAmountExpression('128/2'), { valid: true, value: 64, isExpression: true });
  assert.deepEqual(evaluateAmountExpression('（15×3）-5.25'), { valid: true, value: 39.75, isExpression: true });
  assert.deepEqual(evaluateAmountExpression('¥1,234.56'), { valid: true, value: 1234.56, isExpression: false });
  assert.equal(evaluateAmountExpression('10/0').valid, false);
  assert.equal(evaluateAmountExpression('10-20').valid, false);
  assert.equal(evaluateAmountExpression('abc').valid, false);
});

test('一句话速记正确解析日期、时间、账户别名、算术金额、收支方向与分类', () => {
  const now = new Date(2026, 11, 20, 21, 0);
  const expense = parseQuickEntry('昨天 19:30 余额宝 咖啡 18+12', {
    accounts,
    expenseCategories: ['餐饮', '交通', '购物', '其他'],
    incomeCategories: ['工资', '报销', '其他'],
    recentTransactions: history,
    now,
  });
  assert.equal(expense.matched, true);
  assert.equal(expense.date, '2026-12-19');
  assert.equal(expense.time, '19:30');
  assert.equal(expense.accountId, 'acc-ali');
  assert.equal(expense.amount, 30);
  assert.equal(expense.amountExpression, '18+12');
  assert.equal(expense.category, '餐饮');
  assert.equal(expense.note, '咖啡');

  const income = parseQuickEntry('+招行 12月工资 15000', {
    accounts,
    expenseCategories: ['餐饮', '其他'],
    incomeCategories: ['工资', '奖金', '其他'],
    recentTransactions: history,
    now,
  });
  assert.equal(income.entryType, 'income');
  assert.equal(income.accountId, 'acc-cmb');
  assert.equal(income.category, '工资');
  assert.equal(income.amount, 15000);
});

test('分类按历史频次排序，常用说明优先返回历史高频并补齐内置建议', () => {
  const sorted = sortCategoriesByUsage(['购物', '餐饮', '交通'], history, 'expense');
  assert.equal(sorted[0], '餐饮');
  assert.equal(sorted[1], '交通');

  const notes = suggestNotesForCategory('餐饮', 'expense', history, 5);
  assert.equal(notes[0], '瑞幸拿铁');
  assert.equal(notes.length, 5);
  assert.ok(notes.includes('午餐'));
});
