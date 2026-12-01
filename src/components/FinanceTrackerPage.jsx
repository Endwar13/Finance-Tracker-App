import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, AlertCircle, PlusCircle } from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import { formatIDR, parseStrictPositiveInt, validateCustomData } from '../utils/financeLogic.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

function toLocalDatetimeInputValue(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function FinanceTrackerPage({ onCreated }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [fields, setFields] = useState([]);
  const [loadingFields, setLoadingFields] = useState(true);

  const [type, setType] = useState('Pengeluaran');
  const [amountInput, setAmountInput] = useState('');
  const [dateMode, setDateMode] = useState('auto'); // 'auto' | 'manual'
  const [manualDate, setManualDate] = useState(() => toLocalDatetimeInputValue());
  const [customValues, setCustomValues] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastCreated, setLastCreated] = useState(null);

  const loadFields = useCallback(async () => {
    setLoadingFields(true);
    try {
      const data = await apiRequest('/api/custom-fields');
      setFields((data.fields || []).filter((f) => f.is_active));
    } catch (err) {
      showToast(err.message || 'Gagal memuat skema field.', 'error');
    } finally {
      setLoadingFields(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadFields();
  }, [loadFields]);

  if (user?.role === 'Leader') {
    return (
      <div className="bg-base-100 border border-base-300 rounded-xl p-8 text-center space-y-2">
        <p className="font-display text-base font-bold text-base-content">Akses Terbatas</p>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Role Leader hanya dapat memantau ringkasan KPI, melihat riwayat transaksi, mengekspor laporan, dan mengajukan koreksi.
        </p>
      </div>
    );
  }

  const parsedAmount = parseStrictPositiveInt(amountInput);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const amtCheck = parseStrictPositiveInt(amountInput);
    if (!amtCheck.valid) {
      setErrorMsg(amtCheck.error);
      return;
    }

    const customCheck = validateCustomData(fields, customValues);
    if (!customCheck.valid) {
      setErrorMsg(customCheck.error);
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        amount: amtCheck.value,
        type,
        transaction_date: dateMode === 'manual' ? new Date(manualDate).toISOString() : undefined,
        custom_data: customCheck.sanitized,
      };
      const res = await apiRequest('/api/transactions', {
        method: 'POST',
        body: payload,
      });
      setLastCreated(res.transaction);
      setAmountInput('');
      setCustomValues({});
      if (dateMode === 'manual') {
        setManualDate(toLocalDatetimeInputValue());
      }
      showToast('Transaksi berhasil dicatat secara permanen.', 'success');
      if (onCreated) onCreated();
    } catch (err) {
      setErrorMsg(err.message || 'Gagal mencatat transaksi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-8 bg-base-100 border border-base-300 rounded-xl p-6 sm:p-8">
        <div className="mb-6 pb-4 border-b border-base-300">
          <h2 className="font-display text-lg font-bold text-base-content">Catat Transaksi Anggaran Baru</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Transaksi yang tersimpan bersifat permanen (immutable) dan otomatis menghasilkan UUID unik.
          </p>
        </div>

        {errorMsg && (
          <div role="alert" className="alert alert-error text-white text-sm mb-5 py-3">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          {/* Transaction Type */}
          <div className="form-control">
            <span className="label-text font-medium text-slate-700 dark:text-slate-200 mb-2 block text-sm">Tipe Transaksi</span>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                aria-pressed={type === 'Pemasukan'}
                className={`btn justify-center ${
                  type === 'Pemasukan'
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                    : 'btn-outline border-base-300 text-slate-700 dark:text-slate-200 hover:bg-base-200 hover:text-base-content'
                }`}
                onClick={() => setType('Pemasukan')}
              >
                Pemasukan
              </button>
              <button
                type="button"
                aria-pressed={type === 'Pengeluaran'}
                className={`btn justify-center ${
                  type === 'Pengeluaran'
                    ? 'bg-red-600 hover:bg-red-700 text-white border-red-600'
                    : 'btn-outline border-base-300 text-slate-700 dark:text-slate-200 hover:bg-base-200 hover:text-base-content'
                }`}
                onClick={() => setType('Pengeluaran')}
              >
                Pengeluaran
              </button>
            </div>
          </div>

          {/* Strict Positive Integer Amount */}
          <div className="form-control">
            <label htmlFor="tx-amount" className="label py-1">
              <span className="label-text font-medium text-slate-700 dark:text-slate-200">Nominal Anggaran (Bilangan Bulat &gt; 0)</span>
              {parsedAmount.valid && (
                <span className="label-text-alt font-mono font-semibold text-primary">
                  {formatIDR(parsedAmount.value)}
                </span>
              )}
            </label>
            <input
              id="tx-amount"
              type="text"
              inputMode="numeric"
              className="input input-bordered w-full font-mono bg-base-100"
              placeholder="Contoh: 1500000"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              required
            />
            <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Masukkan angka bulat tanpa titik, koma, atau desimal (contoh: 1500000 untuk Rp 1.500.000).
            </span>
          </div>

          {/* Date Mode */}
          <div className="form-control">
            <span className="label-text font-medium text-slate-700 dark:text-slate-200 mb-2 block text-sm">Tanggal &amp; Waktu Transaksi</span>
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input
                  type="radio"
                  name="dateMode"
                  className="radio radio-primary radio-sm"
                  checked={dateMode === 'auto'}
                  onChange={() => setDateMode('auto')}
                />
                <span>Otomatis (waktu saat ini)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input
                  type="radio"
                  name="dateMode"
                  className="radio radio-primary radio-sm"
                  checked={dateMode === 'manual'}
                  onChange={() => setDateMode('manual')}
                />
                <span>Input Manual</span>
              </label>
            </div>
            <AnimatePresence initial={false}>
              {dateMode === 'manual' && (
                <motion.input
                  type="datetime-local"
                  aria-label="Tanggal dan waktu manual"
                  className="input input-bordered w-full sm:w-72 font-mono text-sm bg-base-100"
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  required
                />
              )}
            </AnimatePresence>
          </div>

          {/* Dynamic Custom Fields */}
          <div className="pt-4 border-t border-base-300 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-base-content">Data Tambahan (Skema Organisasi)</h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">{fields.length} field aktif</span>
            </div>

            {loadingFields ? (
              <div className="space-y-3">
                <div className="skeleton h-10 w-full" />
                <div className="skeleton h-10 w-full" />
              </div>
            ) : fields.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Tidak ada custom field aktif yang dikonfigurasi Admin.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {fields.map((f) => {
                  const val = customValues[f.field_key] ?? '';
                  const inputId = `cf-${f.field_key}`;
                  return (
                    <div key={f.id} className="form-control">
                      <label htmlFor={inputId} className="label py-1">
                        <span className="label-text font-medium text-slate-700 dark:text-slate-200">
                          {f.field_label}
                          {f.is_required ? <span className="text-red-600 dark:text-red-400 ml-1">*</span> : null}
                        </span>
                        <span className="label-text-alt text-xs text-slate-400 dark:text-slate-500">
                          {f.data_type} · {f.is_required ? 'Wajib' : 'Opsional'}
                        </span>
                      </label>
                      {f.data_type === 'Time & Date' ? (
                        <input
                          id={inputId}
                          type="datetime-local"
                          className="input input-bordered w-full font-mono text-sm bg-base-100"
                          value={val}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [f.field_key]: e.target.value }))
                          }
                          required={f.is_required}
                        />
                      ) : f.data_type === 'Integer' ? (
                        <input
                          id={inputId}
                          type="text"
                          inputMode="numeric"
                          className="input input-bordered w-full font-mono bg-base-100"
                          placeholder="Bilangan bulat"
                          value={val}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [f.field_key]: e.target.value }))
                          }
                          required={f.is_required}
                        />
                      ) : (
                        <input
                          id={inputId}
                          type="text"
                          className="input input-bordered w-full bg-base-100"
                          placeholder={`Masukkan ${f.field_label.toLowerCase()}`}
                          value={val}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [f.field_key]: e.target.value }))
                          }
                          required={f.is_required}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-2">
            <button type="submit" className="btn btn-primary w-full sm:w-auto px-8" disabled={submitting}>
              {submitting ? <span className="loading loading-spinner loading-sm" /> : <PlusCircle className="w-4 h-4" />}
              Simpan Transaksi
            </button>
          </div>
        </form>
      </div>

      {/* Right Summary / Receipt Panel */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-base-100 border border-base-300 rounded-xl p-6 space-y-3">
          <h3 className="font-display text-sm font-bold text-base-content">Aturan Pencatatan</h3>
          <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-2 list-disc pl-4">
            <li>Nominal wajib bilangan bulat positif (&gt; 0), tanpa desimal.</li>
            <li>Setiap transaksi otomatis mendapat UUID unik yang tidak dapat dihapus.</li>
            <li>Bila terjadi kesalahan input setelah disimpan, gunakan fitur Lapor Salah Input agar dikoreksi oleh Admin.</li>
          </ul>
        </div>

        <AnimatePresence>
          {lastCreated && (
            <motion.div
              key={lastCreated.id}
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl p-5 space-y-2"
              data-testid="tx-receipt"
            >
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold text-sm">
                <CheckCircle2 className="w-4 h-4" />
                Transaksi Berhasil Dicatat
              </div>
              <div className="text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                <p>
                  Tipe: <span className="font-semibold">{lastCreated.type}</span>
                </p>
                <p>
                  Nominal: <span className="font-mono font-bold">{formatIDR(lastCreated.amount)}</span>
                </p>
                <p className="break-all">
                  UUID: <span className="font-mono text-[11px]">{lastCreated.id}</span>
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
