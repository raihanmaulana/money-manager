'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useBusyTransition } from './Busy'
import type { Pocket } from '@/lib/types'

/** Pilihan sumber dana di halaman Laporan: "Semua" = laporan bulanan biasa, sumber dana = mutasi seperti rekening koran. Menampilkan loading saat berpindah. */
export function PocketFilter({ pockets, selected }: { pockets: Pocket[]; selected: string | null }) {
  const router = useRouter()
  const [pending, start] = useBusyTransition(true)
  const [target, setTarget] = useState<string | null | undefined>(undefined) // pilihan yang baru diketuk, ditandai langsung
  if (!pockets.length) return null
  const cur = pending && target !== undefined ? target : selected
  const go = (id: string | null) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return // buka di tab baru tetap normal
    e.preventDefault()
    if (id === selected) return
    setTarget(id)
    start(() => { router.push(id ? `/dashboard/laporan?s=${id}` : '/dashboard/laporan') })
  }
  return (
    <nav className="rpt-filter no-print" aria-label="Filter laporan menurut sumber dana" aria-busy={pending}>
      <span className="meta">Tampilkan</span>
      <Link href="/dashboard/laporan" onClick={go(null)} className={`rpt-pill${!cur ? ' on' : ''}`} aria-current={!selected ? 'page' : undefined}>Semua</Link>
      {pockets.map((p) => (
        <Link key={p.id} href={`/dashboard/laporan?s=${p.id}`} onClick={go(p.id)} className={`rpt-pill${cur === p.id ? ' on' : ''}`} aria-current={selected === p.id ? 'page' : undefined}>{p.name}</Link>
      ))}
    </nav>
  )
}
