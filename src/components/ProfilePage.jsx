import { useState } from 'react';
import { Link2, Unlink, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiRequest } from '../utils/api.js';

export default function ProfilePage() {
  const { user, refreshSession } = useAuth();
  const { showToast } = useToast();
  const [oauthInfo, setOauthInfo] = useState(null);
  const [busy, setBusy] = useState(false);

  const handleLinkGoogle = async () => {
    setOauthInfo(null);
    setBusy(true);
    try {
      const data = await apiRequest('/api/auth/google/url?mode=link');
      if (!data.configured) {
        setOauthInfo(data);
        return;
      }
      const popup = window.open(data.url, 'google_link_popup', 'width=560,height=680');
      if (!popup) {
        showToast('Popup diblokir browser. Izinkan popup untuk menautkan akun Google.', 'error');
      }
    } catch (err) {
      showToast(err.message || 'Gagal memulai penautan Google.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlinkGoogle = async () => {
    setBusy(true);
    try {
      await apiRequest('/api/auth/google/unlink', { method: 'POST' });
      await refreshSession();
      showToast('Tautan akun Google dilepaskan.', 'info');
    } catch (err) {
      showToast(err.message || 'Gagal melepaskan tautan Google.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="bg-base-100 border border-base-300 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-base-content">Informasi Akun &amp; Organisasi</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm border-t border-base-300 pt-4">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Organisasi</p>
            <p className="font-semibold text-base-content mt-0.5">{user?.organization_name}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Username</p>
            <p className="font-semibold text-base-content mt-0.5">{user?.username}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Role</p>
            <p className="font-semibold text-primary mt-0.5">{user?.role}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Email Admin Organisasi</p>
            <p className="font-mono text-xs text-slate-700 dark:text-slate-200 mt-1">{user?.admin_email || '-'}</p>
          </div>
        </div>
      </div>

      <div className="bg-base-100 border border-base-300 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-bold text-base-content">Penautan Akun Google (OAuth)</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Tautkan akun Google Anda agar dapat langsung login menggunakan tombol Sign in with Google di halaman masuk.
          </p>
        </div>

        {user?.google_email ? (
          <div className="flex flex-wrap items-center justify-between gap-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-lg p-4">
            <div className="flex items-center gap-2.5 text-sm text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Tertaut ke <strong className="font-mono text-xs">{user.google_email}</strong>
              </span>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
              disabled={busy}
              onClick={handleUnlinkGoogle}
            >
              <Unlink className="w-4 h-4" />
              Putuskan Tautan
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <button type="button" className="btn btn-outline border-base-300 btn-sm" disabled={busy} onClick={handleLinkGoogle}>
              <Link2 className="w-4 h-4" />
              Tautkan Akun Google
            </button>

            {oauthInfo && (
              <div role="alert" className="alert bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-slate-800 dark:text-slate-200 text-xs flex flex-col items-start gap-1">
                <p className="font-semibold text-sky-900 dark:text-sky-200">Google OAuth Belum Dikonfigurasi</p>
                <p>{oauthInfo.message}</p>
                <p className="font-mono text-[11px] bg-white dark:bg-base-200 px-2 py-1 rounded border border-sky-200 dark:border-sky-800 break-all">
                  Redirect URI: {oauthInfo.redirectUri}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
