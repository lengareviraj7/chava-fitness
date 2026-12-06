import React, { useState, useRef } from 'react';
import { X, RotateCcw, AlertTriangle, CheckCircle2, Minus, Plus } from 'lucide-react';
import { formatINR } from '../../utils/money.js';
import { purchasesApi } from '../../api/stock.js';
import { getErrorMessage, createIdempotencyKey } from '../../utils/getErrorMessage.js';

export function PurchaseReturnModal({ purchase, onClose, onSuccess }) {
  // Track quantities per item (default to 0 so user chooses exact return qty)
  const [returnQtys, setReturnQtys] = useState(() => {
    const init = {};
    for (const item of purchase.items || []) {
      init[item._id] = 0;
    }
    return init;
  });

  const [reason, setReason] = useState('excess_stock');
  const [settlementMode, setSettlementMode] = useState(
    purchase.duePaise > 0 ? 'deduct_due' : 'cash_refund'
  );
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const submitLockRef = useRef(false);
  const idemKeyRef = useRef(createIdempotencyKey('pr_ret'));

  // Calculate dynamic return totals
  let estimatedTotalPaise = 0;
  let totalReturnQty = 0;
  let totalMaxReturnQty = 0;
  const itemsToReturn = [];

  for (const item of purchase.items || []) {
    const maxReturn = Math.max(0, item.qty - (item.returnedQty || 0));
    totalMaxReturnQty += maxReturn;
    const rawVal = returnQtys[item._id];
    const qty = Math.max(0, Math.min(maxReturn, Number(rawVal) || 0));
    if (qty > 0) {
      const unitTotalWithGst = Math.round(item.lineTotalPaise / item.qty);
      const linePaise = unitTotalWithGst * qty;
      estimatedTotalPaise += linePaise;
      totalReturnQty += qty;
      itemsToReturn.push({
        lineId: item._id,
        qty,
      });
    }
  }

  function setItemQty(itemId, maxReturn, nextVal) {
    if (nextVal === '') {
      setReturnQtys((prev) => ({ ...prev, [itemId]: '' }));
      return;
    }
    const parsed = parseInt(nextVal, 10);
    const clamped = isNaN(parsed) ? 0 : Math.max(0, Math.min(maxReturn, parsed));
    setReturnQtys((prev) => ({ ...prev, [itemId]: clamped }));
  }

  function handleSelectAll() {
    const next = {};
    for (const item of purchase.items || []) {
      const max = Math.max(0, item.qty - (item.returnedQty || 0));
      next[item._id] = max;
    }
    setReturnQtys(next);
  }

  function handleClearAll() {
    const next = {};
    for (const item of purchase.items || []) {
      next[item._id] = 0;
    }
    setReturnQtys(next);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitLockRef.current) return;
    if (itemsToReturn.length === 0) {
      setError('Please select at least 1 item quantity to return');
      return;
    }

    submitLockRef.current = true;
    setLoading(true);
    setError('');

    try {
      const res = await purchasesApi.returnItems(purchase._id, {
        items: itemsToReturn,
        reason,
        settlementMode,
        note,
        idempotencyKey: idemKeyRef.current,
      });
      setResult(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to process return'));
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
      <div className="bg-[#0B110C] border border-white/10 rounded-2xl w-full max-w-lg max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden animate-scale-in">
        {/* Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/25 flex items-center justify-center text-[#F59E0B]">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base">Return Stock to Supplier</h3>
              <p className="text-xs text-[#9BA79A] font-mono">
                {purchase.purchaseNo} • {purchase.supplierId?.name || 'Supplier'}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              if (result) onSuccess();
              else onClose();
            }}
            className="p-1.5 rounded-lg text-[#9BA79A] hover:text-white hover:bg-white/5 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success View */}
        {result ? (
          <div className="p-6 text-center space-y-4 overflow-y-auto">
            <div className="w-12 h-12 rounded-full bg-[#22C55E]/20 text-[#22C55E] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <h4 className="text-lg font-bold text-white">Stock Returned Successfully!</h4>
              <p className="text-xs text-[#9BA79A] font-mono mt-1">
                Return Voucher: {result.returnNo}
              </p>
            </div>

            <div className="bg-white/[0.03] border border-white/10 rounded-xl p-4 text-left text-xs space-y-2 font-mono">
              <div className="flex justify-between">
                <span className="text-[#9BA79A]">Total Credit/Refund:</span>
                <span className="font-bold text-[#B6F23B]">
                  {formatINR(result.totalRefundPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9BA79A]">Quantity Returned:</span>
                <span className="text-white font-bold">{result.returnedItemsCount} unit(s)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9BA79A]">Settlement Mode:</span>
                <span className="text-white capitalize">{settlementMode.replace('_', ' ')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9BA79A]">New Supplier Due:</span>
                <span className="font-bold text-[#F59E0B]">
                  {formatINR(result.purchase?.duePaise || 0)}
                </span>
              </div>
            </div>

            {result.purchase?.returns?.length > 0 && (() => {
              const latestReturn = result.purchase.returns[result.purchase.returns.length - 1];
              return latestReturn?.items?.length > 0 ? (
                <div className="bg-white/[0.02] border border-white/10 rounded-xl p-3 text-left text-xs space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9BA79A]">
                    Returned Items Breakdown
                  </p>
                  {latestReturn.items.map((rit, idx) => (
                    <div key={rit.lineId || idx} className="flex justify-between items-center text-white">
                      <span className="truncate pr-2">
                        {rit.nameSnapshot} <span className="text-[#B6F23B] font-mono font-bold">× {rit.qty}</span>
                      </span>
                      <span className="font-mono text-[#9BA79A] shrink-0">
                        {formatINR(rit.lineTotalPaise)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null;
            })()}

            <button
              onClick={onSuccess}
              className="w-full py-2.5 rounded-xl bg-[#B6F23B] text-[#050805] text-sm font-bold hover:brightness-110 active:scale-95 transition-all"
            >
              Done & Refresh Stock
            </button>
          </div>
        ) : (
          /* Return Form */
          <form onSubmit={handleSubmit} className="p-4 overflow-y-auto space-y-4 flex-1">
            {/* Items selection */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-semibold text-[#9BA79A] uppercase tracking-wider">
                  Select Quantity to Return
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="text-[11px] text-[#B6F23B] hover:underline font-semibold"
                  >
                    Select All ({totalMaxReturnQty})
                  </button>
                  <span className="text-[#9BA79A]/40 text-xs">•</span>
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="text-[11px] text-[#9BA79A] hover:text-white font-semibold"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {purchase.items?.map((item) => {
                  const maxReturn = Math.max(0, item.qty - (item.returnedQty || 0));
                  const rawVal = returnQtys[item._id];
                  const numericVal = Math.max(0, Math.min(maxReturn, Number(rawVal) || 0));
                  const remainingAfter = maxReturn - numericVal;
                  const unitTotalWithGst = Math.round(item.lineTotalPaise / item.qty);

                  return (
                    <div
                      key={item._id}
                      className={`border rounded-xl p-3 space-y-2 transition-colors ${
                        numericVal > 0
                          ? 'bg-[#F59E0B]/[0.05] border-[#F59E0B]/30'
                          : 'bg-white/[0.03] border-white/10'
                      }`}
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <p className="font-bold text-white text-sm">{item.nameSnapshot}</p>
                          <p className="text-xs text-[#9BA79A]">
                            {item.flavour} ({item.size}) • Batch: <span className="font-mono text-white/80">{item.batchNo}</span>
                          </p>
                          <p className="text-[11px] text-[#9BA79A] mt-0.5">
                            Purchased: {item.qty} · Already Returned: {item.returnedQty || 0} · Available: <span className="text-[#B6F23B] font-bold">{maxReturn}</span>
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="font-mono font-bold text-white text-xs block">
                            {formatINR(unitTotalWithGst)} / unit
                          </span>
                          {maxReturn > 0 && (
                            <span className="text-[11px] text-[#9BA79A] block mt-0.5">
                              {numericVal > 0 ? (
                                <span className="text-[#F59E0B] font-semibold">
                                  Returning {numericVal} · {remainingAfter} left
                                </span>
                              ) : (
                                '0 selected'
                              )}
                            </span>
                          )}
                        </div>
                      </div>

                      {maxReturn === 0 ? (
                        <div className="pt-2 border-t border-white/5 text-[11px] text-[#9BA79A]">
                          All purchased units from this line have already been returned.
                        </div>
                      ) : (
                        <div className="flex items-center justify-between pt-2 border-t border-white/5 gap-2">
                          <span className="text-xs text-[#9BA79A]">Return Qty:</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setItemQty(item._id, maxReturn, String(numericVal - 1))}
                              disabled={numericVal <= 0}
                              aria-label={`Decrease return quantity for ${item.nameSnapshot}`}
                              className="w-8 h-8 rounded-lg bg-[#050805] border border-white/15 flex items-center justify-center text-white hover:border-[#B6F23B] disabled:opacity-40"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              min="0"
                              max={maxReturn}
                              value={rawVal === '' ? '' : numericVal}
                              onChange={(e) => setItemQty(item._id, maxReturn, e.target.value)}
                              onBlur={() => {
                                if (rawVal === '') setItemQty(item._id, maxReturn, '0');
                              }}
                              className="w-16 h-8 bg-[#050805] border border-white/20 rounded-lg px-2 text-center font-bold text-sm text-white focus:outline-none focus:border-[#B6F23B]"
                            />
                            <button
                              type="button"
                              onClick={() => setItemQty(item._id, maxReturn, String(numericVal + 1))}
                              disabled={numericVal >= maxReturn}
                              aria-label={`Increase return quantity for ${item.nameSnapshot}`}
                              className="w-8 h-8 rounded-lg bg-[#050805] border border-white/15 flex items-center justify-center text-white hover:border-[#B6F23B] disabled:opacity-40"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            {numericVal < maxReturn && (
                              <button
                                type="button"
                                onClick={() => setItemQty(item._id, maxReturn, String(maxReturn))}
                                className="px-2 h-8 rounded-lg bg-white/5 border border-white/10 text-[11px] font-semibold text-[#B6F23B] hover:border-[#B6F23B]/50"
                              >
                                Max ({maxReturn})
                              </button>
                            )}
                            <span className="text-xs text-[#9BA79A] font-mono min-w-[82px] text-right">
                              = {formatINR(unitTotalWithGst * numericVal)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Reason & Settlement */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#9BA79A] uppercase tracking-wider mb-1">
                  Reason for Return
                </label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full bg-[#050805] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#B6F23B]"
                >
                  <option value="excess_stock">Excess Stock / Don't Want</option>
                  <option value="damaged">Damaged on Delivery</option>
                  <option value="wrong_item">Wrong Item Delivered</option>
                  <option value="expired">Near Expiry / Expired</option>
                  <option value="defective_seal">Defective Seal / Quality</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#9BA79A] uppercase tracking-wider mb-1">
                  Settlement Method
                </label>
                <select
                  value={settlementMode}
                  onChange={(e) => setSettlementMode(e.target.value)}
                  className="w-full bg-[#050805] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#B6F23B]"
                >
                  <option value="deduct_due">Deduct from Pending Due</option>
                  <option value="cash_refund">Cash Refund from Supplier</option>
                  <option value="bank_refund">Bank / UPI Refund</option>
                  <option value="credit_note">Supplier Credit Note</option>
                </select>
              </div>
            </div>

            {/* Note */}
            <div>
              <label className="block text-xs font-semibold text-[#9BA79A] uppercase tracking-wider mb-1">
                Remarks / Supplier Note (Optional)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Details of return agreement with supplier..."
                className="w-full bg-[#050805] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-[#9BA79A]/50 focus:outline-none focus:border-[#B6F23B]"
              />
            </div>

            {/* Total summary */}
            <div className="bg-[#050805] border border-white/10 rounded-xl p-3 flex justify-between items-center gap-3">
              <div>
                <span className="text-xs text-[#9BA79A] uppercase font-semibold block">
                  Going to Return: <span className="text-[#F59E0B] font-mono">{totalReturnQty} / {totalMaxReturnQty} unit(s)</span>
                </span>
                <span className="text-[11px] text-[#9BA79A]">
                  Physical stock will be deducted immediately
                </span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-[#9BA79A] uppercase block">Total Value</span>
                <span className="text-base font-black text-[#B6F23B] font-mono">
                  {formatINR(estimatedTotalPaise)}
                </span>
              </div>
            </div>

            {error && (
              <div className="bg-[#EF4444]/10 border border-[#EF4444]/30 text-[#EF4444] text-xs rounded-xl p-3 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-xl border border-white/10 text-[#9BA79A] text-sm font-semibold hover:border-white/20"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || totalReturnQty === 0}
                className="flex-1 py-2.5 rounded-xl bg-[#F59E0B] text-black text-sm font-extrabold hover:brightness-110 active:scale-95 transition-all disabled:opacity-50"
              >
                {loading
                  ? 'Processing...'
                  : totalReturnQty > 0
                  ? `Confirm Stock Return (${totalReturnQty})`
                  : 'Confirm Stock Return'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
