import { useState, useEffect, useCallback } from 'react'
import Layout from '../components/Layout'
import { useTheme } from '../context/ThemeContext'

const MONTHS_FR = ['','Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre']
const MONTHS_AR = ['','يناير','فبراير','مارس','أبريل','ماي','يونيو','يوليوز','غشت','شتنبر','أكتوبر','نونبر','دجنبر']

// Year dropdown range: from 2024 up to 2040 (generated, not hardcoded)
const YEARS = Array.from({ length: 2040 - 2024 + 1 }, (_, i) => 2024 + i)

const STATUS = {
  paid:    { color:'#22C55E', bg:'rgba(34,197,94,.12)',  label:{ fr:'Payé',    ar:'مدفوعة' } },
  partial: { color:'#F59E0B', bg:'rgba(245,158,11,.12)', label:{ fr:'Partiel', ar:'جزئي' } },
  unpaid:  { color:'#EF4444', bg:'rgba(239,68,68,.12)',  label:{ fr:'Impayé',  ar:'غير مدفوعة' } },
}

const SELECT_STYLE = {
  height:'40px', padding:'0 12px', background:'var(--bg)', border:'1px solid var(--border)',
  borderRadius:'10px', color:'var(--text)', fontSize:'13.5px', fontWeight:600,
}

const INPUT_NUM = {
  width:'80px', padding:'6px 8px', textAlign:'center', border:'1.5px solid var(--border)',
  borderRadius:'8px', fontSize:'13px', color:'var(--text)', background:'var(--bg)', outline:'none',
}

// The "Compteur remplacé" column is HIDDEN in the UI (kept in code, not removed).
// Flip to true to show the checkbox + old_final / new_start inputs again. While
// hidden, all rows are treated as normal so nouveau < ancien is still blocked.
const SHOW_METER_REPLACEMENT = false

export default function Readings() {
  const { lang } = useTheme()
  const today = new Date()
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth()+1)
  const [billingRound, setBillingRound] = useState(41)
  const [issueDate, setIssueDate] = useState(today.toISOString().slice(0,10))
  const [dueDate, setDueDate] = useState(() => { const d=new Date(today); d.setDate(d.getDate()+10); return d.toISOString().slice(0,10) })
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(null)
  const [error, setError] = useState('')

  const MONTHS = lang==='ar' ? MONTHS_AR : MONTHS_FR

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const res = await fetch(`/api/readings/month?year=${year}&month=${month}`, { credentials:'include' })
      const data = await res.json()
      setEntries(data.map(item => ({
        customer: item.customer,
        // Auto-fill "ancien" from the previous round's "nouveau" when no reading
        // has been entered yet for this month. 0 if there's no prior reading.
        old_reading: item.reading
          ? item.reading.old_reading
          : (item.prev_new != null ? item.prev_new : 0),
        autofilled: !item.reading && item.prev_new != null,
        new_reading: item.reading ? item.reading.new_reading : '',
        late_fees: item.reading ? item.reading.late_fees||0 : 0,
        is_meter_replacement: item.reading ? !!item.reading.is_meter_replacement : false,
        old_final_reading: item.reading && item.reading.old_final_reading != null ? item.reading.old_final_reading : '',
        new_start_reading: item.reading && item.reading.new_start_reading != null ? item.reading.new_start_reading : '',
        saved: !!item.reading,
        bill_status: item.reading?.bill_status||null,
        amount_due: item.reading?.amount_due||null,
      })))
    } catch { setError(lang==='ar'?'خطأ في تحميل البيانات':'Erreur de chargement') }
    finally { setLoading(false) }
  }, [year, month, lang])

  useEffect(() => { load() }, [load])

  function updateEntry(idx, field, value) {
    setEntries(prev => prev.map((e,i) => i===idx ? {...e,[field]:value} : e))
  }

  function getConsumption(e) {
    const o=parseFloat(e.old_reading), n=parseFloat(e.new_reading)
    if (isNaN(o)||isNaN(n)) return null
    if (e.is_meter_replacement) {
      // Meter swap: (old meter tail) + (new meter usage). Needs both indices.
      const of=parseFloat(e.old_final_reading), ns=parseFloat(e.new_start_reading)
      if (isNaN(of)||isNaN(ns)) return null
      return Math.round(((of-o)+(n-ns))*1000)/1000
    }
    return Math.round((n-o)*1000)/1000   // may be negative → flagged by rowError
  }

  // Inline validation for one row. Returns an error string (in the active
  // language) when the entered reading is invalid, else null.
  function rowError(e) {
    if (e.old_reading==='' || e.new_reading==='') return null
    const o=parseFloat(e.old_reading), n=parseFloat(e.new_reading)
    if (isNaN(o)||isNaN(n)) return null
    if (!e.is_meter_replacement) {
      if (n < o) return lang==='ar'
        ? 'القراءة الجديدة لا يمكن أن تكون أقل من القديمة'
        : "Le nouveau relevé ne peut pas être inférieur à l'ancien"
      return null
    }
    const of=parseFloat(e.old_final_reading), ns=parseFloat(e.new_start_reading)
    if (e.old_final_reading==='' || e.new_start_reading==='' || isNaN(of) || isNaN(ns))
      return lang==='ar'
        ? 'أدخل القراءة النهائية للعداد القديم ومؤشر انطلاق العداد الجديد'
        : "Saisir l'index final de l'ancien compteur et l'index de départ du nouveau"
    if (of < o) return lang==='ar'
      ? 'النهائي للعداد القديم يجب أن يكون ≥ القراءة القديمة'
      : "Index final ancien compteur ≥ ancien relevé"
    if (n < ns) return lang==='ar'
      ? 'الجديد يجب أن يكون ≥ مؤشر انطلاق العداد الجديد'
      : "Nouveau relevé ≥ index de départ du nouveau compteur"
    return null
  }

  const invalidCount = entries.filter(e => e.old_reading!=='' && e.new_reading!=='' && rowError(e)).length

  function getTotal(e) {
    const cons=getConsumption(e)
    if (cons===null) return null
    // Total = water (cons × 4) + maintenance (10) + penalty (late_fees). Acomptes removed.
    return Math.round((cons*4 + 10 + parseFloat(e.late_fees||0))*100)/100
  }

  async function saveAll() {
    const toSave = entries.filter(e => e.old_reading!=='' && e.new_reading!=='')
    if (!toSave.length) { setError(lang==='ar'?'أدخل قراءة واحدة على الأقل':'Entrez au moins une lecture'); return }
    if (toSave.some(rowError)) {
      setError(lang==='ar'
        ? 'صحّح الأسطر التي بها خطأ قبل الحفظ'
        : 'Corrigez les lignes en erreur avant d\'enregistrer'); return
    }
    setSaving(true); setError('')
    try {
      const payload = toSave.map(e => ({
        customer_id: e.customer.id, year, month, billing_round: billingRound,
        old_reading: parseFloat(e.old_reading), new_reading: parseFloat(e.new_reading),
        late_fees: parseFloat(e.late_fees||0),
        issue_date: issueDate, due_date: dueDate,
        is_meter_replacement: !!e.is_meter_replacement,
        old_final_reading: e.is_meter_replacement && e.old_final_reading!=='' ? parseFloat(e.old_final_reading) : null,
        new_start_reading: e.is_meter_replacement && e.new_start_reading!=='' ? parseFloat(e.new_start_reading) : null,
      }))
      const res = await fetch('/api/readings/batch', { method:'POST', credentials:'include', headers:{'Content-Type':'application/json'}, body:JSON.stringify({readings:payload}) })
      const result = await res.json()
      setSaved(result)
      await load()
    } catch { setError(lang==='ar'?'خطأ في الحفظ':'Erreur lors de la sauvegarde') }
    finally { setSaving(false) }
  }

  const thStyle = { textAlign:'start', padding:'12px 14px', fontSize:'11px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.04em', borderBottom:'1px solid var(--border)', whiteSpace:'nowrap' }
  const tdStyle = { padding:'10px 10px', fontSize:'13px', borderBottom:'1px solid var(--border-2)', textAlign:'center' }

  return (
    <Layout>
      <div style={{ animation:'fadeIn .3s' }}>
        {/* Filters bar */}
        <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', padding:'16px 18px', display:'flex', flexWrap:'wrap', alignItems:'flex-end', gap:'14px', marginBottom:'18px' }}>
          <div style={{ display:'flex', flexDirection:'column', gap:'5px' }}>
            <label style={{ fontSize:'11.5px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.04em' }}>{lang==='ar'?'السنة':'Année'}</label>
            <select value={year} onChange={e=>setYear(+e.target.value)} style={SELECT_STYLE}>
              {YEARS.map(y=><option key={y}>{y}</option>)}
            </select>
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:'5px' }}>
            <label style={{ fontSize:'11.5px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.04em' }}>{lang==='ar'?'الشهر':'Mois'}</label>
            <select value={month} onChange={e=>setMonth(+e.target.value)} style={SELECT_STYLE}>
              {MONTHS.slice(1).map((m,i)=><option key={i+1} value={i+1}>{m}</option>)}
            </select>
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:'5px' }}>
            <label style={{ fontSize:'11.5px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.04em' }}>{lang==='ar'?'الجولة':'Tour'}</label>
            <input type="number" value={billingRound} onChange={e=>setBillingRound(+e.target.value)} style={{ ...SELECT_STYLE, width:'80px' }} />
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:'5px' }}>
            <label style={{ fontSize:'11.5px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.04em' }}>{lang==='ar'?'تاريخ الإشعار':'Date émission'}</label>
            <input type="date" value={issueDate} onChange={e=>setIssueDate(e.target.value)} style={SELECT_STYLE} />
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:'5px' }}>
            <label style={{ fontSize:'11.5px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.04em' }}>{lang==='ar'?'يؤدى قبل':'Échéance'}</label>
            <input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)} style={SELECT_STYLE} />
          </div>
          <div style={{ flex:1 }} />
          <button onClick={load} style={{ display:'flex', alignItems:'center', gap:'8px', height:'40px', padding:'0 16px', background:'var(--card)', border:'1px solid var(--border)', borderRadius:'10px', color:'var(--text)', fontSize:'13.5px', fontWeight:700, cursor:'pointer' }}>
            <i className="fa-solid fa-rotate" style={{ fontSize:'12px' }} />{lang==='ar'?'تحديث':'Actualiser'}
          </button>
          <button onClick={saveAll} disabled={saving || invalidCount>0}
            title={invalidCount>0 ? (lang==='ar'?'صحّح الأسطر التي بها خطأ':'Corrigez les lignes en erreur') : ''}
            style={{ display:'flex', alignItems:'center', gap:'8px', height:'40px', padding:'0 18px', background: invalidCount>0 ? 'var(--border)' : 'var(--green)', border:'none', borderRadius:'10px', color:'#fff', fontSize:'13.5px', fontWeight:700, cursor:(saving||invalidCount>0)?'not-allowed':'pointer', boxShadow: invalidCount>0 ? 'none' : '0 4px 12px rgba(34,197,94,.25)' }}>
            <i className="fa-solid fa-floppy-disk" style={{ fontSize:'13px' }} />
            {saving ? (lang==='ar'?'جاري الحفظ...':'Enregistrement...') : (lang==='ar'?'حفظ الكل':'Enregistrer tout')}
          </button>
        </div>

        {saved && (
          <div style={{ background:'rgba(34,197,94,.1)', border:'1px solid rgba(34,197,94,.3)', borderRadius:'10px', padding:'12px 16px', marginBottom:'14px', fontSize:'13px', color:'#16A34A', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
            <span><i className="fa-solid fa-check-circle" style={{ marginRight:'8px' }} />{saved.saved} {lang==='ar'?'قراءة محفوظة':'lecture(s) enregistrée(s)'}{saved.errors?.length>0 ? ` — ${saved.errors.length} erreur(s)` : ''}</span>
            <button onClick={()=>setSaved(null)} style={{ border:'none', background:'none', color:'#16A34A', cursor:'pointer', fontSize:'16px' }}>×</button>
          </div>
        )}
        {error && (
          <div style={{ background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:'10px', padding:'12px 16px', marginBottom:'14px', fontSize:'13px', color:'var(--danger)' }}>
            <i className="fa-solid fa-circle-exclamation" style={{ marginRight:'8px' }} />{error}
          </div>
        )}

        {/* Table */}
        <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', overflow:'hidden' }}>
          {loading ? (
            <div style={{ textAlign:'center', padding:'48px', color:'var(--muted-2)', fontSize:'14px' }}>
              <i className="fa-solid fa-spinner" style={{ animation:'spin 0.7s linear infinite', marginRight:'8px' }} />
              {lang==='ar'?'جاري التحميل...':'Chargement...'}
            </div>
          ) : (
            <div style={{ overflowX:'auto' }}>
              <table style={{ borderCollapse:'collapse', minWidth:'980px' }}>
                <thead>
                  <tr>
                    {[lang==='ar'?'المنخرط':'Adhérent', lang==='ar'?'العداد':'Compteur', lang==='ar'?'القديم':'Ancien', lang==='ar'?'الجديد':'Nouveau', ...(SHOW_METER_REPLACEMENT ? [lang==='ar'?'عداد مُستبدل':'Compteur remplacé'] : []), lang==='ar'?'الفرق م³':'Conso m³', lang==='ar'?'ماء':'Eau', 'Maintenance', lang==='ar'?'دعائر':'Pén.', lang==='ar'?'المجموع':'Total', lang==='ar'?'الحالة':'Statut'].map(h => (
                      <th key={h} style={thStyle}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e, idx) => {
                    const cons = getConsumption(e)
                    const total = getTotal(e)
                    const s = e.bill_status ? STATUS[e.bill_status] : null
                    const err = rowError(e)
                    return (
                      <tr key={e.customer.id} style={{ background: e.saved ? 'rgba(34,197,94,.04)' : 'transparent', transition:'background .12s' }}
                        onMouseEnter={ev=>ev.currentTarget.style.background=e.saved?'rgba(34,197,94,.08)':'var(--card-2)'}
                        onMouseLeave={ev=>ev.currentTarget.style.background=e.saved?'rgba(34,197,94,.04)':'transparent'}>
                        <td style={{ ...tdStyle, textAlign:'start', padding:'10px 14px' }}>
                          <div style={{ fontWeight:600, fontSize:'13px' }}>{e.customer.name}</div>
                          <div style={{ fontSize:'11px', color:'var(--muted-2)' }}>#{String(e.customer.id).padStart(3,'0')}</div>
                        </td>
                        <td style={{ ...tdStyle, color:'var(--muted)', fontFamily:'monospace' }}>{e.customer.meter_number}</td>
                        <td style={tdStyle}>
                          <input type="number" step="0.1" min="0" value={e.old_reading} onChange={ev=>updateEntry(idx,'old_reading',ev.target.value)} style={INPUT_NUM} placeholder="0" />
                        </td>
                        <td style={tdStyle}>
                          <input type="number" step="0.1" min="0" value={e.new_reading} onChange={ev=>updateEntry(idx,'new_reading',ev.target.value)}
                            style={{ ...INPUT_NUM, borderColor: err ? 'var(--danger)' : 'var(--border)', background: err ? 'rgba(239,68,68,.08)' : 'var(--bg)' }} placeholder="0" />
                          {err && (
                            <div style={{ marginTop:'4px', fontSize:'10.5px', fontWeight:600, color:'var(--danger)', maxWidth:'180px', lineHeight:1.25, whiteSpace:'normal' }}>
                              <i className="fa-solid fa-circle-exclamation" style={{ marginInlineEnd:'4px' }} />{err}
                            </div>
                          )}
                        </td>
                        {/* Compteur remplacé: flag + the two indices the swap consumption needs.
                            Hidden via SHOW_METER_REPLACEMENT (kept in code, not removed). */}
                        {SHOW_METER_REPLACEMENT && (
                        <td style={{ ...tdStyle, minWidth:'150px' }}>
                          <label style={{ display:'inline-flex', alignItems:'center', gap:'6px', fontSize:'11.5px', fontWeight:600, color:'var(--muted)', cursor:'pointer' }}>
                            <input type="checkbox" checked={!!e.is_meter_replacement}
                              onChange={ev=>updateEntry(idx,'is_meter_replacement',ev.target.checked)}
                              style={{ width:'15px', height:'15px', cursor:'pointer', accentColor:'var(--primary-2)' }} />
                            {lang==='ar'?'مُستبدل':'Remplacé'}
                          </label>
                          {e.is_meter_replacement && (
                            <div style={{ display:'flex', flexDirection:'column', gap:'5px', marginTop:'6px' }}>
                              <input type="number" step="0.1" min="0" value={e.old_final_reading}
                                onChange={ev=>updateEntry(idx,'old_final_reading',ev.target.value)}
                                style={{ ...INPUT_NUM, width:'110px' }}
                                placeholder={lang==='ar'?'نهاية القديم':'Fin ancien cpt.'} />
                              <input type="number" step="0.1" min="0" value={e.new_start_reading}
                                onChange={ev=>updateEntry(idx,'new_start_reading',ev.target.value)}
                                style={{ ...INPUT_NUM, width:'110px' }}
                                placeholder={lang==='ar'?'انطلاق الجديد':'Départ nouv.'} />
                            </div>
                          )}
                        </td>
                        )}
                        <td style={{ ...tdStyle, fontWeight:700 }}>{cons!==null ? cons.toFixed(1) : '—'}</td>
                        <td style={{ ...tdStyle, color:'var(--muted)' }}>{cons!==null ? (cons*4).toFixed(2) : '—'}</td>
                        <td style={{ ...tdStyle, color:'var(--muted-2)' }}>10.00</td>
                        <td style={tdStyle}>
                          <input type="number" step="0.01" min="0" value={e.late_fees} onChange={ev=>updateEntry(idx,'late_fees',ev.target.value)} style={{ ...INPUT_NUM, width:'64px' }} placeholder="0" />
                        </td>
                        <td style={{ ...tdStyle, fontWeight:800, color:'var(--primary-2)' }}>{total!==null ? total.toFixed(2) : '—'}</td>
                        <td style={tdStyle}>
                          {s ? (
                            <span style={{ fontSize:'11px', fontWeight:700, color:s.color, background:s.bg, padding:'3px 9px', borderRadius:'20px' }}>
                              {s.label[lang==='ar'?'ar':'fr']}
                            </span>
                          ) : <span style={{ color:'var(--muted-2)', fontSize:'12px' }}>—</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Layout>
  )
}
