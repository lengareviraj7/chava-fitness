import React, { useState, useEffect, useCallback } from 'react';
import {
  Save,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  X,
  ShieldCheck,
  Phone,
  KeyRound,
  Building2,
  Users,
  Tags,
  Award,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { settingsApi, usersApi } from '../api/settings.js';
import { authApi } from '../api/auth.js';
import { categoriesApi, brandsApi } from '../api/products.js';
import { useAuth } from '../contexts/AuthContext.jsx';

function PasswordInput({ label, value, onChange, placeholder = '••••••••', required = true, minLength, id }) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      {label && (
        <label htmlFor={id} className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          required={required}
          minLength={minLength}
          className="w-full bg-bg border border-border rounded-xl px-4 py-2.5 pr-11 min-h-[44px] text-sm text-text placeholder:text-muted/50 focus:outline-none focus:border-primary"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-muted hover:text-text transition-colors"
        >
          {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}

function StatusBanner({ type, message }) {
  if (!message) return null;
  const isErr = type === 'error';
  return (
    <div
      className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
        isErr
          ? 'bg-danger/10 border-danger/30 text-danger'
          : 'bg-success/10 border-success/30 text-success'
      }`}
    >
      {isErr ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
      <span>{message}</span>
    </div>
  );
}

// ---- Shop Profile Tab ----
function ShopProfileTab() {
  const { isOwner } = useAuth();
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ type: '', message: '' });

  useEffect(() => {
    settingsApi.get().then((r) => {
      setForm(r.data.data.settings || {});
      setLoading(false);
    });
  }, []);

  function setField(k, v) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function save(e) {
    e.preventDefault();
    if (!isOwner) return;
    setSaving(true);
    setStatus({ type: '', message: '' });
    try {
      await settingsApi.update(form);
      setStatus({ type: 'success', message: 'Shop settings saved!' });
      setTimeout(() => setStatus({ type: '', message: '' }), 3000);
    } catch (err) {
      setStatus({ type: 'error', message: err.response?.data?.error?.message || 'Save failed' });
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="animate-pulse h-32 bg-surface rounded-2xl max-w-2xl" />;

  return (
    <form onSubmit={save} className="bg-surface border border-border rounded-2xl p-4 sm:p-6 space-y-4 max-w-2xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[
          { label: 'Shop Name', key: 'shopName' },
          { label: 'Shop Phone', key: 'phone', type: 'tel' },
          { label: 'Email', key: 'email', type: 'email' },
          { label: 'GSTIN', key: 'gstin' },
          { label: 'State', key: 'state' },
          { label: 'Bill Prefix (e.g. CFC)', key: 'billPrefix' },
          { label: 'UPI ID', key: 'upiId' },
          { label: 'Default Customer Address', key: 'defaultCustomerAddress' },
        ].map(({ label, key, type = 'text' }) => (
          <div key={key}>
            <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">{label}</label>
            <input
              type={type}
              value={form[key] || ''}
              onChange={(e) => setField(key, e.target.value)}
              disabled={!isOwner}
              className="w-full bg-bg border border-border rounded-xl px-4 py-2.5 min-h-[44px] text-sm text-text focus:outline-none focus:border-primary disabled:opacity-60"
            />
          </div>
        ))}
      </div>

      <div>
        <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">Address</label>
        <textarea
          value={form.address || ''}
          onChange={(e) => setField('address', e.target.value)}
          disabled={!isOwner}
          rows={3}
          className="w-full bg-bg border border-border rounded-xl px-4 py-2.5 text-sm text-text focus:outline-none focus:border-primary resize-none disabled:opacity-60"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">Receipt Footer Note</label>
        <input
          value={form.footerNote || ''}
          onChange={(e) => setField('footerNote', e.target.value)}
          disabled={!isOwner}
          className="w-full bg-bg border border-border rounded-xl px-4 py-2.5 min-h-[44px] text-sm text-text focus:outline-none focus:border-primary disabled:opacity-60"
        />
      </div>

      <StatusBanner type={status.type} message={status.message} />

      {isOwner ? (
        <div className="pt-1">
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto flex items-center justify-center gap-2 bg-primary text-primary-ink font-bold px-6 py-2.5 min-h-[44px] rounded-xl text-sm hover:brightness-110 disabled:opacity-60"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      ) : (
        <p className="text-xs text-muted">Only the shop owner can edit shop profile settings.</p>
      )}
    </form>
  );
}

// ---- Account & Security Tab (Phone + Password Change) ----
function AccountSecurityTab() {
  const { user, setUser } = useAuth();

  // Phone & Account form
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [accountPassword, setAccountPassword] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountStatus, setAccountStatus] = useState({ type: '', message: '' });

  // Change Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);
  const [pwStatus, setPwStatus] = useState({ type: '', message: '' });

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setPhone(user.phone || '');
    }
  }, [user]);

  async function handleAccountSave(e) {
    e.preventDefault();
    setAccountStatus({ type: '', message: '' });
    if (phone.trim().length < 10) {
      setAccountStatus({ type: 'error', message: 'Enter a valid phone number (at least 10 digits).' });
      return;
    }
    setSavingAccount(true);
    try {
      const res = await authApi.updateAccount({
        name: name.trim(),
        phone: phone.trim(),
        currentPassword,
      });
      setUser(res.data.data.user);
      setAccountPassword('');
      setAccountStatus({ type: 'success', message: 'Login phone number & profile updated!' });
      setTimeout(() => setAccountStatus({ type: '', message: '' }), 4000);
    } catch (err) {
      setAccountStatus({
        type: 'error',
        message: err.response?.data?.error?.message || 'Failed to update login phone number.',
      });
    } finally {
      setSavingAccount(false);
    }
  }

  async function handlePasswordSave(e) {
    e.preventDefault();
    setPwStatus({ type: '', message: '' });
    if (newPassword.length < 6) {
      setPwStatus({ type: 'error', message: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwStatus({ type: 'error', message: 'New password and confirmation do not match.' });
      return;
    }
    setSavingPw(true);
    try {
      await authApi.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwStatus({ type: 'success', message: 'Password changed successfully! Use your new password next time you sign in.' });
      setTimeout(() => setPwStatus({ type: '', message: '' }), 5000);
    } catch (err) {
      setPwStatus({
        type: 'error',
        message: err.response?.data?.error?.message || 'Failed to change password.',
      });
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 max-w-4xl">
      {/* Card 1: Login Phone Number */}
      <form
        onSubmit={handleAccountSave}
        className="bg-surface border border-border rounded-2xl p-4 sm:p-6 space-y-4 flex flex-col justify-between"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-border/60">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/25 flex items-center justify-center text-primary shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-bold text-text text-base leading-tight">Login Credentials</h2>
                <p className="text-xs text-muted mt-0.5">Change your login phone number or display name</p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-primary/10 text-primary shrink-0">
              {user?.role || 'staff'}
            </span>
          </div>

          <div>
            <label htmlFor="account-name" className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">
              Account Name
            </label>
            <input
              id="account-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              className="w-full bg-bg border border-border rounded-xl px-4 py-2.5 min-h-[44px] text-sm text-text focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label htmlFor="account-phone" className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1.5">
              Login Phone Number
            </label>
            <input
              id="account-phone"
              type="tel"
              inputMode="numeric"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              minLength={10}
              placeholder="9730989502"
              className="w-full bg-bg border border-border rounded-xl px-4 py-2.5 min-h-[44px] text-sm text-text focus:outline-none focus:border-primary font-mono"
            />
          </div>

          <PasswordInput
            id="account-current-password"
            label="Confirm With Current Password"
            value={accountPassword}
            onChange={(e) => setAccountPassword(e.target.value)}
            placeholder="Enter current password to save"
          />

          <StatusBanner type={accountStatus.type} message={accountStatus.message} />
        </div>

        <button
          type="submit"
          disabled={savingAccount}
          className="w-full sm:w-auto flex items-center justify-center gap-2 bg-primary text-primary-ink font-bold px-5 py-2.5 min-h-[44px] rounded-xl text-sm hover:brightness-110 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {savingAccount ? 'Updating…' : 'Update Login Phone'}
        </button>
      </form>

      {/* Card 2: Change Password */}
      <form
        onSubmit={handlePasswordSave}
        className="bg-surface border border-border rounded-2xl p-4 sm:p-6 space-y-4 flex flex-col justify-between"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-border/60">
            <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/25 flex items-center justify-center text-primary shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-text text-base leading-tight">Change Password</h2>
              <p className="text-xs text-muted mt-0.5">Update the password you use to sign in</p>
            </div>
          </div>

          <PasswordInput
            id="pw-current"
            label="Current Password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Enter current password"
          />

          <PasswordInput
            id="pw-new"
            label="New Password (min 6 characters)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            minLength={6}
            placeholder="Enter new password"
          />

          <PasswordInput
            id="pw-confirm"
            label="Confirm New Password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            minLength={6}
            placeholder="Re-enter new password"
          />

          <StatusBanner type={pwStatus.type} message={pwStatus.message} />
        </div>

        <button
          type="submit"
          disabled={savingPw}
          className="w-full sm:w-auto flex items-center justify-center gap-2 bg-primary text-primary-ink font-bold px-5 py-2.5 min-h-[44px] rounded-xl text-sm hover:brightness-110 disabled:opacity-60"
        >
          <ShieldCheck className="w-4 h-4" />
          {savingPw ? 'Updating…' : 'Change Password'}
        </button>
      </form>
    </div>
  );
}

// ---- Staff Management Tab ----
function StaffTab() {
  const [users, setUsers] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [newUser, setNewUser] = useState({ name: '', phone: '', password: '', role: 'staff' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPwValue, setResetPwValue] = useState('');
  const [resetSaving, setResetSaving] = useState(false);
  const [resetMsg, setResetMsg] = useState({ type: '', message: '' });

  const load = useCallback(() => {
    usersApi.list().then((r) => setUsers(r.data.data.users));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addUser(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await usersApi.create(newUser);
      setShowAdd(false);
      setNewUser({ name: '', phone: '', password: '', role: 'staff' });
      load();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Failed to create user');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(u) {
    if (u.isActive) {
      await usersApi.deactivate(u._id);
    } else {
      await usersApi.activate(u._id);
    }
    load();
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetSaving(true);
    setResetMsg({ type: '', message: '' });
    try {
      await usersApi.resetPassword(resetTarget._id, resetPwValue);
      setResetMsg({ type: 'success', message: `Password updated for ${resetTarget.name}.` });
      setResetPwValue('');
      setTimeout(() => {
        setResetTarget(null);
        setResetMsg({ type: '', message: '' });
      }, 1200);
    } catch (err) {
      setResetMsg({
        type: 'error',
        message: err.response?.data?.error?.message || 'Failed to reset password',
      });
    } finally {
      setResetSaving(false);
    }
  }

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-semibold text-text">Staff & Owner Accounts</span>
        <button
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-2 bg-primary text-primary-ink font-bold px-4 py-2 min-h-[44px] rounded-xl text-sm hover:brightness-110"
        >
          <Plus className="w-4 h-4" /> Add Staff
        </button>
      </div>

      <div className="space-y-3">
        {users.map((u) => (
          <div
            key={u._id}
            className="bg-surface border border-border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                {u.name[0]?.toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-text text-sm truncate">{u.name}</p>
                <p className="text-muted text-xs truncate">
                  {u.phone} · <span className={u.role === 'owner' ? 'text-primary font-semibold' : 'text-muted'}>{u.role}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                  u.isActive ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'
                }`}
              >
                {u.isActive ? 'Active' : 'Inactive'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setResetTarget(u);
                  setResetPwValue('');
                  setResetMsg({ type: '', message: '' });
                }}
                className="text-xs font-semibold px-3 py-1.5 min-h-[36px] rounded-lg border border-border text-text hover:border-primary hover:text-primary transition-colors"
              >
                Reset Password
              </button>
              {u.role !== 'owner' && (
                <button
                  type="button"
                  onClick={() => toggleActive(u)}
                  className="text-xs font-semibold px-3 py-1.5 min-h-[36px] rounded-lg border border-border text-muted hover:text-primary transition-colors"
                >
                  {u.isActive ? 'Deactivate' : 'Activate'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {showAdd && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
          <div className="bg-bg-elevated border border-border rounded-2xl w-full max-w-sm p-5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-text">Add Staff User</h3>
              <button onClick={() => setShowAdd(false)} className="p-1 text-muted hover:text-text">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={addUser} className="space-y-3">
              {[
                { label: 'Full Name', key: 'name', type: 'text' },
                { label: 'Phone', key: 'phone', type: 'tel' },
              ].map(({ label, key, type }) => (
                <div key={key}>
                  <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1">{label}</label>
                  <input
                    type={type}
                    value={newUser[key]}
                    onChange={(e) => setNewUser((f) => ({ ...f, [key]: e.target.value }))}
                    required
                    className="w-full bg-bg border border-border rounded-xl px-3 py-2.5 min-h-[44px] text-sm text-text focus:outline-none focus:border-primary"
                  />
                </div>
              ))}
              <PasswordInput
                label="Password"
                value={newUser.password}
                onChange={(e) => setNewUser((f) => ({ ...f, password: e.target.value }))}
                minLength={6}
              />
              <div>
                <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1">Role</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser((f) => ({ ...f, role: e.target.value }))}
                  className="w-full bg-bg border border-border rounded-xl px-3 py-2.5 min-h-[44px] text-sm text-text focus:outline-none focus:border-primary"
                >
                  <option value="staff">Staff</option>
                  <option value="owner">Owner</option>
                </select>
              </div>
              <StatusBanner type="error" message={error} />
              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="flex-1 py-2.5 min-h-[44px] rounded-xl border border-border text-muted text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 min-h-[44px] rounded-xl bg-primary text-primary-ink text-sm font-bold disabled:opacity-60"
                >
                  {saving ? 'Creating…' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetTarget && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[100] p-4">
          <div className="bg-bg-elevated border border-border rounded-2xl w-full max-w-sm p-5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-bold text-text">Reset Password</h3>
                <p className="text-xs text-muted mt-0.5">
                  {resetTarget.name} ({resetTarget.phone})
                </p>
              </div>
              <button onClick={() => setResetTarget(null)} className="p-1 text-muted hover:text-text">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleResetPassword} className="space-y-3">
              <PasswordInput
                label="New Password (min 6 characters)"
                value={resetPwValue}
                onChange={(e) => setResetPwValue(e.target.value)}
                minLength={6}
                placeholder="Enter new password"
              />
              <StatusBanner type={resetMsg.type} message={resetMsg.message} />
              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="flex-1 py-2.5 min-h-[44px] rounded-xl border border-border text-muted text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resetSaving}
                  className="flex-1 py-2.5 min-h-[44px] rounded-xl bg-primary text-primary-ink text-sm font-bold disabled:opacity-60"
                >
                  {resetSaving ? 'Saving…' : 'Save Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- Shared Master List Tab (Categories & Brands) ----
function MasterListTab({ singular, placeholder, fetchList, createItem, deleteItem, responseKey }) {
  const [items, setItems] = useState([]);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    fetchList().then((r) => setItems(r.data?.data?.[responseKey] || []));
  }, [fetchList, responseKey]);

  useEffect(() => {
    load();
  }, [load]);

  async function addItem(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    setSaving(true);
    setError('');
    try {
      await createItem({ name: newName.trim() });
      setNewName('');
      load();
    } catch (err) {
      setError(err.response?.data?.error?.message || `Failed to add ${singular.toLowerCase()}`);
    } finally {
      setSaving(false);
    }
  }

  async function removeItem(id) {
    await deleteItem(id);
    load();
  }

  return (
    <div className="space-y-4 max-w-md">
      <form onSubmit={addItem} className="flex gap-2">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-w-0 bg-surface border border-border rounded-xl px-4 py-2.5 min-h-[44px] text-sm text-text placeholder:text-muted/50 focus:outline-none focus:border-primary"
        />
        <button
          type="submit"
          disabled={saving}
          aria-label={`Add ${singular.toLowerCase()}`}
          className="bg-primary text-primary-ink font-bold px-4 py-2.5 min-h-[44px] rounded-xl text-sm hover:brightness-110 disabled:opacity-60 shrink-0"
        >
          <Plus className="w-4 h-4" />
        </button>
      </form>
      {error && (
        <div className="bg-danger/10 border border-danger/30 text-danger text-xs rounded-xl px-3 py-2">
          {error}
        </div>
      )}
      <div className="space-y-2.5">
        {items.map((item) => (
          <div key={item._id} className="bg-surface border border-border rounded-xl px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-text truncate">{item.name}</span>
            <button
              onClick={() => removeItem(item._id)}
              aria-label={`Delete ${item.name}`}
              className="p-1.5 text-muted hover:text-danger transition-colors shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- Main Page ----
export function SettingsPage() {
  const { isOwner } = useAuth();
  const tabs = [
    { id: 'shop', label: 'Shop Profile', icon: Building2 },
    { id: 'security', label: 'Account & Security', icon: ShieldCheck },
    ...(isOwner
      ? [
          { id: 'staff', label: 'Staff Management', icon: Users },
          { id: 'categories', label: 'Categories', icon: Tags },
          { id: 'brands', label: 'Brands', icon: Award },
        ]
      : []),
  ];
  const [activeTab, setActiveTab] = useState('shop');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-text tracking-tight">Settings</h1>
        <p className="text-muted text-sm mt-0.5">Manage shop profile, login phone, password, staff, categories, and brands</p>
      </div>

      {/* Responsive Horizontally Scrollable Tab Nav */}
      <div className="flex gap-1 sm:gap-2 border-b border-border overflow-x-auto">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            data-settings-tab={id}
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2.5 min-h-[44px] text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors border-b-2 -mb-px ${
              activeTab === id ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-text'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'shop' && <ShopProfileTab />}
      {activeTab === 'security' && <AccountSecurityTab />}
      {activeTab === 'staff' && isOwner && <StaffTab />}
      {activeTab === 'categories' && isOwner && (
        <MasterListTab
          singular="Category"
          placeholder="New category name"
          fetchList={categoriesApi.list}
          createItem={categoriesApi.create}
          deleteItem={categoriesApi.delete}
          responseKey="categories"
        />
      )}
      {activeTab === 'brands' && isOwner && (
        <MasterListTab
          singular="Brand"
          placeholder="New brand name"
          fetchList={brandsApi.list}
          createItem={brandsApi.create}
          deleteItem={brandsApi.delete}
          responseKey="brands"
        />
      )}
    </div>
  );
}
