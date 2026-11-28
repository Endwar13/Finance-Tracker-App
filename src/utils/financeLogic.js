/**
 * Pure domain logic for Finance Tracker (shared between backend, frontend, and unit tests).
 */

export const MAX_EXPORT_DAYS = 30;
export const LOCKOUT_THRESHOLD = 5; // > 5 failed attempts triggers lock (on 6th failed attempt)
export const LOCKOUT_MINUTES = 15;

/**
 * Validates password complexity:
 * - 8 to 32 characters
 * - Contains at least one letter, one digit, and one special character
 * @param {unknown} password
 * @returns {{ valid: boolean, error?: string }}
 */
export function validatePassword(password) {
  if (typeof password !== 'string') {
    return { valid: false, error: 'Password wajib diisi.' };
  }
  if (password.length < 8 || password.length > 32) {
    return { valid: false, error: 'Password harus terdiri dari 8 hingga 32 karakter.' };
  }
  if (!/[A-Za-z]/.test(password)) {
    return { valid: false, error: 'Password harus mengandung minimal satu huruf.' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, error: 'Password harus mengandung minimal satu angka.' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, error: 'Password harus mengandung minimal satu karakter unik/simbol (contoh: !@#$%).' };
  }
  return { valid: true };
}

/**
 * Strictly parses a positive integer nominal (rejects floats, decimals, <= 0, scientific notation).
 * @param {unknown} rawValue
 * @returns {{ valid: boolean, value?: number, error?: string }}
 */
export function parseStrictPositiveInt(rawValue) {
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return { valid: false, error: 'Nominal wajib diisi.' };
  }

  if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue) || !Number.isInteger(rawValue) || !Number.isSafeInteger(rawValue)) {
      return { valid: false, error: 'Nominal harus berupa bilangan bulat (tanpa desimal/pecahan).' };
    }
    if (rawValue <= 0) {
      return { valid: false, error: 'Nominal harus lebih besar dari 0.' };
    }
    return { valid: true, value: rawValue };
  }

  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      return { valid: false, error: 'Nominal wajib diisi.' };
    }
    // Reject decimal separators or non-digit characters (allow stripping thousand dots ONLY if user didn't type decimal? No, strict digits-only in raw API, or clean integer string!)
    if (!/^-?\d+$/.test(trimmed)) {
      return { valid: false, error: 'Nominal harus berupa bilangan bulat positif tanpa desimal (contoh: 1500000).' };
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      return { valid: false, error: 'Nominal harus berupa bilangan bulat lebih dari 0.' };
    }
    return { valid: true, value: parsed };
  }

  return { valid: false, error: 'Format nominal tidak valid.' };
}

/**
 * Formats integer nominal into Indonesian Rupiah display: Rp 1.500.000
 * @param {number} amount
 * @returns {string}
 */
export function formatIDR(amount) {
  const num = Number(amount || 0);
  const absFormatted = Math.abs(Math.trunc(num))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return num < 0 ? `-Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

/**
 * Computes KPI totals from a list of transactions.
 * @param {Array<{ amount: number, type: string }>} transactions
 * @returns {{ totalIncome: number, totalExpense: number, netBalance: number, count: number }}
 */
export function calculateKpis(transactions) {
  let totalIncome = 0;
  let totalExpense = 0;

  for (const tx of transactions || []) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'Pemasukan') {
      totalIncome += amt;
    } else if (tx.type === 'Pengeluaran') {
      totalExpense += amt;
    }
  }

  return {
    totalIncome,
    totalExpense,
    netBalance: totalIncome - totalExpense,
    count: (transactions || []).length,
  };
}

/**
 * Resolves timeframe preset ('all' | '1w' | '1m' | '1y' | 'custom') into ISO date bounds.
 * @param {string} preset
 * @param {string} [customStart] YYYY-MM-DD
 * @param {string} [customEnd] YYYY-MM-DD
 * @param {Date} [nowRef]
 * @returns {{ startIso: string | null, endIso: string | null, startYmd: string | null, endYmd: string | null }}
 */
export function resolveDateRange(preset, customStart, customEnd, nowRef = new Date()) {
  if (!preset || preset === 'all') {
    return { startIso: null, endIso: null, startYmd: null, endYmd: null };
  }

  const end = new Date(nowRef);
  end.setHours(23, 59, 59, 999);

  if (preset === 'custom') {
    const startIso = customStart ? new Date(`${customStart}T00:00:00.000`).toISOString() : null;
    const endIso = customEnd ? new Date(`${customEnd}T23:59:59.999`).toISOString() : null;
    return {
      startIso,
      endIso,
      startYmd: customStart || null,
      endYmd: customEnd || null,
    };
  }

  const start = new Date(nowRef);
  if (preset === '1w') {
    start.setDate(start.getDate() - 6);
  } else if (preset === '1m') {
    start.setDate(start.getDate() - 29);
  } else if (preset === '1y') {
    start.setFullYear(start.getFullYear() - 1);
    start.setDate(start.getDate() + 1);
  } else {
    return { startIso: null, endIso: null, startYmd: null, endYmd: null };
  }
  start.setHours(0, 0, 0, 0);

  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    startYmd: toYmd(start),
    endYmd: toYmd(end),
  };
}

/**
 * @param {Date} date
 * @returns {string} YYYY-MM-DD
 */
export function toYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Calculates inclusive calendar days between two YYYY-MM-DD dates.
 * @param {string} startYmd
 * @param {string} endYmd
 * @returns {number}
 */
export function daysBetweenInclusive(startYmd, endYmd) {
  if (!startYmd || !endYmd) return Infinity;
  const start = new Date(`${startYmd}T00:00:00Z`);
  const end = new Date(`${endYmd}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return Infinity;
  const diffMs = end.getTime() - start.getTime();
  return Math.floor(diffMs / 86400000) + 1;
}

/**
 * Validates that an export date range is valid and <= 30 days inclusive.
 * @param {string} startYmd
 * @param {string} endYmd
 * @returns {{ valid: boolean, days?: number, error?: string }}
 */
export function validateExportRange(startYmd, endYmd) {
  if (!startYmd || !endYmd) {
    return { valid: false, error: 'Tanggal mulai dan tanggal akhir ekspor wajib diisi.' };
  }
  const days = daysBetweenInclusive(startYmd, endYmd);
  if (!Number.isFinite(days)) {
    return { valid: false, error: 'Format tanggal ekspor tidak valid.' };
  }
  if (days < 1) {
    return { valid: false, error: 'Tanggal akhir harus sama atau setelah tanggal mulai.' };
  }
  if (days > MAX_EXPORT_DAYS) {
    return { valid: false, days, error: `Rentang ekspor maksimal ${MAX_EXPORT_DAYS} hari (saat ini ${days} hari).` };
  }
  return { valid: true, days };
}

/**
 * Converts a field label to a safe snake_case field_key.
 * @param {string} label
 * @returns {string}
 */
export function slugifyFieldKey(label) {
  return String(label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

/**
 * Validates dynamic custom_data values against active custom field definitions.
 * @param {Array<{ field_key: string, field_label: string, data_type: string, is_required: boolean, is_active: boolean }>} definitions
 * @param {Record<string, unknown>} rawInput
 * @returns {{ valid: boolean, sanitized: Record<string, string | number>, error?: string }}
 */
export function validateCustomData(definitions, rawInput = {}) {
  const sanitized = {};
  const input = rawInput && typeof rawInput === 'object' ? rawInput : {};

  for (const field of definitions || []) {
    if (!field.is_active) continue;
    const rawVal = input[field.field_key];
    const isEmpty = rawVal === undefined || rawVal === null || String(rawVal).trim() === '';

    if (isEmpty) {
      if (field.is_required) {
        return { valid: false, sanitized, error: `Field "${field.field_label}" wajib diisi.` };
      }
      continue;
    }

    if (field.data_type === 'Integer') {
      const str = String(rawVal).trim();
      if (!/^-?\d+$/.test(str)) {
        return { valid: false, sanitized, error: `Field "${field.field_label}" harus berupa bilangan bulat.` };
      }
      const num = Number(str);
      if (!Number.isSafeInteger(num)) {
        return { valid: false, sanitized, error: `Field "${field.field_label}" melebihi batas integer aman.` };
      }
      sanitized[field.field_key] = num;
    } else if (field.data_type === 'Time & Date') {
      const dt = new Date(String(rawVal));
      if (Number.isNaN(dt.getTime())) {
        return { valid: false, sanitized, error: `Field "${field.field_label}" harus berupa tanggal & waktu yang valid.` };
      }
      sanitized[field.field_key] = dt.toISOString();
    } else {
      sanitized[field.field_key] = String(rawVal).trim().slice(0, 500);
    }
  }

  return { valid: true, sanitized };
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) for string cells.
 * @param {unknown} val
 * @returns {string}
 */
export function sanitizeSpreadsheetCell(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Builds export filename: Laporan_Keuangan_[NamaOrganisasi]_[YYYYMMDD]_[YYYYMMDD].xlsx
 * @param {string} orgName
 * @param {string} startYmd
 * @param {string} endYmd
 * @returns {string}
 */
export function buildExportFilename(orgName, startYmd, endYmd) {
  const safeOrg = String(orgName || 'Organisasi')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Organisasi';
  const s = String(startYmd || '').replace(/-/g, '');
  const e = String(endYmd || '').replace(/-/g, '');
  return `Laporan_Keuangan_${safeOrg}_${s}_${e}.xlsx`;
}
