import { Schema, model } from 'mongoose';

/**
 * Sign-in and payment keys the super admin types into the admin panel. Secrets
 * are kept encrypted (`...Enc`) and are never sent back to a browser.
 */
export interface IIntegrations {
  key: 'global';
  google?: { clientId?: string };
  facebook?: { appId?: string; appSecretEnc?: string };
  /** "Continue with Instagram": the Instagram app id / secret from the Meta developer app (Instagram > API setup with Instagram login). */
  instagram?: { appId?: string; appSecretEnc?: string };
  razorpay?: { keyId?: string; keySecretEnc?: string; webhookSecretEnc?: string; enabled?: boolean };
  /** Google Maps JS API key. Client-side (restricted by referrer), so it is NOT a hidden secret. */
  maps?: { googleApiKey?: string };
  /** WhatsApp order alerts (Meta WhatsApp Cloud API): sent to the customer the moment an order is placed. */
  whatsapp?: { phoneNumberId?: string; tokenEnc?: string; templateName?: string; templateLang?: string; enabled?: boolean };
  /** Shiprocket courier: API user email + password, and the pickup location to ship from. */
  shiprocket?: { email?: string; passwordEnc?: string; pickupLocation?: string; channelId?: string; enabled?: boolean };
  /** RazorpayX payouts: pay a rider's withdrawal to their UPI/bank automatically. */
  razorpayx?: { accountNumber?: string; keyId?: string; keySecretEnc?: string; webhookSecretEnc?: string; enabled?: boolean; autoPayout?: boolean };
}

const schema = new Schema<IIntegrations>(
  {
    key: { type: String, default: 'global', unique: true },
    google: { clientId: { type: String, trim: true } },
    facebook: { appId: { type: String, trim: true }, appSecretEnc: String },
    instagram: { appId: { type: String, trim: true }, appSecretEnc: String },
    razorpay: { keyId: { type: String, trim: true }, keySecretEnc: String, webhookSecretEnc: String, enabled: { type: Boolean, default: true } },
    maps: { googleApiKey: { type: String, trim: true } },
    whatsapp: { phoneNumberId: { type: String, trim: true }, tokenEnc: String, templateName: { type: String, trim: true }, templateLang: { type: String, trim: true }, enabled: { type: Boolean, default: true } },
    shiprocket: {
      email: { type: String, trim: true },
      passwordEnc: String,
      pickupLocation: { type: String, trim: true },
      channelId: { type: String, trim: true },
      enabled: { type: Boolean, default: false },
    },
    razorpayx: {
      accountNumber: { type: String, trim: true },
      keyId: { type: String, trim: true },
      keySecretEnc: String,
      webhookSecretEnc: String,
      enabled: { type: Boolean, default: false },
      autoPayout: { type: Boolean, default: false },
    },
  },
  { timestamps: true },
);

export const Integrations = model<IIntegrations>('Integrations', schema);
