import { useEffect, useState } from 'react';
import { Heart, MessageSquare, Paperclip, Send, X } from 'lucide-react';
import {
  api,
  type Account,
  type BudgetItem,
  type Member,
  type TransactionComment,
  type TransactionItem,
  type TransactionReaction,
} from '../lib/api';
import { formatCurrency, type CurrencyCode } from '../lib/currency';
import { formatLocalDateTime } from '../lib/datetime';

const REACTION_OPTIONS: Array<{ emoji: '👍' | '❤️' | '👏' | '🤔'; label: string }> = [
  { emoji: '👍', label: 'Ack' },
  { emoji: '❤️', label: 'Love' },
  { emoji: '👏', label: 'Smart' },
  { emoji: '🤔', label: 'Question' },
];

interface Props {
  currency: CurrencyCode;
  tx: TransactionItem;
  currentUserId?: string;
  members?: Member[];
  accounts?: Account[];
  budgets?: BudgetItem[];
  onClose: () => void;
  onRefresh?: (toast?: string) => void;
}

export function TransactionEngageModal({
  currency,
  tx,
  currentUserId,
  members = [],
  accounts = [],
  budgets = [],
  onClose,
  onRefresh,
}: Props) {
  const [reactions, setReactions] = useState<TransactionReaction[]>([]);
  const [comments, setComments] = useState<TransactionComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const creator = members.find((m) => m.user_id === tx.actor_uid);
  const creatorName = creator?.display_name || 'Your partner';
  const categoryName = budgets.find((b) => b.id === tx.category_id)?.name;
  const accountName = accounts.find((a) => a.id === tx.account_id)?.name;
  const isInflow = tx.type === 'pool_deposit' || tx.type === 'venture_return';

  useEffect(() => {
    api
      .getTransactionEngagement(tx.id)
      .then((res) => {
        setReactions(res.reactions);
        setComments(res.comments);
      })
      .catch(() => undefined);
  }, [tx.id]);

  async function handleToggleReaction(emoji: '👍' | '❤️' | '👏' | '🤔') {
    setError(null);
    try {
      const res = await api.toggleTransactionReaction(tx.id, emoji);
      setReactions(res.reactions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update reaction');
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.addTransactionComment(tx.id, trimmed);
      setComments((prev) => [...prev, res.comment]);
      setCommentText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendHighFive() {
    setError(null);
    setBusy(true);
    try {
      await api.sendKudos({
        message: `High-Five for "${tx.title}"!`,
        context_label: tx.title,
      });
      onRefresh?.(`Sent a High-Five to ${creatorName}!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send High-Five');
    } finally {
      setBusy(false);
    }
  }

  async function handleViewReceipt() {
    setError(null);
    setBusy(true);
    try {
      const res = await api.getReceipt(tx.id);
      setReceiptUrl(`data:${res.content_type};base64,${res.data_base64}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load receipt');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center sm:p-4">
      <div className="w-full sm:max-w-lg bg-[#1C1A17] border-t sm:border border-[#2E2A24] rounded-t-3xl sm:rounded-2xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-h-[90vh] overflow-y-auto space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-[#A39B8F] font-semibold">
              Read-Only Log · Created by {creatorName}
            </div>
            <h2 className="text-lg font-bold truncate mt-0.5">{tx.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="p-1.5 text-[#A39B8F] hover:text-[#F4EFE6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Details Card */}
        <div className="p-4 rounded-xl bg-[#141311] border border-[#2E2A24] space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#A39B8F]">Amount</span>
            <span
              className={`text-base font-bold font-mono-num ${
                isInflow ? 'text-[#72B58F]' : 'text-[#F4EFE6]'
              }`}
            >
              {isInflow ? '+' : '-'}
              {formatCurrency(tx.amount_cents, currency)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#A39B8F]">Date &amp; Time</span>
            <span className="font-mono-num">{formatLocalDateTime(tx.occurred_at)}</span>
          </div>
          {categoryName && (
            <div className="flex items-center justify-between">
              <span className="text-[#A39B8F]">Supply Pack</span>
              <span>{categoryName}</span>
            </div>
          )}
          {accountName && (
            <div className="flex items-center justify-between">
              <span className="text-[#A39B8F]">Account</span>
              <span>{accountName}</span>
            </div>
          )}
          {tx.notes && (
            <div className="pt-2 border-t border-[#2E2A24]">
              <div className="text-[#A39B8F] mb-0.5">Notes</div>
              <div className="text-[#F4EFE6]">{tx.notes}</div>
            </div>
          )}
          {tx.receipt_key && (
            <div className="pt-2 border-t border-[#2E2A24] space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleViewReceipt}
                className="inline-flex items-center gap-1.5 text-[#72B58F] font-medium hover:underline"
              >
                <Paperclip className="h-3.5 w-3.5" />
                View Receipt
              </button>
              {receiptUrl && receiptUrl.startsWith('data:image/') && (
                <img
                  src={receiptUrl}
                  alt="Attached receipt"
                  className="max-h-48 rounded-lg border border-[#2E2A24] object-contain"
                />
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[#C95D5D]/10 border border-[#C95D5D]/30 text-xs text-[#D97575]">
            {error}
          </div>
        )}

        {/* Quick Emoji Reactions */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#A39B8F]">Quick Reactions</div>
          <div className="flex flex-wrap gap-2">
            {REACTION_OPTIONS.map((opt) => {
              const count = reactions.filter((r) => r.emoji === opt.emoji).length;
              const mine = reactions.some(
                (r) => r.emoji === opt.emoji && r.user_id === currentUserId,
              );
              return (
                <button
                  key={opt.emoji}
                  type="button"
                  onClick={() => handleToggleReaction(opt.emoji)}
                  aria-label={`React ${opt.label}`}
                  className={`px-3 py-1.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition ${
                    mine
                      ? 'bg-[#5E9E7A]/15 border-[#5E9E7A]/40 text-[#72B58F]'
                      : 'bg-[#141311] border-[#2E2A24] text-[#F4EFE6] hover:border-[#38332C]'
                  }`}
                >
                  <span>{opt.emoji}</span>
                  <span>{opt.label}</span>
                  {count > 0 && <span className="font-mono-num font-bold">{count}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* One-tap High-Five */}
        <button
          type="button"
          disabled={busy}
          onClick={handleSendHighFive}
          className="w-full py-2.5 px-4 rounded-xl bg-[#D49A56]/15 border border-[#D49A56]/40 text-[#D49A56] text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#D49A56]/20 transition"
        >
          <Heart className="h-3.5 w-3.5" />
          Send High-Five to {creatorName}
        </button>

        {/* Comment Thread */}
        <div className="space-y-3 pt-2 border-t border-[#2E2A24]">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#A39B8F]">
            <MessageSquare className="h-3.5 w-3.5" />
            Comments ({comments.length})
          </div>

          {comments.length === 0 ? (
            <div className="text-xs text-[#A39B8F] py-2">
              No comments yet — leave a quick note or question for {creatorName}.
            </div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {comments.map((c) => (
                <div
                  key={c.id}
                  className="p-2.5 rounded-xl bg-[#141311] border border-[#2E2A24] text-xs"
                >
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span className="font-semibold text-[#F4EFE6]">{c.author_name}</span>
                    <span className="text-[10px] font-mono-num text-[#A39B8F]">
                      {formatLocalDateTime(c.created_at)}
                    </span>
                  </div>
                  <div className="text-[#F4EFE6]">{c.body}</div>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddComment} className="flex gap-2">
            <input
              type="text"
              aria-label="Add comment"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder={`Ask ${creatorName} about this entry...`}
              maxLength={300}
              className="flex-1 px-3 py-2 rounded-xl bg-[#141311] border border-[#2E2A24] text-xs focus:outline-none focus:border-[#5E9E7A]"
            />
            <button
              type="submit"
              disabled={busy || !commentText.trim()}
              aria-label="Post comment"
              className="px-3.5 py-2 rounded-xl bg-[#5E9E7A] disabled:opacity-40 text-[#141311] text-xs font-semibold inline-flex items-center gap-1"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
