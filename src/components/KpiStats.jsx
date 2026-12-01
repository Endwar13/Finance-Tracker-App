import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react';
import { motion } from 'motion/react';
import { formatIDR } from '../utils/financeLogic.js';

export default function KpiStats({ kpi, loading, rangeLabel = 'Semua Periode' }) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4" data-testid="kpi-loading">
        {[1, 2, 3].map((idx) => (
          <div key={idx} className="bg-base-100 border border-base-300 rounded-xl p-5 space-y-3">
            <div className="skeleton h-4 w-32" />
            <div className="skeleton h-8 w-48" />
            <div className="skeleton h-3 w-24" />
          </div>
        ))}
      </div>
    );
  }

  const totalIncome = kpi?.totalIncome || 0;
  const totalExpense = kpi?.totalExpense || 0;
  const netBalance = kpi?.netBalance || 0;
  const count = kpi?.count || 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="stats stats-vertical lg:stats-horizontal w-full bg-base-100 border border-base-300 rounded-xl"
      data-testid="kpi-stats"
    >
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: 0.02, ease: [0.16, 1, 0.3, 1] }}
        className="stat px-6 py-5"
      >
        <div className="stat-figure text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 p-2.5 rounded-lg">
          <ArrowDownLeft className="w-5 h-5" />
        </div>
        <div className="stat-title text-slate-600 dark:text-slate-300 font-medium text-xs">Total Pemasukan</div>
        <div className="stat-value text-emerald-700 dark:text-emerald-400 font-mono text-2xl sm:text-3xl font-bold mt-1" data-testid="kpi-income">
          {formatIDR(totalIncome)}
        </div>
        <div className="stat-desc text-slate-500 dark:text-slate-400 mt-1 text-xs">
          Periode: {rangeLabel}
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
        className="stat px-6 py-5"
      >
        <div className="stat-figure text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 p-2.5 rounded-lg">
          <ArrowUpRight className="w-5 h-5" />
        </div>
        <div className="stat-title text-slate-600 dark:text-slate-300 font-medium text-xs">Total Pengeluaran</div>
        <div className="stat-value text-red-600 dark:text-red-400 font-mono text-2xl sm:text-3xl font-bold mt-1" data-testid="kpi-expense">
          {formatIDR(totalExpense)}
        </div>
        <div className="stat-desc text-slate-500 dark:text-slate-400 mt-1 text-xs">
          Periode: {rangeLabel}
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
        className="stat px-6 py-5"
      >
        <div className="stat-figure text-primary bg-sky-50 dark:bg-sky-950/50 p-2.5 rounded-lg">
          <Wallet className="w-5 h-5" />
        </div>
        <div className="stat-title text-slate-600 dark:text-slate-300 font-medium text-xs">Saldo Bersih (Selisih)</div>
        <div
          className={`stat-value font-mono text-2xl sm:text-3xl font-bold mt-1 ${
            netBalance >= 0 ? 'text-primary' : 'text-red-600 dark:text-red-400'
          }`}
          data-testid="kpi-balance"
        >
          {formatIDR(netBalance)}
        </div>
        <div className="stat-desc text-slate-500 dark:text-slate-400 mt-1 text-xs">
          {count} transaksi tercatat
        </div>
      </motion.div>
    </motion.div>
  );
}
