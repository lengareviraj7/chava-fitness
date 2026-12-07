import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, AlertTriangle, Layers, ShieldAlert, Plus, Trash2 } from 'lucide-react';
import { MonthYearPicker } from './MonthYearPicker.jsx';
import { QuickSizePicker, toggleVariantSizeList } from './QuickSizePicker.jsx';
import { formatINR, rupeesToPaise } from '../../utils/money.js';

function makeNewVariantRow(size = '', seed = 0) {
  return {
    tempVariantId: `new_var_${Date.now()}_${seed}_${Math.random().toString(36).slice(2, 6)}`,
    flavour: '',
    size,
    barcode: '',
    mrp: '',
    sellingPrice: '',
    qty: 1,
    unitCostRupees: '',
    batchNo: '',
    expiryMonth: '',
  };
}

export function NewVariantInlinePanel({ product, onSave, onClose }) {
  const [variants, setVariants] = useState([makeNewVariantRow('', 0)]);
  const [error, setError] = useState('');

  const gstRate = product?.gstRate ?? 0;
  const trackExpiry = product?.trackExpiry ?? true;
  const existingSizes = (product?.variants || []).map((v) => `${v.flavour || ''} ${v.size || ''}`.trim()).filter(Boolean);

  function handleVariantChange(idx, field, val) {
    setVariants((prev) => {
      const copy = [...prev];
      const cur = { ...copy[idx], [field]: val };
      if (field === 'mrp' && (!cur.sellingPrice || cur.sellingPrice === copy[idx].mrp)) {
        cur.sellingPrice = val;
      }
      copy[idx] = cur;
      return copy;
    });
  }

  function handleToggleQuickSize(size) {
    setVariants((prev) =>
      toggleVariantSizeList(prev, size, (sz) => makeNewVariantRow(sz, prev.length))
    );
  }

  function handleAddCustomSize(size) {
    setVariants((prev) => {
      const exists = prev.some(
        (v) => v.size?.trim().toLowerCase() === size.trim().toLowerCase()
      );
      if (exists) return prev;
      return toggleVariantSizeList(prev, size, (sz) => makeNewVariantRow(sz, prev.length));
    });
  }

  function handleAddRow() {
    setVariants((prev) => [...prev, makeNewVariantRow('', prev.length)]);
  }

  function handleRemoveRow(idx) {
    if (variants.length <= 1) return;
    setVariants((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleDone(e) {
    e?.preventDefault();
    setError('');

    const payloads = [];
    for (let i = 0; i < variants.length; i++) {
      const v = variants[i];
      const rowLabel = variants.length > 1 ? `Variant ${i + 1}${v.size ? ` (${v.size})` : ''}` : 'Variant';

      const mrpNum = parseFloat(v.mrp);
      const spNum = parseFloat(v.sellingPrice);
      const costNum = parseFloat(v.unitCostRupees);
      const qtyNum = parseInt(v.qty, 10);

      if (isNaN(mrpNum) || mrpNum <= 0) {
        setError(`${rowLabel}: Valid MRP is required`);
        return;
      }
      if (isNaN(spNum) || spNum <= 0) {
        setError(`${rowLabel}: Valid Selling Price is required`);
        return;
      }
      if (spNum > mrpNum) {
        setError(`${rowLabel}: Selling price (₹${spNum}) cannot exceed MRP (₹${mrpNum})`);
        return;
      }
      if (isNaN(qtyNum) || qtyNum < 1) {
        setError(`${rowLabel}: Quantity must be at least 1`);
        return;
      }
      if (isNaN(costNum) || costNum < 0) {
        setError(`${rowLabel}: Valid Purchase Price (Excl GST) is required`);
        return;
      }
      if (!v.batchNo.trim()) {
        setError(`${rowLabel}: Batch number is required`);
        return;
      }
      if (trackExpiry && !v.expiryMonth) {
        setError(`${rowLabel}: Expiry date (MM/YYYY) is required`);
        return;
      }

      const cleanFlavour = v.flavour.trim();
      const cleanSize = v.size.trim();
      const displayLabel = cleanFlavour && cleanSize ? `${cleanFlavour} (${cleanSize})` : cleanFlavour || cleanSize || 'Standard';

      payloads.push({
        productId: product._id,
        productName: product.name,
        brand: product.brand,
        tempVariantId: v.tempVariantId,
        flavour: cleanFlavour,
        size: cleanSize,
        displayLabel,
        barcode: v.barcode.trim(),
        mrp: mrpNum,
        sellingPrice: spNum,
        qty: qtyNum,
        unitCostRupees: costNum,
        batchNo: v.batchNo.trim().toUpperCase(),
        expiryMonth: v.expiryMonth,
        gstRate,
        isNewVariant: true,
      });
    }

    onSave(payloads);
  }

  return createPortal(
    <div className="fixed inset-0 z-[105] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="bg-bg-elevated border border-primary/30 rounded-t-3xl sm:rounded-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col shadow-2xl animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-border shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-primary/20 text-primary flex items-center justify-center font-bold shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-text text-sm sm:text-base">Add Sizes / Flavours</h3>
                <span className="bg-primary/20 text-primary text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border border-primary/30 shrink-0">
                  NEW VARIANTS
                </span>
              </div>
              <p className="text-xs text-muted truncate">
                {product?.name} ({product?.brand})
                {existingSizes.length > 0 ? ` • Existing: ${existingSizes.join(', ')}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-muted hover:text-text hover:bg-surface transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-primary uppercase tracking-wider">
              Select Sizes &amp; Set Prices ({variants.length})
            </span>
            <button
              type="button"
              onClick={handleAddRow}
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-primary/10 border border-primary/20 text-primary font-bold text-xs hover:bg-primary/20 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Add Another Row
            </button>
          </div>

          <QuickSizePicker
            selectedSizes={variants.map((v) => v.size).filter(Boolean)}
            onToggleSize={handleToggleQuickSize}
            onAddCustomSize={handleAddCustomSize}
          />

          <div className="space-y-3">
            {variants.map((v, idx) => {
              const costExcl = parseFloat(v.unitCostRupees) || 0;
              const sp = parseFloat(v.sellingPrice) || 0;
              const mrp = parseFloat(v.mrp) || 0;
              const spExcl = sp / (1 + gstRate / 100);
              const isNegativeMargin = sp > 0 && costExcl > 0 && spExcl < costExcl;

              return (
                <div key={v.tempVariantId} className="bg-surface border border-border rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-border/50">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-text text-xs">
                        Variant {idx + 1}: {v.flavour || v.size ? `${v.flavour} ${v.size}`.trim() : 'Standard'}
                      </span>
                      {v.size && (
                        <span className="bg-primary/20 text-primary text-[10px] font-extrabold px-2 py-0.5 rounded-full border border-primary/30">
                          {v.size}
                        </span>
                      )}
                    </div>
                    {variants.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        className="p-1 rounded-lg text-muted hover:text-red-400 transition-colors"
                        title="Remove Row"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-muted text-[10px] font-semibold mb-1">Pack Size (Optional)</label>
                      <input
                        value={v.size}
                        onChange={(e) => handleVariantChange(idx, 'size', e.target.value)}
                        placeholder="e.g. 500g, 1kg, 2kg"
                        className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-base sm:text-xs text-text font-semibold focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-muted text-[10px] font-semibold mb-1">Flavour (Optional)</label>
                      <input
                        value={v.flavour}
                        onChange={(e) => handleVariantChange(idx, 'flavour', e.target.value)}
                        placeholder="e.g. Malai Kulfi"
                        className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-base sm:text-xs text-text focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-muted text-[10px] font-semibold mb-1">Barcode (Optional)</label>
                      <input
                        value={v.barcode}
                        onChange={(e) => handleVariantChange(idx, 'barcode', e.target.value)}
                        placeholder="Scan or type barcode"
                        className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-base sm:text-xs text-text focus:outline-none focus:border-primary font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                    <div>
                      <label className="block text-primary text-[10px] font-bold mb-1">Purchase Price (₹) *</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={v.unitCostRupees}
                        onChange={(e) => handleVariantChange(idx, 'unitCostRupees', e.target.value)}
                        placeholder="2100"
                        className="w-full bg-bg border border-border rounded-xl px-2.5 py-2 text-base sm:text-xs text-text focus:outline-none focus:border-primary font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-muted text-[10px] font-semibold mb-1">Selling Price (₹) *</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={v.sellingPrice}
                        onChange={(e) => handleVariantChange(idx, 'sellingPrice', e.target.value)}
                        placeholder="2800"
                        className={`w-full bg-bg border rounded-xl px-2.5 py-2 text-base sm:text-xs text-text focus:outline-none font-mono ${
                          mrp && sp > mrp ? 'border-red-500' : 'border-border focus:border-primary'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block text-muted text-[10px] font-semibold mb-1">MRP (₹) *</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={v.mrp}
                        onChange={(e) => handleVariantChange(idx, 'mrp', e.target.value)}
                        placeholder="3200"
                        className="w-full bg-bg border border-border rounded-xl px-2.5 py-2 text-base sm:text-xs text-text focus:outline-none focus:border-primary font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-muted text-[10px] font-semibold mb-1">Qty *</label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={v.qty}
                        onChange={(e) => handleVariantChange(idx, 'qty', e.target.value)}
                        className="w-full bg-bg border border-border rounded-xl px-2.5 py-2 text-base sm:text-xs text-text focus:outline-none focus:border-primary font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-muted text-[10px] font-semibold mb-1">Batch No *</label>
                      <input
                        required
                        value={v.batchNo}
                        onChange={(e) => handleVariantChange(idx, 'batchNo', e.target.value.toUpperCase())}
                        placeholder="MK-26-01"
                        className="w-full bg-bg border border-border rounded-xl px-2.5 py-2 text-base sm:text-xs text-text focus:outline-none focus:border-primary font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-muted text-[10px] font-semibold mb-1">
                        Expiry (MM/YYYY) {trackExpiry && '*'}
                      </label>
                      <MonthYearPicker
                        value={v.expiryMonth}
                        onChange={(val) => handleVariantChange(idx, 'expiryMonth', val)}
                        required={trackExpiry}
                      />
                    </div>
                  </div>

                  {isNegativeMargin && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                      <span>
                        Selling price (excl GST {formatINR(rupeesToPaise(Math.round(spExcl)))}) is less than unit cost ({formatINR(rupeesToPaise(Math.round(costExcl)))}).
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t border-border bg-bg-elevated/95 backdrop-blur-md shrink-0 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 rounded-xl border border-border text-sm font-semibold text-muted hover:text-text hover:bg-surface transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDone}
            className="flex-1 py-3 rounded-xl bg-primary text-primary-ink text-sm font-bold hover:brightness-110 active:scale-[0.99] transition-all flex items-center justify-center gap-2 shadow-lg"
          >
            <Check className="w-4 h-4" /> Add {variants.length} Variant{variants.length > 1 ? 's' : ''} to Purchase
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
