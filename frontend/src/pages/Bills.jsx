import { useState, useEffect, useCallback } from 'react'
import Layout from '../components/Layout'
import { useTheme } from '../context/ThemeContext'

const MONTHS_FR = ['','Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre']
const MONTHS_AR = ['','يناير','فبراير','مارس','أبريل','ماي','يونيو','يوليوز','غشت','شتنبر','أكتوبر','نونبر','دجنبر']

const STATUS = {
  paid:    { color:'#22C55E', bg:'rgba(34,197,94,.12)',  fr:'Payé',    ar:'مدفوعة' },
  partial: { color:'#F59E0B', bg:'rgba(245,158,11,.12)', fr:'Partiel', ar:'جزئي' },
  unpaid:  { color:'#EF4444', bg:'rgba(239,68,68,.12)',  fr:'Impayé',  ar:'غير مدفوعة' },
}

// Year dropdown range: from 2024 up to 2040 (generated, not hardcoded)
const YEARS = Array.from({ length: 2040 - 2024 + 1 }, (_, i) => 2024 + i)

const SELECT = { height:'42px', padding:'0 14px', background:'var(--card)', border:'1px solid var(--border)', borderRadius:'11px', color:'var(--text)', fontSize:'14px', fontWeight:600, cursor:'pointer' }

function StatusBadge({ status, lang }) {
  const s = STATUS[status] || STATUS.unpaid
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:'5px', fontSize:'11.5px', fontWeight:700, color:s.color, background:s.bg, padding:'4px 10px', borderRadius:'20px' }}>
      <span style={{ width:'5px', height:'5px', borderRadius:'50%', background:s.color }} />
      {lang==='ar' ? s.ar : s.fr}
    </span>
  )
}

function Modal({ title, onClose, children }) {
  return (
    <div style={{ position:'fixed', inset:0, zIndex:50, display:'flex', alignItems:'center', justifyContent:'center', padding:'16px', background:'rgba(8,15,30,.5)' }} onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div style={{ background:'var(--card)', borderRadius:'18px', width:'100%', maxWidth:'440px', boxShadow:'0 24px 60px rgba(0,0,0,.25)', animation:'popIn .2s' }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'20px 24px', borderBottom:'1px solid var(--border)' }}>
          <h3 style={{ fontSize:'16px', fontWeight:800 }}>{title}</h3>
          <button onClick={onClose} style={{ width:'32px', height:'32px', borderRadius:'8px', border:'1px solid var(--border)', background:'transparent', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', color:'var(--muted)' }}><i className="fa-solid fa-xmark" /></button>
        </div>
        <div style={{ padding:'24px' }}>{children}</div>
      </div>
    </div>
  )
}

export default function Bills() {
  const { lang } = useTheme()
  const today = new Date()
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth()+1)
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [bills, setBills] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [payModal, setPayModal] = useState(null)
  const [payAmount, setPayAmount] = useState('')
  const [payMethod, setPayMethod] = useState('cash')
  const [payNotes, setPayNotes] = useState('')
  const [paying, setPaying] = useState(false)
  const [payError, setPayError] = useState('')
  const [customers, setCustomers] = useState([])
  const [dblCustomer, setDblCustomer] = useState('')

  const [selected, setSelected] = useState(new Set())
  const toggleOne = id => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const allSelected = bills.length > 0 && bills.every(x => selected.has(x.id))
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(bills.map(x => x.id)))

  const MONTHS = lang==='ar' ? MONTHS_AR : MONTHS_FR

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const params = new URLSearchParams({ year, month })
      if (status) params.set('status', status)
      if (search) params.set('q', search)
      const res = await fetch(`/api/bills?${params}`, { credentials:'include' })
      const data = await res.json()
      setBills(Array.isArray(data) ? data : [])
      setSelected(new Set())
    } catch { setError('Erreur de chargement') }
    finally { setLoading(false) }
  }, [year, month, status, search])

  useEffect(() => { load() }, [load])

  // Customer list for the "2 mois" print selector (loaded once)
  useEffect(() => {
    fetch('/api/customers', { credentials:'include' })
      .then(r => r.json())
      .then(d => setCustomers(Array.isArray(d) ? d : []))
      .catch(() => setCustomers([]))
  }, [])

  function printDouble() {
    if (!dblCustomer) return
    window.open(`/api/bills/print-double/${dblCustomer}?year=${year}&start_month=${month}`, '_blank')
  }
  function printDoubleAll() {
    window.open(`/api/bills/print-double-all?year=${year}&start_month=${month}`, '_blank')
  }

  const round2 = n => Math.round(n*100)/100
  const totalDue = bills.reduce((s,b)=>s+b.amount_due,0)
  const totalPaid = bills.reduce((s,b)=>s+b.amount_paid,0)
  const totalOut = round2(totalDue-totalPaid)

  function openPay(bill) {
    setPayModal(bill)
    setPayAmount(round2(bill.amount_due-bill.amount_paid).toString())
    setPayMethod('cash'); setPayNotes(''); setPayError('')
  }

  async function submitPayment() {
    if (!payAmount||parseFloat(payAmount)<=0) { setPayError(lang==='ar'?'أدخل مبلغاً صحيحاً':'Montant invalide'); return }
    setPaying(true); setPayError('')
    try {
      const res = await fetch('/api/payments', {
        method:'POST', credentials:'include', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ bill_id:payModal.id, amount:parseFloat(payAmount), method:payMethod, notes:payNotes }),
      })
      const data = await res.json()
      if (!res.ok) { setPayError(data.error); return }
      setPayModal(null); load()
    } catch { setPayError('Erreur de connexion') }
    finally { setPaying(false) }
  }

  const thStyle = { textAlign:'start', padding:'13px 18px', fontSize:'11px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.05em', borderBottom:'1px solid var(--border)', whiteSpace:'nowrap' }
  const tdStyle = (bold) => ({ padding:'13px 14px', fontSize:'13px', borderBottom:'1px solid var(--border-2)', fontWeight:bold?700:400 })
  const INPUT_STYLE = { width:'100%', height:'44px', padding:'0 12px', border:'1.5px solid var(--border)', borderRadius:'10px', background:'var(--bg)', color:'var(--text)', fontSize:'14px', outline:'none' }

  return (
    <Layout>
      <div style={{ animation:'fadeIn .3s' }}>
        {/* Summary cards */}
        {bills.length>0 && (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:'16px', marginBottom:'18px' }}>
            {[
              { label:lang==='ar'?'إجمالي الفوترة':'Total facturé', value:`${totalDue.toFixed(2)} DH`, color:'#1D4F91', bg:'rgba(29,79,145,.1)', icon:'fa-file-invoice' },
              { label:lang==='ar'?'المحصل':'Encaissé', value:`${totalPaid.toFixed(2)} DH`, color:'#22C55E', bg:'rgba(34,197,94,.1)', icon:'fa-check-circle' },
              { label:lang==='ar'?'المتأخرات':'Impayés', value:`${totalOut.toFixed(2)} DH`, color:'#EF4444', bg:'rgba(239,68,68,.1)', icon:'fa-triangle-exclamation' },
            ].map(c => (
              <div key={c.label} style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', padding:'18px 20px', boxShadow:'var(--shadow-sm)', display:'flex', alignItems:'center', gap:'14px' }}>
                <div style={{ width:'46px', height:'46px', borderRadius:'13px', background:c.bg, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                  <i className={`fa-solid ${c.icon}`} style={{ fontSize:'19px', color:c.color }} />
                </div>
                <div>
                  <div style={{ fontSize:'22px', fontWeight:800, color:c.color }}>{c.value}</div>
                  <div style={{ fontSize:'13px', color:'var(--muted)', fontWeight:600, marginTop:'2px' }}>{c.label}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Filters */}
        <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:'12px', marginBottom:'18px' }}>
          <select value={year} onChange={e=>setYear(+e.target.value)} style={SELECT}>
            {YEARS.map(y=><option key={y}>{y}</option>)}
          </select>
          <select value={month} onChange={e=>setMonth(+e.target.value)} style={SELECT}>
            {MONTHS.slice(1).map((m,i)=><option key={i+1} value={i+1}>{m}</option>)}
          </select>
          <select value={status} onChange={e=>setStatus(e.target.value)} style={SELECT}>
            <option value="">{lang==='ar'?'جميع الحالات':'Tous les statuts'}</option>
            <option value="paid">{lang==='ar'?'مدفوعة':'Payé'}</option>
            <option value="partial">{lang==='ar'?'جزئي':'Partiel'}</option>
            <option value="unpaid">{lang==='ar'?'غير مدفوعة':'Impayé'}</option>
          </select>
          <label style={{ display:'flex', alignItems:'center', gap:'9px', height:'42px', padding:'0 14px', background:'var(--card)', border:'1px solid var(--border)', borderRadius:'11px', flex:1, minWidth:'200px' }}>
            <i className="fa-solid fa-magnifying-glass" style={{ fontSize:'13px', color:'var(--muted-2)' }} />
            <input value={search} onChange={e=>setSearch(e.target.value)} placeholder={lang==='ar'?'بحث...':'Rechercher...'}
              style={{ border:'none', outline:'none', background:'transparent', color:'var(--text)', fontSize:'14px', width:'100%' }} />
          </label>
          <button
            onClick={()=>window.open(`/api/bills/print-all?year=${year}&month=${month}`, '_blank')}
            disabled={bills.length===0}
            style={{ display:'flex', alignItems:'center', gap:'8px', height:'42px', padding:'0 16px', background: bills.length===0 ? 'var(--border)' : 'var(--primary-2)', border:'none', borderRadius:'11px', color:'#fff', fontSize:'13.5px', fontWeight:700, cursor: bills.length===0 ? 'not-allowed':'pointer', whiteSpace:'nowrap' }}>
            <i className="fa-solid fa-print" style={{ fontSize:'13px' }} />
            {lang==='ar' ? 'طباعة كل الإشعارات' : 'Imprimer tous les Avis'}
          </button>
          <button
            onClick={()=>window.open(`/api/bills/print-all?ids=${[...selected].join(',')}`, '_blank')}
            disabled={selected.size===0}
            title={lang==='ar' ? '3 في كل صفحة A4' : '3 par page A4'}
            style={{ display:'flex', alignItems:'center', gap:'8px', height:'42px', padding:'0 16px', background:'transparent', border:`1px solid ${selected.size===0 ? 'var(--border)' : 'var(--primary-2)'}`, borderRadius:'11px', color: selected.size===0 ? 'var(--muted-2)' : 'var(--primary-2)', fontSize:'13.5px', fontWeight:700, cursor: selected.size===0 ? 'not-allowed':'pointer', whiteSpace:'nowrap' }}>
            <i className="fa-solid fa-square-check" style={{ fontSize:'13px' }} />
            {lang==='ar' ? `طباعة المحدد (${selected.size})` : `Imprimer la sélection (${selected.size})`}
          </button>
        </div>

        {/* Two-month print bar (read-only view of 2 consecutive existing bills) */}
        <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:'12px', marginBottom:'18px', padding:'12px 14px', background:'var(--card)', border:'1px dashed var(--border)', borderRadius:'12px' }}>
          <span style={{ fontSize:'12.5px', fontWeight:700, color:'var(--muted)', display:'flex', alignItems:'center', gap:'7px' }}>
            <i className="fa-solid fa-layer-group" style={{ fontSize:'13px', color:'var(--primary-2)' }} />
            {lang==='ar' ? `طباعة شهرين (${MONTHS[month]} + ${MONTHS[month===12?1:month+1]})` : `Imprimer 2 mois (${MONTHS_FR[month]} + ${MONTHS_FR[month===12?1:month+1]})`}
          </span>
          <select value={dblCustomer} onChange={e=>setDblCustomer(e.target.value)} style={{ ...SELECT, minWidth:'240px', flex:1 }}>
            <option value="">{lang==='ar' ? 'اختر منخرطاً...' : 'Choisir un adhérent...'}</option>
            {customers.map(c => (
              <option key={c.id} value={c.id}>{c.meter_number} — {c.name}</option>
            ))}
          </select>
          <button
            onClick={printDouble}
            disabled={!dblCustomer}
            style={{ display:'flex', alignItems:'center', gap:'8px', height:'42px', padding:'0 16px', background: !dblCustomer ? 'var(--border)' : 'var(--primary-2)', border:'none', borderRadius:'11px', color:'#fff', fontSize:'13.5px', fontWeight:700, cursor: !dblCustomer ? 'not-allowed':'pointer', whiteSpace:'nowrap' }}>
            <i className="fa-solid fa-print" style={{ fontSize:'13px' }} />
            {lang==='ar' ? 'إشعار شهرين' : 'Imprimer 2 mois'}
          </button>
          <button
            onClick={printDoubleAll}
            style={{ display:'flex', alignItems:'center', gap:'8px', height:'42px', padding:'0 16px', background:'transparent', border:'1px solid var(--primary-2)', borderRadius:'11px', color:'var(--primary-2)', fontSize:'13.5px', fontWeight:700, cursor:'pointer', whiteSpace:'nowrap' }}>
            <i className="fa-solid fa-print" style={{ fontSize:'13px' }} />
            {lang==='ar' ? 'شهرين — كل المنخرطين' : '2 mois — tous'}
          </button>
        </div>

        {error && <div style={{ background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:'10px', padding:'12px 16px', marginBottom:'14px', fontSize:'13px', color:'var(--danger)' }}>{error}</div>}

        {/* Table */}
        <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', overflow:'hidden' }}>
          <div style={{ overflowX:'auto' }}>
            <table style={{ borderCollapse:'collapse', minWidth:'920px' }}>
              <thead>
                <tr>
                  <th style={{ ...thStyle, width:'36px' }}><input type="checkbox" checked={allSelected} onChange={toggleAll} style={{ width:'16px', height:'16px', cursor:'pointer', accentColor:'var(--primary-2)' }} /></th>
                  {[lang==='ar'?'جولة':'Tour', lang==='ar'?'المنخرط':'Adhérent', lang==='ar'?'الشهر':'Période', 'Ancien', 'Nouveau', 'm³', 'Eau DH', 'Maint.', lang==='ar'?'المجموع':'Total', lang==='ar'?'مدفوع':'Payé', lang==='ar'?'الحالة':'Statut', lang==='ar'?'إشعار':'Avis', lang==='ar'?'أداء':'Payer'].map(h=>(
                    <th key={h} style={thStyle}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={14} style={{ textAlign:'center', padding:'40px', color:'var(--muted-2)' }}>
                    <i className="fa-solid fa-spinner" style={{ animation:'spin 0.7s linear infinite', marginRight:'8px' }} />
                    {lang==='ar'?'جاري التحميل...':'Chargement...'}
                  </td></tr>
                ) : bills.length===0 ? (
                  <tr><td colSpan={14} style={{ textAlign:'center', padding:'40px', color:'var(--muted-2)', fontSize:'14px' }}>
                    {lang==='ar'?'لا توجد فواتير لهذا الشهر':'Aucune facture pour cette période'}
                  </td></tr>
                ) : bills.map(b=>(
                  <tr key={b.id} style={{ transition:'background .12s' }}
                    onMouseEnter={e=>e.currentTarget.style.background='var(--card-2)'}
                    onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                    <td style={tdStyle(false)}><input type="checkbox" checked={selected.has(b.id)} onChange={()=>toggleOne(b.id)} style={{ width:'16px', height:'16px', cursor:'pointer', accentColor:'var(--primary-2)' }} /></td>
                    <td style={{ ...tdStyle(true), color:'var(--orange)' }}>{b.billing_round}</td>
                    <td style={tdStyle(true)}>{b.customer_name}</td>
                    <td style={{ ...tdStyle(false), color:'var(--muted)' }}>{MONTHS[b.month]} {b.year}</td>
                    <td style={{ ...tdStyle(false), color:'var(--muted)', textAlign:'center' }}>{b.old_reading?.toFixed(1)}</td>
                    <td style={{ ...tdStyle(false), color:'var(--muted)', textAlign:'center' }}>{b.new_reading?.toFixed(1)}</td>
                    <td style={{ ...tdStyle(true), textAlign:'center' }}>{b.consumption?.toFixed(1)}</td>
                    <td style={{ ...tdStyle(false), textAlign:'center', color:'var(--muted)' }}>{b.water_charge?.toFixed(2)}</td>
                    <td style={{ ...tdStyle(false), textAlign:'center', color:'var(--muted)' }}>{b.maintenance?.toFixed(2)}</td>
                    <td style={{ ...tdStyle(true), color:'var(--primary-2)', textAlign:'center' }}>{b.amount_due?.toFixed(2)}</td>
                    <td style={{ ...tdStyle(true), color:'var(--green)', textAlign:'center' }}>{b.amount_paid?.toFixed(2)}</td>
                    <td style={tdStyle(false)}>
                      <StatusBadge status={b.status} lang={lang} />
                    </td>
                    <td style={{ ...tdStyle(false), textAlign:'center' }}>
                      <button onClick={()=>window.open(`/api/bills/${b.id}/pdf`,'_blank')}
                        style={{ height:'30px', padding:'0 12px', borderRadius:'7px', border:'1px solid var(--primary-2)', background:'transparent', color:'var(--primary-2)', fontSize:'12px', fontWeight:700, cursor:'pointer', whiteSpace:'nowrap' }}>
                        <i className="fa-solid fa-file-lines" style={{ fontSize:'11px', marginRight:'5px' }} />
                        {lang==='ar' ? 'إشعار' : 'Avis'}
                      </button>
                    </td>
                    <td style={{ ...tdStyle(false), textAlign:'center' }}>
                      {b.status!=='paid' && (
                        <button onClick={()=>openPay(b)}
                          style={{ height:'30px', padding:'0 12px', borderRadius:'7px', border:'none', background:'var(--green)', color:'#fff', fontSize:'12px', fontWeight:700, cursor:'pointer' }}>
                          <i className="fa-solid fa-plus" style={{ fontSize:'10px', marginRight:'4px' }} />
                          {lang==='ar'?'أداء':'Payer'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {payModal && (
        <Modal title={lang==='ar'?'تسجيل الأداء':'Enregistrer un paiement'} onClose={()=>setPayModal(null)}>
          <div style={{ display:'flex', flexDirection:'column', gap:'16px' }}>
            <div style={{ background:'var(--bg)', borderRadius:'10px', padding:'14px 16px' }}>
              <div style={{ fontWeight:700, fontSize:'14px' }}>{payModal.customer_name}</div>
              <div style={{ fontSize:'12px', color:'var(--muted)', marginTop:'4px' }}>
                {lang==='ar'?'المجموع':'Total'}: {payModal.amount_due?.toFixed(2)} DH
                &nbsp;—&nbsp;
                {lang==='ar'?'مدفوع':'Payé'}: {payModal.amount_paid?.toFixed(2)} DH
              </div>
              <div style={{ fontSize:'13px', fontWeight:700, color:'var(--danger)', marginTop:'4px' }}>
                {lang==='ar'?'المتبقي':'Restant'}: {round2(payModal.amount_due-payModal.amount_paid).toFixed(2)} DH
              </div>
            </div>
            <div>
              <label style={{ display:'block', fontSize:'12px', fontWeight:700, color:'var(--muted)', marginBottom:'7px', textTransform:'uppercase', letterSpacing:'.05em' }}>
                {lang==='ar'?'المبلغ المدفوع (DH)':'Montant payé (DH)'}
              </label>
              <input type="number" step="0.01" min="0.01" value={payAmount} onChange={e=>setPayAmount(e.target.value)} style={INPUT_STYLE} />
            </div>
            <div>
              <label style={{ display:'block', fontSize:'12px', fontWeight:700, color:'var(--muted)', marginBottom:'7px', textTransform:'uppercase', letterSpacing:'.05em' }}>
                {lang==='ar'?'طريقة الأداء':'Mode de paiement'}
              </label>
              <select value={payMethod} onChange={e=>setPayMethod(e.target.value)} style={{ ...INPUT_STYLE, cursor:'pointer' }}>
                <option value="cash">{lang==='ar'?'نقداً':'Espèces'}</option>
                <option value="card">{lang==='ar'?'بطاقة':'Carte'}</option>
                <option value="transfer">{lang==='ar'?'تحويل':'Virement'}</option>
                <option value="cheque">{lang==='ar'?'شيك':'Chèque'}</option>
              </select>
            </div>
            <div>
              <label style={{ display:'block', fontSize:'12px', fontWeight:700, color:'var(--muted)', marginBottom:'7px', textTransform:'uppercase', letterSpacing:'.05em' }}>
                {lang==='ar'?'ملاحظات':'Notes'}
              </label>
              <input value={payNotes} onChange={e=>setPayNotes(e.target.value)} style={INPUT_STYLE} placeholder={lang==='ar'?'اختياري':'Optionnel'} />
            </div>
            {payError && <div style={{ color:'var(--danger)', fontSize:'13px' }}>{payError}</div>}
            <div style={{ display:'flex', gap:'10px' }}>
              <button onClick={submitPayment} disabled={paying} style={{ flex:1, height:'44px', background:paying?'#86efac':'var(--green)', border:'none', borderRadius:'11px', color:'#fff', fontSize:'14px', fontWeight:700, cursor:paying?'not-allowed':'pointer' }}>
                {paying?'...':(lang==='ar'?'تأكيد الأداء':'Confirmer')}
              </button>
              <button onClick={()=>setPayModal(null)} style={{ flex:1, height:'44px', background:'var(--bg)', border:'1px solid var(--border)', borderRadius:'11px', color:'var(--text)', fontSize:'14px', fontWeight:600, cursor:'pointer' }}>
                {lang==='ar'?'إلغاء':'Annuler'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </Layout>
  )
}
