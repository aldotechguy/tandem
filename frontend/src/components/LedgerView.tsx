import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Download,
  History,
  MessageCircle,
  Paperclip,
  Pencil,
  Search,
} from 'lucide-react';
import { getTxDirectionMeta } from '../lib/txStyle';
import {
  api,
  type Account,
  type AuditLogItem,
  type BudgetItem,
  type Member,
  type TransactionItem,
} from '../lib/api';
import { formatCurrency, type CurrencyCode } from '../lib/currency';
import { formatLocalDate, formatLocalDateTime } from '../lib/datetime';
import { EditEntryModal } from './EditEntryModal';
import { TransactionEngageModal } from './TransactionEngageModal';

interface Props {
  currency: CurrencyCode;
  monthKey: string;
  transactions: TransactionItem[];
  auditLogs?: AuditLogItem[];
  accounts?: Account[];
  budgets?: BudgetItem[];
  members?: Member[];
  currentUserId?: string;
  focusedTxId?: string | null;
  onClearFocusedTx?: () => void;
  onRefresh?: (toast?: string) => void;
}

export function LedgerView({
  currency,
  monthKey,
  transactions,
  auditLogs = [],
  accounts = [],
  budgets = [],
  members = [],
  currentUserId,
  focusedTxId,
  onClearFocusedTx,
  onRefresh,
}: Props) {
  const [tab, setTab] = useState<'entries' | 'audit'>('entries');
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'expense' | 'pool_deposit'>('all');
  const [editingTx, setEditingTx] = useState<TransactionItem | null>(null);
  const [engagingTx, setEngagingTx] = useState<TransactionItem | null>(null);

  useEffect(() => {
    if (!focusedTxId) return;
    const target = transactions.find((tx) => tx.id === focusedTxId);
    if (!target) return;
    const canEdit = !target.actor_uid || !currentUserId || target.actor_uid === currentUserId;
    setTab('entries');
    if (canEdit) {
      setEditingTx(target);
    } else {
      setEngagingTx(target);
    }
    onClearFocusedTx?.();
  }, [focusedTxId, transactions, currentUserId, onClearFocusedTx]);

  const filtered = transactions.filter((tx) => {
    if (filterType !== 'all' && tx.type !== filterType) return false;
    if (query.trim() && !tx.title.toLowerCase().includes(query.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="bg-[#1C1A17] border border-[#2E2A24] rounded-2xl p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 p-1 bg-[#141311] border border-[#2E2A24] rounded-xl self-start">
          <button
            type="button"
            onClick={() => setTab('entries')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'entries' ? 'bg-[#24211D] text-[#72B58F]' : 'text-[#A39B8F]'
            }`}
          >
            Entries
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
              tab === 'audit' ? 'bg-[#24211D] text-[#D49A56]' : 'text-[#A39B8F]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Audit Trail ({auditLogs.length})
          </button>
        </div>

        {tab === 'entries' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-4 w-4 text-[#A39B8F] absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search log..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-44 bg-[#141311] border border-[#2E2A24] rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[#5E9E7A]"
              />
            </div>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'all' | 'expense' | 'pool_deposit')}
              className="bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-2 text-xs"
            >
              <option value="all">All Types</option>
              <option value="expense">Expenses</option>
              <option value="pool_deposit">Pool Deposits</option>
            </select>

            <a
              href={api.exportCsvUrl(monthKey)}
              className="px-3 py-2 rounded-xl bg-[#24211D] border border-[#2E2A24] hover:border-[#5E9E7A]/40 text-xs font-medium flex items-center gap-1.5"
            >
              <Download className="h-3.5 w-3.5 text-[#72B58F]" />
              Export CSV
            </a>
          </div>
        )}
      </div>

      {tab === 'audit' ? (
        auditLogs.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#A39B8F]">
            No audit events recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-[#2E2A24]">
            {auditLogs.map((log) => (
              <div key={log.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-[#F4EFE6]">{log.summary}</div>
                  <div className="text-[#A39B8F] mt-0.5">
                    {log.actor_name} · {log.entity_type} · {log.action}
                  </div>
                </div>
                <div className="font-mono-num text-[#A39B8F] shrink-0">
                  {formatLocalDateTime(log.created_at)}
                </div>
              </div>
            ))}
          </div>
        )
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center text-xs text-[#A39B8F]">
          No ledger entries for {monthKey} yet. Use &ldquo;Quick Log&rdquo; to log a deposit or
          expense.
        </div>
      ) : (
        <div className="space-y-5">
          {Array.from(
            filtered.reduce((groups, tx) => {
              const key = formatLocalDate(tx.occurred_at);
              const list = groups.get(key) ?? [];
              list.push(tx);
              groups.set(key, list);
              return groups;
            }, new Map<string, TransactionItem[]>()),
          ).map(([dateLabel, items]) => (
            <div key={dateLabel} className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#A39B8F] pb-1.5 border-b border-[#2E2A24]">
                {dateLabel}
              </div>
              <div className="divide-y divide-[#2E2A24]">
                {items.map((tx) => {
                  const meta = getTxDirectionMeta(tx.type);
                  const DirectionIcon =
                    meta.direction === 'credit'
                      ? ArrowDownLeft
                      : meta.direction === 'transfer'
                        ? ArrowLeftRight
                        : ArrowUpRight;
                  const canEdit = !tx.actor_uid || !currentUserId || tx.actor_uid === currentUserId;
                  const catName = budgets.find((b) => b.id === tx.category_id)?.name;
                  return (
                    <div
                      key={tx.id}
                      onClick={() => {
                        if (canEdit) {
                          setEditingTx(tx);
                        } else {
                          setEngagingTx(tx);
                        }
                      }}
                      className="py-3 flex items-center justify-between gap-3 text-sm hover:bg-[#24211D]/40 rounded-lg px-1.5 -mx-1.5 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          aria-label={meta.label}
                          title={meta.label}
                          className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${meta.badgeClass}`}
                        >
                          <DirectionIcon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium truncate flex items-center gap-1.5">
                            <span className="truncate">{tx.title}</span>
                            {tx.receipt_key && (
                              <Paperclip
                                aria-label="Has receipt"
                                className="h-3 w-3 text-[#D49A56] shrink-0"
                              />
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[#A39B8F]">
                            <span
                              className={`px-2 py-0.5 rounded-full border font-medium ${meta.pillClass}`}
                            >
                              {meta.label}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[#24211D] border border-[#2E2A24] capitalize">
                              {catName || tx.type.replace('_', ' ')}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className={`font-mono-num font-semibold ${meta.amountClass}`}>
                          {meta.sign}
                          {formatCurrency(tx.amount_cents, currency)}
                        </div>
                        {canEdit ? (
                          <button
                            type="button"
                            aria-label={`Edit ${tx.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingTx(tx);
                            }}
                            className="p-1.5 rounded-lg bg-[#24211D] border border-[#2E2A24] text-[#A39B8F] hover:text-[#F4EFE6]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Engage with ${tx.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setEngagingTx(tx);
                            }}
                            className="p-1.5 rounded-lg bg-[#24211D] border border-[#2E2A24] text-[#D49A56] hover:border-[#D49A56]/50"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {editingTx && (
        <EditEntryModal
          currency={currency}
          tx={editingTx}
          accounts={accounts}
          budgets={budgets}
          onClose={() => setEditingTx(null)}
          onSaved={(msg) => onRefresh?.(msg)}
        />
      )}

      {engagingTx && (
        <TransactionEngageModal
          currency={currency}
          tx={engagingTx}
          currentUserId={currentUserId}
          members={members}
          accounts={accounts}
          budgets={budgets}
          onClose={() => setEngagingTx(null)}
          onRefresh={(msg) => onRefresh?.(msg)}
        />
      )}
    </div>
  );
}
