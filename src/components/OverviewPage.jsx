import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, PlusCircle, AlertOctagon, RotateCcw } from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import { formatIDR } from '../utils/financeLogic.js';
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

export default function OverviewPage({ onNavigate, refreshTrigger }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [rangePreset, setRangePreset] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [kpi, setKpi] = useState({ totalIncome: 0, totalExpense: 0, netBalance: 0, count: 0 });
  const [recentTx, setRecentTx] = useState([]);
  const [pendingCorrections, setPendingCorrections] = useState([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        rangePreset,
        page: '1',
        pageSize: '5',
      });
      if (rangePreset === 'custom') {
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
      }

      const [txRes, corrRes] = await Promise.all([
        apiRequest(`/api/transactions?${params.toString()}`),
        apiRequest('/api/corrections'),
      ]);
      setKpi(txRes.kpi || { totalIncome: 0, totalExpense: 0, netBalance: 0, count: 0 });
      setRecentTx(txRes.items || []);
      const pending = (corrRes.corrections || []).filter((c) => c.status === 'Menunggu Koreksi Admin');
      setPendingCorrections(pending);
    } catch (err) {
      showToast(err.message || 'Gagal memuat ringkasan dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  }, [rangePreset, startDate, endDate, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTrigger]);

  const handleReset = () => {
    setRangePreset('all');
    setStartDate('');
    setEndDate('');
  };

  return (
    <div className="space-y-6">
      {/* Timeframe Filter Bar */}
      <div className="bg-base-100 border border-base-300 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-sm font-semibold text-base-content">Filter Rentang Waktu KPI</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Angka pemasukan, pengeluaran, dan saldo bersih menyesuaikan periode aktif.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
                onClick={() => setRangePreset(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {rangePreset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label="Tanggal mulai KPI"
                className="input input-bordered input-xs bg-base-100"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
              <span className="text-xs text-slate-400 dark:text-slate-500">s/d</span>
              <input
                type="date"
                aria-label="Tanggal akhir KPI"
                className="input input-bordered input-xs bg-base-100"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          )}

          {rangePreset !== 'all' && (
            <button type="button" className="btn btn-ghost btn-xs text-slate-600 dark:text-slate-300" onClick={handleReset}>
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <KpiStats kpi={kpi} loading={loading} rangeLabel={RANGE_LABELS[rangePreset] || 'Semua Periode'} />

      {/* Pending Corrections Alert Banner */}
      <AnimatePresence>
        {pendingCorrections.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <AlertOctagon className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                  {pendingCorrections.length} Laporan Salah Input Menunggu Koreksi Admin
                </p>
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  {user?.role === 'Admin'
                    ? 'Silakan tinjau, setujui dengan perubahan data, atau tolak pengajuan koreksi.'
                    : 'Pengajuan koreksi sedang menunggu persetujuan Admin organisasi.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm bg-amber-600 hover:bg-amber-700 text-white border-0 whitespace-nowrap"
              onClick={() => onNavigate('corrections')}
            >
              Tinjau Koreksi
              <ArrowRight className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Recent Transactions Table */}
      <div className="bg-base-100 border border-base-300 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-base-300 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-base-content">Transaksi Terbaru</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">5 aktivitas anggaran terakhir pada periode aktif</p>
          </div>
          <div className="flex items-center gap-2">
            {(user?.role === 'Admin' || user?.role === 'User') && (
              <button
                type="button"
                className="btn btn-primary btn-xs whitespace-nowrap"
                onClick={() => onNavigate('tracker')}
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Input Baru
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-xs text-primary whitespace-nowrap"
              onClick={() => onNavigate('history')}
            >
              Lihat Semua
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-10 w-full" />
            ))}
          </div>
        ) : recentTx.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Belum ada transaksi pada periode ini.</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Ubah filter rentang waktu atau catat transaksi baru.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-sm w-full">
              <thead className="bg-base-200 text-slate-600 dark:text-slate-300 text-xs">
                <tr>
                  <th>Tanggal</th>
                  <th>UUID Transaksi</th>
                  <th>Tipe</th>
                  <th className="text-right">Nominal</th>
                  <th>Penginput</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {recentTx.map((tx) => (
                  <tr key={tx.id} className="hover:bg-base-200/50">
                    <td className="text-xs font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {new Date(tx.transaction_date).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="text-xs font-mono text-slate-500 dark:text-slate-400">{tx.id.slice(0, 8)}...</td>
                    <td className="text-xs font-semibold">
                      <span className={tx.type === 'Pemasukan' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                        {tx.type}
                      </span>
                    </td>
                    <td className="text-xs font-mono font-semibold text-right whitespace-nowrap">
                      {formatIDR(tx.amount)}
                    </td>
                    <td className="text-xs text-slate-700 dark:text-slate-200">{tx.created_by_username || '-'}</td>
                    <td className="text-xs text-slate-600 dark:text-slate-300">
                      {tx.edit_status === 'edited' ? 'Edited' : 'Not Edited'}
                      {tx.correction_status !== 'none' ? ` · ${tx.correction_status}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
