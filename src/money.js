// The "accounts" system: where your money actually is (GoPay, OVO, BCA, cash…)
//
// Each account looks like: { id, name: 'GoPay', kind: 'ewallet' | 'bank' | 'cash' }
// Each entry (transaction) has an accountId saying which account it came from / went into.
// Each goal has an accountId saying which account its savings are kept in.

export const ACCOUNT_KINDS = [
  { key: 'ewallet', label: 'E-money' },
  { key: 'bank', label: 'Bank' },
  { key: 'cash', label: 'Cash' },
];
const KIND_KEYS = ACCOUNT_KINDS.map((k) => k.key);

export const MAX_ACCOUNTS = 5;

// Used until you set up your own accounts
export const DEFAULT_ACCOUNTS = [{ id: 'cash', name: 'Cash', kind: 'cash' }];

export const kindLabel = (kind) => (ACCOUNT_KINDS.find((k) => k.key === kind) || ACCOUNT_KINDS[0]).label;

// How often each account's budget refills
export const PERIODS = [
  { key: 'day', label: 'Day', per: 'a day', this: 'today' },
  { key: 'week', label: 'Week', per: 'a week', this: 'this week' },
  { key: 'month', label: 'Month', per: 'a month', this: 'this month' },
];
const PERIOD_KEYS = PERIODS.map((p) => p.key);
export const periodInfo = (key) => PERIODS.find((p) => p.key === key) || PERIODS[2];

export function normalizeAccounts(list) {
  const accounts = (Array.isArray(list) ? list : [])
    .filter((a) => a && a.id && String(a.name || '').trim())
    .map((a) => ({
      id: String(a.id),
      name: String(a.name).trim(),
      kind: KIND_KEYS.includes(a.kind) ? a.kind : 'ewallet',
      budget: Math.max(0, Math.round(Number(a.budget) || 0)), // how much you can spend from it…
      period: PERIOD_KEYS.includes(a.period) ? a.period : 'month', // …each day, week or month
    }));
  return accounts.length ? accounts : DEFAULT_ACCOUNTS.map((a) => ({ ...a, budget: 0, period: 'month' }));
}

// Entries saved before accounts existed only say 'Cash', 'E-wallet' or 'Bank'.
// This finds the best matching account for them.
export function legacyAccountId(wallet, accounts, mainId) {
  const firstOfKind = (k) => accounts.find((a) => a.kind === k)?.id;
  if (wallet === 'Cash') return firstOfKind('cash') || mainId;
  if (wallet === 'E-wallet') return firstOfKind('ewallet') || mainId;
  if (wallet === 'Bank') return firstOfKind('bank') || mainId;
  return mainId;
}

// Takes the raw data from the database and makes sure every entry and goal points to a real account.
// sharedGoals = goals you save for together with friends, invites = shared goals you were invited to.
export function resolveData({
  uid,
  moneeId,
  profile,
  budgets,
  accounts: rawAccounts,
  mainAccountId,
  onboarded,
  transactions,
  goals,
  sharedGoals = [],
  invites = [],
}) {
  let accounts = normalizeAccounts(rawAccounts);
  const ids = new Set(accounts.map((a) => a.id));
  const mainId = ids.has(mainAccountId) ? mainAccountId : accounts[0].id;
  // Older versions had one monthly budget for everything. Until you set per-account budgets,
  // that budget is used for your main account.
  if (!accounts.some((a) => a.budget > 0) && profile?.monthlyBudget > 0) {
    accounts = accounts.map((a) => (a.id === mainId ? { ...a, budget: profile.monthlyBudget, period: 'month' } : a));
  }
  return {
    uid,
    moneeId: moneeId || null,
    profile,
    budgets,
    accounts,
    mainAccountId: mainId,
    onboarded: !!onboarded,
    transactions: transactions.map((t) =>
      ids.has(t.accountId) ? t : { ...t, accountId: legacyAccountId(t.wallet, accounts, mainId) }
    ),
    goals: goals.map((g) => (ids.has(g.accountId) ? g : { ...g, accountId: mainId })),
    // For shared goals, "myAccountId" is which of YOUR accounts your part is kept in
    sharedGoals: sharedGoals.map((g) => {
      const mine = g.accounts?.[uid];
      return { ...g, myAccountId: ids.has(mine) ? mine : mainId };
    }),
    invites,
  };
}

// How much each person has put into a shared goal, and the total
export const myShare = (goal, uid) => Number(goal.contributions?.[uid]) || 0;
export const sharedTotal = (goal) =>
  Object.values(goal.contributions || {}).reduce((s, v) => s + (Number(v) || 0), 0);

// How much is in each account.
//   balance   = everything in − everything out
//   saved     = money set aside for goals in this account
//   available = balance − saved  (what you can actually spend)
export function accountBalances(data) {
  const byId = {};
  data.accounts.forEach((a) => (byId[a.id] = { balance: 0, saved: 0, available: 0 }));
  for (const t of data.transactions) {
    const b = byId[t.accountId];
    if (b) b.balance += t.type === 'income' ? t.amount : -t.amount;
  }
  for (const g of data.goals) {
    const b = byId[g.accountId];
    if (b) b.saved += g.saved;
  }
  // Your part of shared goals is set aside too (only your part: friends' money is in their own accounts)
  for (const g of data.sharedGoals || []) {
    const b = byId[g.myAccountId];
    if (b) b.saved += myShare(g, data.uid);
  }
  let total = 0;
  Object.values(byId).forEach((b) => {
    b.available = b.balance - b.saved;
    total += b.available;
  });
  return { byId, total };
}

export const accountName = (accounts, id) => accounts.find((a) => a.id === id)?.name || 'Account';

// For the AI scanner: finds the account that matches what's printed on the receipt
// (e.g. "Paid with GoPay" → your account named "GoPay")
export function matchAccount(accounts, mainId, { paymentText, wallet }) {
  const text = String(paymentText || '').toLowerCase();
  if (text) {
    const hit = accounts.find((a) => {
      const n = a.name.toLowerCase();
      return n.length >= 2 && (text.includes(n) || (text.length >= 3 && n.includes(text)));
    });
    if (hit) return hit.id;
  }
  return legacyAccountId(wallet, accounts, mainId);
}

// ---------- Budgets ----------
//
// Every account can have its own budget: e.g. GoPay Rp 200.000 a week, Cash Rp 10.000 a day.
// Spending from an account (and putting money into a goal kept in it) uses up its budget.
// Money coming in doesn't change the budget: the budget is your plan, not your balance.
//
// TODAY'S AMOUNT for an account (leftover carries over until the period ends):
//   day budget:    budget − spent today
//   week budget:   (budget − spent earlier this week) ÷ days left this week (counting today) − spent today
//   month budget:  same idea with the month
// So if you spend less on Monday, Tuesday to Sunday each get a bit more. A new week/month starts fresh.
//
// THIS WEEK / THIS MONTH for an account: its budget turned into that length of time, minus what you spent.
//   Rp 10.000 a day  →  Rp 70.000 a week  →  Rp 310.000 in a 31-day month
//   Rp 300.000 a month (30 days) → Rp 10.000 a day → Rp 70.000 a week
// Weeks start on Monday.

// Entries that use up a budget: spending, and money put into (or taken out of) a goal
export const usesBudget = (t) => t.type === 'expense' || t.type === 'saving';

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export function startOfWeek(d) {
  const s0 = startOfDay(d);
  s0.setDate(s0.getDate() - ((s0.getDay() + 6) % 7)); // back to Monday
  return s0;
}
const monthDays = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
const DAY = 86400000;

// Budget of an account turned into an amount per day, per week and per month (of the month `d` is in)
export function budgetFor(acc, d = new Date()) {
  const b = acc.budget || 0;
  const perDay = acc.period === 'day' ? b : acc.period === 'week' ? b / 7 : b / monthDays(d);
  return {
    day: perDay,
    week: acc.period === 'week' ? b : perDay * 7,
    month: acc.period === 'month' ? b : perDay * monthDays(d),
  };
}

// Where the account's own period started, and how many days it has left (counting `d`)
function periodBounds(acc, d) {
  const day = startOfDay(d);
  if (acc.period === 'day') return { start: day, daysLeft: 1 };
  if (acc.period === 'week') {
    const start = startOfWeek(d);
    return { start, daysLeft: 7 - Math.round((day - start) / DAY) };
  }
  return { start: new Date(d.getFullYear(), d.getMonth(), 1), daysLeft: monthDays(d) - d.getDate() + 1 };
}

// What's spent from each account between two moments (start included, end not)
function spentBetween(transactions, accountId, start, end) {
  let sum = 0;
  for (const t of transactions) {
    if (!usesBudget(t) || t.accountId !== accountId) continue;
    const d = new Date(t.date);
    if (d >= start && d < end) sum += t.amount;
  }
  return sum;
}

// Everything Home needs, for today. Returns totals and the numbers for each account.
export function budgetToday(data, now = new Date()) {
  const today = startOfDay(now);
  const tomorrow = new Date(today.getTime() + DAY);
  const week = startOfWeek(now);
  const nextWeek = new Date(week.getTime() + 7 * DAY);
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  const byId = {};
  const total = { allowance: 0, spentToday: 0, leftToday: 0, weekBudget: 0, weekLeft: 0, monthBudget: 0, monthLeft: 0 };
  let budgeted = 0;
  for (const acc of data.accounts) {
    const spentToday = spentBetween(data.transactions, acc.id, today, tomorrow);
    const spentWeek = spentBetween(data.transactions, acc.id, week, nextWeek);
    const spentMonth = spentBetween(data.transactions, acc.id, month, nextMonth);
    if (!(acc.budget > 0)) {
      byId[acc.id] = { budgeted: false, spentToday, spentWeek, spentMonth };
      continue;
    }
    budgeted += 1;
    const per = budgetFor(acc, now);
    const { start, daysLeft } = periodBounds(acc, now);
    const spentBefore = spentBetween(data.transactions, acc.id, start, today);
    const allowance = Math.max(0, Math.floor((acc.budget - spentBefore) / daysLeft));
    const spentPeriod = spentBefore + spentToday;
    const a = {
      budgeted: true,
      allowance,
      spentToday,
      leftToday: allowance - spentToday,
      periodLeft: acc.budget - spentPeriod, // left in the account's own day/week/month
      weekBudget: Math.round(per.week),
      weekLeft: Math.round(per.week) - spentWeek,
      monthBudget: Math.round(per.month),
      monthLeft: Math.round(per.month) - spentMonth,
      spentWeek,
      spentMonth,
    };
    byId[acc.id] = a;
    total.allowance += a.allowance;
    total.spentToday += a.spentToday;
    total.leftToday += a.leftToday;
    total.weekBudget += a.weekBudget;
    total.weekLeft += a.weekLeft;
    total.monthBudget += a.monthBudget;
    total.monthLeft += a.monthLeft;
  }
  return { ...total, byId, hasBudget: budgeted > 0 };
}

/* ---------- Streak: days in a row you stayed within today's amount ---------- */
// A day keeps the streak going if, across all accounts with a budget, you spent no more than
// that day's amount (spending nothing counts too). Going over resets it to 0.
// Worked out again from your history every time, so it's right even if you skip opening the app.
export function dailyStreak(data, now = new Date()) {
  const accs = data.accounts.filter((a) => a.budget > 0);
  const tx = data.transactions.filter((t) => usesBudget(t) && accs.some((a) => a.id === t.accountId));
  if (!accs.length || !tx.length) return { current: 0, best: 0, todayOk: true };

  // Spending per account per day
  const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const per = {};
  let first = null;
  for (const t of tx) {
    const d = new Date(t.date);
    if (d > now) continue;
    const k = `${t.accountId}|${key(d)}`;
    per[k] = (per[k] || 0) + t.amount;
    if (!first || d < first) first = d;
  }
  if (!first) return { current: 0, best: 0, todayOk: true };

  const today = startOfDay(now);
  let day = startOfDay(first);
  const oldest = new Date(today.getTime() - 400 * DAY); // don't look back more than ~13 months
  if (day < oldest) day = oldest;

  // Spending so far in each account's current period (resets when a new period starts)
  const periodSpent = {};
  const periodStart = {};
  let run = 0;
  let best = 0;
  let todayOk = true;
  while (day <= today) {
    let allowed = 0;
    let spent = 0;
    for (const acc of accs) {
      const { start, daysLeft } = periodBounds(acc, day);
      if (periodStart[acc.id] !== start.getTime()) {
        periodStart[acc.id] = start.getTime();
        // If we started counting partway through a period, add what was spent before that
        periodSpent[acc.id] = start < day ? spentBetween(tx, acc.id, start, day) : 0;
      }
      const s = per[`${acc.id}|${key(day)}`] || 0;
      allowed += Math.max(0, Math.floor((acc.budget - periodSpent[acc.id]) / daysLeft));
      spent += s;
      periodSpent[acc.id] += s;
    }
    const ok = spent <= allowed;
    if (day.getTime() === today.getTime()) todayOk = ok;
    run = ok ? run + 1 : 0;
    best = Math.max(best, run);
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  }
  return { current: run, best, todayOk };
}

// Kept for older code: today's numbers as one total
export function todayAllowance(data, now = new Date()) {
  const b = budgetToday(data, now);
  return { allowance: b.allowance, spentToday: b.spentToday, left: b.leftToday };
}
