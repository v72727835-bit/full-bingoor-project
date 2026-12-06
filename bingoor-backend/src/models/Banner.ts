import { Schema, Types, model } from 'mongoose';

/**
 * Home carousel slide, managed in admin.
 * `image` fills the slide; text fields are optional overlays, so a fully
 * designed banner can be uploaded as is. Tap opens `category`.
 */
export interface IBanner {
  title?: string;
  subtitle?: string;
  cta?: string;
  image: string;
  category?: Types.ObjectId | null;
  sortOrder: number;
  isActive: boolean;
}

const bannerSchema = new Schema<IBanner>(
  {
    title: { type: String, trim: true },
    subtitle: { type: String, trim: true },
    cta: { type: String, trim: true },
    image: { type: String, required: true, trim: true },
    category: { type: Schema.Types.ObjectId, ref: 'Category', default: null },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

bannerSchema.index({ isActive: 1, sortOrder: 1 });

export const Banner = model<IBanner>('Banner', bannerSchema);
