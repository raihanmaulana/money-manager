import { isCreditKind } from './types.ts'
import type { Bill, BillMonth, BudgetItem, Expense, Grp, IncomeItem, Pocket, PocketView, Transfer } from './types.ts'

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

export const isYm = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s)

export function ymParts(ym: string) {
  return { y: Number(ym.slice(0, 4)), m: Number(ym.slice(5, 7)) }
}
export function ymIndex(ym: string) {
  const { y, m } = ymParts(ym)
  return y * 12 + (m - 1)
}
export function ymFromIndex(i: number) {
  const y = Math.floor(i / 12)
  const m = (i % 12) + 1
  return `${y}-${String(m).padStart(2, '0')}`
}
export const ymAdd = (ym: string, n: number) => ymFromIndex(ymIndex(ym) + n)
export const ymDiff = (a: string, b: string) => ymIndex(a) - ymIndex(b) // a - b
export function ymLabel(ym: string, short = false) {
  const { y, m } = ymParts(ym)
  const name = BULAN[m - 1]
  return short ? `${name.slice(0, 3)} ${String(y).slice(2)}` : `${name} ${y}`
}
export const daysInMonth = (ym: string) => {
  const { y, m } = ymParts(ym)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}
export function ymOfDate(d: Date, tz = 'Asia/Jakarta') {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  return { ym: parts.slice(0, 7), day: Number(parts.slice(8, 10)), iso: parts }
}

export const rp = (n: number) => {
  const neg = n < 0
  const s = Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${neg ? '-' : ''}Rp${s}`
}
export const rpShort = (n: number) => {
  const a = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (a >= 1_000_000) return `${sign}${(a / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`
  if (a >= 1_000) return `${sign}${Math.round(a / 1_000)} rb`
  return `${sign}${a}`
}

// ---------- Tagihan ----------
export type BillRow = {
  bill: Bill
  amount: number // nominal bulan ini (sudah memakai penyesuaian)
  skipped: boolean
  paid: boolean
  isCard: boolean
  paidAmount: number // yang sudah dibayar bulan ini (kartu kredit; tagihan lain 0 atau penuh)
  minPayment: number // pembayaran minimum kartu kredit (0 = tidak diatur)
  minMet: boolean
  overridden: boolean
  dueDay: number // dibatasi ke jumlah hari di bulan itu
  monthsAfter: number | null // sisa bulan setelah bulan ini (null = tanpa batas)
  remainingTotal: number | null // total yang masih harus dibayar termasuk bulan ini
  carried: number // kartu kredit: sisa tagihan bulan lalu yang terbawa ke bulan ini (0 = tidak ada)
}

export const billActive = (b: Bill, ym: string) => b.start_ym <= ym && (!b.end_ym || ym <= b.end_ym)

export function billRowsFor(bills: Bill[], bms: BillMonth[], ym: string): BillRow[] {
  const rows: BillRow[] = []
  for (const bill of bills) {
    if (!billActive(bill, ym)) continue
    const bm = bms.find((x) => x.bill_id === bill.id && x.ym === ym)
    const overridden = bm?.amount_override != null
    const isCard = bill.kind === 'kartu'
    // Kartu kredit: sisa yang belum dibayar bulan lalu terbawa ke bulan berikutnya (kecuali nominal bulan itu diatur sendiri).
    let carry = bill.amount
    if (isCard) {
      for (let m = bill.start_ym; m < ym; m = ymAdd(m, 1)) {
        const x = bms.find((b) => b.bill_id === bill.id && b.ym === m)
        carry = Math.max(0, (x?.amount_override ?? carry) - Math.max(0, x?.paid_amount ?? 0))
      }
    }
    const amount = bm?.amount_override ?? (isCard ? carry : bill.amount)
    const monthsAfter = bill.end_ym ? ymDiff(bill.end_ym, ym) : null
    const rawPaid = Math.max(0, bm?.paid_amount ?? 0)
    // Tagihan biasa: jumlah yang sudah dibayar menentukan lunas. Bendera `paid` tanpa jumlah (data lama) dianggap lunas penuh.
    // Kalau nominal bulan itu dinaikkan setelah lunas, sisanya (mis. denda) muncul sebagai belum dibayar.
    const paidAmount = isCard ? rawPaid : rawPaid > 0 ? rawPaid : bm?.paid ? amount : 0
    const minPayment = isCard ? Math.min(bill.min_payment ?? 0, amount) : 0
    const paid = isCard ? paidAmount >= amount : rawPaid > 0 ? rawPaid >= amount : !!bm?.paid
    rows.push({
      bill,
      amount,
      skipped: !!bm?.skipped,
      paid,
      isCard,
      paidAmount,
      minPayment,
      minMet: paid || (minPayment > 0 && paidAmount >= minPayment),
      overridden,
      dueDay: Math.min(bill.due_day, daysInMonth(ym)),
      monthsAfter,
      remainingTotal: monthsAfter == null ? null : amount * (monthsAfter + 1),
      carried: isCard && !overridden && ym > bill.start_ym ? carry : 0,
    })
  }
  return rows.sort((a, b) => a.dueDay - b.dueDay || a.bill.name.localeCompare(b.bill.name))
}

// ---------- Ringkasan bulan ----------
export type Summary = {
  masuk: number
  potong: number
  bersih: number
  tagihan: number // semua tagihan + cicilan + hutang bulan ini (tidak termasuk yang dilewati)
  tagihanBiasa: number
  cicilanHutang: number
  tagihanBelumBayar: number
  grp: Record<Grp, number>
  uangBelanja: number // bersih - tagihan - tabungan - investasi
  rencanaBelanja: number // kebutuhan + gaya hidup yang direncanakan
  selisihRencana: number // uangBelanja - rencanaBelanja (negatif = rencana kebanyakan)
  spent: number
  sisaJatah: number
  sisaRencana: number // bersih - semua alokasi
  hariSisa: number
  jatahPerHari: number
  rasio: { butuh: number; gaya: number; simpan: number; cicilan: number }
  spentByItem: Record<string, number>
  danaDarurat: { min: number; max: number; bulanan: number }
}

export function summarize(
  income: IncomeItem[], budget: BudgetItem[], expenses: Expense[], rows: BillRow[],
  today?: { ym: string; day: number } | null, ym?: string,
): Summary {
  const masuk = income.filter((i) => i.kind === 'masuk').reduce((s, i) => s + i.amount, 0)
  const potong = income.filter((i) => i.kind === 'potong').reduce((s, i) => s + i.amount, 0)
  const bersih = masuk - potong
  const live = rows.filter((r) => !r.skipped)
  const tagihan = live.reduce((s, r) => s + r.amount, 0)
  const cicilanHutang = live.filter((r) => r.bill.kind !== 'tagihan').reduce((s, r) => s + r.amount, 0)
  const tagihanBelumBayar = live.filter((r) => !r.paid).reduce((s, r) => s + Math.max(0, r.amount - r.paidAmount), 0)
  const grp: Record<Grp, number> = { kebutuhan: 0, gaya_hidup: 0, tabungan: 0, investasi: 0 }
  for (const b of budget) grp[b.grp] += b.amount
  const uangBelanja = bersih - tagihan - grp.tabungan - grp.investasi
  const rencanaBelanja = grp.kebutuhan + grp.gaya_hidup
  // Belanja pakai kartu kredit tidak masuk anggaran; yang dihitung saat tagihan kartunya dibayar.
  const own = expenses.filter((e) => !e.credit)
  const spent = own.reduce((s, e) => s + e.amount, 0)
  const spentByItem: Record<string, number> = {}
  for (const e of own) if (e.budget_item_id) spentByItem[e.budget_item_id] = (spentByItem[e.budget_item_id] ?? 0) + e.amount
  const sisaJatah = uangBelanja - spent

  let hariSisa = 0
  if (ym) {
    const dim = daysInMonth(ym)
    if (!today || ym > today.ym) hariSisa = dim
    else if (ym === today.ym) hariSisa = dim - today.day + 1
    else hariSisa = 0
  }
  const pct = (n: number) => (bersih > 0 ? n / bersih : 0)
  return {
    masuk, potong, bersih, tagihan,
    tagihanBiasa: tagihan - cicilanHutang, cicilanHutang, tagihanBelumBayar, grp,
    uangBelanja, rencanaBelanja, selisihRencana: uangBelanja - rencanaBelanja,
    spent, sisaJatah,
    sisaRencana: bersih - tagihan - grp.kebutuhan - grp.gaya_hidup - grp.tabungan - grp.investasi,
    hariSisa,
    jatahPerHari: hariSisa > 0 ? Math.max(0, Math.floor(sisaJatah / hariSisa)) : 0,
    rasio: {
      butuh: pct(grp.kebutuhan + tagihan),
      gaya: pct(grp.gaya_hidup),
      simpan: pct(grp.tabungan + grp.investasi),
      cicilan: pct(cicilanHutang),
    },
    spentByItem,
    danaDarurat: {
      bulanan: grp.kebutuhan + grp.gaya_hidup + tagihan,
      min: (grp.kebutuhan + grp.gaya_hidup + tagihan) * 3,
      max: (grp.kebutuhan + grp.gaya_hidup + tagihan) * 6,
    },
  }
}

// ---------- Investasi ----------
// Setoran tiap akhir bulan, imbal hasil tahunan efektif r.
export function futureValue(monthly: number, annualRate: number, years: number) {
  const n = Math.round(years * 12)
  if (annualRate === 0) return monthly * n
  const i = Math.pow(1 + annualRate, 1 / 12) - 1
  return monthly * ((Math.pow(1 + i, n) - 1) / i)
}

export const INSTRUMENTS = [
  { key: 'rd_pu', label: 'Reksa dana pasar uang', rate: 0.045, risk: 'Rendah' },
  { key: 'sbn', label: 'SBN ritel / RD pendapatan tetap', rate: 0.06, risk: 'Rendah–menengah' },
  { key: 'emas', label: 'Emas', rate: 0.07, risk: 'Menengah' },
  { key: 'rd_saham', label: 'Reksa dana indeks saham', rate: 0.10, risk: 'Menengah–tinggi' },
] as const


/** Item anggaran "tabungan" yang menjadi rencana setoran sebuah target (cocok nama, atau "darurat" untuk dana darurat). */
export function planItems<T extends { label: string }>(goal: { name: string; is_emergency: boolean }, tabunganItems: T[]): T[] {
  const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim()
  const g = norm(goal.name)
  const pick = (pred: (l: string) => boolean) => tabunganItems.filter((i) => pred(norm(i.label)))
  let hit = pick((l) => l === g)
  if (!hit.length) hit = pick((l) => l.includes(g) || (l.length > 2 && g.includes(l)))
  if (!hit.length && goal.is_emergency) hit = pick((l) => l.includes('darurat'))
  return hit
}
export function goalPlan(goal: { name: string; is_emergency: boolean }, tabunganItems: { label: string; amount: number }[]) {
  return planItems(goal, tabunganItems).reduce((t, i) => t + i.amount, 0)
}

/** Tanggal uang masuk/potongan jatuh: hari ke-`day` bulan `ym` (dibatasi akhir bulan). */
export const payDate = (ym: string, day: number) => `${ym}-${String(Math.min(Math.max(1, Math.floor(day)), daysInMonth(ym))).padStart(2, '0')}`
/** Apakah pemasukan sudah berlaku di saldo: bulan lalu ya; bulan ini baru setelah tanggalnya (tanpa tanggal = sejak awal bulan). */
export const incomeCounts = (i: { ym: string; pay_day?: number | null }, today: { ym: string; iso: string }) =>
  i.ym < today.ym || (i.ym === today.ym && (!i.pay_day || payDate(i.ym, i.pay_day) <= today.iso))

/**
 * Saldo tiap sumber dana (sampai hari ini):
 * saldo awal + uang masuk − potongan − pengeluaran − setoran tabungan (tarik = menambah) + pindah masuk − pindah keluar (termasuk biaya admin).
 * Hanya catatan yang punya sumber dana yang dihitung.
 */
export function pocketBalances(
  pockets: Pocket[],
  income: { ym: string; kind: 'masuk' | 'potong'; amount: number; pocket_id?: string | null; pay_day?: number | null }[],
  expenses: { spent_on: string; amount: number; pocket_id?: string | null }[],
  deposits: { ym: string; amount: number; pocket_id?: string | null }[],
  transfers: Transfer[],
  today: { ym: string; iso: string },
  payments: { paid_on: string; amount: number; pocket_id?: string | null }[] = [],
  adjustments: { adjusted_on: string; amount: number; pocket_id?: string | null }[] = [],
  cardPays: { paid_on: string; amount: number; card_pocket_id: string }[] = [], // pembayaran tagihan kartu: memulihkan limit kartunya
  debtPays: { paid_on: string; amount: number; direction: string; pocket_id?: string | null }[] = [], // pelunasan hutang split bill
  cashbacks: { received_on: string; amount: number; pocket_id?: string | null }[] = [], // cashback e-wallet: menambah saldo, bukan pemasukan anggaran
): PocketView[] {
  // Kartu kredit: saldo = −terpakai (opening_balance = terpakai awal)
  const bal = new Map<string, number>(pockets.map((p) => [p.id, isCreditKind(p.kind) ? -p.opening_balance : p.opening_balance]))
  const add = (id: string | null | undefined, n: number) => { if (id && bal.has(id)) bal.set(id, bal.get(id)! + n) }
  for (const i of income) if (incomeCounts(i, today)) add(i.pocket_id, i.kind === 'masuk' ? i.amount : -i.amount)
  const since = new Map(pockets.filter((p) => isCreditKind(p.kind) && p.credit_since).map((p) => [p.id, p.credit_since!]))
  const counts = (id: string | null | undefined, on: string) => !id || !since.has(id) || on >= since.get(id)!
  for (const e of expenses) if (e.spent_on <= today.iso && counts(e.pocket_id, e.spent_on)) add(e.pocket_id, -e.amount)
  for (const d of deposits) if (d.ym <= today.ym) add(d.pocket_id, -d.amount)
  for (const p of payments) if (p.paid_on <= today.iso) add(p.pocket_id, -p.amount)
  for (const a of adjustments) if (a.adjusted_on <= today.iso) add(a.pocket_id, a.amount)
  for (const c of cardPays) if (c.paid_on <= today.iso && counts(c.card_pocket_id, c.paid_on)) add(c.card_pocket_id, c.amount)
  for (const k of cashbacks) if (k.received_on <= today.iso) add(k.pocket_id, k.amount)
  for (const d of debtPays) if (d.paid_on <= today.iso) add(d.pocket_id, d.direction === 'them_to_me' ? d.amount : -d.amount)
  for (const t of transfers) if (t.moved_on <= today.iso) { add(t.from_pocket, -(t.amount + (t.fee ?? 0))); add(t.to_pocket, t.amount) }
  return pockets.map((p) => ({ ...p, saldo: bal.get(p.id) ?? 0 }))
}

/**
 * Pembayaran tagihan yang terhubung ke kartu / PayLater → pemulihan limit.
 * Kalau tagihan punya "pokok per bulan", limit hanya pulih sebesar pokok itu per bulan tagihan (sisanya bunga/admin).
 */
export function cardRestores(
  payments: { bill_id: string; ym: string; paid_on: string; amount: number }[],
  bills: { id: string; card_pocket_id?: string | null; principal?: number; kind?: string }[],
): { paid_on: string; amount: number; card_pocket_id: string }[] {
  const by = new Map(bills.filter((b) => b.card_pocket_id).map((b) => [b.id, b]))
  const used = new Map<string, number>()
  const out: { paid_on: string; amount: number; card_pocket_id: string }[] = []
  for (const p of [...payments].sort((a, b) => a.paid_on.localeCompare(b.paid_on))) {
    const b = by.get(p.bill_id)
    if (!b) continue
    const cap = b.kind !== 'kartu' && (b.principal ?? 0) > 0 ? b.principal! : Infinity
    const key = `${p.bill_id}|${p.ym}`
    const so = used.get(key) ?? 0
    const give = Math.max(0, Math.min(p.amount, cap - so))
    used.set(key, so + give)
    if (give > 0) out.push({ paid_on: p.paid_on, amount: give, card_pocket_id: b.card_pocket_id! })
  }
  return out
}
