import mongoose, { Schema, Document } from "mongoose";

export interface IOrderCounterDocument extends Document {
  venueId: mongoose.Types.ObjectId;
  key: string;
  seq: number;
}

const OrderCounterSchema = new Schema<IOrderCounterDocument>(
  {
    venueId: { type: Schema.Types.ObjectId, ref: "Venue", required: true },
    key: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { timestamps: true }
);

OrderCounterSchema.index({ venueId: 1, key: 1 }, { unique: true });

export const OrderCounterModel = mongoose.model<IOrderCounterDocument>(
  "OrderCounter",
  OrderCounterSchema
);

/**
 * Atomically returns the next monotonic sequence number for a venue + counter key.
 * If the counter document does not yet exist, it optionally seeds from `initialSeed()`.
 */
export async function nextOrderSequence(
  venueId: string,
  key: string,
  initialSeed?: () => Promise<number>
): Promise<number> {
  const existing = await OrderCounterModel.findOne({ venueId, key }).lean();
  if (!existing && initialSeed) {
    const seedValue = await initialSeed();
    await OrderCounterModel.updateOne(
      { venueId, key },
      { $setOnInsert: { seq: seedValue } },
      { upsert: true }
    );
  }

  const counter = await OrderCounterModel.findOneAndUpdate(
    { venueId, key },
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  ).lean();

  return counter.seq;
}
