import test from 'node:test'
import assert from 'node:assert/strict'
import { billRowsFor, summarize, futureValue, ymAdd, ymDiff, rp, daysInMonth } from './calc.ts'
import type { Bill, BillMonth, BudgetItem, IncomeItem, Expense } from './types.ts'

const ym = '2026-10'
const inc: IncomeItem[] = [
  { id: 'a', ym, label: 'Gaji kotor', kind: 'masuk', amount: 6_500_000, sort: 0 },
  { id: 'b', ym, label: 'PPh 21', kind: 'potong', amount: 65_000, sort: 1 },
  { id: 'c', ym, label: 'BPJS', kind: 'potong', amount: 195_000, sort: 2 },
  { id: 'd', ym, label: 'Ortu', kind: 'masuk', amount: 1_500_000, sort: 3 },
]
const bud: BudgetItem[] = [
  { id: 'k', ym, grp: 'kebutuhan', label: 'Kebutuhan', amount: 2_850_000, sort: 0 },
  { id: 'g', ym, grp: 'gaya_hidup', label: 'Gaya hidup', amount: 1_300_000, sort: 0 },
  { id: 't', ym, grp: 'tabungan', label: 'Dana darurat', amount: 1_500_000, sort: 0 },
  { id: 'i', ym, grp: 'investasi', label: 'RD', amount: 1_400_000, sort: 0 },
]
const bills: Bill[] = [
  { id: 'w', name: 'Wifi', kind: 'tagihan', amount: 150_000, due_day: 5, start_ym: '2026-10', end_ym: null, note: '' },
  { id: 'h', name: 'Pinjaman', kind: 'hutang', amount: 300_000, due_day: 31, start_ym: '2026-09', end_ym: '2026-12', note: '' },
]

test('bulan helper', () => {
  assert.equal(ymAdd('2026-12', 1), '2027-01')
  assert.equal(ymAdd('2026-01', -1), '2025-12')
  assert.equal(ymDiff('2027-03', '2026-10'), 5)
  assert.equal(daysInMonth('2026-02'), 28)
  assert.equal(rp(7740000), 'Rp7.740.000')
})

test('gaji bersih = 7.740.000 dan hutang memotong jatah', () => {
  const rows = billRowsFor(bills, [], ym)
  assert.equal(rows.length, 2)
  const s = summarize(inc, bud, [], rows, { ym, day: 1 }, ym)
  assert.equal(s.bersih, 7_740_000)
  assert.equal(s.tagihan, 450_000)
  assert.equal(s.cicilanHutang, 300_000)
  assert.equal(s.uangBelanja, 7_740_000 - 450_000 - 1_500_000 - 1_400_000)
  const sNo = summarize(inc, bud, [], billRowsFor([bills[0]], [], ym), { ym, day: 1 }, ym)
  assert.equal(sNo.uangBelanja - s.uangBelanja, 300_000) // hutang 300rb mengurangi uang belanja tepat 300rb
})

test('per bulan: nominal beda, lewati, bayar', () => {
  const bms: BillMonth[] = [
    { bill_id: 'h', ym, amount_override: 500_000, skipped: false, paid: true },
    { bill_id: 'w', ym, amount_override: null, skipped: true, paid: false },
  ]
  const rows = billRowsFor(bills, bms, ym)
  const s = summarize(inc, bud, [], rows, { ym, day: 1 }, ym)
  assert.equal(s.tagihan, 500_000) // wifi dilewati
  assert.equal(s.tagihanBelumBayar, 0)
  const nov = billRowsFor(bills, bms, '2026-11')
  assert.equal(nov.find((r) => r.bill.id === 'h')!.amount, 300_000) // bulan lain tidak ikut berubah
  assert.equal(nov.find((r) => r.bill.id === 'h')!.paid, false)
})

test('hutang berakhir & sisa', () => {
  const r = billRowsFor(bills, [], ym).find((x) => x.bill.id === 'h')!
  assert.equal(r.monthsAfter, 2)
  assert.equal(r.remainingTotal, 900_000)
  assert.equal(r.dueDay, 31)
  assert.equal(billRowsFor(bills, [], '2027-01').length, 1) // hutang sudah lunas
  assert.equal(billRowsFor(bills, [], '2026-02')[0]?.bill.id ?? null, null)
  assert.equal(billRowsFor(bills, [], '2026-11').find((x) => x.bill.id === 'w')!.dueDay, 5)
  assert.equal(billRowsFor([{ ...bills[1], start_ym: '2026-01', end_ym: null }], [], '2027-02')[0].dueDay, 28)
})

test('pengeluaran & jatah harian', () => {
  const ex: Expense[] = [{ id: 'e', ym, spent_on: '2026-10-02', budget_item_id: 'k', note: 'makan', amount: 100_000 }]
  const s = summarize(inc, bud, ex, billRowsFor(bills, [], ym), { ym, day: 10 }, ym)
  assert.equal(s.spent, 100_000)
  assert.equal(s.spentByItem.k, 100_000)
  assert.equal(s.hariSisa, 22)
  assert.equal(s.jatahPerHari, Math.floor(s.sisaJatah / 22))
  const past = summarize(inc, bud, ex, [], { ym: '2026-11', day: 3 }, ym)
  assert.equal(past.hariSisa, 0)
  const future = summarize(inc, bud, ex, [], { ym: '2026-09', day: 3 }, ym)
  assert.equal(future.hariSisa, 31)
})

test('nilai masa depan', () => {
  assert.equal(futureValue(100, 0, 1), 1200)
  const fv = futureValue(1_000_000, 0.10, 5)
  assert.ok(fv > 76_000_000 && fv < 77_000_000, String(fv))
})

test('goalPlan mencocokkan nama target dengan item anggaran tabungan', async () => {
  const { goalPlan } = await import('./calc.ts')
  const items = [{ label: 'Dana Darurat', amount: 1000000 }, { label: 'Liburan', amount: 300000 }]
  assert.equal(goalPlan({ name: 'Dana darurat', is_emergency: true }, items), 1000000)
  assert.equal(goalPlan({ name: 'Dana', is_emergency: true }, [{ label: 'Tabungan darurat', amount: 5 }]), 5)
  assert.equal(goalPlan({ name: 'Liburan', is_emergency: false }, items), 300000)
  assert.equal(goalPlan({ name: 'Rumah', is_emergency: false }, items), 0)
})

test('pocketBalances menghitung saldo tiap sumber dana', async () => {
  const { pocketBalances } = await import('./calc.ts')
  const pockets = [
    { id: 'a', name: 'BCA', kind: 'bank' as const, opening_balance: 1_000_000, sort: 0 },
    { id: 'b', name: 'GoPay', kind: 'ewallet' as const, opening_balance: 0, sort: 1 },
  ]
  const today = { ym: '2026-10', iso: '2026-10-09' }
  const r = pocketBalances(
    pockets,
    [
      { ym: '2026-10', kind: 'masuk', amount: 6_500_000, pocket_id: 'a' },
      { ym: '2026-10', kind: 'potong', amount: 260_000, pocket_id: 'a' },
      { ym: '2026-11', kind: 'masuk', amount: 9_999_999, pocket_id: 'a' }, // bulan depan: belum dihitung
      { ym: '2026-10', kind: 'masuk', amount: 500_000 }, // tanpa sumber: diabaikan
    ],
    [{ spent_on: '2026-10-02', amount: 35_000, pocket_id: 'b' }, { spent_on: '2026-10-20', amount: 1, pocket_id: 'b' }],
    [{ ym: '2026-10', amount: 1_000_000, pocket_id: 'a' }, { ym: '2026-10', amount: -200_000, pocket_id: 'a' }],
    [{ id: 't', from_pocket: 'a', to_pocket: 'b', amount: 300_000, fee: 2_500, moved_on: '2026-10-05', note: '' }],
    today,
  )
  // BCA: 1.000.000 + 6.500.000 − 260.000 − 1.000.000 + 200.000 − 300.000 − 2.500 (biaya admin) = 6.137.500
  assert.equal(r[0].saldo, 6_137_500)
  // GoPay: −35.000 + 300.000 = 265.000
  assert.equal(r[1].saldo, 265_000)
})

test('kartu kredit: progres bayar, minimum, dan sisa belum bayar', () => {
  const card = { id: 'k', name: 'BCA', kind: 'kartu' as const, amount: 1_000_000, due_day: 17, start_ym: '2026-10', end_ym: null, note: '', min_payment: 100_000 }
  const bm = (paid_amount: number) => [{ bill_id: 'k', ym: '2026-10', amount_override: null, skipped: false, paid: false, paid_amount }]
  let r = billRowsFor([card], bm(0), '2026-10')[0]
  assert.equal(r.minMet, false); assert.equal(r.paid, false)
  r = billRowsFor([card], bm(150_000), '2026-10')[0]
  assert.equal(r.minMet, true); assert.equal(r.paid, false)
  const s = summarize([], [], [], [r], null, '2026-10')
  assert.equal(s.tagihanBelumBayar, 850_000)
  r = billRowsFor([card], bm(1_000_000), '2026-10')[0]
  assert.equal(r.paid, true)
})

test('saldo sumber dana memperhitungkan pembayaran tagihan dan penyesuaian', async () => {
  const { pocketBalances } = await import('./calc.ts')
  const pockets = [{ id: 'a', name: 'BCA', kind: 'bank' as const, opening_balance: 1_000_000, sort: 0 }]
  const today = { ym: '2026-10', iso: '2026-10-12' }
  const r = pocketBalances(pockets, [], [], [], [], today,
    [{ paid_on: '2026-10-05', amount: 300_000, pocket_id: 'a' }, { paid_on: '2026-10-20', amount: 999, pocket_id: 'a' }],
    [{ adjusted_on: '2026-10-10', amount: -50_000, pocket_id: 'a' }])
  assert.equal(r[0].saldo, 650_000) // 1.000.000 − 300.000 − 50.000 (pembayaran tanggal 20 belum dihitung)
})

test('tagihan biasa bisa dicicil: sisa dan status lunas', () => {
  const bill = { id: 'w', name: 'Wifi', kind: 'tagihan' as const, amount: 150_000, due_day: 5, start_ym: '2026-10', end_ym: null, note: '' }
  const bm = (paid_amount: number, paid = false) => [{ bill_id: 'w', ym: '2026-10', amount_override: null, skipped: false, paid, paid_amount }]
  let r = billRowsFor([bill], bm(50_000), '2026-10')[0]
  assert.equal(r.paid, false); assert.equal(r.paidAmount, 50_000)
  r = billRowsFor([bill], bm(150_000), '2026-10')[0]
  assert.equal(r.paid, true)
  r = billRowsFor([bill], bm(0, true), '2026-10')[0]
  assert.equal(r.paid, true); assert.equal(r.paidAmount, 150_000)
})

test('kartu kredit: sisa bulan lalu terbawa ke bulan berikutnya', () => {
  const card = { id: 'k', name: 'BRI CC', kind: 'kartu', amount: 2_000_000, due_day: 10, start_ym: '2026-10', end_ym: null, note: '' } as Bill
  const bms: BillMonth[] = [{ bill_id: 'k', ym: '2026-10', amount_override: null, skipped: false, paid: false, paid_amount: 1_000_000 }]
  assert.equal(billRowsFor([card], bms, '2026-10')[0].amount, 2_000_000)
  const nov = billRowsFor([card], bms, '2026-11')[0]
  assert.equal(nov.amount, 1_000_000)
  assert.equal(nov.carried, 1_000_000)
  const des = billRowsFor([card], [...bms, { bill_id: 'k', ym: '2026-11', amount_override: null, skipped: false, paid: false, paid_amount: 1_000_000 }], '2026-12')[0]
  assert.equal(des.amount, 0) // sudah lunas
  assert.equal(des.paid, true)
  const baru = billRowsFor([card], [...bms, { bill_id: 'k', ym: '2026-11', amount_override: 1_700_000, skipped: false, paid: false, paid_amount: 0 }], '2026-11')[0]
  assert.equal(baru.amount, 1_700_000) // nominal bulan itu diatur sendiri (sisa + belanja baru)
})

test('kartu kredit: pembayaran dan belanja sebelum "dihitung sejak" tidak dihitung ulang', async () => {
  const { pocketBalances } = await import('./calc.ts')
  const k = { id: 'k', name: 'BRI CC', kind: 'kredit', opening_balance: 1_647_166, sort: 0, credit_limit: 5_000_000, credit_since: '2026-10-25' } as any
  const today = { ym: '2026-10', iso: '2026-10-26' }
  const r = pocketBalances([k], [], [{ spent_on: '2026-10-20', amount: 70_000, pocket_id: 'k' }, { spent_on: '2026-10-26', amount: 30_000, pocket_id: 'k' }], [], [], today, [], [],
    [{ paid_on: '2026-10-10', amount: 1_000_000, card_pocket_id: 'k' }, { paid_on: '2026-10-26', amount: 500_000, card_pocket_id: 'k' }])
  assert.equal(r[0].saldo, -1_647_166 - 30_000 + 500_000)
})

test('cardRestores: pokok per bulan membatasi pemulihan limit cicilan', async () => {
  const { cardRestores } = await import('./calc.ts')
  const bills = [{ id: 'c', kind: 'cicilan', principal: 500_000, card_pocket_id: 'p' }, { id: 'k', kind: 'kartu', principal: 1, card_pocket_id: 'p' }, { id: 'x', kind: 'tagihan' }]
  const r = cardRestores([
    { bill_id: 'c', ym: '2026-10', paid_on: '2026-10-05', amount: 566_667 },
    { bill_id: 'c', ym: '2026-10', paid_on: '2026-10-20', amount: 100_000 },
    { bill_id: 'k', ym: '2026-10', paid_on: '2026-10-06', amount: 1_000_000 },
    { bill_id: 'x', ym: '2026-10', paid_on: '2026-10-07', amount: 9 },
  ], bills)
  assert.equal(r.reduce((t, x) => t + x.amount, 0), 500_000 + 1_000_000)
})

test('hutang split bill: selisih, pelunasan, dan pembacaan sel Excel', async () => {
  const d = await import('./debt.ts')
  const s = d.debtSummary([{ paid_by: 'me', share: 1_774_956 }, { paid_by: 'them', share: 1_128_500 }], [])
  assert.equal(s.net, 646_456)
  assert.equal(d.debtSummary([{ paid_by: 'me', share: 100 }], [{ direction: 'them_to_me', amount: 40 }]).net, 60)
  assert.equal(d.debtSummary([{ paid_by: 'them', share: 100 }], [{ direction: 'me_to_them', amount: 100 }]).net, 0)
  assert.equal(d.shareOf('bagi2', 325_706), 162_853)
  assert.equal(d.parseDebtDate('16 Juli 2026'), '2026-07-16')
  assert.equal(d.parseDebtDate('1 Agu 2026'), '2026-08-01')
  assert.equal(d.parseDebtDate('31/02/2026'), null)
  assert.equal(d.parseDebtMoney('Rp 1.000.000'), 1_000_000)
  assert.equal(d.parseDebtShare('Dibagi 2', 51_200), 25_600)
  const r = d.parseDebtSheet([['Tanggal', 'Kegiatan', 'Harga', 'Bagian', 'Ket', 'Oleh'], ['2026-10-14', 'Warkop', 67_200, 30_000, '', 'Saya'], ['x', 'Rusak', 1, '', '', ''], ['2026-10-01', 'Pizza', 90_000, 'Gratis', 'traktir', 'Kartika']], 'Kartika')
  assert.equal(r.rows.length, 2); assert.equal(r.errors.length, 1)
  assert.equal(r.rows[1].paid_by, 'them'); assert.equal(r.rows[1].share, 0)
})

test('cashback e-wallet menambah saldo tanpa memengaruhi pemasukan', async () => {
  const { pocketBalances } = await import('./calc.ts')
  const w = { id: 'w', name: 'ShopeePay', kind: 'ewallet' as const, opening_balance: 100_000, sort: 0 }
  const r = pocketBalances([w], [], [], [], [], { ym: '2026-10', iso: '2026-10-20' }, [], [], [], [], [
    { received_on: '2026-10-12', amount: 4_500, pocket_id: 'w' }, { received_on: '2026-10-25', amount: 9_000, pocket_id: 'w' }, // belum tiba
  ])
  assert.equal(r[0].saldo, 104_500)
})

test('pemasukan bertanggal baru masuk saldo setelah tanggalnya', async () => {
  const { incomeCounts, payDate } = await import('./calc.ts')
  const today = { ym: '2026-11', iso: '2026-11-20' }
  assert.equal(incomeCounts({ ym: '2026-11', pay_day: 25 }, today), false)
  assert.equal(incomeCounts({ ym: '2026-11', pay_day: 20 }, today), true)
  assert.equal(incomeCounts({ ym: '2026-11' }, today), true)
  assert.equal(incomeCounts({ ym: '2026-10', pay_day: 31 }, today), true)
  assert.equal(incomeCounts({ ym: '2026-12', pay_day: 1 }, today), false)
  assert.equal(payDate('2026-02', 31), '2026-02-28')
})

test('tagihan lunas lalu nominalnya dinaikkan (denda): sisanya muncul, bukan lunas', () => {
  const bill = { id: 'x', name: 'Indodana', kind: 'cicilan', amount: 866_000, due_day: 24, start_ym: '2026-08', end_ym: '2027-02', note: '' } as never
  const bm = (o: object) => [{ bill_id: 'x', ym: '2026-11', amount_override: null, skipped: false, paid: false, ...o }] as never
  const lunas = billRowsFor([bill], bm({ paid: true, paid_amount: 866_000 }), '2026-11')[0]
  assert.equal(lunas.paid, true)
  const denda = billRowsFor([bill], bm({ paid: true, paid_amount: 866_000, amount_override: 875_552 }), '2026-11')[0]
  assert.equal(denda.paid, false)
  assert.equal(denda.paidAmount, 866_000)
  assert.equal(denda.amount - denda.paidAmount, 9_552)
  const lama = billRowsFor([bill], bm({ paid: true, amount_override: 875_552 }), '2026-11')[0] // data lama: hanya bendera lunas
  assert.equal(lama.paid, true)
  assert.equal(lama.paidAmount, 875_552)
})
