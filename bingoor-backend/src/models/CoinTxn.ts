import { Schema, Types, model } from 'mongoose';

/**
 * One line in a customer's coin history. Amounts are always positive credits. The unique indexes make every
 * award happen exactly once (a retried request or a second tap can never pay twice).
 */
export type CoinKind = 'referral_bonus' | 'referrer_bonus' | 'first_order_bonus' | 'order_reward' | 'adjustment';

export interface ICoinTxn {
  user: Types.ObjectId;
  kind: CoinKind;
  amount: number;
  /** order_reward / first_order_bonus: the order that earned it. */
  order?: Types.ObjectId;
  /** referrer_bonus / first_order_bonus: the friend whose referral earned it. */
  from?: Types.ObjectId;
  note?: string;
  createdAt: Date;
}

const coinTxnSchema = new Schema<ICoinTxn>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: ['referral_bonus', 'referrer_bonus', 'first_order_bonus', 'order_reward', 'adjustment'], required: true },
    amount: { type: Number, required: true, min: 0 },
    order: { type: Schema.Types.ObjectId, ref: 'Order' },
    from: { type: Schema.Types.ObjectId, ref: 'User' },
    note: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// One reward per order, one bonus per friend, one welcome bonus per customer.
coinTxnSchema.index({ user: 1, kind: 1, order: 1 }, { unique: true, partialFilterExpression: { order: { $exists: true } } });
coinTxnSchema.index({ user: 1, kind: 1, from: 1 }, { unique: true, partialFilterExpression: { from: { $exists: true }, kind: 'referrer_bonus' } });
coinTxnSchema.index({ user: 1, kind: 1 }, { unique: true, partialFilterExpression: { kind: 'referral_bonus' } });

export const CoinTxn = model<ICoinTxn>('CoinTxn', coinTxnSchema);
