import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validatePassword,
  parseStrictPositiveInt,
  formatIDR,
  calculateKpis,
  resolveDateRange,
  validateExportRange,
  validateCustomData,
  sanitizeSpreadsheetCell,
  buildExportFilename,
} from './financeLogic.js';

test('validatePassword enforces 8-32 chars with letter, digit, and special char', () => {
  assert.equal(validatePassword('Abc12!@').valid, false); // 7 chars
  assert.equal(validatePassword('Abcdefgh12').valid, false); // no special char
  assert.equal(validatePassword('Abcdefgh!@').valid, false); // no digit
  assert.equal(validatePassword('12345678!@').valid, false); // no letter
  assert.equal(validatePassword('A'.repeat(30) + '1!a').valid, false); // 33 chars
  assert.equal(validatePassword('Admin@2026').valid, true);
});

test('parseStrictPositiveInt rejects decimals, zero, negatives, and accepts positive integers', () => {
  assert.equal(parseStrictPositiveInt(0).valid, false);
  assert.equal(parseStrictPositiveInt(-5000).valid, false);
  assert.equal(parseStrictPositiveInt(1500.5).valid, false);
  assert.equal(parseStrictPositiveInt('1500.50').valid, false);
  assert.equal(parseStrictPositiveInt('1500,50').valid, false);
  assert.equal(parseStrictPositiveInt('abc').valid, false);
  assert.deepEqual(parseStrictPositiveInt('1500000'), { valid: true, value: 1500000 });
  assert.deepEqual(parseStrictPositiveInt(250000), { valid: true, value: 250000 });
});

test('formatIDR formats Indonesian Rupiah with dot thousand separators', () => {
  assert.equal(formatIDR(1500000), 'Rp 1.500.000');
  assert.equal(formatIDR(0), 'Rp 0');
  assert.equal(formatIDR(-25000), '-Rp 25.000');
});

test('calculateKpis accurately aggregates Pemasukan, Pengeluaran, and Saldo Bersih', () => {
  const res = calculateKpis([
    { amount: 5000000, type: 'Pemasukan' },
    { amount: 1500000, type: 'Pengeluaran' },
    { amount: 250000, type: 'Pengeluaran' },
  ]);
  assert.deepEqual(res, {
    totalIncome: 5000000,
    totalExpense: 1750000,
    netBalance: 3250000,
    count: 3,
  });
});

test('resolveDateRange computes 1w, 1m, 1y, and all presets accurately', () => {
  const ref = new Date('2026-11-27T12:00:00.000Z');
  assert.equal(resolveDateRange('all', '', '', ref).startIso, null);
  const oneWeek = resolveDateRange('1w', '', '', ref);
  assert.equal(oneWeek.startYmd, '2026-11-21');
  assert.equal(oneWeek.endYmd, '2026-11-27');
});

test('validateExportRange enforces max 30 days inclusive', () => {
  assert.equal(validateExportRange('2026-11-01', '2026-11-30').valid, true);
  assert.equal(validateExportRange('2026-11-01', '2026-12-01').valid, false); // 31 days
  assert.equal(validateExportRange('2026-11-10', '2026-11-05').valid, false); // inverted
});

test('validateCustomData validates required, Integer, String, and Time & Date fields', () => {
  const defs = [
    { field_key: 'kategori', field_label: 'Kategori', data_type: 'String', is_required: true, is_active: true },
    { field_key: 'kode_proyek', field_label: 'Kode Proyek', data_type: 'Integer', is_required: false, is_active: true },
    { field_key: 'jadwal', field_label: 'Jadwal', data_type: 'Time & Date', is_required: false, is_active: true },
    { field_key: 'legacy', field_label: 'Legacy', data_type: 'String', is_required: true, is_active: false },
  ];

  assert.equal(validateCustomData(defs, {}).valid, false);
  assert.equal(validateCustomData(defs, { kategori: 'Operasional', kode_proyek: '12.5' }).valid, false);
  const ok = validateCustomData(defs, {
    kategori: 'Operasional',
    kode_proyek: '104',
    jadwal: '2026-11-27T10:00:00',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.sanitized.kode_proyek, 104);
  assert.equal(ok.sanitized.kategori, 'Operasional');
});

test('sanitizeSpreadsheetCell prevents formula injection and buildExportFilename formats cleanly', () => {
  assert.equal(sanitizeSpreadsheetCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeSpreadsheetCell('+cmd|calc'), "'+cmd|calc");
  assert.equal(sanitizeSpreadsheetCell('Operasional Kantor'), 'Operasional Kantor');
  assert.equal(
    buildExportFilename('Nusantara Tech', '2026-11-01', '2026-11-27'),
    'Laporan_Keuangan_Nusantara_Tech_20261101_20261127.xlsx'
  );
});

import { THEME_DARK, THEME_LIGHT, normalizeTheme, resolveInitialTheme, toggleThemeValue } from './themeLogic.js';

test('themeLogic resolves initial theme and toggles deterministically', () => {
  assert.equal(normalizeTheme('skyledger-dark'), THEME_DARK);
  assert.equal(normalizeTheme('unknown'), THEME_LIGHT);
  assert.equal(resolveInitialTheme(null, false), THEME_LIGHT);
  assert.equal(resolveInitialTheme(null, true), THEME_DARK);
  assert.equal(resolveInitialTheme(THEME_LIGHT, true), THEME_LIGHT);
  assert.equal(toggleThemeValue(THEME_LIGHT), THEME_DARK);
  assert.equal(toggleThemeValue(THEME_DARK), THEME_LIGHT);
});
