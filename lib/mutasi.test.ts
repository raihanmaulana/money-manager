import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMutasi } from './mutasi.ts'
import type { Movement } from './reconcile.ts'

const mv = (id: string, date: string | null, ym: string, direction: 'in' | 'out', amount: number): Movement => ({ id, src: 'catatan', date, ym, direction, amount, label: id })
const today = { ym: '2026-11', iso: '2026-11-20' }

test('saldo awal, masuk, keluar, dan saldo akhir', () => {
  const m = buildMutasi(1_000_000, [
    mv('lama', '2026-10-15', '2026-10', 'out', 100_000),
    mv('a', '2026-11-02', '2026-11', 'out', 50_000),
    mv('b', '2026-11-01', '2026-11', 'in', 200_000),
    mv('nanti', '2026-11-25', '2026-11', 'in', 999_000), // belum berlaku
    mv('desember', '2026-12-01', '2026-12', 'out', 1),
  ], '2026-11', today)
  assert.equal(m.opening, 900_000)
  assert.deepEqual(m.rows.map((r) => r.id), ['b', 'a'])
  assert.equal(m.totalIn, 200_000)
  assert.equal(m.totalOut, 50_000)
  assert.equal(m.closing, 1_050_000)
  assert.deepEqual(m.rows.map((r) => r.balance), [1_100_000, 1_050_000])
})

test('gerakan tanpa tanggal dihitung sejak awal bulannya', () => {
  const m = buildMutasi(0, [mv('gaji', null, '2026-11', 'in', 5_000_000), mv('x', '2026-11-03', '2026-11', 'out', 1_000)], '2026-11', today)
  assert.deepEqual(m.rows.map((r) => r.id), ['gaji', 'x'])
  assert.equal(m.closing, 4_999_000)
})

test('bulan lalu tidak menyertakan gerakan bulan ini', () => {
  const m = buildMutasi(500, [mv('a', '2026-10-05', '2026-10', 'in', 100), mv('b', '2026-11-05', '2026-11', 'in', 100)], '2026-10', today)
  assert.equal(m.opening, 500)
  assert.equal(m.closing, 600)
})
