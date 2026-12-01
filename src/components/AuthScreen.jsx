import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Building2, KeyRound, Eye, EyeOff, ShieldCheck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { validatePassword } from '../utils/financeLogic.js';
import { apiRequest } from '../utils/api.js';
import ThemeToggle from './ThemeToggle.jsx';

export default function AuthScreen() {
  const { login, registerOrg } = useAuth();
  const { showToast } = useToast();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [oauthInfo, setOauthInfo] = useState(null);
  const [showPassword, setShowPassword] = useState(false);

  // Login state
  const [loginOrg, setLoginOrg] = useState('');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register state
  const [regOrg, setRegOrg] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!loginOrg.trim() || !loginUsername.trim() || !loginPassword) {
      setErrorMsg('Nama organisasi, username, dan password wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      await login({
        organization_name: loginOrg.trim(),
        username: loginUsername.trim(),
        password: loginPassword,
      });
      showToast(`Selamat datang di ${loginOrg.trim()}.`, 'success');
    } catch (err) {
      setErrorMsg(err.message || 'Login gagal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const pwCheck = validatePassword(regPassword);
    if (!pwCheck.valid) {
      setErrorMsg(pwCheck.error);
      return;
    }
    setSubmitting(true);
    try {
      await registerOrg({
        organization_name: regOrg.trim(),
        username: regUsername.trim(),
        admin_email: regEmail.trim(),
        password: regPassword,
      });
      showToast(`Organisasi "${regOrg.trim()}" berhasil didaftarkan.`, 'success');
    } catch (err) {
      setErrorMsg(err.message || 'Registrasi organisasi gagal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setOauthInfo(null);
    try {
      const data = await apiRequest('/api/auth/google/url?mode=login');
      if (!data.configured) {
        setOauthInfo(data);
        return;
      }
      const popup = window.open(data.url, 'google_oauth_popup', 'width=560,height=680');
      if (!popup) {
        setErrorMsg('Popup diblokir browser. Izinkan popup untuk melanjutkan Sign in with Google.');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Gagal memulai Sign in with Google.');
    }
  };

  const fillDemo = (org, username, password) => {
    setMode('login');
    setErrorMsg('');
    setLoginOrg(org);
    setLoginUsername(username);
    setLoginPassword(password);
  };

  const pwRules = [
    { label: '8–32 karakter', ok: regPassword.length >= 8 && regPassword.length <= 32 },
    { label: 'Mengandung huruf', ok: /[A-Za-z]/.test(regPassword) },
    { label: 'Mengandung angka', ok: /[0-9]/.test(regPassword) },
    { label: 'Karakter unik (!@#$%)', ok: /[^A-Za-z0-9]/.test(regPassword) },
  ];

  return (
    <div className="min-h-screen bg-base-200 flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl w-full mx-auto mb-4 flex justify-end">
        <ThemeToggle showLabel />
      </div>
      <div className="max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Context Panel */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-5 bg-base-100 border border-base-300 rounded-xl p-8 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-lg bg-primary text-primary-content flex items-center justify-center font-display font-bold text-lg">
                K
              </div>
              <div>
                <h1 className="font-display text-xl font-bold text-base-content leading-tight">KasLedger</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">Multi-Tenant Finance Tracker</p>
              </div>
            </div>

            <h2 className="font-display text-2xl font-bold text-base-content leading-snug mb-3 text-balance">
              Pencatatan anggaran organisasi yang transparan dan terkendali.
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
              Kelola arus kas pemasukan dan pengeluaran organisasi Anda dengan pembagian peran Admin, Leader, dan User,
              kolom dinamis, persetujuan koreksi berjejak audit, serta ekspor laporan Excel.
            </p>

            <div className="space-y-3 border-t border-base-300 pt-5 text-sm text-slate-700 dark:text-slate-200">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>Isolasi data per organisasi dan log audit permanen (tidak dapat dihapus).</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Building2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>Skema field tambahan dinamis yang langsung memperbarui formulir transaksi.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <KeyRound className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>Proteksi brute-force otomatis dengan penguncian sementara dan notifikasi email Admin.</span>
              </div>
            </div>
          </div>

          {/* Demo Organization Quick Fill */}
          <div className="mt-8 pt-5 border-t border-base-300">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5">Akun Demo Siap Uji (Klik untuk isi form)</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="btn btn-xs btn-outline border-base-300 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-950/50 hover:text-base-content hover:border-primary justify-start font-normal"
                onClick={() => fillDemo('Nusantara Tech', 'admin', 'Nusantara@2026')}
              >
                Nusantara · Admin
              </button>
              <button
                type="button"
                className="btn btn-xs btn-outline border-base-300 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-950/50 hover:text-base-content hover:border-primary justify-start font-normal"
                onClick={() => fillDemo('Nusantara Tech', 'leader_budi', 'Nusantara@2026')}
              >
                Nusantara · Leader
              </button>
              <button
                type="button"
                className="btn btn-xs btn-outline border-base-300 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-950/50 hover:text-base-content hover:border-primary justify-start font-normal"
                onClick={() => fillDemo('Nusantara Tech', 'staf_siti', 'Nusantara@2026')}
              >
                Nusantara · User
              </button>
              <button
                type="button"
                className="btn btn-xs btn-outline border-base-300 text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-sky-950/50 hover:text-base-content hover:border-primary justify-start font-normal"
                onClick={() => fillDemo('Cahaya Logistik', 'admin', 'Cahaya@2026')}
              >
                Cahaya Logistik · Admin
              </button>
            </div>
          </div>
        </motion.div>

        {/* Right Form Panel */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-7 bg-base-100 border border-base-300 rounded-xl p-6 sm:p-8 flex flex-col justify-center"
        >
          <div role="tablist" className="tabs tabs-boxed bg-base-200 p-1 mb-6">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`tab flex-1 font-medium text-sm ${mode === 'login' ? 'tab-active bg-base-100 text-primary font-semibold' : 'text-slate-600 dark:text-slate-300'}`}
              onClick={() => {
                setMode('login');
                setErrorMsg('');
              }}
            >
              Masuk Akun
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`tab flex-1 font-medium text-sm ${mode === 'register' ? 'tab-active bg-base-100 text-primary font-semibold' : 'text-slate-600 dark:text-slate-300'}`}
              onClick={() => {
                setMode('register');
                setErrorMsg('');
              }}
            >
              Daftar Organisasi Baru
            </button>
          </div>

          {errorMsg && (
            <div role="alert" className="alert alert-error text-white text-sm mb-5 py-3">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {oauthInfo && (
            <div role="alert" className="alert bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-slate-800 dark:text-slate-200 text-xs mb-5 flex flex-col items-start gap-1">
              <p className="font-semibold text-sky-900 dark:text-sky-200">Google OAuth Belum Dikonfigurasi</p>
              <p>{oauthInfo.message}</p>
              <p className="font-mono text-[11px] bg-white dark:bg-base-200 px-2 py-1 rounded border border-sky-200 dark:border-sky-800 break-all">
                Redirect URI: {oauthInfo.redirectUri}
              </p>
            </div>
          )}

          <AnimatePresence mode="wait">
            {mode === 'login' ? (
              <motion.form
                key="login-form"
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 6 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                onSubmit={handleLoginSubmit}
                className="space-y-4"
              >
              <div className="form-control">
                <label htmlFor="login-org" className="label py-1">
                  <span className="label-text font-medium text-slate-700 dark:text-slate-200">Nama Organisasi</span>
                </label>
                <input
                  id="login-org"
                  type="text"
                  className="input input-bordered w-full bg-base-100"
                  placeholder="Contoh: Nusantara Tech"
                  value={loginOrg}
                  onChange={(e) => setLoginOrg(e.target.value)}
                  required
                />
              </div>

              <div className="form-control">
                <label htmlFor="login-username" className="label py-1">
                  <span className="label-text font-medium text-slate-700 dark:text-slate-200">Username</span>
                </label>
                <input
                  id="login-username"
                  type="text"
                  className="input input-bordered w-full bg-base-100"
                  placeholder="Contoh: admin"
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  required
                />
              </div>

              <div className="form-control">
                <label htmlFor="login-password" className="label py-1">
                  <span className="label-text font-medium text-slate-700 dark:text-slate-200">Password</span>
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    className="input input-bordered w-full pr-11 bg-base-100"
                    placeholder="Masukkan password akun"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm btn-square absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" className="btn btn-primary w-full mt-2" disabled={submitting}>
                {submitting && <span className="loading loading-spinner loading-sm" />}
                Masuk ke Dashboard
              </button>

              <div className="divider text-xs text-slate-400 dark:text-slate-500 my-4">atau</div>

              <button
                type="button"
                className="btn btn-outline border-base-300 hover:bg-base-200 hover:text-base-content w-full"
                onClick={handleGoogleSignIn}
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                Sign in with Google
              </button>
            </motion.form>
          ) : (
            <motion.form
              key="register-form"
              initial={{ opacity: 0, x: 6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onSubmit={handleRegisterSubmit}
              className="space-y-4"
            >
              <div className="form-control">
                <label htmlFor="reg-org" className="label py-1">
                  <span className="label-text font-medium text-slate-700 dark:text-slate-200">Nama Organisasi Unik</span>
                </label>
                <input
                  id="reg-org"
                  type="text"
                  className="input input-bordered w-full bg-base-100"
                  placeholder="Contoh: Maju Bersama Sejahtera"
                  value={regOrg}
                  onChange={(e) => setRegOrg(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="form-control">
                  <label htmlFor="reg-username" className="label py-1">
                    <span className="label-text font-medium text-slate-700 dark:text-slate-200">Username Admin</span>
                  </label>
                  <input
                    id="reg-username"
                    type="text"
                    className="input input-bordered w-full bg-base-100"
                    placeholder="Contoh: admin"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    required
                  />
                </div>

                <div className="form-control">
                  <label htmlFor="reg-email" className="label py-1">
                    <span className="label-text font-medium text-slate-700 dark:text-slate-200">Email Admin (Notifikasi Keamanan)</span>
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    className="input input-bordered w-full bg-base-100"
                    placeholder="admin@organisasi.id"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-control">
                <label htmlFor="reg-password" className="label py-1">
                  <span className="label-text font-medium text-slate-700 dark:text-slate-200">Password Admin</span>
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    className="input input-bordered w-full pr-11 bg-base-100"
                    placeholder="8–32 karakter (huruf, angka, simbol)"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm btn-square absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 mt-2.5 text-xs">
                  {pwRules.map((rule) => (
                    <div
                      key={rule.label}
                      className={`flex items-center gap-1.5 ${rule.ok ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}`}
                    >
                      <CheckCircle2 className={`w-3.5 h-3.5 ${rule.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-300 dark:text-slate-600'}`} />
                      <span>{rule.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <button type="submit" className="btn btn-primary w-full mt-2" disabled={submitting}>
                {submitting && <span className="loading loading-spinner loading-sm" />}
                Daftarkan Organisasi &amp; Akun Admin
              </button>
            </motion.form>
          )}
          </AnimatePresence>
        </motion.div>
      </div>
    </div>
  );
}
