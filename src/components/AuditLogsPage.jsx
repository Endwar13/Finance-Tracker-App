import { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import { formatIDR } from '../utils/financeLogic.js';
import { useToast } from '../context/ToastContext.jsx';

export default function AuditLogsPage() {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState('login'); // 'login' | 'edits'
  const [loading, setLoading] = useState(true);
  const [loginLogs, setLoginLogs] = useState([]);
  const [editLogs, setEditLogs] = useState([]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/api/audit-logs');
      setLoginLogs(res.loginAuditLogs || []);
      setEditLogs(res.transactionEditLogs || []);
    } catch (err) {
      showToast(err.message || 'Gagal memuat audit log.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div className="bg-base-100 border border-base-300 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-base-content">Audit Log &amp; Pemantauan Keamanan</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Seluruh catatan log bersifat permanen (immutable / read-only) dan tidak dapat diubah atau dihapus oleh siapa pun.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
          <Lock className="w-3.5 h-3.5 text-primary" />
          <span>Mode Read-Only Terkunci</span>
        </div>
      </div>

      <div className="bg-base-100 border border-base-300 rounded-xl overflow-hidden">
        <div className="px-6 pt-4 border-b border-base-300">
          <div role="tablist" className="tabs tabs-bordered">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'login'}
              className={`tab font-medium ${activeTab === 'login' ? 'tab-active text-primary font-semibold' : 'text-slate-600 dark:text-slate-300'}`}
              onClick={() => setActiveTab('login')}
            >
              Log Gagal Login ({loginLogs.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'edits'}
              className={`tab font-medium ${activeTab === 'edits' ? 'tab-active text-primary font-semibold' : 'text-slate-600 dark:text-slate-300'}`}
              onClick={() => setActiveTab('edits')}
            >
              Riwayat Perubahan Transaksi ({editLogs.length})
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-12 w-full" />
            ))}
          </div>
        ) : activeTab === 'login' ? (
          loginLogs.length === 0 ? (
            <div className="p-10 text-center space-y-1">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Belum ada insiden gagal login (&gt; 5 percobaan).</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Jika ada akun yang mengalami salah password lebih dari 5 kali berturut-turut, catatan akan muncul di sini.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table table-sm w-full">
                <thead className="bg-base-200 text-slate-600 dark:text-slate-300 text-xs">
                  <tr>
                    <th>Waktu Kejadian</th>
                    <th>Username Dicoba</th>
                    <th>Jumlah Percobaan</th>
                    <th>Notifikasi Email Admin</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {loginLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-base-200/50">
                      <td className="font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {new Date(log.occurred_at).toLocaleString('id-ID', {
                          dateStyle: 'medium',
                          timeStyle: 'medium',
                        })}
                      </td>
                      <td className="text-sm font-medium text-base-content">{log.attempted_username}</td>
                      <td className="font-mono text-xs font-semibold text-red-600 dark:text-red-400">{log.attempt_count}x gagal</td>
                      <td className="text-xs font-semibold">
                        <span className={log.email_notified ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                          {log.email_notified ? 'Terkirim' : 'Gagal / Tertunda'}
                        </span>
                      </td>
                      <td className="text-xs text-slate-500 dark:text-slate-400">{log.email_preview || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : editLogs.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Belum ada riwayat perubahan transaksi yang tercatat.
          </div>
        ) : (
          <div className="divide-y divide-base-300">
            {editLogs.map((log) => (
              <div key={log.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <div>
                    <span className="font-mono text-slate-500 dark:text-slate-400">TX: {log.transaction_id}</span>
                    <span className="mx-2">·</span>
                    <span>
                      Admin: <strong className="text-base-content">{log.edited_by_username}</strong>
                    </span>
                  </div>
                  <span className="font-mono">
                    {new Date(log.edited_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-red-50/70 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 rounded-lg p-3 space-y-1">
                    <p className="font-semibold text-red-800 dark:text-red-300">Sebelum (Old Value)</p>
                    <p className="font-mono">Nominal: {formatIDR(log.old_value?.amount)}</p>
                    <p>Tipe: {log.old_value?.type}</p>
                    <pre className="font-mono text-[11px] whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                      {JSON.stringify(log.old_value?.custom_data || {}, null, 2)}
                    </pre>
                  </div>
                  <div className="bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900/60 rounded-lg p-3 space-y-1">
                    <p className="font-semibold text-emerald-800 dark:text-emerald-300">Sesudah (New Value)</p>
                    <p className="font-mono">Nominal: {formatIDR(log.new_value?.amount)}</p>
                    <p>Tipe: {log.new_value?.type}</p>
                    <pre className="font-mono text-[11px] whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                      {JSON.stringify(log.new_value?.custom_data || {}, null, 2)}
                    </pre>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
