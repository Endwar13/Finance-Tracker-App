import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, X, AlertCircle, Pencil } from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import { formatIDR, parseStrictPositiveInt, validateCustomData } from '../utils/financeLogic.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

function toLocalDatetimeInput(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function CorrectionsPage({ onResolved, refreshTrigger }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'Admin';

  const [loading, setLoading] = useState(true);
  const [corrections, setCorrections] = useState([]);
  const [fields, setFields] = useState([]);

  // Approve & Edit state
  const [editingCorr, setEditingCorr] = useState(null);
  const [editAmount, setEditAmount] = useState('');
  const [editType, setEditType] = useState('Pengeluaran');
  const [editDate, setEditDate] = useState('');
  const [editCustomData, setEditCustomData] = useState({});
  const [adminNote, setAdminNote] = useState('');
  const [editError, setEditError] = useState('');
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Reject state
  const [rejectingCorr, setRejectingCorr] = useState(null);
  const [rejectNote, setRejectNote] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, fRes] = await Promise.all([apiRequest('/api/corrections'), apiRequest('/api/custom-fields')]);
      setCorrections(cRes.corrections || []);
      setFields((fRes.fields || []).filter((f) => f.is_active));
    } catch (err) {
      showToast(err.message || 'Gagal memuat daftar pengajuan koreksi.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTrigger]);

  const openApproveEditModal = (corr) => {
    setEditingCorr(corr);
    setEditAmount(String(corr.tx_amount));
    setEditType(corr.tx_type);
    setEditDate(toLocalDatetimeInput(corr.tx_transaction_date));
    const initCustom = {};
    for (const f of fields) {
      const raw = corr.tx_custom_data ? corr.tx_custom_data[f.field_key] : '';
      if (f.data_type === 'Time & Date' && raw) {
        initCustom[f.field_key] = toLocalDatetimeInput(raw);
      } else {
        initCustom[f.field_key] = raw !== undefined && raw !== null ? String(raw) : '';
      }
    }
    setEditCustomData(initCustom);
    setAdminNote('');
    setEditError('');
    setConfirmSaveOpen(false);
  };

  const handleRequestConfirmSave = (e) => {
    e.preventDefault();
    setEditError('');
    const amtCheck = parseStrictPositiveInt(editAmount);
    if (!amtCheck.valid) {
      setEditError(amtCheck.error);
      return;
    }
    const cfCheck = validateCustomData(fields, editCustomData);
    if (!cfCheck.valid) {
      setEditError(cfCheck.error);
      return;
    }
    setConfirmSaveOpen(true);
  };

  const handleConfirmedApprove = async () => {
    if (!editingCorr) return;
    setSubmitting(true);
    try {
      const amtCheck = parseStrictPositiveInt(editAmount);
      const cfCheck = validateCustomData(fields, editCustomData);
      await apiRequest(`/api/corrections/${editingCorr.id}/approve`, {
        method: 'POST',
        body: {
          amount: amtCheck.value,
          type: editType,
          transaction_date: new Date(editDate).toISOString(),
          custom_data: cfCheck.sanitized,
          admin_note: adminNote.trim(),
        },
      });
      showToast('Koreksi disetujui dan perubahan transaksi tercatat di audit log.', 'success');
      setConfirmSaveOpen(false);
      setEditingCorr(null);
      loadData();
      if (onResolved) onResolved();
    } catch (err) {
      showToast(err.message || 'Gagal menyetujui koreksi.', 'error');
      setConfirmSaveOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!rejectingCorr) return;
    if (rejectNote.trim().length < 3) {
      showToast('Catatan penolakan wajib diisi minimal 3 karakter.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(`/api/corrections/${rejectingCorr.id}/reject`, {
        method: 'POST',
        body: { admin_note: rejectNote.trim() },
      });
      showToast('Laporan koreksi ditolak.', 'info');
      setRejectingCorr(null);
      setRejectNote('');
      loadData();
      if (onResolved) onResolved();
    } catch (err) {
      showToast(err.message || 'Gagal menolak laporan koreksi.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-base-100 border border-base-300 rounded-xl p-6">
        <div className="pb-4 border-b border-base-300 mb-4">
          <h2 className="font-display text-lg font-bold text-base-content">Daftar Pengajuan Koreksi Transaksi</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isAdmin
              ? 'Tinjau laporan salah input dari User/Leader, setujui dengan pengeditan data, atau tolak dengan catatan.'
              : 'Pantau status laporan salah input yang telah diajukan oleh anggota organisasi.'}
          </p>
        </div>

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-16 w-full" />
            ))}
          </div>
        ) : corrections.length === 0 ? (
          <div className="py-10 text-center space-y-1">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Belum ada pengajuan koreksi transaksi.</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Laporan salah input dari halaman Riwayat Transaksi akan muncul di sini.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {corrections.map((c, idx) => (
              <motion.div
                key={c.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: Math.min(idx * 0.03, 0.18), ease: [0.16, 1, 0.3, 1] }}
                className="border border-base-300 rounded-xl p-4 sm:p-5 bg-base-200/30 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono">TX: {c.transaction_id}</span>
                      <span>·</span>
                      <span>Pelapor: {c.reported_by_username}</span>
                      <span>·</span>
                      <span className="font-mono">
                        {new Date(c.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-base-content">
                      {c.tx_type} · <span className="font-mono">{formatIDR(c.tx_amount)}</span>
                    </p>
                  </div>

                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded ${
                      c.status === 'Menunggu Koreksi Admin'
                        ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300'
                        : c.status === 'Disetujui'
                          ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                          : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>

                <div className="bg-base-100 border border-base-300 rounded-lg p-3 text-sm text-slate-700 dark:text-slate-200">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">Alasan Laporan:</p>
                  <p>{c.reason}</p>
                </div>

                {c.admin_note && (
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold">Catatan Admin ({c.resolved_by_username || 'Admin'}):</span>{' '}
                    {c.admin_note}
                  </div>
                )}

                {isAdmin && c.status === 'Menunggu Koreksi Admin' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => openApproveEditModal(c)}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Setujui &amp; Edit Transaksi
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                      onClick={() => {
                        setRejectingCorr(c);
                        setRejectNote('');
                      }}
                    >
                      <X className="w-3.5 h-3.5" />
                      Tolak Laporan
                    </button>
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* Modal: Admin Edit Transaction */}
      <AnimatePresence>
        {editingCorr && !confirmSaveOpen && (
          <motion.dialog
            open
            className="modal modal-open bg-black/40 transition-none"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <motion.div
              className="modal-box transition-none bg-base-100 border border-base-300 max-w-xl"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              <h3 className="font-display text-base font-bold text-base-content">Setujui &amp; Edit Data Transaksi</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-1">UUID: {editingCorr.transaction_id}</p>

              {editError && (
                <div role="alert" className="alert alert-error text-white text-xs py-2 mt-3">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <form onSubmit={handleRequestConfirmSave} className="space-y-4 mt-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="form-control">
                    <label htmlFor="edit-type" className="label py-1">
                      <span className="label-text text-xs font-medium">Tipe Transaksi</span>
                    </label>
                    <select
                      id="edit-type"
                      className="select select-bordered select-sm bg-base-100"
                      value={editType}
                      onChange={(e) => setEditType(e.target.value)}
                    >
                      <option value="Pemasukan">Pemasukan</option>
                      <option value="Pengeluaran">Pengeluaran</option>
                    </select>
                  </div>

                  <div className="form-control">
                    <label htmlFor="edit-amount" className="label py-1">
                      <span className="label-text text-xs font-medium">Nominal Baru (Integer)</span>
                    </label>
                    <input
                      id="edit-amount"
                      type="text"
                      inputMode="numeric"
                      className="input input-bordered input-sm font-mono bg-base-100"
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="form-control">
                  <label htmlFor="edit-date" className="label py-1">
                    <span className="label-text text-xs font-medium">Tanggal &amp; Waktu Transaksi</span>
                  </label>
                  <input
                    id="edit-date"
                    type="datetime-local"
                    className="input input-bordered input-sm font-mono bg-base-100"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    required
                  />
                </div>

                {fields.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-base-300">
                    {fields.map((f) => (
                      <div key={f.id} className="form-control">
                        <label htmlFor={`edit-cf-${f.field_key}`} className="label py-1">
                          <span className="label-text text-xs font-medium">
                            {f.field_label}
                            {f.is_required ? <span className="text-red-600 ml-1">*</span> : null}
                          </span>
                        </label>
                        <input
                          id={`edit-cf-${f.field_key}`}
                          type={f.data_type === 'Time & Date' ? 'datetime-local' : 'text'}
                          className="input input-bordered input-sm bg-base-100"
                          value={editCustomData[f.field_key] ?? ''}
                          onChange={(e) =>
                            setEditCustomData((prev) => ({ ...prev, [f.field_key]: e.target.value }))
                          }
                          required={f.is_required}
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div className="form-control">
                  <label htmlFor="edit-admin-note" className="label py-1">
                    <span className="label-text text-xs font-medium">Catatan Admin (Opsional)</span>
                  </label>
                  <input
                    id="edit-admin-note"
                    type="text"
                    className="input input-bordered input-sm bg-base-100"
                    placeholder="Contoh: Invoice sudah diverifikasi."
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                  />
                </div>

                <div className="modal-action">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingCorr(null)}>
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm">
                    Lanjutkan ke Konfirmasi
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.dialog>
        )}
      </AnimatePresence>

      {/* Confirmation Modal Before Saving Transaction Edit */}
      <AnimatePresence>
        {editingCorr && confirmSaveOpen && (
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
              <h3 className="font-display text-base font-bold text-base-content">Konfirmasi Perubahan Transaksi</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                Apakah Anda yakin ingin menyimpan perubahan transaksi ini? Nilai sebelum dan sesudah edit akan dicatat permanen
                ke dalam <span className="font-mono text-xs">transaction_edit_logs</span> dan status transaksi berubah menjadi{' '}
                <strong>edited</strong>.
              </p>
              <div className="bg-base-200 rounded-lg p-3 mt-3 text-xs space-y-1 font-mono">
                <p>Tipe: {editType}</p>
                <p>Nominal Baru: {formatIDR(Number(editAmount))}</p>
              </div>
              <div className="modal-action">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={submitting}
                  onClick={() => setConfirmSaveOpen(false)}
                >
                  Kembali
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={submitting}
                  onClick={handleConfirmedApprove}
                >
                  {submitting ? <span className="loading loading-spinner loading-xs" /> : <Check className="w-4 h-4" />}
                  Ya, Simpan Perubahan
                </button>
              </div>
            </motion.div>
          </motion.dialog>
        )}
      </AnimatePresence>

      {/* Modal: Reject Correction */}
      <AnimatePresence>
        {rejectingCorr && (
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
              <h3 className="font-display text-base font-bold text-base-content">Tolak Laporan Koreksi</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Data transaksi tetap dipertahankan dengan status edit sebelumnya.
              </p>
              <form onSubmit={handleRejectSubmit} className="space-y-4 mt-4">
                <div className="form-control">
                  <label htmlFor="reject-note" className="label py-1">
                    <span className="label-text font-medium text-slate-700 dark:text-slate-200">Alasan Penolakan (Wajib)</span>
                  </label>
                  <textarea
                    id="reject-note"
                    rows={3}
                    className="textarea textarea-bordered w-full bg-base-100"
                    placeholder="Tuliskan alasan penolakan laporan ini..."
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    required
                  />
                </div>
                <div className="modal-action">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setRejectingCorr(null)}
                    disabled={submitting}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn btn-error text-white btn-sm" disabled={submitting}>
                    {submitting && <span className="loading loading-spinner loading-xs" />}
                    Tolak Laporan
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.dialog>
        )}
      </AnimatePresence>
    </div>
  );
}
