import { TableModel, ITableDocument } from "./table.model.js";
import type {
  CreateTableInput,
  UpdateTableInput,
  TableResponse,
  TableListResult,
} from "./table.interface.js";
import {
  generateAPIError,
  errorMessage,
} from "../../../shared/middlewares/index.js";
import { OrderModel } from "../../orders/orders/order.model.js";
import { CartModel } from "../../orders/cart/cart.model.js";
import { OrderStatus } from "@scan-and-dine/shared-types";
import { generateUniqueTableSlug } from "./table.utils.js";
import { BillingService } from "../../orders/billing/billing.service.js";
import { hasEnabledBillingConnection } from "../../orders/billing/billing.config.js";
import type { BillingTableResponse } from "../../orders/billing/billing.validation.js";

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === 11000;

const isDuplicateSlugError = (error: unknown): boolean =>
  isDuplicateKeyError(error) &&
  typeof error === "object" &&
  error !== null &&
  "keyPattern" in error &&
  typeof error.keyPattern === "object" &&
  error.keyPattern !== null &&
  "slug" in error.keyPattern;

export class TableService {
  static async list(
    venueId: string,
  ): Promise<TableListResult | TableListResult<BillingTableResponse>> {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.tables(venueId, {});
    }
    const tables = await TableModel.find({ venueId, isDelete: false })
      .select("_id venueId tableNumber slug capacity isActive")
      .sort({ tableNumber: 1 });
    const data = tables.map((table) => ({
      _id: String(table._id),
      venueId: String(table.venueId),
      tableNumber: table.tableNumber,
      slug: table.slug,
      capacity: table.capacity,
      isActive: table.isActive,
    }));
    return { tables: data, totalCount: data.length };
  }

  static async getById(
    venueId: string,
    id: string,
  ): Promise<ITableDocument | BillingTableResponse> {
    if (await hasEnabledBillingConnection(venueId)) {
      const result = await BillingService.tables(venueId, { active: false });
      const table = result.tables.find((entry) => entry._id === id);
      if (!table) {
        return await generateAPIError(errorMessage.notFound("Table"), 404);
      }
      return table;
    }
    return this.getLocalById(venueId, id);
  }

  private static async getLocalById(
    venueId: string,
    id: string,
  ): Promise<ITableDocument> {
    const table = await TableModel.findOne({
      _id: id,
      venueId,
      isDelete: false,
    });
    if (!table)
      return await generateAPIError(errorMessage.notFound("Table"), 404);
    return table;
  }

  static async create(
    venueId: string,
    input: CreateTableInput,
  ): Promise<TableResponse | BillingTableResponse> {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.createTable(venueId, input);
    }
    const existing = await TableModel.exists({
      venueId,
      tableNumber: input.tableNumber,
      isDelete: false,
    });
    if (existing)
      return await generateAPIError(
        errorMessage.alreadyExists("Table number"),
        409,
      );
    const table = new TableModel({ ...input, venueId });
    for (let attempt = 0; attempt < 2; attempt++) {
      table.slug = await generateUniqueTableSlug(
        input.tableNumber,
        String(table._id),
        async (slug) => Boolean(await TableModel.exists({ venueId, slug })),
      );
      try {
        await table.save();
        return {
          _id: String(table._id),
          tableNumber: table.tableNumber,
          slug: table.slug,
          capacity: table.capacity,
          isActive: table.isActive,
        };
      } catch (error) {
        if (isDuplicateSlugError(error)) continue;
        if (isDuplicateKeyError(error))
          return await generateAPIError(
            errorMessage.alreadyExists("Table number"),
            409,
          );
        throw error;
      }
    }
    return await generateAPIError(
      errorMessage.alreadyExists("Table slug"),
      409,
    );
  }

  private static async assertNoActiveUse(
    venueId: string,
    tableNumber: string,
  ): Promise<void> {
    const [order, cart] = await Promise.all([
      OrderModel.exists({
        venueId,
        tableNumber,
        deletedAt: null,
        status: { $nin: [OrderStatus.COMPLETED, OrderStatus.CANCELLED] },
      }),
      CartModel.exists({ venueId, tableNumber, "items.0": { $exists: true } }),
    ]);
    if (order || cart)
      return await generateAPIError(errorMessage.tableOccupied, 409);
  }

  static async update(
    venueId: string,
    id: string,
    input: UpdateTableInput,
  ): Promise<ITableDocument | BillingTableResponse> {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.unsupportedOperation("table edit");
    }
    if (Object.keys(input).length === 0) {
      return await generateAPIError(
        errorMessage.isRequired("At least one table field"),
        400,
      );
    }
    const current = await this.getLocalById(venueId, id);
    if (
      (input.tableNumber !== undefined &&
        input.tableNumber !== current.tableNumber) ||
      input.isActive === false
    ) {
      await this.assertNoActiveUse(venueId, current.tableNumber);
    }
    if (input.tableNumber !== undefined) {
      const existing = await TableModel.exists({
        venueId,
        tableNumber: input.tableNumber,
        isDelete: false,
        _id: { $ne: id },
      });
      if (existing)
        return await generateAPIError(
          errorMessage.alreadyExists("Table number"),
          409,
        );
    }
    let table: ITableDocument | null;
    try {
      table = await TableModel.findOneAndUpdate(
        { _id: id, venueId, isDelete: false },
        { $set: input },
        { new: true, runValidators: true },
      );
    } catch (error) {
      if (isDuplicateKeyError(error))
        return await generateAPIError(
          errorMessage.alreadyExists("Table number"),
          409,
        );
      throw error;
    }
    if (!table)
      return await generateAPIError(errorMessage.notFound("Table"), 404);
    return table;
  }

  static async delete(venueId: string, id: string): Promise<void> {
    if (await hasEnabledBillingConnection(venueId)) {
      return BillingService.unsupportedOperation("table delete");
    }
    const current = await this.getLocalById(venueId, id);
    await this.assertNoActiveUse(venueId, current.tableNumber);
    const table = await TableModel.findOneAndUpdate(
      { _id: id, venueId, isDelete: false },
      { $set: { isDelete: true } },
    );
    if (!table)
      return await generateAPIError(errorMessage.notFound("Table"), 404);
  }
}
