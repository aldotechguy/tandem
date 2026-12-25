import { useState } from 'react';
import { ClipboardPaste, Sparkles, X } from 'lucide-react';
import { api, type Account, type BudgetItem, type TransactionType } from '../lib/api';
import { formatCurrency, parseMajorToCents, type CurrencyCode } from '../lib/currency';
import { getLocalDateInputValue, localDateToUtcIso } from '../lib/datetime';
import { parseBankAlert } from '../lib/bankAlert';

interface Props {
  currency: CurrencyCode;
  monthKey: string;
  initialDate?: string;
  currentUserId?: string;
  accounts: Account[];
  budgets: BudgetItem[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

const QUICK_CHIPS: Array<{
  label: string;
  type: TransactionType;
  categoryHint?: string;
}> = [
  { label: 'Groceries', type: 'expense', categoryHint: 'grocer' },
  { label: 'TFare', type: 'expense', categoryHint: 'transport' },
  { label: 'Date Night', type: 'expense', categoryHint: 'dining' },
  { label: 'Data & Airtime', type: 'expense', categoryHint: 'data' },
  { label: 'Pool Fuel-Up', type: 'pool_deposit' },
];

export function AddEntryModal({
  currency,
  monthKey,
  initialDate,
  currentUserId,
  accounts,
  budgets,
  onClose,
  onSaved,
}: Props) {
  const [type, setType] = useState<TransactionType>('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [occurredDate, setOccurredDate] = useState(
    () => initialDate || getLocalDateInputValue(),
  );
  const [categoryId, setCategoryId] = useState(budgets[0]?.id ?? '');
  const sharedPoolAcct = accounts.find((a) => a.is_shared === 1) ?? accounts[0];
  const myWalletAcct = currentUserId
    ? accounts.find((a) => a.owner_uid === currentUserId)
    : undefined;
  const [accountId, setAccountId] = useState(sharedPoolAcct?.id ?? '');
  const [accountManuallySelected, setAccountManuallySelected] = useState(false);
  const [depositSource, setDepositSource] = useState<'external' | 'my_wallet'>('external');
  const [showAlertParser, setShowAlertParser] = useState(false);
  const [alertText, setAlertText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountCentsPreview = parseMajorToCents(amount);
  const autoAccountId =
    type === 'expense' &&
    myWalletAcct &&
    amountCentsPreview > 0 &&
    myWalletAcct.balance_cents >= amountCentsPreview
      ? myWalletAcct.id
      : (sharedPoolAcct?.id ?? '');
  const activeAccountId =
    accountManuallySelected || type !== 'expense' ? accountId : autoAccountId;
  const showPoolLowWarning =
    type === 'expense' &&
    Boolean(sharedPoolAcct) &&
    activeAccountId === sharedPoolAcct?.id &&
    amountCentsPreview > 0 &&
    amountCentsPreview > (sharedPoolAcct?.balance_cents ?? 0);
  const willOverdrawWallet =
    type === 'pool_deposit' &&
    depositSource === 'my_wallet' &&
    myWalletAcct &&
    amountCentsPreview > 0 &&
    amountCentsPreview > myWalletAcct.balance_cents;

  function handleParseAlert() {
    setError(null);
    const parsed = parseBankAlert(alertText);
    if (!parsed) {
      setError('Could not find an amount in that bank alert.');
      return;
    }
    setType(parsed.type);
    setAmount(parsed.amountMajor);
    setTitle(parsed.title);
    if (parsed.date) setOccurredDate(parsed.date);
    if (parsed.categoryHint) {
      const match = budgets.find((b) =>
        b.name.toLowerCase().includes(parsed.categoryHint!.toLowerCase()),
      );
      if (match) setCategoryId(match.id);
    }
    setShowAlertParser(false);
    setAlertText('');
  }

  function applyChip(chip: (typeof QUICK_CHIPS)[number]) {
    setType(chip.type);
    setTitle(chip.label);
    if (chip.categoryHint) {
      const match = budgets.find((b) =>
        b.name.toLowerCase().includes(chip.categoryHint!.toLowerCase()),
      );
      if (match) setCategoryId(match.id);
    }
  }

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
      const targetAcctId =
        type === 'pool_deposit' && depositSource === 'my_wallet'
          ? sharedPoolAcct?.id || activeAccountId || null
          : activeAccountId || null;
      const res = await api.createTransaction({
        type,
        amount_cents: amountCents,
        currency,
        title: title.trim(),
        category_id: type === 'expense' ? categoryId || null : null,
        account_id: targetAcctId,
        source_account_id:
          type === 'pool_deposit' && depositSource === 'my_wallet' && myWalletAcct
            ? myWalletAcct.id
            : null,
        month_key: occurredDate.slice(0, 7) || monthKey,
        occurred_at: localDateToUtcIso(occurredDate),
      });
      onSaved(res.queued ? 'Saved offline · will auto-sync!' : '+10 XP · Entry logged!');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save entry');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
      <div className="w-full sm:max-w-md bg-[#1C1A17] border-t sm:border border-[#2E2A24] rounded-t-3xl sm:rounded-2xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#D49A56]" />
            <h2 className="text-lg font-bold">Quick Trail Log</h2>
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

        <div className="flex flex-wrap gap-2 mb-3">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => applyChip(chip)}
              className="px-3 py-1.5 rounded-full bg-[#24211D] hover:bg-[#5E9E7A]/15 border border-[#38332C] hover:border-[#5E9E7A]/40 text-xs font-medium transition"
            >
              {chip.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowAlertParser((v) => !v)}
            className="px-3 py-1.5 rounded-full bg-[#D49A56]/10 border border-[#D49A56]/30 text-[#E0AD6E] text-xs font-medium inline-flex items-center gap-1"
          >
            <ClipboardPaste className="h-3 w-3" />
            Paste Alert
          </button>
        </div>

        {showAlertParser && (
          <div className="mb-4 p-3 rounded-xl bg-[#141311] border border-[#D49A56]/30 space-y-2">
            <textarea
              rows={3}
              aria-label="Bank alert text"
              value={alertText}
              onChange={(e) => setAlertText(e.target.value)}
              placeholder="Paste debit/credit SMS or email alert..."
              className="w-full px-3 py-2 rounded-lg bg-[#1C1A17] border border-[#2E2A24] text-xs focus:outline-none focus:border-[#D49A56]"
            />
            <button
              type="button"
              onClick={handleParseAlert}
              className="w-full py-2 rounded-lg bg-[#D49A56] text-[#141311] text-xs font-semibold"
            >
              Auto-Fill from Alert
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#141311] border border-[#2E2A24] rounded-xl">
            <button
              type="button"
              onClick={() => setType('expense')}
              className={`py-2.5 text-xs font-semibold rounded-lg ${
                type === 'expense'
                  ? 'bg-[#24211D] text-[#72B58F] border border-[#38332C]'
                  : 'text-[#A39B8F]'
              }`}
            >
              Shared Spend
            </button>
            <button
              type="button"
              onClick={() => setType('pool_deposit')}
              className={`py-2.5 text-xs font-semibold rounded-lg ${
                type === 'pool_deposit'
                  ? 'bg-[#24211D] text-[#D49A56] border border-[#38332C]'
                  : 'text-[#A39B8F]'
              }`}
            >
              Fuel Camp Pool
            </button>
          </div>

          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">What happened?</label>
            <input
              type="text"
              required
              placeholder={type === 'expense' ? 'e.g. Shoprite Groceries' : 'e.g. Monthly Pool Fuel'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3.5 py-3 text-sm focus:outline-none focus:border-[#5E9E7A]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">Amount ({currency})</label>
            <input
              type="text"
              inputMode="decimal"
              required
              placeholder="45,000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3.5 py-3 text-base font-mono-num focus:outline-none focus:border-[#5E9E7A]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#A39B8F] mb-1">Date (Backdate anytime)</label>
            <input
              type="date"
              aria-label="Entry date"
              value={occurredDate}
              onChange={(e) => setOccurredDate(e.target.value)}
              className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3.5 py-2.5 text-sm font-mono-num"
            />
          </div>

          {type === 'expense' && budgets.length > 0 && (
            <div>
              <label className="block text-xs text-[#A39B8F] mb-1">Supply Pack</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-3 text-sm focus:outline-none focus:border-[#5E9E7A]"
              >
                {budgets.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.bucket})
                  </option>
                ))}
              </select>
            </div>
          )}

          {type === 'pool_deposit' && myWalletAcct && (
            <div className="space-y-2">
              <label className="block text-xs text-[#A39B8F]">Funding Source</label>
              <div className="grid grid-cols-2 gap-2 p-1 bg-[#141311] border border-[#2E2A24] rounded-xl">
                <button
                  type="button"
                  onClick={() => setDepositSource('external')}
                  className={`py-2 text-xs font-semibold rounded-lg ${
                    depositSource === 'external'
                      ? 'bg-[#24211D] text-[#D49A56] border border-[#38332C]'
                      : 'text-[#A39B8F]'
                  }`}
                >
                  External Income
                </button>
                <button
                  type="button"
                  onClick={() => setDepositSource('my_wallet')}
                  className={`py-2 text-xs font-semibold rounded-lg ${
                    depositSource === 'my_wallet'
                      ? 'bg-[#24211D] text-[#72B58F] border border-[#38332C]'
                      : 'text-[#A39B8F]'
                  }`}
                >
                  From My Wallet ({formatCurrency(myWalletAcct.balance_cents, currency)})
                </button>
              </div>
              {willOverdrawWallet && (
                <div className="p-2.5 rounded-xl bg-[#D49A56]/10 border border-[#D49A56]/30 text-[11px] text-[#E0AD6E]">
                  Heads up: this deposit will make your Personal Wallet balance negative.
                </div>
              )}
            </div>
          )}

          {accounts.length > 0 && !(type === 'pool_deposit' && depositSource === 'my_wallet') && (
            <div className="space-y-2">
              <label htmlFor="entry-account-select" className="block text-xs text-[#A39B8F]">
                Account
              </label>
              <select
                id="entry-account-select"
                aria-label="Account"
                value={activeAccountId}
                onChange={(e) => {
                  setAccountManuallySelected(true);
                  setAccountId(e.target.value);
                }}
                className="w-full bg-[#141311] border border-[#2E2A24] rounded-xl px-3 py-3 text-sm focus:outline-none focus:border-[#5E9E7A]"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              {showPoolLowWarning && sharedPoolAcct && (
                <div
                  role="status"
                  className="p-2.5 rounded-xl bg-[#D49A56]/10 border border-[#D49A56]/30 text-[11px] text-[#E0AD6E]"
                >
                  Heads up: Shared Pool only has{' '}
                  {formatCurrency(sharedPoolAcct.balance_cents, currency)} available for this{' '}
                  {formatCurrency(amountCentsPreview, currency)} expense.
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-[#C95D5D]/10 border border-[#C95D5D]/30 text-xs text-[#D97575]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 rounded-xl bg-[#5E9E7A] hover:bg-[#6FB08B] text-[#141311] font-bold text-sm transition"
          >
            {submitting ? 'Saving...' : 'Save to Campfire Log'}
          </button>
        </form>
      </div>
    </div>
  );
}
