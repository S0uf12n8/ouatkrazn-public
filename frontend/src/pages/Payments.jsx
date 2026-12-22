import { useState, useEffect, useCallback } from 'react'
import Layout from '../components/Layout'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

const MONTHS_FR = ['','Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre']
const MONTHS_AR = ['','يناير','فبراير','مارس','أبريل','ماي','يونيو','يوليوز','غشت','شتنبر','أكتوبر','نونبر','دجنبر']

const METHOD_LABELS = { cash:'Espèces', card:'Carte', transfer:'Virement', cheque:'Chèque' }

// Year dropdown range: from 2024 up to 2040 (generated, not hardcoded)
const YEARS = Array.from({ length: 2040 - 2024 + 1 }, (_, i) => 2024 + i)

const SELECT = { height:'42px', padding:'0 14px', background:'var(--card)', border:'1px solid var(--border)', borderRadius:'11px', color:'var(--text)', fontSize:'14px', fontWeight:600, cursor:'pointer' }

export default function Payments() {
  const { user } = useAuth()
  const { lang } = useTheme()
  const today = new Date()
  const [payments, setPayments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth()+1)
  const [search, setSearch] = useState('')

  const [selected, setSelected] = useState(new Set())
  const toggleOne = id => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const allSelected = payments.length > 0 && payments.every(x => selected.has(x.id))
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(payments.map(x => x.id)))

  const MONTHS = lang==='ar' ? MONTHS_AR : MONTHS_FR

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const params = new URLSearchParams({ year, month })
      if (search) params.set('q', search)
      const res = await fetch(`/api/payments?${params}`, { credentials:'include' })
      const data = await res.json()
      setPayments(Array.isArray(data) ? data : [])
      setSelected(new Set())
    } catch { setError('Erreur de chargement') }
    finally { setLoading(false) }
  }, [year, month, search])

  useEffect(() => { load() }, [load])

  async function deletePayment(id) {
    if (!window.confirm(lang==='ar'?'هل تريد حذف هذا الأداء؟':'Supprimer ce paiement ?')) return
    try {
      await fetch(`/api/payments/${id}`, { method:'DELETE', credentials:'include' })
      load()
    } catch { setError('Erreur de suppression') }
  }

  const [editing, setEditing] = useState(null)   // { id, amount, paid_at, notes }
  const [editError, setEditError] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  async function saveEdit() {
    setSavingEdit(true); setEditError('')
    try {
      const res = await fetch(`/api/payments/${editing.id}`, {
        method:'PUT', credentials:'include', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ amount: editing.amount, paid_at: editing.paid_at, notes: editing.notes }),
      })
      const data = await res.json().catch(()=>({}))
      if (!res.ok) { setEditError(data.error || (lang==='ar'?'تعذر الحفظ':'Enregistrement impossible')); return }
      setEditing(null); load()
    } catch { setEditError(lang==='ar'?'تعذر الاتصال بالخادم':'Serveur injoignable') }
    finally { setSavingEdit(false) }
  }

  const total = payments.reduce((s,p)=>s+p.amount,0)
  const count = payments.length
  const pending = 0 // computed from bills

  const thStyle = { textAlign:'start', padding:'13px 18px', fontSize:'11px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.05em', borderBottom:'1px solid var(--border)', whiteSpace:'nowrap' }
  const tdStyle = (bold) => ({ padding:'13px 14px', fontSize:'13px', borderBottom:'1px solid var(--border-2)', fontWeight:bold?700:400 })

  return (
    <Layout>
      <div style={{ animation:'fadeIn .3s' }}>
        {/* Summary cards */}
        {payments.length>0 && (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:'16px', marginBottom:'18px' }}>
            {[
              { label:lang==='ar'?'إجمالي المحصل':'Total encaissé', value:`${total.toFixed(2)} DH`, sub:`${count} ${lang==='ar'?'عملية':'opération(s)'}`, color:'#1D4F91', bg:'rgba(29,79,145,.1)', icon:'fa-sack-dollar' },
              { label:lang==='ar'?'عدد المدفوعات':'Nombre de paiements', value:count, sub:lang==='ar'?'مدفوعة ومسجلة':'Payé et enregistré', color:'#22C55E', bg:'rgba(34,197,94,.1)', icon:'fa-receipt' },
              { label:lang==='ar'?'آخر أداء':'Dernier paiement', value:payments[0]?.paid_at?.slice(0,10) || '—', sub:payments[0]?.customer_name || '—', color:'#F59E0B', bg:'rgba(245,158,11,.1)', icon:'fa-clock' },
            ].map(c => (
              <div key={c.label} style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', padding:'18px 20px', boxShadow:'var(--shadow-sm)', display:'flex', alignItems:'center', gap:'14px' }}>
                <div style={{ width:'46px', height:'46px', borderRadius:'13px', background:c.bg, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                  <i className={`fa-solid ${c.icon}`} style={{ fontSize:'19px', color:c.color }} />
                </div>
                <div style={{ minWidth:0 }}>
                  <div style={{ fontSize:'22px', fontWeight:800, color:c.color, whiteSpace:'nowrap' }}>{c.value}</div>
                  <div style={{ fontSize:'13px', color:'var(--muted)', fontWeight:600, marginTop:'2px' }}>{c.label}</div>
                  <div style={{ fontSize:'12px', color:'var(--muted-2)', marginTop:'6px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{c.sub}</div>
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
          <label style={{ display:'flex', alignItems:'center', gap:'9px', height:'42px', padding:'0 14px', background:'var(--card)', border:'1px solid var(--border)', borderRadius:'11px', flex:1, minWidth:'200px' }}>
            <i className="fa-solid fa-magnifying-glass" style={{ fontSize:'13px', color:'var(--muted-2)' }} />
            <input value={search} onChange={e=>setSearch(e.target.value)} placeholder={lang==='ar'?'بحث بالاسم أو رقم العداد...':'Rechercher par nom ou N° compteur...'}
              style={{ border:'none', outline:'none', background:'transparent', color:'var(--text)', fontSize:'14px', width:'100%' }} />
          </label>
          <button
            onClick={()=>window.open(`/api/payments/recu-all?year=${year}&month=${month}`, '_blank')}
            disabled={payments.length===0}
            style={{ display:'flex', alignItems:'center', gap:'8px', height:'42px', padding:'0 16px', background: payments.length===0 ? 'var(--border)' : 'var(--primary-2)', border:'none', borderRadius:'11px', color:'#fff', fontSize:'13.5px', fontWeight:700, cursor: payments.length===0 ? 'not-allowed':'pointer', whiteSpace:'nowrap' }}>
            <i className="fa-solid fa-print" style={{ fontSize:'13px' }} />
            {lang==='ar' ? 'طباعة كل الوصولات' : 'Imprimer tous les Reçus'}
          </button>
          <button
            onClick={()=>window.open(`/api/payments/recu-all?ids=${[...selected].join(',')}`, '_blank')}
            disabled={selected.size===0}
            title={lang==='ar' ? '3 في كل صفحة A4' : '3 par page A4'}
            style={{ display:'flex', alignItems:'center', gap:'8px', height:'42px', padding:'0 16px', background:'transparent', border:`1px solid ${selected.size===0 ? 'var(--border)' : 'var(--primary-2)'}`, borderRadius:'11px', color: selected.size===0 ? 'var(--muted-2)' : 'var(--primary-2)', fontSize:'13.5px', fontWeight:700, cursor: selected.size===0 ? 'not-allowed':'pointer', whiteSpace:'nowrap' }}>
            <i className="fa-solid fa-square-check" style={{ fontSize:'13px' }} />
            {lang==='ar' ? `طباعة المحدد (${selected.size})` : `Imprimer la sélection (${selected.size})`}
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
                  {['#', lang==='ar'?'المنخرط':'Adhérent', lang==='ar'?'الشهر':'Mois', lang==='ar'?'الجولة':'Tour', lang==='ar'?'المبلغ':'Montant', lang==='ar'?'طريقة الأداء':'Mode', lang==='ar'?'التاريخ':'Date', lang==='ar'?'ملاحظات':'Notes', lang==='ar'?'إجراء':'Action'].map(h=>(
                    <th key={h} style={thStyle}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={10} style={{ textAlign:'center', padding:'40px', color:'var(--muted-2)' }}>
                    <i className="fa-solid fa-spinner" style={{ animation:'spin 0.7s linear infinite', marginRight:'8px' }} />
                    {lang==='ar'?'جاري التحميل...':'Chargement...'}
                  </td></tr>
                ) : payments.length===0 ? (
                  <tr><td colSpan={10} style={{ textAlign:'center', padding:'40px', color:'var(--muted-2)', fontSize:'14px' }}>
                    {lang==='ar'?'لا توجد مدفوعات بعد':'Aucun paiement enregistré'}
                  </td></tr>
                ) : payments.map(p=>(
                  <tr key={p.id} style={{ transition:'background .12s' }}
                    onMouseEnter={e=>e.currentTarget.style.background='var(--card-2)'}
                    onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                    <td style={tdStyle(false)}><input type="checkbox" checked={selected.has(p.id)} onChange={()=>toggleOne(p.id)} style={{ width:'16px', height:'16px', cursor:'pointer', accentColor:'var(--primary-2)' }} /></td>
                    <td style={{ ...tdStyle(true), color:'var(--primary-2)' }}>#{p.id}</td>
                    <td style={tdStyle(true)}>{p.customer_name}</td>
                    <td style={{ ...tdStyle(false), color:'var(--muted)' }}>{MONTHS[p.month]} {p.year}</td>
                    <td style={{ ...tdStyle(true), textAlign:'center', color:'var(--orange)' }}>{p.billing_round}</td>
                    <td style={{ ...tdStyle(true), color:'var(--green)' }}>{p.amount?.toFixed(2)} DH</td>
                    <td style={tdStyle(false)}>
                      <span style={{ fontSize:'11.5px', fontWeight:700, background:'var(--bg)', padding:'4px 10px', borderRadius:'20px', border:'1px solid var(--border)' }}>
                        {METHOD_LABELS[p.method] || p.method || 'Espèces'}
                      </span>
                    </td>
                    <td style={{ ...tdStyle(false), color:'var(--muted)' }}>{p.paid_at?.slice(0,10)}</td>
                    <td style={{ ...tdStyle(false), color:'var(--muted-2)', maxWidth:'160px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{p.notes||'—'}</td>
                    <td style={tdStyle(false)}>
                      <div style={{ display:'flex', alignItems:'center', gap:'6px', justifyContent:'flex-end', whiteSpace:'nowrap' }}>
                        <button onClick={()=>window.open(`/api/payments/${p.id}/recu`,'_blank')}
                          style={{ height:'30px', padding:'0 12px', borderRadius:'7px', border:'1px solid var(--primary-2)', background:'transparent', color:'var(--primary-2)', fontSize:'12px', fontWeight:700, cursor:'pointer', whiteSpace:'nowrap' }}>
                          <i className="fa-solid fa-receipt" style={{ fontSize:'11px', marginRight:'4px' }} />
                          {lang==='ar'?'وصل':'Reçu'}
                        </button>
                        {user?.role==='admin' && (
                          <button onClick={()=>{ setEditError(''); setEditing({ id:p.id, amount:p.amount, paid_at:(p.paid_at||'').slice(0,10), notes:p.notes||'' }) }} style={{ height:'30px', padding:'0 12px', borderRadius:'7px', border:'1px solid var(--border)', background:'transparent', color:'var(--text)', fontSize:'12px', fontWeight:700, cursor:'pointer', whiteSpace:'nowrap' }}>
                            <i className="fa-solid fa-pen" style={{ fontSize:'11px', marginRight:'4px' }} />
                            {lang==='ar'?'تعديل':'Modifier'}
                          </button>
                        )}
                        {user?.role==='admin' && (
                          <button onClick={()=>deletePayment(p.id)} style={{ height:'30px', padding:'0 12px', borderRadius:'7px', border:'1px solid rgba(239,68,68,.3)', background:'transparent', color:'var(--danger)', fontSize:'12px', fontWeight:700, cursor:'pointer', whiteSpace:'nowrap' }}>
                            <i className="fa-solid fa-trash" style={{ fontSize:'11px', marginRight:'4px' }} />
                            {lang==='ar'?'حذف':'Supprimer'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {editing && (
        <div onClick={()=>!savingEdit && setEditing(null)} style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.45)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:100 }}>
          <div onClick={e=>e.stopPropagation()} style={{ width:'380px', background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', padding:'22px', boxShadow:'var(--shadow-sm)' }}>
            <div style={{ fontSize:'16px', fontWeight:800, marginBottom:'4px' }}>
              {lang==='ar'?`تعديل الأداء #${editing.id}`:`Modifier le paiement #${editing.id}`}
            </div>
            <label style={{ display:'block', fontSize:'12px', fontWeight:700, color:'var(--muted)', margin:'12px 0 6px' }}>{lang==='ar'?'المبلغ (درهم)':'Montant (DH)'}</label>
            <input type="number" step="0.01" min="0" value={editing.amount} onChange={e=>setEditing({ ...editing, amount:e.target.value })} style={{ width:'100%', height:'40px', padding:'0 12px', background:'var(--bg)', border:'1px solid var(--border)', borderRadius:'9px', color:'var(--text)', fontSize:'14px', boxSizing:'border-box' }} />
            <label style={{ display:'block', fontSize:'12px', fontWeight:700, color:'var(--muted)', margin:'12px 0 6px' }}>{lang==='ar'?'التاريخ':'Date'}</label>
            <input type="date" value={editing.paid_at} onChange={e=>setEditing({ ...editing, paid_at:e.target.value })} style={{ width:'100%', height:'40px', padding:'0 12px', background:'var(--bg)', border:'1px solid var(--border)', borderRadius:'9px', color:'var(--text)', fontSize:'14px', boxSizing:'border-box' }} />
            <label style={{ display:'block', fontSize:'12px', fontWeight:700, color:'var(--muted)', margin:'12px 0 6px' }}>{lang==='ar'?'ملاحظات':'Notes'}</label>
            <input value={editing.notes} onChange={e=>setEditing({ ...editing, notes:e.target.value })} style={{ width:'100%', height:'40px', padding:'0 12px', background:'var(--bg)', border:'1px solid var(--border)', borderRadius:'9px', color:'var(--text)', fontSize:'14px', boxSizing:'border-box' }} />
            {editError && <div style={{ marginTop:'12px', fontSize:'12.5px', color:'var(--danger)' }}>{editError}</div>}
            <div style={{ display:'flex', justifyContent:'flex-end', gap:'8px', marginTop:'18px' }}>
              <button onClick={()=>setEditing(null)} disabled={savingEdit} style={{ height:'30px', padding:'0 12px', borderRadius:'7px', border:'1px solid var(--border)', background:'transparent', color:'var(--text)', fontSize:'12px', fontWeight:700, cursor:'pointer', whiteSpace:'nowrap' }}>{lang==='ar'?'إلغاء':'Annuler'}</button>
              <button onClick={saveEdit} disabled={savingEdit} style={{ ...{ height:'30px', padding:'0 12px', borderRadius:'7px', border:'1px solid var(--border)', background:'transparent', color:'var(--text)', fontSize:'12px', fontWeight:700, cursor:'pointer', whiteSpace:'nowrap' }, background:'var(--primary-2)', border:'none', color:'#fff' }}>
                {savingEdit ? '…' : (lang==='ar'?'حفظ':'Enregistrer')}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
