// Laporan mutasi satu sumber dana: saldo awal, baris berurutan dengan saldo berjalan, saldo akhir. Murni (tanpa database) agar mudah diuji.
import type { Movement } from './reconcile.ts'

export type MutasiRow = { id: string; date: string | null; src: Movement['src']; label: string; in: number; out: number; balance: number }
export type Mutasi = { opening: number; totalIn: number; totalOut: number; closing: number; rows: MutasiRow[] }

/**
 * `opening0` = saldo awal sumber dana saat dibuat (kartu kredit: negatif dari terpakai awal).
 * Gerakan yang belum berlaku (tanggal setelah hari ini) tidak dihitung, sama seperti saldo di halaman Sumber dana.
 * Gerakan tanpa tanggal (pemasukan tanpa tgl, setoran tabungan) dihitung sejak awal bulannya.
 */
export function buildMutasi(opening0: number, moves: Movement[], ym: string, today: { ym: string; iso: string }): Mutasi {
  const key = (m: Movement) => m.date ?? `${m.ym}-01`
  const signed = (m: Movement) => (m.direction === 'in' ? m.amount : -m.amount)
  const counted = moves.filter((m) => (m.date ? m.date <= today.iso : m.ym <= today.ym)).sort((a, b) => key(a).localeCompare(key(b)))
  const start = `${ym}-01`, end = `${ym}-31`
  let bal = opening0
  for (const m of counted) if (key(m) < start) bal += signed(m)
  const opening = bal
  const rows: MutasiRow[] = []
  let totalIn = 0, totalOut = 0
  for (const m of counted) {
    if (key(m) < start || key(m) > end) continue
    bal += signed(m)
    if (m.direction === 'in') totalIn += m.amount; else totalOut += m.amount
    rows.push({ id: m.id, date: m.date, src: m.src, label: m.label, in: m.direction === 'in' ? m.amount : 0, out: m.direction === 'out' ? m.amount : 0, balance: bal })
  }
  return { opening, totalIn, totalOut, closing: bal, rows }
}
