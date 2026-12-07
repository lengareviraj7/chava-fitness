import React, { useState } from 'react';
import { Check, Plus } from 'lucide-react';

export const PRESET_PACK_SIZES = [
  '250g',
  '500g',
  '1kg',
  '1.5kg',
  '2kg',
  '2.5kg',
  '3kg',
  '4kg',
  '5lbs',
  '100g',
  '300g',
  '30 Caps',
  '60 Caps',
  '90 Caps',
  '1 Unit',
];

function normalizeSizeKey(size) {
  return String(size || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

/**
 * Applies a quick-size toggle onto a list of variant rows.
 * - If the first row is completely blank, assigns the first tapped size directly to it.
 * - Tapping an already-selected size removes matching rows (or clears size if it's the sole row).
 * - Tapping a new size appends a fresh blank-priced variant row for that size.
 */
export function toggleVariantSizeList(variants, size, createEmptyRow) {
  const targetKey = normalizeSizeKey(size);
  if (!targetKey) return variants;

  const hasSize = variants.some((v) => normalizeSizeKey(v.size) === targetKey);
  if (hasSize) {
    if (variants.length <= 1) {
      return variants.map((v) =>
        normalizeSizeKey(v.size) === targetKey ? { ...v, size: '' } : v
      );
    }
    const remaining = variants.filter((v) => normalizeSizeKey(v.size) !== targetKey);
    return remaining.length > 0 ? remaining : [createEmptyRow('')];
  }

  const isRowBlank = (v) =>
    !String(v.size || '').trim() &&
    !String(v.flavour || '').trim() &&
    !String(v.barcode || '').trim() &&
    !String(v.mrp || '').trim() &&
    !String(v.sellingPrice || '').trim() &&
    !String(v.unitCostRupees ?? v.purchasePrice ?? '').trim() &&
    !String(v.batchNo || '').trim();

  const blankIdx = variants.findIndex(isRowBlank);
  if (blankIdx !== -1) {
    return variants.map((v, idx) => (idx === blankIdx ? { ...v, size } : v));
  }

  return [...variants, createEmptyRow(size)];
}

/**
 * Multi-select pack size chip bar with custom size support.
 */
export function QuickSizePicker({ selectedSizes = [], onToggleSize, onAddCustomSize }) {
  const [customSize, setCustomSize] = useState('');

  const selectedKeys = new Set(selectedSizes.map(normalizeSizeKey).filter(Boolean));
  const extraSizes = selectedSizes.filter(
    (s) => s && !PRESET_PACK_SIZES.some((p) => normalizeSizeKey(p) === normalizeSizeKey(s))
  );
  const allChips = [...PRESET_PACK_SIZES, ...extraSizes.filter((s, idx, arr) => arr.findIndex((x) => normalizeSizeKey(x) === normalizeSizeKey(s)) === idx)];

  function handleCustomAdd() {
    const trimmed = customSize.trim();
    if (!trimmed) return;
    if (onAddCustomSize) {
      onAddCustomSize(trimmed);
    } else if (!selectedKeys.has(normalizeSizeKey(trimmed))) {
      onToggleSize(trimmed);
    }
    setCustomSize('');
  }

  return (
    <div className="bg-surface/70 border border-border rounded-2xl p-3 space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <span className="text-[11px] font-bold text-text uppercase tracking-wider">
          Quick Select Pack Sizes (tap all sizes to add, e.g. 500g, 1kg, 2kg)
        </span>
        <span className="text-[10px] text-muted">
          Each selected size gets its own Purchase Price, Selling Price &amp; MRP
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {allChips.map((size) => {
          const isSelected = selectedKeys.has(normalizeSizeKey(size));
          return (
            <button
              key={size}
              type="button"
              onClick={() => onToggleSize(size)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all active:scale-95 ${
                isSelected
                  ? 'bg-primary text-primary-ink border-primary shadow-sm'
                  : 'bg-bg border-border text-muted hover:text-text hover:border-primary/40'
              }`}
            >
              {isSelected && <Check className="w-3 h-3" />}
              <span>{size}</span>
            </button>
          );
        })}
      </div>

      <div className="flex gap-2 pt-0.5">
        <input
          type="text"
          value={customSize}
          onChange={(e) => setCustomSize(e.target.value)}
          placeholder="Custom size (e.g. 750g, 10 lbs, 45 Caps)"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleCustomAdd();
            }
          }}
          className="flex-1 min-w-0 bg-bg border border-border rounded-xl px-3 py-1.5 text-base sm:text-xs text-text placeholder:text-muted/40 focus:outline-none focus:border-primary"
        />
        <button
          type="button"
          disabled={!customSize.trim()}
          onClick={handleCustomAdd}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-surface border border-primary/30 text-primary text-xs font-bold hover:bg-primary/10 disabled:opacity-40 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> Add Size
        </button>
      </div>
    </div>
  );
}
