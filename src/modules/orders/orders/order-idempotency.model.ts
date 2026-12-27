import mongoose, { Schema } from "mongoose";

export interface IOrderIdempotency {
  _id: string;
  venueId: string;
  requestHash: string;
  status: "PROCESSING" | "COMPLETED";
  customerUUID?: string;
  sessionExpiresAt?: number;
  orderId?: string;
  source?: "LOCAL" | "BILLING";
  createdGuest: boolean;
}

// The built-in unique _id index arbitrates concurrent requests across instances.
const schema = new Schema<IOrderIdempotency>({
  _id: { type: String, required: true },
  venueId: { type: String, required: true },
  requestHash: { type: String, required: true },
  status: { type: String, enum: ["PROCESSING", "COMPLETED"], required: true },
  customerUUID: { type: String },
  sessionExpiresAt: { type: Number },
  orderId: { type: String },
  source: { type: String, enum: ["LOCAL", "BILLING"] },
  createdGuest: { type: Boolean, required: true },
}, { timestamps: true, versionKey: false });

export const OrderIdempotencyModel = mongoose.model<IOrderIdempotency>("OrderIdempotency", schema);
