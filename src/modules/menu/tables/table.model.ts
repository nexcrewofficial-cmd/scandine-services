import mongoose, { Schema, Document } from "mongoose";
import { createTableSlug } from "./table.utils.js";

export interface ITableDocument extends Document {
  venueId: mongoose.Types.ObjectId;
  tableNumber: string;
  slug: string;
  capacity: number;
  isActive: boolean;
  isDelete: boolean;
}

const TableSchema = new Schema<ITableDocument>({
  venueId: { type: Schema.Types.ObjectId, ref: "Venue", required: true, index: true },
  tableNumber: { type: String, required: true, trim: true },
  slug: { type: String, required: true, lowercase: true, trim: true },
  capacity: { type: Number, required: true, min: 1, validate: Number.isInteger },
  isActive: { type: Boolean, default: true },
  isDelete: { type: Boolean, default: false },
}, { timestamps: true });

TableSchema.pre("validate", function () {
  if (!this.slug && this.tableNumber) this.slug = createTableSlug(this.tableNumber);
});

TableSchema.index(
  { venueId: 1, slug: 1 },
  { name: "table_venue_slug_unique", unique: true, partialFilterExpression: { slug: { $type: "string" } } },
);

TableSchema.index(
  { venueId: 1, tableNumber: 1 },
  { name: "active_table_number_unique", unique: true, partialFilterExpression: { isDelete: false } },
);

export const TableModel = mongoose.model<ITableDocument>("Table", TableSchema);
