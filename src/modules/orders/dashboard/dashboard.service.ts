import mongoose from 'mongoose';
import { OrderModel } from '../orders/order.model.js';
import { OrderStatus, PaymentStatus } from '@scan-and-dine/shared-types';
import { hasEnabledBillingConnection } from "../billing/billing.config.js";
import { BillingService } from "../billing/billing.service.js";

export class DashboardService {
  static async getOverview(venueId: string) {
    if (await hasEnabledBillingConnection(venueId)) {
      const today = new Date().toISOString().slice(0, 10);
      const [{ orders: todayOrders, totalCount: todayCount }, { orders: activeOrders }, { orders: recentOrders }] = await Promise.all([
        BillingService.orders(venueId, { startDate: today, endDate: today, limit: 100 }),
        BillingService.orders(venueId, { status: "active", limit: 100 }),
        BillingService.orders(venueId, { status: "all", limit: 10 }),
      ]);
      const todayRevenue = todayOrders.reduce((sum, order) => sum + order.totalAmount, 0);
      const activeTables = [...new Set(activeOrders.map((order) => order.tableNumber).filter(Boolean))];
      return {
        metrics: {
          todayRevenue: Math.round(todayRevenue * 100) / 100,
          todayOrders: todayCount,
          averageTicket: todayCount ? Math.round((todayRevenue / todayCount) * 100) / 100 : 0,
          activeTablesCount: activeTables.length,
        },
        activeTables,
        recentOrders,
      };
    }
    const objectIdVenue = new mongoose.Types.ObjectId(venueId);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [todayStats] = await OrderModel.aggregate([
      {
        $match: {
          venueId: objectIdVenue,
          createdAt: { $gte: startOfToday },
          paymentStatus: { $in: [PaymentStatus.PAID, PaymentStatus.UNPAID] },
        },
      },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: '$financials.grandTotal' },
          totalOrders: { $sum: 1 },
          averageTicket: { $avg: '$financials.grandTotal' },
        },
      },
    ]);

    // Active tables count
    const activeTables = await OrderModel.distinct('tableNumber', {
      venueId: objectIdVenue,
      status: {
        $in: [
          OrderStatus.SENT_TO_KITCHEN,
          OrderStatus.PREPARING,
          OrderStatus.READY,
          OrderStatus.SERVED,
        ],
      },
    });

    // Recent orders feed
    const recentOrders = await OrderModel.find({ venueId: objectIdVenue })
      .sort({ createdAt: -1 })
      .limit(10);

    return {
      metrics: {
        todayRevenue: todayStats ? Math.round(todayStats.totalRevenue * 100) / 100 : 0,
        todayOrders: todayStats ? todayStats.totalOrders : 0,
        averageTicket: todayStats ? Math.round(todayStats.averageTicket * 100) / 100 : 0,
        activeTablesCount: activeTables.filter(Boolean).length,
      },
      activeTables: activeTables.filter(Boolean),
      recentOrders,
    };
  }
}
