import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { Product } from '../models/Product.js';
import { StockBatch } from '../models/StockBatch.js';
import { Settings } from '../models/Settings.js';
import { Bill } from '../models/Bill.js';
import { CreditNote } from '../models/CreditNote.js';
import { Customer } from '../models/Customer.js';

export const dashboardRouter = Router();

const IST_TZ = 'Asia/Kolkata';

function toIstDateKey(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST_TZ }).format(new Date(date));
}

function parseDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return { y, m, d };
}

function formatDateKey(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function addDaysToKey(dateKey, deltaDays) {
  const { y, m, d } = parseDateKey(dateKey);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return formatDateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function buildSalesSeries({ todayStr, bills, creditNotes }) {
  const { y: curYear, m: curMonth, d: curDay } = parseDateKey(todayStr);
  const todayUtc = new Date(Date.UTC(curYear, curMonth - 1, curDay));
  // JS getUTCDay(): 0 = Sun, 1 = Mon ... 6 = Sat -> convert to Mon=0 .. Sun=6
  const mondayOffset = (todayUtc.getUTCDay() + 6) % 7;
  const weekStartKey = addDaysToKey(todayStr, -mondayOffset);

  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const byDateKey = new Map();
  const byMonthKey = new Map();

  for (const b of bills) {
    const dk = toIstDateKey(b.createdAt);
    const mk = dk.slice(0, 7);
    const curD = byDateKey.get(dk) || { gross: 0, refund: 0, billsCount: 0 };
    curD.gross += b.grandTotalPaise || 0;
    curD.billsCount += 1;
    byDateKey.set(dk, curD);

    const curM = byMonthKey.get(mk) || { gross: 0, refund: 0, billsCount: 0 };
    curM.gross += b.grandTotalPaise || 0;
    curM.billsCount += 1;
    byMonthKey.set(mk, curM);
  }

  for (const cn of creditNotes) {
    const dk = toIstDateKey(cn.createdAt);
    const mk = dk.slice(0, 7);
    const curD = byDateKey.get(dk) || { gross: 0, refund: 0, billsCount: 0 };
    curD.refund += cn.grandTotalPaise || 0;
    byDateKey.set(dk, curD);

    const curM = byMonthKey.get(mk) || { gross: 0, refund: 0, billsCount: 0 };
    curM.refund += cn.grandTotalPaise || 0;
    byMonthKey.set(mk, curM);
  }

  const week = dayNames.map((dayName, idx) => {
    const dk = addDaysToKey(weekStartKey, idx);
    const { m, d } = parseDateKey(dk);
    const stats = byDateKey.get(dk);
    return {
      label: dayName,
      fullLabel: `${dayName}, ${d} ${monthNames[m - 1]}`,
      dateKey: dk,
      salesPaise: stats ? Math.max(0, stats.gross - stats.refund) : 0,
      billsCount: stats?.billsCount || 0,
      isCurrent: dk === todayStr,
    };
  });

  const daysInMonth = new Date(Date.UTC(curYear, curMonth, 0)).getUTCDate();
  const month = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const dk = formatDateKey(curYear, curMonth, day);
    const stats = byDateKey.get(dk);
    month.push({
      label: String(day),
      fullLabel: `${day} ${monthNames[curMonth - 1]}`,
      dateKey: dk,
      salesPaise: stats ? Math.max(0, stats.gross - stats.refund) : 0,
      billsCount: stats?.billsCount || 0,
      isCurrent: dk === todayStr,
    });
  }

  const year = monthNames.map((mName, idx) => {
    const mk = `${curYear}-${String(idx + 1).padStart(2, '0')}`;
    const stats = byMonthKey.get(mk);
    return {
      label: mName,
      fullLabel: `${mName} ${curYear}`,
      dateKey: mk,
      salesPaise: stats ? Math.max(0, stats.gross - stats.refund) : 0,
      billsCount: stats?.billsCount || 0,
      isCurrent: idx + 1 === curMonth,
    };
  });

  return { week, month, year };
}

dashboardRouter.get(['/', '/summary'], authenticate, async (req, res, next) => {
  try {
    const isOwner = req.user.role === 'owner';
    const settings = (await Settings.findOne()) || {};

    const now = new Date();
    const todayStr = toIstDateKey(now);
    const { y: curYear } = parseDateKey(todayStr);
    const startOfToday = new Date(`${todayStr}T00:00:00.000+05:30`);
    const endOfToday = new Date(`${todayStr}T23:59:59.999+05:30`);

    // Earliest window needed for week/month/year series (start of current year or 7 days ago if Jan 1-6)
    const startOfYear = new Date(`${curYear}-01-01T00:00:00.000+05:30`);
    const sevenDaysBeforeToday = new Date(`${addDaysToKey(todayStr, -7)}T00:00:00.000+05:30`);
    const seriesStart = startOfYear < sevenDaysBeforeToday ? startOfYear : sevenDaysBeforeToday;
    const thirtyDaysLater = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    // Live queries
    const [
      totalProducts,
      todayBills,
      todayCreditNotes,
      seriesBills,
      seriesCreditNotes,
      customersWithDues,
      recentBills,
      expiringSoonCount,
    ] = await Promise.all([
      Product.countDocuments({ isActive: true }),
      Bill.find({ createdAt: { $gte: startOfToday, $lte: endOfToday }, status: { $ne: 'void' } }),
      CreditNote.find({ createdAt: { $gte: startOfToday, $lte: endOfToday } }),
      Bill.find({ createdAt: { $gte: seriesStart }, status: { $ne: 'void' } }).select('grandTotalPaise createdAt'),
      CreditNote.find({ createdAt: { $gte: seriesStart } }).select('grandTotalPaise createdAt'),
      Customer.find({ dueBalancePaise: { $gt: 0 }, isActive: true }),
      Bill.find({ status: { $ne: 'void' } })
        .sort({ createdAt: -1 })
        .limit(6)
        .select('billNo grandTotalPaise customerSnapshot createdAt staffNameSnapshot status'),
      StockBatch.countDocuments({
        qtyLeft: { $gt: 0 },
        expiryDate: { $ne: null, $lte: thirtyDaysLater },
      }),
    ]);

    // Low stock count
    const lowStockProducts = await Product.aggregate([
      { $match: { isActive: true } },
      { $unwind: '$variants' },
      { $match: { 'variants.isActive': true } },
      {
        $addFields: {
          isLow: { $lte: ['$variants.stock', '$variants.minStockLevel'] },
        },
      },
      { $match: { isLow: true } },
      { $count: 'count' },
    ]);

    // Today sales math
    const grossTodaySalesPaise = todayBills.reduce((s, b) => s + b.grandTotalPaise, 0);
    const returnsTodayPaise = todayCreditNotes.reduce((s, cn) => s + cn.grandTotalPaise, 0);
    const todaySalesPaise = Math.max(0, grossTodaySalesPaise - returnsTodayPaise);

    // Time-series charts & period totals
    const salesSeries = buildSalesSeries({
      todayStr,
      bills: seriesBills,
      creditNotes: seriesCreditNotes,
    });
    const weekSalesPaise = salesSeries.week.reduce((s, pt) => s + pt.salesPaise, 0);
    const monthSalesPaise = salesSeries.month.reduce((s, pt) => s + pt.salesPaise, 0);
    const yearSalesPaise = salesSeries.year.reduce((s, pt) => s + pt.salesPaise, 0);

    // Total pending customer dues
    const pendingDuesPaise = customersWithDues.reduce((s, c) => s + (c.dueBalancePaise || 0), 0);

    // Profit math (strictly owner only)
    let profitPaise = undefined;
    if (isOwner) {
      let grossProfit = 0;
      for (const b of todayBills) {
        grossProfit += (b.profitPaise || 0);
      }
      for (const cn of todayCreditNotes) {
        grossProfit += (cn.profitAdjustmentPaise || 0);
      }
      profitPaise = grossProfit;
    }

    // Top selling products in trailing 30 days
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const topProductsAgg = await Bill.aggregate([
      { $match: { createdAt: { $gte: thirtyDaysAgo }, status: { $ne: 'void' } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.nameSnapshot',
          salesCount: { $sum: '$items.qty' },
          revenuePaise: { $sum: '$items.netPaise' },
        },
      },
      { $sort: { salesCount: -1 } },
      { $limit: 5 },
    ]);

    const topProducts = topProductsAgg.map((tp) => ({
      name: tp._id,
      salesCount: tp.salesCount,
      revenuePaise: tp.revenuePaise,
    }));

    const unclosedDayWarning = false;

    const payload = {
      isDemo: false,
      shopName: settings.shopName || 'CHAVA FITNESS CLUB',
      today: {
        salesPaise: todaySalesPaise,
        profitPaise: isOwner ? profitPaise : undefined,
        bills: todayBills.length,
        returns: todayCreditNotes.length,
      },
      todaySalesPaise,
      weekSalesPaise,
      monthSalesPaise,
      yearSalesPaise,
      salesSeries,
      profitPaise,
      totalProducts,
      lowStockCount: lowStockProducts[0]?.count || 0,
      expiringSoonCount,
      pendingDuesPaise,
      customersWithDuesCount: customersWithDues.length,
      unclosedDayWarning,
      topProducts,
      recentBills,
    };

    return sendSuccess(res, payload);
  } catch (err) {
    next(err);
  }
});
