import type { TransactionType } from './api';

export type TxDirection = 'credit' | 'debit' | 'transfer';

export function getTxDirection(type: TransactionType): TxDirection {
  if (type === 'pool_deposit' || type === 'venture_return') return 'credit';
  if (type === 'transfer') return 'transfer';
  return 'debit';
}

export function getTxDirectionMeta(type: TransactionType): {
  direction: TxDirection;
  label: string;
  sign: string;
  amountClass: string;
  badgeClass: string;
  pillClass: string;
} {
  const direction = getTxDirection(type);
  if (direction === 'credit') {
    return {
      direction,
      label: 'Credit',
      sign: '+',
      amountClass: 'text-[#72B58F]',
      badgeClass: 'bg-[#5E9E7A]/15 text-[#72B58F]',
      pillClass: 'bg-[#5E9E7A]/15 text-[#72B58F] border-[#5E9E7A]/30',
    };
  }
  if (direction === 'transfer') {
    return {
      direction,
      label: 'Transfer',
      sign: '',
      amountClass: 'text-sky-400',
      badgeClass: 'bg-sky-500/15 text-sky-400',
      pillClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
    };
  }
  return {
    direction,
    label: 'Debit',
    sign: '-',
    amountClass: 'text-[#D97575]',
    badgeClass: 'bg-[#C95D5D]/15 text-[#D97575]',
    pillClass: 'bg-[#C95D5D]/15 text-[#D97575] border-[#C95D5D]/30',
  };
}
