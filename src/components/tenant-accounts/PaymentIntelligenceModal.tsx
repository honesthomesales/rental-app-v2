'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

type Payment = { paymentId: string; invoiceId: string | null; paymentDate: string; amount: number; status: string; allocatedAmount: number }
type Invoice = { invoiceId: string; dueDate: string; storedRent: number; storedLateFee: number; rentBalance: number; calculatedTotal: number; isFuture: boolean; cadenceException: boolean }
type Account = { asOfDate: string; tenantName: string; propertyName: string; currentRent: number; cadence: string; totalBalanceDue: number; invoices: Invoice[]; payments: Payment[]; exceptionFlags: string[] }
const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n)
const day = (d: string) => Date.parse(d + 'T00:00:00Z') / 86400000
const date = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10)
const shortDate = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const sum = <T,>(rows: T[], value: (r: T) => number) => rows.reduce((s, r) => s + value(r), 0)

export function analyzePayments(account: Account, days: number) {
  const end = account.asOfDate
  const start = date(day(end) - days + 1)
  const payments = account.payments.filter(p => p.status.toLowerCase() === 'completed' && p.amount > 0 && p.paymentDate <= end).sort((a,b) => a.paymentDate.localeCompare(b.paymentDate))
  const invoices = account.invoices.filter(i => !i.isFuture && i.dueDate <= end && i.storedRent > 0).sort((a,b) => a.dueDate.localeCompare(b.dueDate))
  const periods = invoices.filter(i => i.dueDate >= start).map(i => {
    const linked = payments.filter(p => p.invoiceId === i.invoiceId)
    // Mirror ledger late-fee-first allocation, but only use receipts dated through today.
    let fee = Math.max(0,i.storedLateFee), remaining = i.storedRent, onTime = 0, late = 0
    for (const p of linked) {
      const feePaid = Math.min(fee,p.amount); fee -= feePaid
      const paid = Math.min(remaining,Math.max(0,p.amount-feePaid)); remaining -= paid
      if (p.paymentDate <= i.dueDate) onTime += paid; else late += paid
    }
    return { ...i, onTime, late, remaining, linked }
  })
  const recent = payments.filter(p => p.paymentDate >= start)
  const expected = sum(periods,p => p.storedRent)
  const received = sum(recent,p => p.amount)
  const dates = [...new Set(payments.map(p => p.paymentDate))]
  let gap = { days: 0, from: '', to: '' }
  for(let i=1;i<dates.length;i++) {
    const length = day(dates[i])-day(dates[i-1])
    if(dates[i]>=start && length>gap.days) gap={days:length,from:dates[i-1],to:dates[i]}
  }
  const last = dates[dates.length-1]
  const sinceLast = last ? day(end)-day(last) : null
  const months: { key:string; label:string; received:number; expected:number; balance:number }[] = []
  const cursor = new Date(start.slice(0,7)+'-01T00:00:00Z')
  while(cursor.toISOString().slice(0,7)<=end.slice(0,7)) {
    const key=cursor.toISOString().slice(0,7)
    const cutoff=key===end.slice(0,7)?end:new Date(Date.UTC(cursor.getUTCFullYear(),cursor.getUTCMonth()+1,0)).toISOString().slice(0,10)
    const floor=key===start.slice(0,7)?start:key+'-01'
    const balance=sum(account.invoices.filter(i=>i.dueDate<=cutoff),i=>Math.max(0,i.calculatedTotal-sum(payments.filter(p=>p.invoiceId===i.invoiceId&&p.paymentDate<=cutoff),p=>p.amount)))
    months.push({key,label:cursor.toLocaleDateString('en-US',{month:'short',year:'2-digit',timeZone:'UTC'}),received:sum(recent.filter(p=>p.paymentDate>=floor&&p.paymentDate<=cutoff),p=>p.amount),expected:sum(periods.filter(p=>p.dueDate>=floor&&p.dueDate<=cutoff),p=>p.storedRent),balance})
    cursor.setUTCMonth(cursor.getUTCMonth()+1)
  }
  return { periods, recent, expected, received, gap, last, sinceLast, months, onTime: periods.filter(p=>p.onTime>=p.storedRent-0.009).length }
}

export default function PaymentIntelligenceModal({ leaseId, onClose }: { leaseId:string; onClose:()=>void }) {
  const [account,setAccount]=useState<Account|null>(null)
  const [error,setError]=useState('')
  const [days,setDays]=useState(180)
  const [selected,setSelected]=useState<string|null>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const el=dialog.current
    if(el&&!el.open) el.showModal()
    return ()=>{if(el?.open)el.close()}
  },[])
  useEffect(()=>{
    const controller=new AbortController()
    setAccount(null);setError('');setSelected(null)
    fetch('/api/leases/'+encodeURIComponent(leaseId)+'/account',{cache:'no-store',signal:controller.signal})
      .then(r=>{if(!r.ok)throw Error('Unable to load tenant account');return r.json()})
      .then(a=>{if(!Array.isArray(a.invoices)||!Array.isArray(a.payments))throw Error('Invalid account response');setAccount(a)})
      .catch(e=>{if(e.name!=='AbortError')setError('Unable to load payment history. Close and reopen to retry.')})
    return ()=>controller.abort()
  },[leaseId])
  const analysis=useMemo(()=>account?analyzePayments(account,days):null,[account,days])
  const period=analysis?.periods.find(p=>p.invoiceId===selected)
  const maximum=Math.max(1,...(analysis?.periods.map(p=>p.storedRent)||[]))
  const maxCash=Math.max(1,...(analysis?.months.map(m=>m.received)||[]))
  const maxBalance=Math.max(1,...(analysis?.months.map(m=>m.balance)||[]))
  return <dialog ref={dialog} onCancel={e=>{e.preventDefault();onClose()}} className="m-auto w-[96vw] max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60" aria-label="Tenant payment intelligence">
    <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
      <div><p className="text-xs font-semibold tracking-widest text-slate-500">HONEST HOME SALES / TENANT ACCOUNTS</p><h2 className="mt-1 text-xl font-bold">{account?.tenantName||'Payment intelligence'}</h2>{account&&<p className="text-sm text-slate-500">{account.propertyName} · {money(account.currentRent)} / {account.cadence}</p>}</div>
      <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold" autoFocus>Close</button>
    </header>
    <div className="space-y-5 p-4 sm:p-6">
      {error&&<p role="alert" className="rounded-lg bg-red-50 p-4 text-red-800">{error}</p>}
      {!error&&!account&&<p role="status">Loading payment history…</p>}
      {account&&analysis&&<>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Current ledger balance',money(account.totalBalanceDue),'All charges'],
            ['Received in range',money(analysis.received),money(analysis.expected)+' recorded rent due'],
            ['Paid on time',analysis.periods.length?Math.round(100*analysis.onTime/analysis.periods.length)+'%':'—',analysis.onTime+' of '+analysis.periods.length+' recorded periods'],
            ['Last payment',analysis.last?shortDate(analysis.last):'None recorded',analysis.sinceLast===null?'':analysis.sinceLast+' days ago']
          ].map(([label,value,caption])=><div key={label} className="rounded-xl border border-slate-200 bg-slate-50 p-3"><p className="text-xs font-semibold uppercase text-slate-500">{label}</p><p className="my-2 text-xl font-bold tabular-nums sm:text-2xl">{value}</p><p className="text-xs text-slate-500">{caption}</p></div>)}
        </div>
        <section className="rounded-xl border border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">Rental period coverage</h3><p className="text-xs text-slate-500">Recorded invoices · actual due dates · select a bar for details</p></div><label className="text-sm">Range <select value={days} onChange={e=>{setDays(Number(e.target.value));setSelected(null)}} className="rounded-md border border-slate-300 p-2"><option value={90}>90 days</option><option value={180}>180 days</option><option value={365}>12 months</option></select></label></div>
          <div className="my-3 flex flex-wrap gap-3 text-xs"><span className="text-green-700">■ On time</span><span className="text-amber-700">■ Paid late</span><span className="text-red-700">■ Uncovered</span></div>
          <div className="flex gap-2"><div className="flex h-40 flex-col justify-between text-xs text-slate-500"><span>{money(maximum)}</span><span>$0</span></div><div className="min-w-0 flex-1 overflow-x-auto"><div className="flex min-w-full items-end gap-2" style={{width:Math.max(analysis.periods.length*55,0)||'100%'}}>{analysis.periods.map(p=><button key={p.invoiceId} type="button" aria-pressed={selected===p.invoiceId} aria-label={shortDate(p.dueDate)+', on time '+money(p.onTime)+', late '+money(p.late)+', uncovered '+money(p.remaining)} onClick={()=>setSelected(p.invoiceId)} className="flex min-w-[48px] flex-1 flex-col items-center rounded-md p-1 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-500"><div className="flex h-36 w-full items-end justify-center border-b border-slate-200"><div className="flex w-8 flex-col overflow-hidden rounded-t" style={{height:100*p.storedRent/maximum+'%'}}><div className="bg-red-500" style={{height:100*p.remaining/p.storedRent+'%'}}/><div className="bg-amber-500" style={{height:100*p.late/p.storedRent+'%'}}/><div className="bg-green-600" style={{height:100*p.onTime/p.storedRent+'%'}}/></div></div><span className="mt-2 whitespace-nowrap text-xs">{shortDate(p.dueDate)}</span></button>)}</div></div></div>
          {!analysis.periods.length&&<p className="text-sm text-slate-500">No recorded rent invoices in this range.</p>}
          {period&&<div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm"><strong>{shortDate(period.dueDate)} · {money(period.storedRent)} rent</strong><p>On time {money(period.onTime)} · Late {money(period.late)} · Uncovered {money(period.remaining)}</p>{period.linked.length?period.linked.map(p=><p key={p.paymentId}>{shortDate(p.paymentDate)} — {money(p.amount)} received</p>):<p>No linked receipts recorded.</p>}</div>}
          <p className="mt-3 text-xs text-slate-500">Bars use dated receipts and recorded rent charges. Missing invoices are not assumed unpaid; credits or historical corrections may not be reconstructable.</p>
        </section>
        <section className="rounded-xl border border-slate-200 p-4"><h3 className="font-semibold">Actual money received</h3><p className="text-xs text-slate-500">By receipt month · all completed payments, including non-rent charges if present</p><div className="mt-4 flex gap-2 overflow-x-auto">{analysis.months.map(m=><div key={m.key} className="min-w-[65px] flex-1 text-center"><div className="text-xs font-semibold">{money(m.received)}</div><div className="flex h-24 items-end justify-center"><div className={m.received?'w-8 rounded-t bg-teal-600':'w-8 bg-red-400'} style={{height:Math.max(2,100*m.received/maxCash)+'%'}}/></div><div className="mt-2 text-xs">{m.label}</div><div className="text-xs text-slate-500">{money(m.expected)} due</div></div>)}</div></section>
        <section className="rounded-xl border border-slate-200 p-4"><h3 className="font-semibold">Estimated historical balance</h3><p className="text-xs text-slate-500">Reconstructed from current invoice charges and dated payments; historical edits are not available.</p><svg viewBox="0 0 640 130" role="img" aria-label="Estimated monthly outstanding balance trend" className="mt-3 w-full"><path d="M 20 110 H 620" stroke="#cbd5e1" fill="none"/><polyline fill="none" stroke="#2563eb" strokeWidth="3" points={analysis.months.map((m,i)=>(30+i*580/Math.max(1,analysis.months.length-1))+','+(110-90*m.balance/maxBalance)).join(' ')}/>{analysis.months.map((m,i)=><circle key={m.key} cx={30+i*580/Math.max(1,analysis.months.length-1)} cy={110-90*m.balance/maxBalance} r="4" fill="#2563eb"><title>{m.label}: {money(m.balance)}</title></circle>)}</svg><div className="flex justify-between text-xs text-slate-500"><span>{analysis.months[0]?.label}</span><span>{analysis.months[analysis.months.length-1]?.label}</span></div></section>
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-4"><h3 className="font-semibold">Payment behavior</h3><p className="mt-2 text-sm">Longest observed gap between receipts: {analysis.gap.days?analysis.gap.days+' days ('+shortDate(analysis.gap.from)+' – '+shortDate(analysis.gap.to)+')':'Not enough history'}.</p><p className="text-sm">{analysis.periods.filter(p=>p.remaining>0.009).length} recorded rent periods in the range have uncovered rent. {analysis.periods.filter(p=>p.late>0.009).length} contain late payments.</p><p className="mt-2 text-sm">{analysis.expected>0?(analysis.received>analysis.expected+0.009?'Receipts exceeded recorded rent due in this range; check fees and older debt to confirm catch-up.':analysis.received<analysis.expected-0.009?'Receipts were below recorded rent due in this range.':'Receipts matched recorded rent due; review older balances and timeliness.'):'Insufficient recorded charges for comparison.'}</p>{account.exceptionFlags?.length>0&&<p className="mt-2 text-xs text-amber-800">Ledger exceptions exist; review the original account before acting.</p>}</section>
      </>}
    </div>
  </dialog>
}
