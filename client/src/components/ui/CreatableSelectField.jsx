import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { getErrorMessage } from '../../utils/getErrorMessage.js';

/**
 * Reusable dropdown selector with an inline "+ New ..." creation form.
 * Works uniformly for both Category and Brand lists.
 */
export function CreatableSelectField({
  label,
  required = false,
  value = '',
  onChange,
  options = [],
  placeholder = 'Select...',
  createLabel = 'New',
  createPlaceholder = 'Enter name...',
  onCreate,
  labelClassName = 'block text-muted font-semibold mb-1',
  selectClassName = 'w-full bg-bg border border-border rounded-xl px-3 py-2 text-base sm:text-xs text-text focus:outline-none focus:border-primary',
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const normalizedOptions = options.map((opt) =>
    typeof opt === 'string'
      ? { value: opt, label: opt }
      : { value: opt.value ?? opt._id ?? opt.name, label: opt.label ?? opt.name }
  );

  const hasCurrentValue =
    Boolean(value) && normalizedOptions.some((o) => String(o.value) === String(value));

  async function handleCreate() {
    const trimmed = newName.trim();
    if (!trimmed || !onCreate || creating) return;
    setCreating(true);
    setCreateError('');
    try {
      const createdValue = await onCreate(trimmed);
      if (createdValue) {
        onChange(createdValue);
      }
      setNewName('');
      setShowCreate(false);
    } catch (err) {
      setCreateError(getErrorMessage(err, `Failed to add ${createLabel.toLowerCase()}`));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className={`${labelClassName} !mb-0`}>
          {label} {required && <span className="text-red-400">*</span>}
        </label>
        {onCreate && (
          <button
            type="button"
            onClick={() => {
              setShowCreate((prev) => !prev);
              setCreateError('');
            }}
            className="text-[11px] text-primary font-bold flex items-center gap-0.5 hover:underline shrink-0"
          >
            {showCreate ? (
              <>
                <X className="w-3 h-3" /> Cancel
              </>
            ) : (
              <>
                <Plus className="w-3 h-3" /> {createLabel}
              </>
            )}
          </button>
        )}
      </div>

      {showCreate && (
        <div className="mb-2 space-y-1.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={createPlaceholder}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleCreate();
                }
              }}
              className="flex-1 min-w-0 bg-bg border border-primary/40 rounded-xl px-3 py-2 text-base sm:text-xs text-text placeholder:text-muted/40 focus:outline-none focus:border-primary"
            />
            <button
              type="button"
              disabled={creating || !newName.trim()}
              onClick={handleCreate}
              className="bg-primary text-primary-ink font-bold px-3 py-2 rounded-xl text-xs hover:brightness-110 disabled:opacity-50 shrink-0"
            >
              {creating ? 'Adding...' : 'Add'}
            </button>
          </div>
          {createError && <p className="text-[11px] text-red-400">{createError}</p>}
        </div>
      )}

      <select
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={selectClassName}
      >
        <option value="">
          {normalizedOptions.length === 0 ? `-- No ${label}s (Click "+ ${createLabel}" above) --` : placeholder}
        </option>
        {!hasCurrentValue && value && (
          <option value={value}>{value}</option>
        )}
        {normalizedOptions.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
