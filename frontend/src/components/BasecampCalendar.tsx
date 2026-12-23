import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarDays, Plus } from 'lucide-react';
import { getTxDirectionMeta } from '../lib/txStyle';
import type {
  BillItem,
  DebtItem,
  GoalItem,
  TransactionItem,
  VentureItem,
} from '../lib/api';
import { formatCurrency, type CurrencyCode } from '../lib/currency';
import { getLocalDateInputValue, toLocalDateInputValue } from '../lib/datetime';

export type CalendarFilter = 'all' | 'cashflow' | 'bills' | 'goals_money_date' | 'debts_ventures';

const FILTER_OPTIONS: Array<{ id: CalendarFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'cashflow', label: 'Cashflow' },
  { id: 'bills', label: 'Bills' },
  { id: 'goals_money_date', label: 'Goals & Money Date' },
  { id: 'debts_ventures', label: 'Debts & Ventures' },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface DayEvents {
  inflowCents: number;
  expenseCents: number;
  transactions: TransactionItem[];
  bills: Array<{ bill: BillItem; paid: boolean }>;
  goals: GoalItem[];
  isMoneyDate: boolean;
  debts: DebtItem[];
  ventures: Array<{ venture: VentureItem; kind: 'start' | 'exit' }>;
}

function emptyDay(): DayEvents {
  return {
    inflowCents: 0,
    expenseCents: 0,
    transactions: [],
    bills: [],
    goals: [],
    isMoneyDate: false,
    debts: [],
    ventures: [],
  };
}

interface Props {
  currency: CurrencyCode;
  monthKey: string;
  transactions: TransactionItem[];
  bills: BillItem[];
  goals: GoalItem[];
  debts: DebtItem[];
  ventures: VentureItem[];
  onLogForDate?: (dateStr: string) => void;
}

export function BasecampCalendar({
  currency,
  monthKey,
  transactions,
  bills,
  goals,
  debts,
  ventures,
  onLogForDate,
}: Props) {
  const [filter, setFilter] = useState<CalendarFilter>('all');
  const todayStr = useMemo(() => getLocalDateInputValue(), []);
  const [year, month] = useMemo(() => {
    const [y, m] = monthKey.split('-').map(Number);
    return [y || new Date().getFullYear(), m || new Date().getMonth() + 1];
  }, [monthKey]);

  const daysInMonth = useMemo(() => new Date(year, month, 0).getDate(), [year, month]);
  const startWeekday = useMemo(() => new Date(year, month - 1, 1).getDay(), [year, month]);

  const [selectedDay, setSelectedDay] = useState<number>(() => {
    if (todayStr.startsWith(`${monthKey}-`)) {
      return Number(todayStr.slice(8, 10)) || 1;
    }
    return 1;
  });

  const eventsByDay = useMemo(() => {
    const map: Record<number, DayEvents> = {};
    const ensure = (d: number) => {
      const clamped = Math.min(daysInMonth, Math.max(1, d));
      if (!map[clamped]) map[clamped] = emptyDay();
      return map[clamped];
    };

    for (const tx of transactions) {
      const localDate = toLocalDateInputValue(tx.occurred_at);
      if (!localDate.startsWith(`${monthKey}-`)) continue;
      const d = Number(localDate.slice(8, 10));
      const bucket = ensure(d);
      bucket.transactions.push(tx);
      if (tx.type === 'pool_deposit' || tx.type === 'venture_return') {
        bucket.inflowCents += tx.amount_cents;
      } else {
        bucket.expenseCents += tx.amount_cents;
      }
    }

    for (const bill of bills) {
      const d = Math.min(bill.due_day, daysInMonth);
      ensure(d).bills.push({ bill, paid: bill.last_paid_month_key === monthKey });
    }

    for (const goal of goals) {
      if (goal.target_date && goal.target_date.startsWith(`${monthKey}-`)) {
        const d = Number(goal.target_date.slice(8, 10));
        ensure(d).goals.push(goal);
      }
    }

    // Money Date closeout window: last 3 days of the month
    for (let d = Math.max(1, daysInMonth - 2); d <= daysInMonth; d += 1) {
      ensure(d).isMoneyDate = true;
    }

    for (const debt of debts) {
      const d = Math.min(debt.due_day, daysInMonth);
      ensure(d).debts.push(debt);
    }

    for (const v of ventures) {
      if (v.start_date && v.start_date.startsWith(`${monthKey}-`)) {
        ensure(Number(v.start_date.slice(8, 10))).ventures.push({ venture: v, kind: 'start' });
      }
      if (v.target_exit_date && v.target_exit_date.startsWith(`${monthKey}-`)) {
        ensure(Number(v.target_exit_date.slice(8, 10))).ventures.push({ venture: v, kind: 'exit' });
      }
    }

    return map;
  }, [transactions, bills, goals, debts, ventures, monthKey, daysInMonth]);

  const activeDay = Math.min(selectedDay, daysInMonth);
  const selectedDateStr = `${monthKey}-${String(activeDay).padStart(2, '0')}`;
  const selectedEvents = eventsByDay[activeDay] ?? emptyDay();

  const showCashflow = filter === 'all' || filter === 'cashflow';
  const showBills = filter === 'all' || filter === 'bills';
  const showGoals = filter === 'all' || filter === 'goals_money_date';
  const showDebtsVentures = filter === 'all' || filter === 'debts_ventures';

  const cells: Array<number | null> = [];
  for (let i = 0; i < startWeekday; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);

  const hasVisibleEvents =
    (showCashflow && selectedEvents.transactions.length > 0) ||
    (showBills && selectedEvents.bills.length > 0) ||
    (showGoals && (selectedEvents.goals.length > 0 || selectedEvents.isMoneyDate)) ||
    (showDebtsVentures && (selectedEvents.debts.length > 0 || selectedEvents.ventures.length > 0));

  return (
    <div className="space-y-4">
      <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#D49A56]" />
            Basecamp Calendar ({monthKey})
          </h2>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Calendar view filter">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition ${
                  filter === opt.id
                    ? 'bg-[#5E9E7A]/15 border-[#5E9E7A]/40 text-[#72B58F]'
                    : 'bg-[#141311] border-[#2E2A24] text-[#A39B8F] hover:text-[#F4EFE6]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase text-[#A39B8F]">
          {WEEKDAYS.map((wd) => (
            <div key={wd} className="py-1">
              {wd}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {cells.map((day, idx) => {
            if (day === null) return <div key={`empty-${idx}`} className="h-14 sm:h-16" />;
            const dateStr = `${monthKey}-${String(day).padStart(2, '0')}`;
            const ev = eventsByDay[day];
            const isSelected = day === activeDay;
            const isToday = dateStr === todayStr;

            return (
              <button
                key={dateStr}
                type="button"
                aria-label={`Select ${dateStr}`}
                onClick={() => setSelectedDay(day)}
                className={`h-14 sm:h-16 rounded-xl border p-1.5 flex flex-col justify-between items-start text-left transition ${
                  isSelected
                    ? 'bg-[#24211D] border-[#D49A56]'
                    : isToday
                      ? 'bg-[#5E9E7A]/10 border-[#5E9E7A]/40'
                      : 'bg-[#141311] border-[#2E2A24] hover:border-[#38332C]'
                }`}
              >
                <span
                  className={`text-[11px] font-mono-num font-semibold ${
                    isSelected ? 'text-[#D49A56]' : isToday ? 'text-[#72B58F]' : 'text-[#F4EFE6]'
                  }`}
                >
                  {day}
                </span>

                {ev && (
                  <div className="flex flex-wrap items-center gap-1 w-full">
                    {showCashflow && ev.inflowCents > 0 && (
                      <span title="Inflow" className="h-2 w-2 rounded-full bg-[#5E9E7A]" />
                    )}
                    {showCashflow && ev.expenseCents > 0 && (
                      <span title="Spend" className="h-2 w-2 rounded-full bg-[#C95D5D]" />
                    )}
                    {showBills &&
                      ev.bills.map((b) => (
                        <span
                          key={b.bill.id}
                          title={`Bill: ${b.bill.title}`}
                          className={`h-2 w-2 rounded-sm ${b.paid ? 'bg-[#72B58F]' : 'bg-[#D49A56]'}`}
                        />
                      ))}
                    {showGoals && (ev.goals.length > 0 || ev.isMoneyDate) && (
                      <span title="Goal / Money Date" className="h-2 w-2 rounded-full bg-sky-400" />
                    )}
                    {showDebtsVentures && (ev.debts.length > 0 || ev.ventures.length > 0) && (
                      <span title="Debt / Venture" className="h-2 w-2 rounded-full bg-purple-400" />
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-3 pt-2 border-t border-[#2E2A24] text-[10px] text-[#A39B8F]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#5E9E7A]" /> Inflow
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#C95D5D]" /> Spend
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-[#D49A56]" /> Bill Due
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-sky-400" /> Goal / Money Date
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-purple-400" /> Debt / Venture
          </span>
        </div>
      </div>

      {/* Inline Day Detail Panel */}
      <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold font-mono-num">{selectedDateStr}</h3>
            {showCashflow && (selectedEvents.inflowCents > 0 || selectedEvents.expenseCents > 0) && (
              <p className="text-[11px] text-[#A39B8F] mt-0.5 font-mono-num">
                Inflow {formatCurrency(selectedEvents.inflowCents, currency)} · Spend{' '}
                {formatCurrency(selectedEvents.expenseCents, currency)}
              </p>
            )}
          </div>
          {onLogForDate && (
            <button
              type="button"
              onClick={() => onLogForDate(selectedDateStr)}
              className="px-3 py-1.5 rounded-xl bg-[#5E9E7A] text-[#141311] text-xs font-semibold inline-flex items-center gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              Log for this date
            </button>
          )}
        </div>

        {!hasVisibleEvents ? (
          <div className="py-4 text-xs text-[#A39B8F]">
            No events matching this filter on {selectedDateStr}.
          </div>
        ) : (
          <div className="space-y-2 text-xs">
            {showCashflow &&
              selectedEvents.transactions.map((tx) => {
                const meta = getTxDirectionMeta(tx.type);
                const DirectionIcon =
                  meta.direction === 'credit'
                    ? ArrowDownLeft
                    : meta.direction === 'transfer'
                      ? ArrowLeftRight
                      : ArrowUpRight;
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#141311] border border-[#2E2A24]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-label={meta.label}
                        className={`h-6 w-6 rounded-full flex items-center justify-center shrink-0 ${meta.badgeClass}`}
                      >
                        <DirectionIcon className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate">{tx.title}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full border text-[10px] font-medium shrink-0 ${meta.pillClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <span className={`font-mono-num font-semibold shrink-0 ${meta.amountClass}`}>
                      {meta.sign}
                      {formatCurrency(tx.amount_cents, currency)}
                    </span>
                  </div>
                );
              })}

            {showBills &&
              selectedEvents.bills.map(({ bill, paid }) => (
                <div
                  key={bill.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#141311] border border-[#D49A56]/30"
                >
                  <span>
                    Bill · {bill.title}{' '}
                    <span className={paid ? 'text-[#72B58F]' : 'text-[#D49A56]'}>
                      ({paid ? 'Paid' : 'Upcoming'})
                    </span>
                  </span>
                  <span className="font-mono-num">{formatCurrency(bill.amount_cents, currency)}</span>
                </div>
              ))}

            {showGoals && selectedEvents.isMoneyDate && (
              <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-200">
                Money Date Closeout Window ({monthKey})
              </div>
            )}

            {showGoals &&
              selectedEvents.goals.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#141311] border border-sky-500/30"
                >
                  <span>Goal Target · {g.title}</span>
                  <span className="font-mono-num text-sky-300">
                    {formatCurrency(g.target_cents, currency)}
                  </span>
                </div>
              ))}

            {showDebtsVentures &&
              selectedEvents.debts.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#141311] border border-purple-500/30"
                >
                  <span>Debt Due · {d.name}</span>
                  <span className="font-mono-num text-purple-300">
                    {formatCurrency(d.minimum_payment_cents, currency)}
                  </span>
                </div>
              ))}

            {showDebtsVentures &&
              selectedEvents.ventures.map(({ venture, kind }) => (
                <div
                  key={`${venture.id}-${kind}`}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#141311] border border-purple-500/30"
                >
                  <span>
                    Venture {kind === 'start' ? 'Start' : 'Target Exit'} · {venture.name}
                  </span>
                  <span className="font-mono-num text-purple-300">{venture.currency}</span>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
