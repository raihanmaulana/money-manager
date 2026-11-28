import { getCtx, loadCashbacks, loadDebtPaymentsMonth, loadMonth, loadMutasi, loadPockets, loadSplits } from '@/lib/data'
import { MutasiReport } from '@/components/MutasiReport'
import { PocketFilter } from '@/components/PocketFilter'
import { isCreditKind } from '@/lib/types'
import { billRowsFor, rp, summarize, ymLabel } from '@/lib/calc'
import { sortDay } from '@/lib/expense-order'
import { PageHead } from '@/components/PageHead'
import { PrintButton } from '@/components/PrintButton'

export const metadata = { title: 'Laporan bulanan' }

const KIND = { tagihan: 'Tagihan rutin', cicilan: 'Cicilan', hutang: 'Hutang', kartu: 'Kartu kredit', paylater: 'PayLater' } as const
const tgl = (iso: string) => `${Number(iso.slice(8))}/${iso.slice(5, 7)}`

export default async function Laporan({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const { s: sid } = await searchParams
  const ctx = await getCtx()
  const [data, { pockets }, splits, debtPays, cashbacks] = await Promise.all([loadMonth(ctx), loadPockets(ctx), loadSplits(ctx), loadDebtPaymentsMonth(ctx), loadCashbacks(ctx)])
  const sel = pockets.find((p) => p.id === sid) ?? null
  const mutasi = sel ? await loadMutasi(ctx, sel.id) : null
  const pk = (id: string | null) => pockets.find((p) => p.id === id)?.name
  const dIn = debtPays.filter((d) => d.direction === 'them_to_me').reduce((t, d) => t + d.amount, 0)
  const dOut = debtPays.filter((d) => d.direction === 'me_to_them').reduce((t, d) => t + d.amount, 0)
  const dNet = debtPays.filter((d) => d.pocket_id).reduce((t, d) => t + (d.direction === 'them_to_me' ? d.amount : -d.amount), 0) // hanya yang punya sumber dana mengubah saldo
  const rows = billRowsFor(data.bills, data.billMonths, ctx.ym)
  const s = summarize(data.income, data.budget, data.expenses, rows, ctx.today, ctx.ym)
  const cats = data.budget.filter((b) => b.grp === 'kebutuhan' || b.grp === 'gaya_hidup')
  const noCat = data.expenses.filter((e) => !e.budget_item_id).reduce((t, e) => t + e.amount, 0)
  const exps = (() => { const by = new Map<string, typeof data.expenses>(); for (const e of data.expenses) by.set(e.spent_on, [...(by.get(e.spent_on) ?? []), e]); return [...by.keys()].sort().flatMap((d) => sortDay(by.get(d)!)) })() // tanggal naik, dalam sehari pagi ke malam

  return (
    <>
      <PageHead ctx={ctx} title={`Laporan ${ymLabel(ctx.ym)}`} sub={`Data ${ctx.nama}`} actions={<PrintButton name={sel ? `Mutasi ${sel.name} ${ctx.ym}` : `Laporan Arus ${ctx.ym}`} />} />
      <PocketFilter pockets={pockets} selected={sel?.id ?? null} />
      {sel ? <MutasiReport pocket={sel} mutasi={mutasi} ym={ctx.ym} nama={ctx.nama} printed={new Date(ctx.today.iso + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} /> : (
      <article className="report">
        <header className="rpt-head">
          <div>
            <p className="rpt-brand">Arus · Money Manager</p>
            <h1>Laporan Keuangan</h1>
            <p className="rpt-period">{ymLabel(ctx.ym)}</p>
          </div>
          <dl className="rpt-meta">
            <div><dt>Disusun untuk</dt><dd>{ctx.nama}</dd></div>
            <div><dt>Dicetak</dt><dd>{new Date(ctx.today.iso + 'T00:00:00Z').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</dd></div>
          </dl>
        </header>

        <section className="rpt-kpis" aria-label="Ringkasan utama">
          <div className="rpt-kpi"><span>Pemasukan bersih</span><b>{rp(s.bersih)}</b></div>
          <div className="rpt-kpi"><span>Uang belanja</span><b>{rp(s.uangBelanja)}</b></div>
          <div className="rpt-kpi"><span>Pengeluaran tercatat</span><b>{rp(s.spent)}</b></div>
          <div className={`rpt-kpi ${s.sisaJatah < 0 ? 'neg' : 'pos'}`}><span>Sisa jatah</span><b>{rp(s.sisaJatah)}</b></div>
        </section>

        <section className="rpt-sec">
          <h2>Ringkasan alokasi</h2>
          <table className="report-table">
            <tbody>
              <tr><td>Pemasukan bersih</td><td>{rp(s.bersih)}</td></tr>
              <tr><td>Tagihan, cicilan, dan hutang</td><td>− {rp(s.tagihan)}</td></tr>
              <tr><td>Tabungan</td><td>− {rp(s.grp.tabungan)}</td></tr>
              <tr><td>Investasi</td><td>− {rp(s.grp.investasi)}</td></tr>
              <tr className="total"><td>Uang belanja</td><td>{rp(s.uangBelanja)}</td></tr>
              <tr><td>Pengeluaran tercatat</td><td>− {rp(s.spent)}</td></tr>
              <tr className="total"><td>Sisa jatah</td><td>{rp(s.sisaJatah)}</td></tr>
            </tbody>
          </table>
        </section>

        <section className="rpt-sec">
          <h2>Pengeluaran per kategori</h2>
          <table className="report-table">
            <thead><tr><th>Kategori</th><th className="r">Dipakai</th><th className="r">Anggaran</th><th className="bar-col"><span className="sr-only">Pemakaian</span></th></tr></thead>
            <tbody>
              {cats.map((c) => {
                const used = s.spentByItem[c.id] ?? 0
                const pct = c.amount > 0 ? Math.min(100, (used / c.amount) * 100) : used ? 100 : 0
                return (
                  <tr key={c.id}>
                    <td>{c.label}</td><td className="r">{rp(used)}</td><td className="r">{rp(c.amount)}</td>
                    <td className="bar-col"><span className={`rpt-bar ${used > c.amount ? 'over' : ''}`}><i style={{ width: `${pct}%` }} /></span></td>
                  </tr>
                )
              })}
              {noCat > 0 ? <tr><td>Tanpa kategori</td><td className="r">{rp(noCat)}</td><td className="r">—</td><td className="bar-col" /></tr> : null}
            </tbody>
          </table>
        </section>

        <section className="rpt-sec">
          <h2>Tagihan</h2>
          {rows.length ? (
            <table className="report-table">
              <thead><tr><th>Nama</th><th>Jenis</th><th className="r">Tgl</th><th className="r">Nominal</th><th className="r">Dibayar</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const st = r.skipped ? 'Dilewati' : r.paid ? 'Lunas' : r.paidAmount > 0 ? 'Dicicil' : 'Belum'
                  return (
                    <tr key={r.bill.id}><td>{r.bill.name}</td><td>{KIND[r.bill.kind]}</td><td className="r">{r.dueDay}</td><td className="r">{rp(r.amount)}</td><td className="r">{rp(r.paidAmount)}</td><td><span className={`rpt-chip ${st === 'Lunas' ? 'ok' : st === 'Belum' ? 'warn' : ''}`}>{st}</span></td></tr>
                  )
                })}
              </tbody>
            </table>
          ) : <p className="hint">Tidak ada tagihan bulan ini.</p>}
        </section>

        <section className="rpt-sec">
          <h2>Catatan pengeluaran</h2>
          {exps.length ? (
            <table className="report-table">
              <thead><tr><th>Tgl</th><th>Catatan</th><th>Kategori</th><th>Sumber</th><th className="r">Jumlah</th></tr></thead>
              <tbody>
                {exps.map((e) => (
                  <tr key={e.id}><td className="nowrap">{tgl(e.spent_on)}</td><td>{e.note || '—'}{splits.some((x) => x.expense_id === e.id) ? <span className="rpt-chip split">Split bill</span> : null}</td><td>{data.budget.find((b) => b.id === e.budget_item_id)?.label ?? '—'}</td><td>{pockets.find((p) => p.id === e.pocket_id)?.name ?? '—'}</td><td className="r">{rp(e.amount)}</td></tr>
                ))}
              </tbody>
              <tfoot><tr className="total"><td colSpan={4}>Total</td><td className="r">{rp(s.spent)}</td></tr></tfoot>
            </table>
          ) : <p className="hint">Belum ada catatan.</p>}
        </section>

        {splits.length ? (
          <section className="rpt-sec">
            <h2>Split bill · hutang teman</h2>
            <table className="report-table">
              <thead><tr><th>Nama</th><th>Untuk</th><th className="r">Tgl</th><th className="r">Nominal</th></tr></thead>
              <tbody>
                {splits.map((x) => (
                  <tr key={x.id}><td>{x.name}</td><td>{data.expenses.find((e) => e.id === x.expense_id)?.note || x.note || '—'}</td><td className="r">{tgl(x.split_on)}</td><td className="r">{rp(x.amount)}</td></tr>
                ))}
              </tbody>
              <tfoot><tr className="total"><td colSpan={3}>Total</td><td className="r">{rp(splits.reduce((t, x) => t + x.amount, 0))}</td></tr></tfoot>
            </table>
          </section>
        ) : null}

        {debtPays.length ? (
          <section className="rpt-sec">
            <h2>Pelunasan hutang <small>informasi, tidak masuk anggaran</small></h2>
            <table className="report-table">
              <thead><tr><th>Dengan</th><th>Arah</th><th>Sumber dana</th><th className="r">Tgl</th><th className="r">Nominal</th></tr></thead>
              <tbody>
                {debtPays.map((d) => (
                  <tr key={d.id}><td>{d.person}{d.note ? ` · ${d.note}` : ''}</td><td>{d.direction === 'them_to_me' ? 'Diterima' : 'Dibayar'}</td><td>{pk(d.pocket_id) ?? '—'}</td><td className="r">{tgl(d.paid_on)}</td><td className="r">{d.direction === 'them_to_me' ? '+ ' : '− '}{rp(d.amount)}</td></tr>
                ))}
              </tbody>
              <tfoot>
                {dIn ? <tr><td colSpan={4}>Diterima bulan ini</td><td className="r">+ {rp(dIn)}</td></tr> : null}
                {dOut ? <tr><td colSpan={4}>Dibayar bulan ini</td><td className="r">− {rp(dOut)}</td></tr> : null}
                <tr className="total"><td colSpan={4}>Pengaruh ke sumber dana</td><td className="r">{dNet < 0 ? '− ' : '+ '}{rp(Math.abs(dNet))}</td></tr>
              </tfoot>
            </table>
            <p className="hint" style={{ marginTop: 'var(--space-2)' }}>Pelunasan mengubah saldo sumber dana, tetapi bukan pemasukan atau pengeluaran, jadi tidak memengaruhi uang belanja dan anggaran bulan ini.</p>
          </section>
        ) : null}

        {cashbacks.length ? (
          <section className="rpt-sec">
            <h2>Cashback e-wallet <small>informasi, tidak masuk anggaran</small></h2>
            <table className="report-table">
              <thead><tr><th>Dari transaksi</th><th>E-wallet</th><th className="r">Tgl</th><th className="r">Cashback</th></tr></thead>
              <tbody>
                {cashbacks.map((c) => <tr key={c.id}><td>{(c.expense_id ? data.expenses.find((e) => e.id === c.expense_id)?.note : '') || c.note || 'Cashback'}</td><td>{pk(c.pocket_id) ?? '—'}</td><td className="r">{tgl(c.received_on)}</td><td className="r">+ {rp(c.amount)}</td></tr>)}
              </tbody>
              <tfoot><tr className="total"><td colSpan={3}>Total cashback</td><td className="r">+ {rp(cashbacks.reduce((t, c) => t + c.amount, 0))}</td></tr></tfoot>
            </table>
            <p className="hint" style={{ marginTop: 'var(--space-2)' }}>Cashback menambah saldo e-wallet, tetapi bukan pemasukan, jadi tidak memengaruhi uang belanja dan anggaran bulan ini.</p>
          </section>
        ) : null}

        {pockets.some((p) => !isCreditKind(p.kind)) ? (
          <section className="rpt-sec">
            <h2>Saldo sumber dana <small>per hari ini</small></h2>
            <table className="report-table">
              <tbody>{pockets.filter((p) => !isCreditKind(p.kind)).map((p) => <tr key={p.id}><td>{p.name}</td><td className="r">{rp(p.saldo)}</td></tr>)}</tbody>
              <tfoot><tr className="total"><td>Total</td><td className="r">{rp(pockets.filter((p) => !isCreditKind(p.kind)).reduce((t, p) => t + p.saldo, 0))}</td></tr></tfoot>
            </table>
          </section>
        ) : null}

        <footer className="rpt-foot">Dibuat dengan Arus · Money Manager</footer>
      </article>
      )}
    </>
  )
}
