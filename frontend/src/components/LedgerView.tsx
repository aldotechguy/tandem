import { useState } from 'react';
import { Download, Search } from 'lucide-react';
import { api, type TransactionItem } from '../lib/api';
import { formatCurrency, type CurrencyCode } from '../lib/currency';

interface Props {
  currency: CurrencyCode;
  monthKey: string;
  transactions: TransactionItem[];
}

export function LedgerView({ currency, monthKey, transactions }: Props) {
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'expense' | 'pool_deposit'>('all');

  const filtered = transactions.filter((tx) => {
    if (filterType !== 'all' && tx.type !== filterType) return false;
    if (query.trim() && !tx.title.toLowerCase().includes(query.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="bg-[#111722] border border-[#1F2A3A] rounded-2xl p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-[#94A3B8] absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search ledger..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-[#090D12] border border-[#1F2A3A] rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as 'all' | 'expense' | 'pool_deposit')}
            className="bg-[#090D12] border border-[#1F2A3A] rounded-xl px-3 py-2 text-xs"
          >
            <option value="all">All Types</option>
            <option value="expense">Expenses</option>
            <option value="pool_deposit">Pool Deposits</option>
          </select>

          <a
            href={api.exportCsvUrl(monthKey)}
            className="px-3 py-2 rounded-xl bg-[#17202E] border border-[#1F2A3A] hover:border-emerald-500/40 text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            Export CSV
          </a>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 text-center text-xs text-[#94A3B8]">
          No ledger entries for {monthKey} yet. Use &ldquo;Add Entry&rdquo; to log a deposit or
          expense.
        </div>
      ) : (
        <div className="divide-y divide-[#1F2A3A]">
          {filtered.map((tx) => {
            const isInflow = tx.type === 'pool_deposit' || tx.type === 'venture_return';
            return (
              <div key={tx.id} className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-medium">{tx.title}</div>
                  <div className="text-xs text-[#94A3B8]">
                    {tx.type.replace('_', ' ')} · {tx.occurred_at.slice(0, 10)}
                  </div>
                </div>
                <div
                  className={`font-mono-num font-semibold ${
                    isInflow ? 'text-emerald-400' : 'text-[#F1F5F9]'
                  }`}
                >
                  {isInflow ? '+' : '-'}
                  {formatCurrency(tx.amount_cents, currency)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
