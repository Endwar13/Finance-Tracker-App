import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Check, X } from 'lucide-react';
import { apiRequest } from '../utils/api.js';
import { useToast } from '../context/ToastContext.jsx';

export default function CustomFieldsPage() {
  const { showToast } = useToast();
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);

  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState('String');
  const [newRequired, setNewRequired] = useState(false);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editLabel, setEditLabel] = useState('');

  const loadFields = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/api/custom-fields');
      setFields(res.fields || []);
    } catch (err) {
      showToast(err.message || 'Gagal memuat definisi custom field.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadFields();
  }, [loadFields]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (newLabel.trim().length < 2) {
      showToast('Nama field minimal 2 karakter.', 'error');
      return;
    }
    setCreating(true);
    try {
      await apiRequest('/api/custom-fields', {
        method: 'POST',
        body: {
          field_label: newLabel.trim(),
          data_type: newType,
          is_required: newRequired,
        },
      });
      setNewLabel('');
      setNewType('String');
      setNewRequired(false);
      showToast('Custom field baru ditambahkan ke skema organisasi.', 'success');
      loadFields();
    } catch (err) {
      showToast(err.message || 'Gagal menambahkan custom field.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (field, patch) => {
    try {
      await apiRequest(`/api/custom-fields/${field.id}`, {
        method: 'PATCH',
        body: patch,
      });
      showToast('Skema custom field diperbarui.', 'success');
      loadFields();
    } catch (err) {
      showToast(err.message || 'Gagal memperbarui custom field.', 'error');
    }
  };

  const handleSaveLabel = async (field) => {
    if (editLabel.trim().length < 2) {
      showToast('Label minimal 2 karakter.', 'error');
      return;
    }
    await handleToggle(field, { field_label: editLabel.trim() });
    setEditingId(null);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Create Custom Field Form */}
      <div className="lg:col-span-4 bg-base-100 border border-base-300 rounded-xl p-6">
        <h2 className="font-display text-base font-bold text-base-content mb-1">Tambah Field Dinamis</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
          Field aktif otomatis tampil pada formulir Catat Transaksi dan disimpan ke kolom JSONB.
        </p>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="form-control">
            <label htmlFor="cf-new-label" className="label py-1">
              <span className="label-text text-xs font-medium text-slate-700 dark:text-slate-200">Nama Field</span>
            </label>
            <input
              id="cf-new-label"
              type="text"
              className="input input-bordered input-sm bg-base-100"
              placeholder="Contoh: Nomor Invoice"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              required
            />
          </div>

          <div className="form-control">
            <label htmlFor="cf-new-type" className="label py-1">
              <span className="label-text text-xs font-medium text-slate-700 dark:text-slate-200">Tipe Data</span>
            </label>
            <select
              id="cf-new-type"
              className="select select-bordered select-sm bg-base-100"
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
            >
              <option value="String">String (Teks)</option>
              <option value="Integer">Integer (Bilangan Bulat)</option>
              <option value="Time & Date">Time &amp; Date (Tanggal &amp; Waktu)</option>
            </select>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer py-1">
            <input
              type="checkbox"
              className="checkbox checkbox-primary checkbox-sm"
              checked={newRequired}
              onChange={(e) => setNewRequired(e.target.checked)}
            />
            <span className="text-sm text-slate-700 dark:text-slate-200">Wajib diisi saat input transaksi</span>
          </label>

          <button type="submit" className="btn btn-primary btn-sm w-full" disabled={creating}>
            {creating ? <span className="loading loading-spinner loading-xs" /> : <Plus className="w-4 h-4" />}
            Tambahkan Field
          </button>
        </form>
      </div>

      {/* Existing Custom Fields Table */}
      <div className="lg:col-span-8 bg-base-100 border border-base-300 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-base-300">
          <h2 className="font-display text-base font-bold text-base-content">Daftar Skema Field Organisasi</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Field yang dinonaktifkan tidak muncul pada input baru, namun nilai historisnya tetap aman pada riwayat transaksi lama.
          </p>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-10 w-full" />
            ))}
          </div>
        ) : fields.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">Belum ada custom field yang dibuat.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-sm w-full">
              <thead className="bg-base-200 text-slate-600 dark:text-slate-300 text-xs">
                <tr>
                  <th>Nama Field</th>
                  <th>Key</th>
                  <th>Tipe Data</th>
                  <th>Wajib</th>
                  <th>Status</th>
                  <th className="text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {fields.map((f) => (
                  <tr key={f.id} className="hover:bg-base-200/50">
                    <td>
                      {editingId === f.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            aria-label="Edit nama field"
                            className="input input-bordered input-xs bg-base-100 w-36"
                            value={editLabel}
                            onChange={(e) => setEditLabel(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-xs btn-square"
                            aria-label="Simpan nama field"
                            onClick={() => handleSaveLabel(f)}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs btn-square"
                            aria-label="Batal edit nama field"
                            onClick={() => setEditingId(null)}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="font-medium text-sm text-base-content">{f.field_label}</span>
                      )}
                    </td>
                    <td className="font-mono text-xs text-slate-500 dark:text-slate-400">{f.field_key}</td>
                    <td className="text-xs text-slate-700 dark:text-slate-200">{f.data_type}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => handleToggle(f, { is_required: !f.is_required })}
                      >
                        {f.is_required ? 'Wajib' : 'Opsional'}
                      </button>
                    </td>
                    <td className="text-xs font-semibold">
                      <span className={f.is_active ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
                        {f.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="text-right whitespace-nowrap space-x-1">
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        aria-label={`Ubah label ${f.field_label}`}
                        onClick={() => {
                          setEditingId(f.id);
                          setEditLabel(f.field_label);
                        }}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        className={`btn btn-xs ${
                          f.is_active
                            ? 'btn-outline border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                            : 'btn-outline border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-400'
                        }`}
                        onClick={() => handleToggle(f, { is_active: !f.is_active })}
                      >
                        {f.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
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
