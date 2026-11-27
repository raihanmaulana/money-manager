import Link from 'next/link'
import { rp, ymLabel } from '@/lib/calc'
import { isCreditKind, type Pocket } from '@/lib/types'
import type { Mutasi } from '@/lib/mutasi'

const SRC: Record<string, string> = { catatan: 'Catatan', tagihan: 'Tagihan', pindah: 'Pindah dana', hutang: 'Hutang', pemasukan: 'Pemasukan', kartu: 'Bayar kartu', cashback: 'Cashback', tabungan: 'Tabungan', penyesuaian: 'Penyesuaian' }
const tgl = (iso: string) => `${Number(iso.slice(8))}/${iso.slice(5, 7)}`

/** Pilihan sumber dana di halaman Laporan: "Semua" = laporan bulanan biasa, sumber dana = mutasi seperti rekening koran. */
export function PocketFilter({ pockets, selected }: { pockets: Pocket[]; selected: string | null }) {
  if (!pockets.length) return null
  return (
    <nav className="rpt-filter no-print" aria-label="Filter laporan menurut sumber dana">
      <span className="meta">Tampilkan</span>
      <Link href="/dashboard/laporan" className={`rpt-pill${!selected ? ' on' : ''}`} aria-current={!selected ? 'page' : undefined}>Semua</Link>
      {pockets.map((p) => (
        <Link key={p.id} href={`/dashboard/laporan?s=${p.id}`} className={`rpt-pill${selected === p.id ? ' on' : ''}`} aria-current={selected === p.id ? 'page' : undefined}>{p.name}</Link>
      ))}
    </nav>
  )
}

export function MutasiReport({ pocket, mutasi, ym, nama, printed }: { pocket: Pocket; mutasi: Mutasi | null; ym: string; nama: string; printed: string }) {
  const credit = isCreditKind(pocket.kind)
  // Kartu kredit: saldo disimpan sebagai −terpakai, ditampilkan sebagai terpakai
  const sh = (n: number) => rp(credit ? -n : n)
  return (
    <article className="report">
      <header className="rpt-head">
        <div>
          <p className="rpt-brand">Arus · Money Manager</p>
          <h1>Mutasi {pocket.name}</h1>
          <p className="rpt-period">{ymLabel(ym)}</p>
        </div>
        <dl className="rpt-meta">
          <div><dt>Disusun untuk</dt><dd>{nama}</dd></div>
          <div><dt>Dicetak</dt><dd>{printed}</dd></div>
        </dl>
      </header>
      {!mutasi ? <p className="hint">Data mutasi belum bisa dimuat. Coba muat ulang halaman.</p> : (
        <>
          <section className="rpt-kpis" aria-label="Ringkasan mutasi">
            <div className="rpt-kpi"><span>{credit ? 'Terpakai awal' : 'Saldo awal'}</span><b>{sh(mutasi.opening)}</b></div>
            <div className="rpt-kpi pos"><span>{credit ? 'Pembayaran / pemulihan' : 'Total masuk'}</span><b>{rp(mutasi.totalIn)}</b></div>
            <div className="rpt-kpi"><span>{credit ? 'Pemakaian' : 'Total keluar'}</span><b>{rp(mutasi.totalOut)}</b></div>
            <div className="rpt-kpi"><span>{credit ? 'Terpakai akhir' : 'Saldo akhir'}</span><b>{sh(mutasi.closing)}</b></div>
          </section>
          <section className="rpt-sec">
            <h2>Transaksi</h2>
            {mutasi.rows.length ? (
              <table className="report-table">
                <thead><tr><th>Tgl</th><th>Keterangan</th><th className="r">{credit ? 'Bayar' : 'Masuk'}</th><th className="r">{credit ? 'Pakai' : 'Keluar'}</th><th className="r">{credit ? 'Terpakai' : 'Saldo'}</th></tr></thead>
                <tbody>
                  <tr className="muted"><td></td><td>{credit ? 'Terpakai awal bulan' : 'Saldo awal bulan'}</td><td className="r"></td><td className="r"></td><td className="r">{sh(mutasi.opening)}</td></tr>
                  {mutasi.rows.map((r) => (
                    <tr key={r.id}>
                      <td>{r.date ? tgl(r.date) : '—'}</td>
                      <td>{r.label}<span className="meta"> · {SRC[r.src] ?? r.src}</span></td>
                      <td className="r">{r.in ? rp(r.in) : ''}</td>
                      <td className="r">{r.out ? rp(r.out) : ''}</td>
                      <td className="r">{sh(r.balance)}</td>
                    </tr>
                  ))}
                  <tr className="total"><td></td><td>{credit ? 'Terpakai akhir' : 'Saldo akhir'}</td><td className="r">{rp(mutasi.totalIn)}</td><td className="r">{rp(mutasi.totalOut)}</td><td className="r">{sh(mutasi.closing)}</td></tr>
                </tbody>
              </table>
            ) : <p className="hint">Tidak ada transaksi pada bulan ini untuk sumber dana ini.</p>}
            <p className="hint">Gunakan laporan ini untuk dicocokkan dengan e-statement atau mutasi rekening. Hanya transaksi yang sudah berlaku (sampai hari ini) yang dihitung, sama seperti saldo di halaman Sumber dana. Pemasukan tanpa tanggal dihitung sejak awal bulan.</p>
          </section>
        </>
      )}
      <footer className="rpt-foot">Dibuat dengan Arus · Money Manager</footer>
    </article>
  )
}
