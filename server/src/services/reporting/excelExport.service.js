import ExcelJS from 'exceljs';
import { Bill } from '../../models/Bill.js';
import { CashEntry } from '../../models/CashEntry.js';
import { CreditNote } from '../../models/CreditNote.js';
import { Customer } from '../../models/Customer.js';
import { CustomerLedger } from '../../models/CustomerLedger.js';
import { DayClose } from '../../models/DayClose.js';
import { Payment } from '../../models/Payment.js';
import { Product } from '../../models/Product.js';
import { Purchase } from '../../models/Purchase.js';
import { Settings } from '../../models/Settings.js';
import { StockBatch } from '../../models/StockBatch.js';
import { StockMovement } from '../../models/StockMovement.js';
import { Supplier } from '../../models/Supplier.js';
import { SupplierPayment } from '../../models/SupplierPayment.js';
import { METRIC_TIMEZONE } from './definitions.js';
import { reportingService } from './reporting.service.js';

const INR_FORMAT = '₹#,##0.00;-₹#,##0.00;"₹0.00"';
const INT_FORMAT = '#,##0';

const HEADER_FILL = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF122116' },
};

const HEADER_FONT = {
  bold: true,
  color: { argb: 'FFB6F23B' },
  size: 11,
};

const SECTION_FILL = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFEAF5D6' },
};

const TOTAL_FILL = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF3F7EC' },
};

function toRupees(paise) {
  return Number(((Number(paise) || 0) / 100).toFixed(2));
}

function safeText(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/^[=@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function formatDateIST(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: METRIC_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function formatDateTimeIST(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: METRIC_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

function getAgingBucketLabel(days) {
  if (days <= 15) return '0 - 15 Days';
  if (days <= 30) return '16 - 30 Days';
  if (days <= 60) return '31 - 60 Days';
  return '60+ Days (Critical)';
}

function getExpiryStatusLabel(expiryDate, nowMs) {
  if (!expiryDate) return 'No Expiry';
  const expMs = new Date(expiryDate).getTime();
  if (Number.isNaN(expMs)) return 'No Expiry';
  const diffDays = Math.ceil((expMs - nowMs) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'Expired';
  if (diffDays <= 30) return 'Expiring <= 30d';
  if (diffDays <= 60) return 'Expiring <= 60d';
  return 'Safe';
}

function autoFitColumns(sheet) {
  sheet.columns.forEach((column) => {
    let maxLen = 12;
    column.eachCell({ includeEmpty: false }, (cell) => {
      const val = cell.value;
      const text =
        val && typeof val === 'object' && val.richText
          ? val.richText.map((r) => r.text).join('')
          : val !== null && val !== undefined
          ? String(val)
          : '';
      const len = text.length + 3;
      if (len > maxLen) maxLen = len;
    });
    column.width = Math.min(Math.max(maxLen, 12), 44);
  });
}

function addTableSheet(
  workbook,
  { name, columns, rows, currencyKeys = [], integerKeys = [], totalsRow = null }
) {
  const sheet = workbook.addWorksheet(name.slice(0, 31));
  sheet.columns = columns.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width || 16,
  }));

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  for (const row of rows) {
    const added = sheet.addRow(row);
    added.alignment = { vertical: 'middle' };
  }

  if (totalsRow) {
    const tRow = sheet.addRow(totalsRow);
    tRow.eachCell((cell) => {
      cell.fill = TOTAL_FILL;
      cell.font = { bold: true, size: 10.5 };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF94A3B8' } },
        bottom: { style: 'double', color: { argb: 'FF475569' } },
      };
    });
  }

  const currencySet = new Set(currencyKeys);
  const integerSet = new Set(integerKeys);

  columns.forEach((col, index) => {
    const sheetCol = sheet.getColumn(index + 1);
    if (currencySet.has(col.key)) {
      sheetCol.numFmt = INR_FORMAT;
      sheetCol.alignment = { horizontal: 'right', vertical: 'middle' };
    } else if (integerSet.has(col.key)) {
      sheetCol.numFmt = INT_FORMAT;
      sheetCol.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  });

  // Re-apply header alignment after column alignment
  headerRow.eachCell((cell, colNumber) => {
    const key = columns[colNumber - 1]?.key;
    cell.alignment = {
      vertical: 'middle',
      horizontal: currencySet.has(key) || integerSet.has(key) ? 'right' : 'left',
    };
  });

  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  if (columns.length > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, rows.length + 1), column: columns.length },
    };
  }

  autoFitColumns(sheet);
  return sheet;
}

function addSummarySheet(workbook, { shopSettings, periodLabel, isOwner, sales, stockValuation, pnl, duesAging, counts }) {
  const sheet = workbook.addWorksheet('Summary & KPIs');
  sheet.columns = [
    { header: 'Section / Metric', key: 'metric', width: 38 },
    { header: 'Value', key: 'value', width: 24 },
    { header: 'Notes / Breakdown', key: 'notes', width: 40 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle' };
  });

  const addSection = (title) => {
    const r = sheet.addRow({ metric: title, value: '', notes: '' });
    r.eachCell((cell) => {
      cell.fill = SECTION_FILL;
      cell.font = { bold: true, color: { argb: 'FF122116' }, size: 11 };
    });
  };

  const addCurrencyRow = (metric, paise, notes = '') => {
    const r = sheet.addRow({ metric, value: toRupees(paise), notes });
    r.getCell('value').numFmt = INR_FORMAT;
    r.getCell('value').font = { bold: true };
  };

  const addInfoRow = (metric, value, notes = '') => {
    sheet.addRow({ metric, value: safeText(value), notes: safeText(notes) });
  };

  addSection('SHOP & EXPORT METADATA');
  addInfoRow('Shop Name', shopSettings?.shopName || 'Chava Fitness Club', shopSettings?.gstin ? `GSTIN: ${shopSettings.gstin}` : '');
  addInfoRow('Address', shopSettings?.address || '', shopSettings?.phone ? `Phone: ${shopSettings.phone}` : '');
  addInfoRow('Report Period (Summary Tabs)', periodLabel, 'Full database records included in detail tabs');
  addInfoRow('Exported At (IST)', formatDateTimeIST(new Date()), isOwner ? 'Scope: Full Owner Export' : 'Scope: Staff Export (Costs/Profits Omitted)');

  addSection('SALES & COLLECTIONS SUMMARY');
  addCurrencyRow('Gross Sales', sales.summary?.grossSalesPaise || 0, `${sales.summary?.billsCount || 0} bills`);
  addCurrencyRow('Returns / Credit Notes', -(sales.summary?.returnsTotalPaise || 0), `${sales.summary?.returnsCount || 0} credit notes`);
  addCurrencyRow('Net Sales (Gross - Returns)', sales.summary?.netSalesPaise || 0);
  addCurrencyRow('Net Taxable Value', sales.summary?.netTaxablePaise || 0);
  addCurrencyRow('Net GST Collected (CGST + SGST + IGST)', sales.summary?.netGstPaise || 0);
  addCurrencyRow('Cash Receipts (Sales)', sales.paymentModes?.cashPaid || 0);
  addCurrencyRow('UPI Receipts (Sales)', sales.paymentModes?.upiPaid || 0);
  addCurrencyRow('Card Receipts (Sales)', sales.paymentModes?.cardPaid || 0);
  addCurrencyRow('Customer Dues Collected', sales.paymentModes?.dueCollected || 0);
  addCurrencyRow('New Credit / Udhari Given', sales.summary?.totalDuesGivenPaise || 0);

  if (isOwner && stockValuation) {
    addSection('STOCK VALUATION SUMMARY');
    addCurrencyRow('Inventory Cost Value', stockValuation.summary?.totalCostValuationPaise || 0, `${stockValuation.summary?.totalBatches || 0} active batches`);
    addCurrencyRow('Potential Retail Value', stockValuation.summary?.totalRetailValuationPaise || 0);
    addCurrencyRow('Potential Gross Profit', stockValuation.summary?.potentialProfitPaise || 0, `Margin: ${stockValuation.summary?.marginPct || 0}%`);
    addCurrencyRow('Expired Stock Value', stockValuation.expiryBuckets?.expiredValuePaise || 0);
    addCurrencyRow('Expiring Within 30 Days', stockValuation.expiryBuckets?.within30dValuePaise || 0);
  }

  if (isOwner && pnl) {
    addSection('PROFIT & LOSS SUMMARY');
    addCurrencyRow('Net Taxable Revenue (Excl. GST)', pnl.netTaxableRevenuePaise || 0);
    addCurrencyRow('Cost of Goods Sold (COGS)', -(pnl.netCogsPaise || 0));
    addCurrencyRow('Gross Profit', pnl.grossProfitPaise || 0, `Gross Margin: ${pnl.grossMarginPct || 0}%`);
    addCurrencyRow('Stock Losses / Write-offs', -(pnl.stockLossesPaise || 0));
    addCurrencyRow('Net Profit After Stock Losses', pnl.netProfitPaise || 0);
  }

  addSection('CUSTOMER DUES AGING SUMMARY');
  addCurrencyRow('Total Pending Customer Dues', duesAging.totalDuesPaise || 0, `${duesAging.customersCount || 0} customers with dues`);
  addCurrencyRow('0 - 15 Days', duesAging.buckets?.b0to15Paise || 0);
  addCurrencyRow('16 - 30 Days', duesAging.buckets?.b16to30Paise || 0);
  addCurrencyRow('31 - 60 Days', duesAging.buckets?.b31to60Paise || 0);
  addCurrencyRow('60+ Days (Critical)', duesAging.buckets?.b60plusPaise || 0);

  addSection('EXPORTED WORKBOOK RECORD COUNTS');
  Object.entries(counts).forEach(([label, count]) => {
    const r = sheet.addRow({ metric: label, value: count, notes: 'rows exported' });
    r.getCell('value').numFmt = INT_FORMAT;
  });

  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  autoFitColumns(sheet);
}

function addGstr1Sheet(workbook, gstr1) {
  const sheet = workbook.addWorksheet('GSTR-1 Register');
  sheet.columns = [
    { header: 'Section', key: 'section', width: 16 },
    { header: 'GST Rate / Doc No', key: 'ref', width: 22 },
    { header: 'Date', key: 'date', width: 16 },
    { header: 'Party / Details', key: 'party', width: 28 },
    { header: 'GSTIN', key: 'gstin', width: 20 },
    { header: 'Taxable (₹)', key: 'taxable', width: 16 },
    { header: 'CGST (₹)', key: 'cgst', width: 14 },
    { header: 'SGST (₹)', key: 'sgst', width: 14 },
    { header: 'IGST (₹)', key: 'igst', width: 14 },
    { header: 'Invoice / Note Total (₹)', key: 'total', width: 22 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle' };
  });

  for (const row of gstr1.b2cs || []) {
    sheet.addRow({
      section: 'B2CS',
      ref: `${row.gstRate}% GST`,
      date: '',
      party: 'Intra-State Consumer Supplies',
      gstin: '',
      taxable: toRupees(row.taxablePaise),
      cgst: toRupees(row.cgstPaise),
      sgst: toRupees(row.sgstPaise),
      igst: toRupees(row.igstPaise),
      total: toRupees(row.totalPaise),
    });
  }

  for (const row of gstr1.b2b || []) {
    sheet.addRow({
      section: 'B2B',
      ref: safeText(row.billNo),
      date: formatDateIST(row.date),
      party: safeText(row.customerName),
      gstin: safeText(row.gstin),
      taxable: toRupees(row.taxablePaise),
      cgst: toRupees(row.cgstPaise),
      sgst: toRupees(row.sgstPaise),
      igst: toRupees(row.igstPaise),
      total: toRupees(row.grandTotalPaise),
    });
  }

  for (const row of gstr1.cdnr || []) {
    sheet.addRow({
      section: 'CDNR (Return)',
      ref: `${safeText(row.creditNoteNo)} (Bill: ${safeText(row.billNo)})`,
      date: formatDateIST(row.date),
      party: safeText(row.customerName),
      gstin: '',
      taxable: toRupees(row.taxablePaise),
      cgst: toRupees(row.cgstPaise),
      sgst: toRupees(row.sgstPaise),
      igst: toRupees(row.igstPaise),
      total: toRupees(row.grandTotalPaise),
    });
  }

  ['taxable', 'cgst', 'sgst', 'igst', 'total'].forEach((k) => {
    const col = sheet.getColumn(k);
    col.numFmt = INR_FORMAT;
    col.alignment = { horizontal: 'right', vertical: 'middle' };
  });

  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  autoFitColumns(sheet);
}

export const excelExportService = {
  /**
   * Builds a multi-sheet ExcelJS Workbook containing all ERP reports & underlying data.
   * Respects userRole ('owner' vs 'staff') so staff never receive cost, profit, or supplier data.
   */
  async buildAllReportsWorkbook({ preset = 'all_time', from, to, userRole = 'staff' } = {}) {
    const isOwner = userRole === 'owner';
    const nowMs = Date.now();
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Chava Fitness Club ERP';
    workbook.created = new Date();

    const periodParams = { preset, from, to };
    const periodLabel =
      from && to
        ? `${from} to ${to}`
        : preset === 'all_time'
        ? 'All Time'
        : preset === 'today'
        ? 'Today'
        : preset === 'last_7_days'
        ? 'Last 7 Days'
        : preset === 'this_year'
        ? 'This Year'
        : 'This Month';

    // Fetch all reports & collections in parallel
    const [
      shopSettings,
      salesReport,
      gstr1Report,
      duesAgingReport,
      velocityReport,
      stockValuationReport,
      pnlReport,
      products,
      batches,
      movements,
      customers,
      customerLedgers,
      bills,
      creditNotes,
      payments,
      cashEntries,
      dayCloses,
      purchases,
      suppliers,
      supplierPayments,
    ] = await Promise.all([
      Settings.findOne().lean(),
      reportingService.getSalesReport(periodParams),
      reportingService.getGstr1Report(periodParams),
      reportingService.getDuesAgingReport(),
      reportingService.getFastSlowMovingReport(),
      isOwner ? reportingService.getStockValuationReport() : Promise.resolve(null),
      isOwner ? reportingService.getProfitLossReport(periodParams) : Promise.resolve(null),
      Product.find().populate('category', 'name').sort({ name: 1 }).lean(),
      StockBatch.find().populate('productId', 'name brand').sort({ expiryDate: 1, createdAt: -1 }).lean(),
      StockMovement.find()
        .populate('productId', 'name brand')
        .populate('batchId', 'batchNo')
        .populate('createdBy', 'name')
        .sort({ createdAt: -1 })
        .lean(),
      Customer.find().sort({ dueBalancePaise: -1, name: 1 }).lean(),
      CustomerLedger.find()
        .populate('customerId', 'name phone')
        .populate('createdBy', 'name')
        .sort({ createdAt: -1 })
        .lean(),
      Bill.find().sort({ createdAt: -1 }).lean(),
      CreditNote.find().sort({ createdAt: -1 }).lean(),
      Payment.find()
        .populate('billId', 'billNo')
        .populate('customerId', 'name phone')
        .sort({ createdAt: -1 })
        .lean(),
      CashEntry.find().populate('createdBy', 'name').sort({ createdAt: -1 }).lean(),
      DayClose.find().populate('closedBy', 'name').sort({ date: -1, version: -1 }).lean(),
      isOwner ? Purchase.find().populate('supplierId', 'name phone').sort({ invoiceDate: -1, createdAt: -1 }).lean() : Promise.resolve([]),
      isOwner ? Supplier.find().sort({ name: 1 }).lean() : Promise.resolve([]),
      isOwner ? SupplierPayment.find().populate('supplierId', 'name phone').populate('createdBy', 'name').sort({ paidAt: -1 }).lean() : Promise.resolve([]),
    ]);

    // Build lookup maps for products/variants, customer stats, and supplier totals
    const variantLookup = new Map();
    const productStockRows = [];
    let totalStockUnits = 0;
    let totalCostValPaise = 0;
    let totalRetailValPaise = 0;

    for (const p of products) {
      const catName = p.category?.name || '';
      for (const v of p.variants || []) {
        variantLookup.set(v._id.toString(), {
          productName: p.name,
          brand: p.brand,
          categoryName: catName,
          flavour: v.flavour || '',
          size: v.size || '',
          sku: v.sku || '',
          sellingPrice: v.sellingPrice || 0,
        });

        const stock = Number(v.stock || 0);
        const minLevel = Number(v.minStockLevel ?? p.lowStockLimit ?? 3);
        const stockStatus = !p.isActive || !v.isActive
          ? 'Inactive'
          : stock <= 0
          ? 'Out of Stock'
          : stock <= minLevel
          ? 'Low Stock'
          : 'In Stock';

        totalStockUnits += stock;
        const costVal = stock * (v.purchasePrice || 0);
        const retailVal = stock * (v.sellingPrice || 0);
        totalCostValPaise += costVal;
        totalRetailValPaise += retailVal;

        const row = {
          productName: safeText(p.name),
          brand: safeText(p.brand),
          category: safeText(catName),
          hsn: safeText(p.hsn),
          gstRate: p.gstRate ?? 0,
          flavour: safeText(v.flavour),
          size: safeText(v.size),
          sku: safeText(v.sku),
          barcode: safeText(v.barcode || ''),
          stock,
          minStockLevel: minLevel,
          stockStatus,
          active: p.isActive && v.isActive ? 'Yes' : 'No',
          mrp: toRupees(v.mrp),
          sellingPrice: toRupees(v.sellingPrice),
        };
        if (isOwner) {
          row.purchasePrice = toRupees(v.purchasePrice);
          row.costValue = toRupees(costVal);
          row.retailValue = toRupees(retailVal);
        }
        productStockRows.push(row);
      }
    }

    const batchRows = [];
    for (const b of batches) {
      const vInfo = variantLookup.get(b.variantId?.toString());
      const sellingPricePaise = vInfo?.sellingPrice || 0;
      const qtyLeft = Number(b.qtyLeft || 0);
      const row = {
        productName: safeText(b.productId?.name || vInfo?.productName || 'Unknown'),
        brand: safeText(b.productId?.brand || vInfo?.brand || ''),
        flavour: safeText(vInfo?.flavour || ''),
        size: safeText(vInfo?.size || ''),
        batchNo: safeText(b.batchNo),
        expiryDate: formatDateIST(b.expiryDate),
        expiryStatus: getExpiryStatusLabel(b.expiryDate, nowMs),
        qtyReceived: b.qtyReceived || 0,
        qtyLeft,
        createdAt: formatDateIST(b.createdAt),
      };
      if (isOwner) {
        row.unitCost = toRupees(b.unitCostPaise);
        row.costValue = toRupees(qtyLeft * (b.unitCostPaise || 0));
        row.sellingPrice = toRupees(sellingPricePaise);
        row.retailValue = toRupees(qtyLeft * sellingPricePaise);
      }
      batchRows.push(row);
    }

    const movementRows = movements.map((m) => {
      const vInfo = variantLookup.get(m.variantId?.toString());
      return {
        date: formatDateTimeIST(m.createdAt),
        productName: safeText(m.productId?.name || vInfo?.productName || 'Unknown'),
        flavour: safeText(vInfo?.flavour || ''),
        size: safeText(vInfo?.size || ''),
        batchNo: safeText(m.batchId?.batchNo || ''),
        type: safeText(m.type),
        reason: safeText(m.reason || ''),
        qty: m.qty || 0,
        balanceAfter: m.balanceAfter || 0,
        refType: safeText(m.refType || ''),
        createdBy: safeText(m.createdBy?.name || ''),
      };
    });

    // Aggregate customer billing stats
    const custBillStats = new Map();
    for (const b of bills) {
      if (!b.customerId || b.status === 'void' || b.status === 'voided') continue;
      const cid = b.customerId.toString();
      const prev = custBillStats.get(cid) || { count: 0, totalPaise: 0, paidPaise: 0, lastDate: null };
      prev.count += 1;
      prev.totalPaise += b.grandTotalPaise || 0;
      prev.paidPaise += b.paidPaise || 0;
      if (!prev.lastDate || new Date(b.createdAt) > new Date(prev.lastDate)) {
        prev.lastDate = b.createdAt;
      }
      custBillStats.set(cid, prev);
    }

    let totalCustDuePaise = 0;
    const customerRows = customers.map((c) => {
      const stats = custBillStats.get(c._id.toString()) || { count: 0, totalPaise: 0, paidPaise: 0, lastDate: null };
      totalCustDuePaise += c.dueBalancePaise || 0;
      return {
        name: safeText(c.name),
        phone: safeText(c.phone),
        address: safeText(c.address || ''),
        state: safeText(c.state || ''),
        gstin: safeText(c.gstin || ''),
        dueBalance: toRupees(c.dueBalancePaise),
        billsCount: stats.count,
        totalBilled: toRupees(stats.totalPaise),
        totalPaid: toRupees(stats.paidPaise),
        lastPurchaseDate: formatDateIST(stats.lastDate),
        status: c.isActive ? 'Active' : 'Inactive',
        createdAt: formatDateIST(c.createdAt),
      };
    });

    const ledgerRows = customerLedgers.map((l) => {
      const amt = Number(l.amountPaise || 0);
      return {
        date: formatDateTimeIST(l.createdAt),
        customerName: safeText(l.customerId?.name || 'Unknown'),
        customerPhone: safeText(l.customerId?.phone || ''),
        type: safeText(l.type),
        debitAdded: amt > 0 ? toRupees(amt) : 0,
        creditReduced: amt < 0 ? toRupees(Math.abs(amt)) : 0,
        netAmount: toRupees(amt),
        balanceAfter: toRupees(l.balanceAfterPaise),
        refType: safeText(l.refType),
        note: safeText(l.note || ''),
        createdBy: safeText(l.createdBy?.name || ''),
      };
    });

    const customerById = new Map(customers.map((c) => [c._id.toString(), c]));
    const duesRows = (duesAgingReport.customers || []).map((c) => {
      const fullCust = customerById.get(c.customerId?.toString());
      return {
        name: safeText(c.name),
        phone: safeText(c.phone),
        address: safeText(fullCust?.address || ''),
        oldestBillDate: formatDateIST(c.oldestBillDate),
        daysAging: c.daysAging || 0,
        bucket: getAgingBucketLabel(c.daysAging || 0),
        dueBalance: toRupees(c.dueBalancePaise),
      };
    });

    const billRows = [];
    const billItemRows = [];
    let billsGrandTotalPaise = 0;
    let billsPaidTotalPaise = 0;
    let billsDueTotalPaise = 0;

    for (const b of bills) {
      const isVoided = b.status === 'void' || b.status === 'voided';
      const modes = (b.paymentSummary || [])
        .map((ps) => `${ps.mode.toUpperCase()}: ₹${toRupees(ps.amountPaise)}`)
        .join(', ');
      let billCogsPaise = 0;
      for (const item of b.items || []) {
        billCogsPaise += item.costTotalPaise || 0;
        const itemRow = {
          billNo: safeText(b.billNo),
          date: formatDateTimeIST(b.createdAt),
          billStatus: safeText(b.status),
          customerName: safeText(b.customerSnapshot?.name || 'Walk-in'),
          productName: safeText(item.nameSnapshot),
          brand: safeText(item.brand || ''),
          flavour: safeText(item.flavour || ''),
          size: safeText(item.size || ''),
          hsn: safeText(item.hsn || ''),
          qty: item.qty || 0,
          returnedQty: item.returnedQty || 0,
          mrp: toRupees(item.mrpPaise),
          unitPrice: toRupees(item.unitPricePaise),
          lineDiscount: toRupees(item.lineDiscountPaise),
          netAmount: toRupees(item.netPaise),
          taxable: toRupees(item.taxablePaise),
          gstRate: item.gstRate ?? 0,
          cgst: toRupees(item.cgstPaise),
          sgst: toRupees(item.sgstPaise),
          igst: toRupees(item.igstPaise),
        };
        if (isOwner) {
          itemRow.costTotal = toRupees(item.costTotalPaise);
        }
        billItemRows.push(itemRow);
      }

      if (!isVoided) {
        billsGrandTotalPaise += b.grandTotalPaise || 0;
        billsPaidTotalPaise += b.paidPaise || 0;
        billsDueTotalPaise += b.duePaise || 0;
      }

      const bRow = {
        billNo: safeText(b.billNo),
        date: formatDateTimeIST(b.createdAt),
        status: safeText(b.status),
        customerName: safeText(b.customerSnapshot?.name || 'Walk-in'),
        customerPhone: safeText(b.customerSnapshot?.phone || ''),
        customerGstin: safeText(b.customerSnapshot?.gstin || ''),
        gstType: safeText(b.gstType || 'intra'),
        paymentModes: safeText(modes || (b.duePaise > 0 ? 'UDHARI' : '')),
        subtotal: toRupees(b.subtotalPaise),
        lineDiscount: toRupees(b.lineDiscountTotalPaise),
        billDiscount: toRupees(b.billDiscountPaise),
        taxable: toRupees(b.taxablePaise),
        cgst: toRupees(b.cgstPaise),
        sgst: toRupees(b.sgstPaise),
        igst: toRupees(b.igstPaise),
        roundOff: toRupees(b.roundOffPaise),
        grandTotal: toRupees(b.grandTotalPaise),
        paid: toRupees(b.paidPaise),
        due: toRupees(b.duePaise),
        dueDate: formatDateIST(b.dueDate),
        staffName: safeText(b.staffNameSnapshot),
      };
      if (isOwner) {
        bRow.cogs = toRupees(billCogsPaise);
        bRow.grossMargin = toRupees((b.taxablePaise || 0) - billCogsPaise);
      }
      billRows.push(bRow);
    }

    const creditNoteRows = creditNotes.map((cn) => {
      const payoutDesc = [
        cn.settlement?.adjustedAgainstDuePaise > 0
          ? `Due Adj: ₹${toRupees(cn.settlement.adjustedAgainstDuePaise)}`
          : '',
        ...(cn.settlement?.payouts || []).map((p) => `${p.mode.toUpperCase()}: ₹${toRupees(p.amountPaise)}`),
      ]
        .filter(Boolean)
        .join(', ');
      const itemsSummary = (cn.items || [])
        .map((it) => `${it.nameSnapshot} (${it.flavour || ''} ${it.size || ''}) x${it.qty}`)
        .join('; ');
      return {
        creditNoteNo: safeText(cn.creditNoteNo),
        date: formatDateTimeIST(cn.createdAt),
        billNo: safeText(cn.billNoSnapshot),
        customerName: safeText(cn.customerSnapshot?.name || 'Walk-in'),
        customerPhone: safeText(cn.customerSnapshot?.phone || ''),
        settlement: safeText(payoutDesc),
        taxable: toRupees(cn.totals?.taxablePaise),
        cgst: toRupees(cn.totals?.cgstPaise),
        sgst: toRupees(cn.totals?.sgstPaise),
        igst: toRupees(cn.totals?.igstPaise),
        grandTotal: toRupees(cn.grandTotalPaise),
        reason: safeText(cn.reason || ''),
        itemsSummary: safeText(itemsSummary),
      };
    });

    const paymentRows = payments.map((p) => ({
      date: formatDateTimeIST(p.createdAt),
      billNo: safeText(p.billId?.billNo || ''),
      customerName: safeText(p.customerId?.name || 'Walk-in'),
      customerPhone: safeText(p.customerId?.phone || ''),
      type: safeText(p.type),
      mode: safeText(p.mode?.toUpperCase()),
      amount: toRupees(p.amountPaise),
      refNo: safeText(p.refNo || ''),
      cashTendered: p.cashTenderedPaise ? toRupees(p.cashTenderedPaise) : 0,
    }));

    const velocityRows = (velocityReport.items || []).map((it) => ({
      productName: safeText(it.productName),
      brand: safeText(it.brand || ''),
      flavour: safeText(it.flavour || ''),
      size: safeText(it.size || ''),
      sku: safeText(it.sku || ''),
      stock: it.stock || 0,
      minStockLevel: it.minStockLevel || 0,
      unitsSold30d: it.unitsSold30d || 0,
      avgDailySale: it.avgDailySale || 0,
      daysOfStockLeft: it.daysOfStockLeft >= 999 ? '∞' : it.daysOfStockLeft,
      suggestedReorderQty: it.suggestedReorderQty || 0,
      status: safeText(it.status),
    }));

    const cashEntryRows = cashEntries.map((ce) => ({
      businessDate: safeText(ce.date),
      createdAt: formatDateTimeIST(ce.createdAt),
      type: safeText(ce.type),
      amount: toRupees(ce.amountPaise),
      note: safeText(ce.note),
      createdBy: safeText(ce.createdBy?.name || ''),
    }));

    const dayCloseRows = dayCloses.map((dc) => ({
      date: safeText(dc.date),
      version: dc.version || 1,
      status: safeText(dc.status),
      openingCash: toRupees(dc.openingCashPaise),
      expectedCash: toRupees(dc.expectedCashPaise),
      countedCash: toRupees(dc.countedCashPaise),
      difference: toRupees(dc.differencePaise),
      note: safeText(dc.note || ''),
      closedBy: safeText(dc.closedBy?.name || ''),
      closedAt: formatDateTimeIST(dc.closedAt),
    }));

    // 1. Summary & KPIs
    addSummarySheet(workbook, {
      shopSettings,
      periodLabel,
      isOwner,
      sales: salesReport,
      stockValuation: stockValuationReport,
      pnl: pnlReport,
      duesAging: duesAgingReport,
      counts: {
        'Products & Variants': productStockRows.length,
        'Stock Batches': batchRows.length,
        'Stock Movements': movementRows.length,
        Customers: customerRows.length,
        'Customer Ledger Entries': ledgerRows.length,
        'Dues Aging Accounts': duesRows.length,
        'Bills (Sales)': billRows.length,
        'Bill Line Items': billItemRows.length,
        'Returns & Credit Notes': creditNoteRows.length,
        'Payment Transactions': paymentRows.length,
        'Cash Register Entries': cashEntryRows.length,
        'Day Close Records': dayCloseRows.length,
        ...(isOwner
          ? {
              'Purchase Invoices': purchases.length,
              Suppliers: suppliers.length,
              'Supplier Payments': supplierPayments.length,
            }
          : {}),
      },
    });

    // 2. Products & Stock
    const productColumns = [
      { header: 'Product Name', key: 'productName' },
      { header: 'Brand', key: 'brand' },
      { header: 'Category', key: 'category' },
      { header: 'HSN', key: 'hsn' },
      { header: 'GST %', key: 'gstRate' },
      { header: 'Flavour', key: 'flavour' },
      { header: 'Size', key: 'size' },
      { header: 'SKU', key: 'sku' },
      { header: 'Barcode', key: 'barcode' },
      { header: 'Current Stock', key: 'stock' },
      { header: 'Min Stock Level', key: 'minStockLevel' },
      { header: 'Stock Status', key: 'stockStatus' },
      { header: 'Active', key: 'active' },
      { header: 'MRP (₹)', key: 'mrp' },
      { header: 'Selling Price (₹)', key: 'sellingPrice' },
      ...(isOwner
        ? [
            { header: 'Purchase Price (₹)', key: 'purchasePrice' },
            { header: 'Stock Cost Value (₹)', key: 'costValue' },
            { header: 'Potential Retail Value (₹)', key: 'retailValue' },
          ]
        : []),
    ];
    addTableSheet(workbook, {
      name: 'Products & Stock',
      columns: productColumns,
      rows: productStockRows,
      integerKeys: ['gstRate', 'stock', 'minStockLevel'],
      currencyKeys: isOwner
        ? ['mrp', 'sellingPrice', 'purchasePrice', 'costValue', 'retailValue']
        : ['mrp', 'sellingPrice'],
      totalsRow: {
        productName: 'TOTAL',
        stock: totalStockUnits,
        ...(isOwner
          ? {
              costValue: toRupees(totalCostValPaise),
              retailValue: toRupees(totalRetailValPaise),
            }
          : {}),
      },
    });

    // 3. Stock Batches
    const batchColumns = [
      { header: 'Product Name', key: 'productName' },
      { header: 'Brand', key: 'brand' },
      { header: 'Flavour', key: 'flavour' },
      { header: 'Size', key: 'size' },
      { header: 'Batch No', key: 'batchNo' },
      { header: 'Expiry Date', key: 'expiryDate' },
      { header: 'Expiry Status', key: 'expiryStatus' },
      { header: 'Qty Received', key: 'qtyReceived' },
      { header: 'Qty Left', key: 'qtyLeft' },
      { header: 'Received On', key: 'createdAt' },
      ...(isOwner
        ? [
            { header: 'Unit Cost (₹)', key: 'unitCost' },
            { header: 'Remaining Cost Value (₹)', key: 'costValue' },
            { header: 'Selling Price (₹)', key: 'sellingPrice' },
            { header: 'Potential Retail Value (₹)', key: 'retailValue' },
          ]
        : []),
    ];
    addTableSheet(workbook, {
      name: 'Stock Batches',
      columns: batchColumns,
      rows: batchRows,
      integerKeys: ['qtyReceived', 'qtyLeft'],
      currencyKeys: isOwner ? ['unitCost', 'costValue', 'sellingPrice', 'retailValue'] : [],
    });

    // 4. Stock Movements
    addTableSheet(workbook, {
      name: 'Stock Movements',
      columns: [
        { header: 'Date & Time', key: 'date' },
        { header: 'Product', key: 'productName' },
        { header: 'Flavour', key: 'flavour' },
        { header: 'Size', key: 'size' },
        { header: 'Batch No', key: 'batchNo' },
        { header: 'Type', key: 'type' },
        { header: 'Reason', key: 'reason' },
        { header: 'Qty Change', key: 'qty' },
        { header: 'Balance After', key: 'balanceAfter' },
        { header: 'Ref Type', key: 'refType' },
        { header: 'Recorded By', key: 'createdBy' },
      ],
      rows: movementRows,
      integerKeys: ['qty', 'balanceAfter'],
    });

    // 5. Customers
    addTableSheet(workbook, {
      name: 'Customers',
      columns: [
        { header: 'Customer Name', key: 'name' },
        { header: 'Phone', key: 'phone' },
        { header: 'Address', key: 'address' },
        { header: 'State', key: 'state' },
        { header: 'GSTIN', key: 'gstin' },
        { header: 'Current Due Balance (₹)', key: 'dueBalance' },
        { header: 'Total Bills', key: 'billsCount' },
        { header: 'Total Billed (₹)', key: 'totalBilled' },
        { header: 'Total Paid on Bills (₹)', key: 'totalPaid' },
        { header: 'Last Purchase Date', key: 'lastPurchaseDate' },
        { header: 'Status', key: 'status' },
        { header: 'Created On', key: 'createdAt' },
      ],
      rows: customerRows,
      integerKeys: ['billsCount'],
      currencyKeys: ['dueBalance', 'totalBilled', 'totalPaid'],
      totalsRow: {
        name: 'TOTAL',
        dueBalance: toRupees(totalCustDuePaise),
      },
    });

    // 6. Customer Ledger
    addTableSheet(workbook, {
      name: 'Customer Ledger',
      columns: [
        { header: 'Date & Time', key: 'date' },
        { header: 'Customer Name', key: 'customerName' },
        { header: 'Customer Phone', key: 'customerPhone' },
        { header: 'Entry Type', key: 'type' },
        { header: 'Debit / Due Added (₹)', key: 'debitAdded' },
        { header: 'Credit / Paid or Adj (₹)', key: 'creditReduced' },
        { header: 'Net Amount (₹)', key: 'netAmount' },
        { header: 'Balance After (₹)', key: 'balanceAfter' },
        { header: 'Ref Type', key: 'refType' },
        { header: 'Note', key: 'note' },
        { header: 'Recorded By', key: 'createdBy' },
      ],
      rows: ledgerRows,
      currencyKeys: ['debitAdded', 'creditReduced', 'netAmount', 'balanceAfter'],
    });

    // 7. Dues Aging
    addTableSheet(workbook, {
      name: 'Dues Aging',
      columns: [
        { header: 'Customer Name', key: 'name' },
        { header: 'Phone', key: 'phone' },
        { header: 'Address', key: 'address' },
        { header: 'Oldest Unpaid Bill', key: 'oldestBillDate' },
        { header: 'Days Outstanding', key: 'daysAging' },
        { header: 'Aging Bucket', key: 'bucket' },
        { header: 'Due Balance (₹)', key: 'dueBalance' },
      ],
      rows: duesRows,
      integerKeys: ['daysAging'],
      currencyKeys: ['dueBalance'],
      totalsRow: {
        name: 'TOTAL OUTSTANDING',
        dueBalance: toRupees(duesAgingReport.totalDuesPaise || 0),
      },
    });

    // 8. Bills (Sales)
    addTableSheet(workbook, {
      name: 'Bills (Sales)',
      columns: [
        { header: 'Bill No', key: 'billNo' },
        { header: 'Date & Time', key: 'date' },
        { header: 'Status', key: 'status' },
        { header: 'Customer Name', key: 'customerName' },
        { header: 'Customer Phone', key: 'customerPhone' },
        { header: 'Customer GSTIN', key: 'customerGstin' },
        { header: 'GST Type', key: 'gstType' },
        { header: 'Payment Modes', key: 'paymentModes' },
        { header: 'Subtotal (₹)', key: 'subtotal' },
        { header: 'Line Discount (₹)', key: 'lineDiscount' },
        { header: 'Bill Discount (₹)', key: 'billDiscount' },
        { header: 'Taxable (₹)', key: 'taxable' },
        { header: 'CGST (₹)', key: 'cgst' },
        { header: 'SGST (₹)', key: 'sgst' },
        { header: 'IGST (₹)', key: 'igst' },
        { header: 'Round Off (₹)', key: 'roundOff' },
        { header: 'Grand Total (₹)', key: 'grandTotal' },
        { header: 'Paid (₹)', key: 'paid' },
        { header: 'Due (₹)', key: 'due' },
        { header: 'Due Date', key: 'dueDate' },
        { header: 'Staff', key: 'staffName' },
        ...(isOwner
          ? [
              { header: 'COGS (₹)', key: 'cogs' },
              { header: 'Gross Margin (₹)', key: 'grossMargin' },
            ]
          : []),
      ],
      rows: billRows,
      currencyKeys: [
        'subtotal',
        'lineDiscount',
        'billDiscount',
        'taxable',
        'cgst',
        'sgst',
        'igst',
        'roundOff',
        'grandTotal',
        'paid',
        'due',
        ...(isOwner ? ['cogs', 'grossMargin'] : []),
      ],
      totalsRow: {
        billNo: 'ACTIVE BILLS TOTAL',
        grandTotal: toRupees(billsGrandTotalPaise),
        paid: toRupees(billsPaidTotalPaise),
        due: toRupees(billsDueTotalPaise),
      },
    });

    // 9. Bill Items
    addTableSheet(workbook, {
      name: 'Bill Items',
      columns: [
        { header: 'Bill No', key: 'billNo' },
        { header: 'Date & Time', key: 'date' },
        { header: 'Bill Status', key: 'billStatus' },
        { header: 'Customer', key: 'customerName' },
        { header: 'Product', key: 'productName' },
        { header: 'Brand', key: 'brand' },
        { header: 'Flavour', key: 'flavour' },
        { header: 'Size', key: 'size' },
        { header: 'HSN', key: 'hsn' },
        { header: 'Qty', key: 'qty' },
        { header: 'Returned Qty', key: 'returnedQty' },
        { header: 'MRP (₹)', key: 'mrp' },
        { header: 'Unit Price (₹)', key: 'unitPrice' },
        { header: 'Line Discount (₹)', key: 'lineDiscount' },
        { header: 'Net Amount (₹)', key: 'netAmount' },
        { header: 'Taxable (₹)', key: 'taxable' },
        { header: 'GST %', key: 'gstRate' },
        { header: 'CGST (₹)', key: 'cgst' },
        { header: 'SGST (₹)', key: 'sgst' },
        { header: 'IGST (₹)', key: 'igst' },
        ...(isOwner ? [{ header: 'Cost Total (₹)', key: 'costTotal' }] : []),
      ],
      rows: billItemRows,
      integerKeys: ['qty', 'returnedQty', 'gstRate'],
      currencyKeys: [
        'mrp',
        'unitPrice',
        'lineDiscount',
        'netAmount',
        'taxable',
        'cgst',
        'sgst',
        'igst',
        ...(isOwner ? ['costTotal'] : []),
      ],
    });

    // 10. Returns & Credit Notes
    addTableSheet(workbook, {
      name: 'Returns & Credit Notes',
      columns: [
        { header: 'Credit Note No', key: 'creditNoteNo' },
        { header: 'Date & Time', key: 'date' },
        { header: 'Original Bill No', key: 'billNo' },
        { header: 'Customer Name', key: 'customerName' },
        { header: 'Customer Phone', key: 'customerPhone' },
        { header: 'Settlement', key: 'settlement' },
        { header: 'Taxable (₹)', key: 'taxable' },
        { header: 'CGST (₹)', key: 'cgst' },
        { header: 'SGST (₹)', key: 'sgst' },
        { header: 'IGST (₹)', key: 'igst' },
        { header: 'Grand Total (₹)', key: 'grandTotal' },
        { header: 'Reason', key: 'reason' },
        { header: 'Items', key: 'itemsSummary' },
      ],
      rows: creditNoteRows,
      currencyKeys: ['taxable', 'cgst', 'sgst', 'igst', 'grandTotal'],
    });

    // 11. Payments
    addTableSheet(workbook, {
      name: 'Payments',
      columns: [
        { header: 'Date & Time', key: 'date' },
        { header: 'Bill No', key: 'billNo' },
        { header: 'Customer Name', key: 'customerName' },
        { header: 'Customer Phone', key: 'customerPhone' },
        { header: 'Type', key: 'type' },
        { header: 'Mode', key: 'mode' },
        { header: 'Amount (₹)', key: 'amount' },
        { header: 'Ref No', key: 'refNo' },
        { header: 'Cash Tendered (₹)', key: 'cashTendered' },
      ],
      rows: paymentRows,
      currencyKeys: ['amount', 'cashTendered'],
    });

    // 12. GSTR-1 Register
    addGstr1Sheet(workbook, gstr1Report);

    // 13. Fast-Slow Moving
    addTableSheet(workbook, {
      name: 'Fast-Slow Moving',
      columns: [
        { header: 'Product Name', key: 'productName' },
        { header: 'Brand', key: 'brand' },
        { header: 'Flavour', key: 'flavour' },
        { header: 'Size', key: 'size' },
        { header: 'SKU', key: 'sku' },
        { header: 'Current Stock', key: 'stock' },
        { header: 'Min Stock Level', key: 'minStockLevel' },
        { header: '30d Units Sold', key: 'unitsSold30d' },
        { header: 'Daily Avg', key: 'avgDailySale' },
        { header: 'Stock Cover (Days)', key: 'daysOfStockLeft' },
        { header: 'Suggested Reorder', key: 'suggestedReorderQty' },
        { header: 'Status', key: 'status' },
      ],
      rows: velocityRows,
      integerKeys: ['stock', 'minStockLevel', 'unitsSold30d', 'suggestedReorderQty'],
    });

    // 14. Cash Register
    addTableSheet(workbook, {
      name: 'Cash Register',
      columns: [
        { header: 'Business Date', key: 'businessDate' },
        { header: 'Recorded At', key: 'createdAt' },
        { header: 'Type', key: 'type' },
        { header: 'Amount (₹)', key: 'amount' },
        { header: 'Note', key: 'note' },
        { header: 'Recorded By', key: 'createdBy' },
      ],
      rows: cashEntryRows,
      currencyKeys: ['amount'],
    });

    // 15. Day Close
    addTableSheet(workbook, {
      name: 'Day Close',
      columns: [
        { header: 'Date', key: 'date' },
        { header: 'Version', key: 'version' },
        { header: 'Status', key: 'status' },
        { header: 'Opening Cash (₹)', key: 'openingCash' },
        { header: 'Expected Cash (₹)', key: 'expectedCash' },
        { header: 'Counted Cash (₹)', key: 'countedCash' },
        { header: 'Difference (₹)', key: 'difference' },
        { header: 'Note', key: 'note' },
        { header: 'Closed By', key: 'closedBy' },
        { header: 'Closed At', key: 'closedAt' },
      ],
      rows: dayCloseRows,
      integerKeys: ['version'],
      currencyKeys: ['openingCash', 'expectedCash', 'countedCash', 'difference'],
    });

    // Owner-Only Financial & Supply Chain Sheets
    if (isOwner && pnlReport) {
      addTableSheet(workbook, {
        name: 'Profit & Loss',
        columns: [
          { header: 'Line Item', key: 'item' },
          { header: 'Amount (₹)', key: 'amount' },
          { header: 'Notes', key: 'notes' },
        ],
        rows: [
          { item: 'Period', amount: '', notes: periodLabel },
          { item: 'Net Taxable Revenue (Excl. GST)', amount: toRupees(pnlReport.netTaxableRevenuePaise), notes: 'Gross taxable sales minus credit notes' },
          { item: 'Cost of Goods Sold (COGS)', amount: -toRupees(pnlReport.netCogsPaise), notes: 'FIFO batch cost minus returned cost' },
          { item: 'Gross Profit', amount: toRupees(pnlReport.grossProfitPaise), notes: `Gross Margin: ${pnlReport.grossMarginPct || 0}%` },
          { item: 'Stock Losses / Write-offs', amount: -toRupees(pnlReport.stockLossesPaise), notes: 'Negative stock adjustments' },
          { item: 'Net Profit After Stock Losses', amount: toRupees(pnlReport.netProfitPaise), notes: 'Bottom-line operating profit' },
        ],
        currencyKeys: ['amount'],
      });

      const purchaseRows = purchases.map((po) => ({
        purchaseNo: safeText(po.purchaseNo),
        invoiceDate: formatDateIST(po.invoiceDate),
        supplierName: safeText(po.supplierId?.name || 'Unknown'),
        supplierPhone: safeText(po.supplierId?.phone || ''),
        supplierInvoiceNo: safeText(po.supplierInvoiceNo),
        status: safeText(po.status),
        paymentStatus: safeText(po.paymentStatus),
        subtotal: toRupees(po.subtotalPaise),
        gst: toRupees(po.gstPaise),
        total: toRupees(po.totalPaise),
        paid: toRupees(po.paidPaise),
        due: toRupees(po.duePaise),
        itemsSummary: safeText(
          (po.items || [])
            .map((i) => `${i.nameSnapshot} (${i.flavour || ''} ${i.size || ''}) x${i.qty} [${i.batchNo}]`)
            .join('; ')
        ),
      }));

      addTableSheet(workbook, {
        name: 'Purchases',
        columns: [
          { header: 'Purchase No', key: 'purchaseNo' },
          { header: 'Invoice Date', key: 'invoiceDate' },
          { header: 'Supplier', key: 'supplierName' },
          { header: 'Supplier Phone', key: 'supplierPhone' },
          { header: 'Supplier Invoice No', key: 'supplierInvoiceNo' },
          { header: 'Status', key: 'status' },
          { header: 'Payment Status', key: 'paymentStatus' },
          { header: 'Subtotal (₹)', key: 'subtotal' },
          { header: 'GST (₹)', key: 'gst' },
          { header: 'Total (₹)', key: 'total' },
          { header: 'Paid (₹)', key: 'paid' },
          { header: 'Due (₹)', key: 'due' },
          { header: 'Items', key: 'itemsSummary' },
        ],
        rows: purchaseRows,
        currencyKeys: ['subtotal', 'gst', 'total', 'paid', 'due'],
      });

      // Supplier summary
      const supAgg = new Map();
      for (const po of purchases) {
        if (po.status === 'voided') continue;
        const sid = po.supplierId?._id?.toString() || po.supplierId?.toString();
        if (!sid) continue;
        const prev = supAgg.get(sid) || { totalPaise: 0, paidPaise: 0, duePaise: 0, count: 0 };
        prev.totalPaise += po.totalPaise || 0;
        prev.paidPaise += po.paidPaise || 0;
        prev.duePaise += po.duePaise || 0;
        prev.count += 1;
        supAgg.set(sid, prev);
      }

      const supplierRows = suppliers.map((s) => {
        const agg = supAgg.get(s._id.toString()) || { totalPaise: 0, paidPaise: 0, duePaise: 0, count: 0 };
        return {
          name: safeText(s.name),
          phone: safeText(s.phone),
          gstin: safeText(s.gstin || ''),
          address: safeText(s.address || ''),
          purchasesCount: agg.count,
          totalPurchased: toRupees(agg.totalPaise),
          totalPaid: toRupees(agg.paidPaise),
          pendingPayable: toRupees(agg.duePaise),
          status: s.isActive ? 'Active' : 'Inactive',
        };
      });

      addTableSheet(workbook, {
        name: 'Suppliers',
        columns: [
          { header: 'Supplier Name', key: 'name' },
          { header: 'Phone', key: 'phone' },
          { header: 'GSTIN', key: 'gstin' },
          { header: 'Address', key: 'address' },
          { header: 'Purchase Invoices', key: 'purchasesCount' },
          { header: 'Total Purchased (₹)', key: 'totalPurchased' },
          { header: 'Total Paid (₹)', key: 'totalPaid' },
          { header: 'Pending Payable (₹)', key: 'pendingPayable' },
          { header: 'Status', key: 'status' },
        ],
        rows: supplierRows,
        integerKeys: ['purchasesCount'],
        currencyKeys: ['totalPurchased', 'totalPaid', 'pendingPayable'],
      });

      const supPayRows = supplierPayments.map((sp) => ({
        paidAt: formatDateTimeIST(sp.paidAt),
        supplierName: safeText(sp.supplierId?.name || ''),
        supplierPhone: safeText(sp.supplierId?.phone || ''),
        mode: safeText(sp.mode?.toUpperCase()),
        amount: toRupees(sp.amountPaise),
        refNo: safeText(sp.refNo || ''),
        recordedBy: safeText(sp.createdBy?.name || ''),
      }));

      addTableSheet(workbook, {
        name: 'Supplier Payments',
        columns: [
          { header: 'Paid At', key: 'paidAt' },
          { header: 'Supplier', key: 'supplierName' },
          { header: 'Phone', key: 'supplierPhone' },
          { header: 'Mode', key: 'mode' },
          { header: 'Amount (₹)', key: 'amount' },
          { header: 'Ref No', key: 'refNo' },
          { header: 'Recorded By', key: 'recordedBy' },
        ],
        rows: supPayRows,
        currencyKeys: ['amount'],
      });
    }

    return workbook;
  },
};
