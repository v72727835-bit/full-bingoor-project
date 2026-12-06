import { Schema, Types, model } from 'mongoose';

/**
 * Rider earnings passbook line.
 *
 * Credits build up with deliveries; a withdrawal goes to UPI/bank and is held
 * until an admin marks it paid. cash_submit = rider handed COD cash to the
 * office; admin confirms it, and it only clears what they owe (earnings untouched).
 */
export type WalletKind = 'earning' | 'bonus' | 'adjustment' | 'withdrawal' | 'cash_submit';
export type WalletStatus = 'completed' | 'pending' | 'paid' | 'rejected' | 'confirmed';

export interface IWalletTxn {
  rider: Types.ObjectId;
  kind: WalletKind;
  /** Always positive; `kind` says whether it is money in or out. */
  amount: number;
  status: WalletStatus;
  order?: Types.ObjectId;
  /** For a withdrawal: how the rider wants to be paid. */
  method?: 'upi' | 'bank';
  destination?: string;
  /** Payment reference an admin enters when marking a withdrawal paid. */
  reference?: string;
  /** For a RazorpayX payout: the payout id and its latest status from RazorpayX. */
  payoutId?: string;
  payoutStatus?: string;
  note?: string;
  km?: number;
  createdAt: Date;
  updatedAt: Date;
}

const walletTxnSchema = new Schema<IWalletTxn>(
  {
    rider: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: ['earning', 'bonus', 'adjustment', 'withdrawal', 'cash_submit'], required: true },
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['completed', 'pending', 'paid', 'rejected', 'confirmed'], default: 'completed' },
    order: { type: Schema.Types.ObjectId, ref: 'Order' },
    method: { type: String, enum: ['upi', 'bank'] },
    destination: { type: String, trim: true },
    reference: { type: String, trim: true },
    // must be in the schema or mongoose drops them (payout id was never saved)
    payoutId: { type: String, trim: true },
    payoutStatus: { type: String, trim: true },
    note: { type: String, trim: true },
    km: { type: Number, min: 0 },
  },
  { timestamps: true },
);

walletTxnSchema.index({ rider: 1, createdAt: -1 });
walletTxnSchema.index({ kind: 1, status: 1 });
// One delivery earning per order: a double tap or a retried "delivered" call can't pay twice.
walletTxnSchema.index({ order: 1, kind: 1 }, { unique: true, partialFilterExpression: { kind: 'earning', order: { $exists: true } } });
// one open withdrawal and one open cash submit per rider, enforced in the db
// so simultaneous requests can't both pass the balance check
walletTxnSchema.index({ rider: 1, kind: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } });

export const WalletTxn = model<IWalletTxn>('WalletTxn', walletTxnSchema);
