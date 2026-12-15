import { useState } from 'react';
import { Wallet, X } from 'lucide-react';
import { api } from '../lib/api';
import { parseMajorToCents, type CurrencyCode } from '../lib/currency';

interface Props {
  currency: CurrencyCode;
  monthKey: string;
  targetUserId: string;
  targetName: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function FundPartnerModal({
  currency,
  monthKey,
  targetUserId,
  targetName,
  onClose,
  onSaved,
}: Props) {
  const [source, setSource] = useState<'pool' | 'external'>('pool');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const amountCents = parseMajorToCents(amount);
    if (amountCents <= 0) {
      setError('Enter an amount greater than 0');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.fundPartner(targetUserId, {
        amount_cents: amountCents,
        source,
        month_key: monthKey,
        note: note.trim() || undefined,
      });
      onSaved(
        res.queued
          ? `Saved offline · will fund ${targetName} when online`
          : `+10 XP · Funded ${targetName}'s Wallet!`,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fund wallet');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center sm:p-4">
      <div className="w-full sm:max-w-md bg-[#1C1A17] border-t sm:border border-[#2E2A24] rounded-t-3xl sm:rounded-2xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#72B58F]" />
            <h2 className="text-lg font-bold">Fund {targetName}&apos;s Wallet</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-[#A39B8F] hover:text-[#F4EFE6]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#141311] border border-[#2E2A24] rounded-xl">
            <button
              type="button"
              onClick={() => setSource('pool')}
              className={`py-2.5 text-xs font-semibold rounded-lg ${
                source === 'pool'
                  ? 'bg-[#24211D] text-[#72B58F] border border-[#38332C]'
                  : 'text-[#A39B8F]'
              }`}
            >
              From Shared Pool
            </button>
            <button
              type="button"
              onClick={() => setSource('external')}
              className={`py-2.5 text-xs font-semibold rounded-lg ${
                source === 'external'
                  ? 'bg-[#24211D] text-[#D49A56] border border-[#38332C]'
                  : 'text-[#A39B8F]'
              }`}
            >
              External Transfer
            </button>
          </div>

          <p className="text-[11px] text-[#A39B8F]">
            {source === 'pool'
              ? 'Moves cash from your Shared Pool into this Personal Wallet.'
              : 'Adds outside income directly to this Personal Wallet without reducing the Shared Pool.'}
          </p>

          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">Amount ({currency})</label>
            <input
              type="text"
              inputMode="decimal"
              required
              placeholder="50,000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3.5 py-3 text-base font-mono-num focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">Note (optional)</label>
            <input
              type="text"
              placeholder="e.g. Monthly Allowance or Bills Top-Up"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
            />
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-[#C95D5D]/10 border border-[#C95D5D]/30 text-xs text-[#D97575]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-[#5E9E7A] text-[#141311] font-bold text-sm"
          >
            {submitting ? 'Sending...' : `Send to ${targetName}'s Wallet`}
          </button>
        </form>
      </div>
    </div>
  );
}
