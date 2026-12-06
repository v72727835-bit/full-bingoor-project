import { Schema, model } from 'mongoose';

/**
 * Named product row pinned to the top or bottom of the home screen
 * ("Morning Breakfast"), aisles go in between. Products join by row name.
 */
export interface IStandardCategory {
  name: string;
  nameHi?: string;
  position: 'top' | 'bottom';
  /** Lower comes first among rows at the same end. */
  sortOrder: number;
  isActive: boolean;
}

const schema = new Schema<IStandardCategory>(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    nameHi: { type: String, trim: true, maxlength: 60 },
    position: { type: String, enum: ['top', 'bottom'], default: 'top', index: true },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const StandardCategory = model<IStandardCategory>('StandardCategory', schema);
