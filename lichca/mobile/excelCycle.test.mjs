import test from 'node:test';
import assert from 'node:assert/strict';
import { validateExcelCycleHeaders, validateExcelIdentityHeaders } from './excelCycle.ts';
import { validatePdfPeriod } from './pdfRoster.ts';

function cycleDates(periodStart) {
  const [year, month, day] = periodStart.split('-').map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  const end = new Date(Date.UTC(year, month, 20));
  const result = [];
  while (cursor <= end) {
    result.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

test('validates 28, 29 (leap February), 30 and 31-day cycles', () => {
  for (const [start, expectedCount] of [['2027-02-21', 28], ['2028-02-21', 29], ['2026-11-21', 30], ['2026-12-21', 31]]) {
    const dates = cycleDates(start);
    assert.equal(dates.length, expectedCount);
    assert.equal(validateExcelCycleHeaders(dates, dates), '');
  }
});

test('accepts legacy day/month and day-only headers in exact order', () => {
  const dates = cycleDates('2028-02-21');
  assert.equal(validateExcelCycleHeaders(dates.map(date => `${date.slice(8, 10)}/${date.slice(5, 7)}`), dates), '');
  assert.equal(validateExcelCycleHeaders(dates.map(date => Number(date.slice(8, 10))), dates), '');
});

test('rejects missing, excess, reordered and wrong-period date columns', () => {
  const dates = cycleDates('2028-02-21');
  assert.match(validateExcelCycleHeaders(dates.slice(0, -1), dates), /29 ngày/);
  assert.match(validateExcelCycleHeaders([...dates, '2028-03-21'], dates), /29 ngày/);
  const reordered = [...dates];
  [reordered[2], reordered[3]] = [reordered[3], reordered[2]];
  assert.match(validateExcelCycleHeaders(reordered, dates), /không khớp/);
  const wrongYear = [...dates];
  wrongYear[0] = '2027-02-21';
  assert.match(validateExcelCycleHeaders(wrongYear, dates), /không khớp/);
});

test('requires employee identity headings in the expected order', () => {
  assert.equal(validateExcelIdentityHeaders(['eid', 'name', 'department']), '');
  assert.equal(validateExcelIdentityHeaders(['Mã nhân viên', 'Họ và tên', 'Bộ phận']), '');
  assert.match(validateExcelIdentityHeaders(['name', 'eid', 'department']), /Cột 1/);
});

test('PDF validator accepts all cycle lengths, including leap February, and blocks day-column errors', () => {
  for (const [start, expectedCount] of [['2027-02-21', 28], ['2028-02-21', 29], ['2026-11-21', 30], ['2026-12-21', 31]]) {
    const dates = cycleDates(start);
    const days = dates.map(date => Number(date.slice(-2)));
    assert.equal(days.length, expectedCount);
    assert.equal(validatePdfPeriod(start, days), '');
    assert.match(validatePdfPeriod(start, days.slice(0, -1)), /ngày/);
    assert.match(validatePdfPeriod(start, [...days, 21]), /ngày/);
    const reordered = [...days];
    [reordered[2], reordered[3]] = [reordered[3], reordered[2]];
    assert.match(validatePdfPeriod(start, reordered), /không khớp/);
  }
});
