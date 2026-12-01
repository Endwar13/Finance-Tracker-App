import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { UserPlus, KeyRound, UserCheck, UserX } from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import { validatePassword } from '../utils/financeLogic.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export default function UserManagementPage() {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [username, setUsername] = useState('');
  const [role, setRole] = useState('User');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  // Reset Password Modal
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  // Deactivate Confirmation Modal
  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/api/users');
      setUsers(res.users || []);
    } catch (err) {
      showToast(err.message || 'Gagal memuat daftar pengguna.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    const pwCheck = validatePassword(password);
    if (!pwCheck.valid) {
      showToast(pwCheck.error, 'error');
      return;
    }
    setCreating(true);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: { username: username.trim(), role, password },
      });
      setUsername('');
      setRole('User');
      setPassword('');
      showToast('Akun pengguna baru berhasil ditambahkan.', 'success');
      loadUsers();
    } catch (err) {
      showToast(err.message || 'Gagal membuat akun pengguna.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget) return;
    const pwCheck = validatePassword(newPassword);
    if (!pwCheck.valid) {
      showToast(pwCheck.error, 'error');
      return;
    }
    setResetting(true);
    try {
      await apiRequest(`/api/users/${resetTarget.id}/reset-password`, {
        method: 'PATCH',
        body: { new_password: newPassword },
      });
      showToast(`Password untuk "${resetTarget.username}" berhasil direset.`, 'success');
      setResetTarget(null);
      setNewPassword('');
      loadUsers();
    } catch (err) {
      showToast(err.message || 'Gagal mereset password.', 'error');
    } finally {
      setResetting(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!toggleTarget) return;
    const nextActive = !Boolean(toggleTarget.is_active);
    setToggling(true);
    try {
      await apiRequest(`/api/users/${toggleTarget.id}/status`, {
        method: 'PATCH',
        body: { is_active: nextActive },
      });
      showToast(
        `Akun "${toggleTarget.username}" berhasil ${nextActive ? 'diaktifkan kembali' : 'dinonaktifkan'}.`,
        'success'
      );
      setToggleTarget(null);
      loadUsers();
    } catch (err) {
      showToast(err.message || 'Gagal mengubah status akun.', 'error');
    } finally {
      setToggling(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Create User Form */}
      <div className="lg:col-span-4 bg-base-100 border border-base-300 rounded-xl p-6">
        <h2 className="font-display text-base font-bold text-base-content mb-1">Daftarkan Anggota Baru</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
          Admin dapat mendaftarkan akun Leader atau User baru untuk organisasi {currentUser?.organization_name}.
        </p>

        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="form-control">
            <label htmlFor="new-user-name" className="label py-1">
              <span className="label-text text-xs font-medium text-slate-700 dark:text-slate-200">Username</span>
            </label>
            <input
              id="new-user-name"
              type="text"
              className="input input-bordered input-sm bg-base-100"
              placeholder="Contoh: staf_keuangan"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          <div className="form-control">
            <label htmlFor="new-user-role" className="label py-1">
              <span className="label-text text-xs font-medium text-slate-700 dark:text-slate-200">Role</span>
            </label>
            <select
              id="new-user-role"
              className="select select-bordered select-sm bg-base-100"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="User">User (Input &amp; Lihat Transaksi)</option>
              <option value="Leader">Leader (Pantau KPI &amp; Ajukan Koreksi)</option>
            </select>
          </div>

          <div className="form-control">
            <label htmlFor="new-user-pw" className="label py-1">
              <span className="label-text text-xs font-medium text-slate-700 dark:text-slate-200">Password Awal</span>
            </label>
            <input
              id="new-user-pw"
              type="password"
              className="input input-bordered input-sm bg-base-100"
              placeholder="8–32 karakter, huruf + angka + simbol"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary btn-sm w-full" disabled={creating}>
            {creating ? <span className="loading loading-spinner loading-xs" /> : <UserPlus className="w-4 h-4" />}
            Buat Akun Pengguna
          </button>
        </form>
      </div>

      {/* User Directory */}
      <div className="lg:col-span-8 bg-base-100 border border-base-300 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-base-300">
          <h2 className="font-display text-base font-bold text-base-content">Daftar Pengguna Organisasi</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Menonaktifkan akun tidak akan menghapus riwayat transaksi yang pernah dicatat pengguna tersebut.
          </p>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-10 w-full" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-sm w-full">
              <thead className="bg-base-200 text-slate-600 dark:text-slate-300 text-xs">
                <tr>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Tautan Google</th>
                  <th>Status</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  const active = Boolean(u.is_active);
                  return (
                    <tr key={u.id} className="hover:bg-base-200/50">
                      <td className="font-medium text-sm text-base-content">
                        {u.username}
                        {isSelf ? <span className="text-xs text-slate-400 dark:text-slate-500 ml-1">(Anda)</span> : null}
                      </td>
                      <td className="text-xs font-semibold text-slate-700 dark:text-slate-200">{u.role}</td>
                      <td className="text-xs text-slate-500 dark:text-slate-400">{u.google_email || '-'}</td>
                      <td className="text-xs font-semibold">
                        <span className={active ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                          {active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => {
                            setResetTarget(u);
                            setNewPassword('');
                          }}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          Reset Password
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            className={`btn btn-xs ${
                              active
                                ? 'btn-outline border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40'
                                : 'btn-outline border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                            }`}
                            onClick={() => setToggleTarget(u)}
                          >
                            {active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                            {active ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Reset Password */}
      <AnimatePresence>
        {resetTarget && (
          <motion.dialog
            open
            className="modal modal-open bg-black/40 transition-none"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <motion.div
              className="modal-box transition-none bg-base-100 border border-base-300 max-w-md"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              <h3 className="font-display text-base font-bold text-base-content">Reset Password Pengguna</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Username: {resetTarget.username}</p>
              <form onSubmit={handleResetPassword} className="space-y-4 mt-4">
                <div className="form-control">
                  <label htmlFor="reset-pw-input" className="label py-1">
                    <span className="label-text text-xs font-medium">Password Baru</span>
                  </label>
                  <input
                    id="reset-pw-input"
                    type="password"
                    className="input input-bordered input-sm bg-base-100"
                    placeholder="8–32 karakter (huruf, angka, simbol)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="modal-action">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setResetTarget(null)}
                    disabled={resetting}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={resetting}>
                    {resetting && <span className="loading loading-spinner loading-xs" />}
                    Simpan Password
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.dialog>
        )}
      </AnimatePresence>

      {/* Confirmation Modal: Activate / Deactivate Account */}
      <AnimatePresence>
        {toggleTarget && (
          <motion.dialog
            open
            className="modal modal-open bg-black/50 transition-none"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <motion.div
              className="modal-box transition-none bg-base-100 border border-base-300 max-w-md"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              <h3 className="font-display text-base font-bold text-base-content">
                {toggleTarget.is_active ? 'Konfirmasi Nonaktifkan Akun' : 'Konfirmasi Aktifkan Akun'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                {toggleTarget.is_active
                  ? `Apakah Anda yakin ingin menonaktifkan akun "${toggleTarget.username}"? Pengguna ini tidak akan bisa login, namun seluruh riwayat transaksinya tetap tersimpan.`
                  : `Apakah Anda yakin ingin mengaktifkan kembali akun "${toggleTarget.username}"?`}
              </p>
              <div className="modal-action">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={toggling}
                  onClick={() => setToggleTarget(null)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${toggleTarget.is_active ? 'btn-error text-white' : 'btn-primary'}`}
                  disabled={toggling}
                  onClick={handleConfirmToggleStatus}
                >
                  {toggling && <span className="loading loading-spinner loading-xs" />}
                  {toggleTarget.is_active ? 'Ya, Nonaktifkan' : 'Ya, Aktifkan'}
                </button>
              </div>
            </motion.div>
          </motion.dialog>
        )}
      </AnimatePresence>
    </div>
  );
}
