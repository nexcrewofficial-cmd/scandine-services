import { createHash } from "node:crypto";
import { NextFunction, Request, Response } from "express";
import mongoose, { Schema } from "mongoose";
import { AppError } from "../../../shared/constants/messages.constant.js";

// Fixed windows are shared across application instances; TTL removes expired counters.
const schema = new Schema({
  _id: { type: String, required: true },
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false });
const Counter = mongoose.models.GuestOrderRateLimit || mongoose.model("GuestOrderRateLimit", schema);

export async function limitGuestOrders(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const window = Math.floor(Date.now() / 60000);
    const key = createHash("sha256").update(`${req.ip ?? req.socket.remoteAddress ?? "unknown"}:${window}`).digest("hex");
    const update = { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 2) * 60000) } };
    let counter;
    try {
      counter = await Counter.findOneAndUpdate({ _id: key }, update, { upsert: true, new: true });
    } catch (error: unknown) {
      if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
      counter = await Counter.findOneAndUpdate({ _id: key }, update, { new: true });
    }
    if (!counter || counter.count > 20) throw new AppError("Too many guest order requests. Please try again later.", 429);
    next();
  } catch (error) {
    next(error);
  }
}
