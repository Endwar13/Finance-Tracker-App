import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Search,
  Download,
  Flag,
  History,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Copy,
  AlertCircle,
} from 'lucide-react';
import { apiRequest, downloadExportFile } from '../utils/api.js';
import { formatIDR, resolveDateRange, toYmd, validateExportRange, buildExportFilename } from '../utils/financeLogic.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import KpiStats from './KpiStats.jsx';

const RANGE_LABELS = {
  all: 'Semua Periode',
  '1w': '1 Minggu Terakhir',
  '1m': '1 Bulan Terakhir',
  '1y': '1 Tahun Terakhir',
  custom: 'Rentang Custom',
};

export default function TransactionHistoryPage({ refreshTrigger, onCorrectionSubmitted }) {
  const { user } = useAuth();
  const { showToast } = useToast();

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [rangePreset, setRangePreset] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [editStatusFilter, setEditStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  // Data
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [kpi, setKpi] = useState({ totalIncome: 0, totalExpense: 0, netBalance: 0, count: 0 });
  const [fieldDefs, setFieldDefs] = useState([]);

  // Modals
  const [reportTx, setReportTx] = useState(null);
  const [reportReason, setReportReason] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  const [editHistoryTx, setEditHistoryTx] = useState(null);
  const [editLogs, setEditLogs] = useState([]);
  const [loadingEditLogs, setLoadingEditLogs] = useState(false);

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportStart, setExportStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return toYmd(d);
  });
  const [exportEnd, setExportEnd] = useState(() => toYmd(new Date()));
  const [exporting, setExporting] = useState(false);

  // 300ms search debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        search: debouncedSearch,
        type: typeFilter,
        editStatus: editStatusFilter,
        rangePreset,
        page: String(page),
        pageSize: '25',
      });
      if (rangePreset === 'custom') {
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
      }

      const [txRes, cfRes] = await Promise.all([
        apiRequest(`/api/transactions?${params.toString()}`),
        apiRequest('/api/custom-fields'),
      ]);

      setItems(txRes.items || []);
      setTotal(txRes.total || 0);
      setTotalPages(txRes.totalPages || 1);
      setKpi(txRes.kpi || { totalIncome: 0, totalExpense: 0, netBalance: 0, count: 0 });
      setFieldDefs(cfRes.fields || []);
    } catch (err) {
      showToast(err.message || 'Gagal memuat riwayat transaksi.', 'error');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, typeFilter, editStatusFilter, rangePreset, startDate, endDate, page, showToast]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, refreshTrigger]);

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setRangePreset('all');
    setStartDate('');
    setEndDate('');
    setTypeFilter('all');
    setEditStatusFilter('all');
    setPage(1);
  };

  const handleOpenEditHistory = async (tx) => {
    setEditHistoryTx(tx);
    setLoadingEditLogs(true);
    try {
      const res = await apiRequest(`/api/transactions/${tx.id}/edit-logs`);
      setEditLogs(res.logs || []);
    } catch (err) {
      showToast(err.message || 'Gagal memuat riwayat perubahan transaksi.', 'error');
    } finally {
      setLoadingEditLogs(false);
    }
  };

  const handleReportSubmit = async (e) => {
    e.preventDefault();
    if (!reportTx) return;
    if (reportReason.trim().length < 5) {
      showToast('Alasan laporan minimal 5 karakter.', 'error');
      return;
    }
    setSubmittingReport(true);
    try {
      await apiRequest('/api/corrections', {
        method: 'POST',
        body: {
          transaction_id: reportTx.id,
          reason: reportReason.trim(),
        },
      });
      showToast('Laporan salah input berhasil dikirim ke Admin.', 'success');
      setReportTx(null);
      setReportReason('');
      loadHistory();
      if (onCorrectionSubmitted) onCorrectionSubmitted();
    } catch (err) {
      showToast(err.message || 'Gagal mengirim laporan koreksi.', 'error');
    } finally {
      setSubmittingReport(false);
    }
  };

  const triggerExport = async (sDate, eDate) => {
    const check = validateExportRange(sDate, eDate);
    if (!check.valid) {
      showToast(check.error, 'error');
      return;
    }
    setExporting(true);
    try {
      const params = new URLSearchParams({
        startDate: sDate,
        endDate: eDate,
        type: typeFilter,
      });
      const fallback = buildExportFilename(user?.organization_name, sDate, eDate);
      const savedName = await downloadExportFile(`/api/transactions/export?${params.toString()}`, fallback);
      showToast(`Berhasil mengekspor ${savedName}`, 'success');
      setExportModalOpen(false);
    } catch (err) {
      showToast(err.message || 'Gagal mengekspor file Excel.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleExportClick = () => {
    if (total === 0) return;
    if (rangePreset === '1w' || rangePreset === '1m') {
      const resolved = resolveDateRange(rangePreset);
      triggerExport(resolved.startYmd, resolved.endYmd);
      return;
    }
    if (rangePreset === 'custom' && startDate && endDate) {
      const check = validateExportRange(startDate, endDate);
      if (check.valid) {
        triggerExport(startDate, endDate);
        return;
      }
    }
    // Otherwise (>30 days or 'all'/'1y'), open modal to choose <= 30-day export range
    setExportModalOpen(true);
  };

  const copyUuid = (id) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(id);
      showToast('UUID transaksi disalin.', 'info');
    }
  };

  const isLeaderOrUser = user?.role === 'User' || user?.role === 'Leader';
  const exportValidation = validateExportRange(exportStart, exportEnd);

  return (
    <div className="space-y-6">
      <KpiStats kpi={kpi} loading={loading} rangeLabel={RANGE_LABELS[rangePreset] || 'Semua Periode'} />

      {/* Search, Filter & Export Toolbar */}
      <div className="bg-base-100 border border-base-300 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Cari transaksi berdasarkan UUID, username, atau data tambahan teks"
              placeholder="Cari UUID transaksi, nama penginput, atau teks custom field..."
              className="input input-bordered input-sm w-full pl-9 bg-base-100"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Filter tipe transaksi"
              className="select select-bordered select-sm w-auto bg-base-100"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">Semua Tipe</option>
              <option value="Pemasukan">Pemasukan</option>
              <option value="Pengeluaran">Pengeluaran</option>
            </select>

            <select
              aria-label="Filter status edit transaksi"
              className="select select-bordered select-sm w-auto bg-base-100"
              value={editStatusFilter}
              onChange={(e) => {
                setEditStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">Semua Status Edit</option>
              <option value="not edited">Not Edited</option>
              <option value="edited">Edited</option>
            </select>

            <button
              type="button"
              className="btn btn-primary btn-sm whitespace-nowrap transition-none"
              disabled={loading || total === 0 || exporting}
              onClick={handleExportClick}
            >
              {exporting ? <span className="loading loading-spinner loading-xs" /> : <Download className="w-4 h-4" />}
              Export .xlsx
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-base-300">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Rentang Waktu:</span>
            <div className="join border border-base-300 rounded-lg bg-base-200 p-0.5">
              {[
                { id: 'all', label: 'Semua' },
                { id: '1w', label: '1 Minggu' },
                { id: '1m', label: '1 Bulan' },
                { id: '1y', label: '1 Tahun' },
                { id: 'custom', label: 'Custom' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`btn btn-xs join-item border-0 whitespace-nowrap ${
                    rangePreset === opt.id
                      ? 'bg-base-100 text-primary font-semibold shadow-sm'
                      : 'btn-ghost text-slate-600 dark:text-slate-300'
                  }`}
                  onClick={() => {
                    setRangePreset(opt.id);
                    setPage(1);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {rangePreset === 'custom' && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  aria-label="Tanggal mulai filter"
                  className="input input-bordered input-xs bg-base-100"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setPage(1);
                  }}
                />
                <span className="text-xs text-slate-400 dark:text-slate-500">s/d</span>
                <input
                  type="date"
                  aria-label="Tanggal akhir filter"
                  className="input input-bordered input-xs bg-base-100"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            )}
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            Menampilkan {items.length} dari {total} transaksi
          </span>
        </div>
      </div>

      {/* Paginated Transaction Table */}
      <div className="bg-base-100 border border-base-300 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3" data-testid="history-loading">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="skeleton h-10 w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center space-y-3" data-testid="history-empty">
            <p className="font-display text-base font-semibold text-slate-700 dark:text-slate-200">Data transaksi tidak ditemukan</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Coba ubah kata kunci pencarian atau reset filter rentang waktu dan status.
            </p>
            <button type="button" className="btn btn-outline btn-sm border-base-300" onClick={resetFilters}>
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-sm w-full">
              <thead className="bg-base-200 text-slate-600 dark:text-slate-300 text-xs">
                <tr>
                  <th>UUID &amp; Tanggal</th>
                  <th>Tipe</th>
                  <th className="text-right">Nominal</th>
                  {fieldDefs.map((f) => (
                    <th key={f.id} className="max-w-[120px] truncate">
                      {f.field_label}
                      {!f.is_active ? ' (Arsip)' : ''}
                    </th>
                  ))}
                  <th>Status</th>
                  <th>Penginput</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {items.map((tx) => {
                  const canReport =
                    isLeaderOrUser && (tx.correction_status === 'none' || tx.correction_status === 'Ditolak');
                  return (
                    <tr key={tx.id} className="hover:bg-base-200/50">
                      <td className="whitespace-nowrap">
                        <div className="flex items-center gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{tx.id.slice(0, 8)}...</span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs btn-square text-slate-400 dark:text-slate-500 hover:text-primary"
                            aria-label={`Salin UUID ${tx.id}`}
                            onClick={() => copyUuid(tx.id)}
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="text-xs font-mono text-slate-700 dark:text-slate-200">
                          {new Date(tx.transaction_date).toLocaleString('id-ID', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </div>
                      </td>

                      <td className="text-xs font-semibold whitespace-nowrap">
                        <span className={tx.type === 'Pemasukan' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                          {tx.type}
                        </span>
                      </td>

                      <td className="text-xs font-mono font-bold text-right whitespace-nowrap">
                        {formatIDR(tx.amount)}
                      </td>

                      {fieldDefs.map((f) => {
                        const val = tx.custom_data ? tx.custom_data[f.field_key] : undefined;
                        let formatted = '-';
                        if (val !== undefined && val !== null && val !== '') {
                          if (f.data_type === 'Time & Date') {
                            formatted = new Date(String(val)).toLocaleString('id-ID', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            });
                          } else {
                            formatted = String(val);
                          }
                        }
                        return (
                          <td key={f.id} className="text-xs text-slate-700 dark:text-slate-200 max-w-[130px] truncate" title={formatted}>
                            {formatted}
                          </td>
                        );
                      })}

                      <td className="text-xs whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className={tx.edit_status === 'edited' ? 'font-semibold text-primary' : 'text-slate-500 dark:text-slate-400'}>
                            {tx.edit_status === 'edited' ? 'Edited' : 'Not Edited'}
                          </span>
                          {tx.edit_status === 'edited' && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs text-primary underline px-1"
                              onClick={() => handleOpenEditHistory(tx)}
                            >
                              <History className="w-3.5 h-3.5" />
                              Detail
                            </button>
                          )}
                        </div>
                        {tx.correction_status !== 'none' && (
                          <div
                            className={`text-[11px] font-medium ${
                              tx.correction_status === 'Menunggu Koreksi Admin'
                                ? 'text-amber-700 dark:text-amber-400'
                                : tx.correction_status === 'Selesai'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {tx.correction_status}
                          </div>
                        )}
                      </td>

                      <td className="text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <div>{tx.created_by_username || '-'}</div>
                        {tx.edited_by_username && (
                          <div className="text-[11px] text-slate-400 dark:text-slate-500">Edit: {tx.edited_by_username}</div>
                        )}
                      </td>

                      <td className="text-right whitespace-nowrap">
                        {canReport ? (
                          <button
                            type="button"
                            className="btn btn-outline btn-xs border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 whitespace-nowrap"
                            onClick={() => {
                              setReportTx(tx);
                              setReportReason('');
                            }}
                          >
                            <Flag className="w-3 h-3" />
                            Lapor Salah Input
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-base-300 flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              Halaman {page} dari {totalPages}
            </span>
            <div className="join">
              <button
                type="button"
                className="btn btn-xs join-item"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Sebelumnya
              </button>
              <button
                type="button"
                className="btn btn-xs join-item"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Berikutnya
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal: Lapor Salah Input */}
      <AnimatePresence>
        {reportTx && (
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
              <h3 className="font-display text-base font-bold text-base-content">Lapor Salah Input Transaksi</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                UUID: <span className="font-mono">{reportTx.id}</span> · Nominal: {formatIDR(reportTx.amount)}
              </p>
              <form onSubmit={handleReportSubmit} className="space-y-4 mt-4">
                <div className="form-control">
                  <label htmlFor="report-reason" className="label py-1">
                    <span className="label-text font-medium text-slate-700 dark:text-slate-200">Detail / Alasan Kesalahan Input</span>
                  </label>
                  <textarea
                    id="report-reason"
                    rows={3}
                    className="textarea textarea-bordered w-full bg-base-100"
                    placeholder="Jelaskan bagian mana yang keliru dan nilai seharusnya..."
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    required
                  />
                </div>
                <div className="modal-action">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setReportTx(null)}
                    disabled={submittingReport}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={submittingReport}>
                    {submittingReport && <span className="loading loading-spinner loading-xs" />}
                    Kirim Laporan Koreksi
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.dialog>
        )}
      </AnimatePresence>

      {/* Modal: Detail Riwayat Edit Transaksi */}
      <AnimatePresence>
        {editHistoryTx && (
          <motion.dialog
            open
            className="modal modal-open bg-black/40 transition-none"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <motion.div
              className="modal-box transition-none bg-base-100 border border-base-300 max-w-2xl"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              <h3 className="font-display text-base font-bold text-base-content">Riwayat Perubahan Transaksi</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-1">UUID: {editHistoryTx.id}</p>

              <div className="mt-4 space-y-4 max-h-[60vh] overflow-y-auto">
                {loadingEditLogs ? (
                  <div className="py-6 text-center">
                    <span className="loading loading-spinner loading-md text-primary" />
                  </div>
                ) : editLogs.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Tidak ada log perubahan ditemukan.</p>
                ) : (
                  editLogs.map((log) => (
                    <div key={log.id} className="border border-base-300 rounded-lg p-4 space-y-3 bg-base-200/40">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <span>
                          Diubah oleh: <strong className="text-base-content">{log.edited_by_username}</strong>
                        </span>
                        <span className="font-mono">
                          {new Date(log.edited_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="bg-red-50/70 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 rounded p-3 space-y-1">
                          <p className="font-semibold text-red-800 dark:text-red-300">Sebelum (Old Value)</p>
                          <p className="font-mono">Nominal: {formatIDR(log.old_value?.amount)}</p>
                          <p>Tipe: {log.old_value?.type}</p>
                          <pre className="text-[11px] font-mono whitespace-pre-wrap text-slate-700 dark:text-slate-200 mt-1">
                            {JSON.stringify(log.old_value?.custom_data || {}, null, 2)}
                          </pre>
                        </div>
                        <div className="bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900/60 rounded p-3 space-y-1">
                          <p className="font-semibold text-emerald-800 dark:text-emerald-300">Sesudah (New Value)</p>
                          <p className="font-mono">Nominal: {formatIDR(log.new_value?.amount)}</p>
                          <p>Tipe: {log.new_value?.type}</p>
                          <pre className="text-[11px] font-mono whitespace-pre-wrap text-slate-700 dark:text-slate-200 mt-1">
                            {JSON.stringify(log.new_value?.custom_data || {}, null, 2)}
                          </pre>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="modal-action">
                <button type="button" className="btn btn-sm" onClick={() => setEditHistoryTx(null)}>
                  Tutup
                </button>
              </div>
            </motion.div>
          </motion.dialog>
        )}
      </AnimatePresence>

      {/* Modal: Export Range Selector (Max 30 Days) */}
      <AnimatePresence>
        {exportModalOpen && (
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
              <h3 className="font-display text-base font-bold text-base-content">Pilih Rentang Tanggal Ekspor (.xlsx)</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Untuk menjaga performa server, ekspor spreadsheet dibatasi maksimal 30 hari per unduhan.
              </p>

              <div className="space-y-4 mt-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="form-control">
                    <label htmlFor="exp-start" className="label py-1">
                      <span className="label-text text-xs font-medium">Tanggal Mulai</span>
                    </label>
                    <input
                      id="exp-start"
                      type="date"
                      className="input input-bordered input-sm bg-base-100"
                      value={exportStart}
                      onChange={(e) => setExportStart(e.target.value)}
                    />
                  </div>
                  <div className="form-control">
                    <label htmlFor="exp-end" className="label py-1">
                      <span className="label-text text-xs font-medium">Tanggal Akhir</span>
                    </label>
                    <input
                      id="exp-end"
                      type="date"
                      className="input input-bordered input-sm bg-base-100"
                      value={exportEnd}
                      onChange={(e) => setExportEnd(e.target.value)}
                    />
                  </div>
                </div>

                {!exportValidation.valid && (
                  <div role="alert" className="alert alert-error text-white text-xs py-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{exportValidation.error}</span>
                  </div>
                )}
              </div>

              <div className="modal-action">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExportModalOpen(false)}>
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!exportValidation.valid || exporting}
                  onClick={() => triggerExport(exportStart, exportEnd)}
                >
                  {exporting ? <span className="loading loading-spinner loading-xs" /> : <Download className="w-4 h-4" />}
                  Unduh .xlsx
                </button>
              </div>
            </motion.div>
          </motion.dialog>
        )}
      </AnimatePresence>
    </div>
  );
}
