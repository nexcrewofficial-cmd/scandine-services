import mongoose, { Schema, type Document } from "mongoose";

export interface IBillingConnectionDocument extends Document {
  venueId: mongoose.Types.ObjectId;
  provider: "HMAC_BILLING";
  enabled: boolean;
  restaurantId?: string;
  credentialsCiphertext?: string;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const BillingConnectionSchema = new Schema<IBillingConnectionDocument>(
  {
    venueId: { type: Schema.Types.ObjectId, ref: "Venue", required: true },
    provider: { type: String, enum: ["HMAC_BILLING"], required: true },
    enabled: { type: Boolean, default: false },
    restaurantId: { type: String },
    credentialsCiphertext: { type: String, select: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

BillingConnectionSchema.index(
  { venueId: 1 },
  {
    unique: true,
    partialFilterExpression: { deletedAt: null },
    name: "active_billing_connection_per_venue",
  },
);

export const BillingConnectionModel =
  mongoose.model<IBillingConnectionDocument>(
    "BillingConnection",
    BillingConnectionSchema,
  );
