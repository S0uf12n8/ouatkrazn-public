import { useState, useEffect, useCallback } from 'react'
import Layout from '../components/Layout'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useNavigate } from 'react-router-dom'

const SELECT = { height:'40px', padding:'0 12px', background:'var(--bg)', border:'1.5px solid var(--border)', borderRadius:'10px', color:'var(--text)', fontSize:'13.5px', fontWeight:600 }
const INPUT = { width:'100%', height:'42px', padding:'0 12px', border:'1.5px solid var(--border)', borderRadius:'10px', background:'var(--bg)', color:'var(--text)', fontSize:'14px', outline:'none' }

const TABS_CONFIG = [
  { key:'overview',  fr:'Vue générale',    ar:'نظرة عامة',       icon:'fa-gauge-high' },
  { key:'users',     fr:'Utilisateurs',    ar:'المستخدمون',       icon:'fa-users-gear' },
  { key:'tariffs',   fr:'Tarification',    ar:'التعريفة',          icon:'fa-tags' },
  { key:'audit',     fr:'Journal d\'audit', ar:'سجل العمليات',   icon:'fa-scroll' },
]

function TabBtn({ active, onClick, icon, children }) {
  return (
    <button onClick={onClick} style={{
      display:'flex', alignItems:'center', gap:'8px', padding:'10px 16px', borderRadius:'9px',
      border:'none', cursor:'pointer', fontFamily:'inherit',
      background: active ? 'var(--primary-2)' : 'transparent',
      color: active ? '#fff' : 'var(--muted)',
      fontSize:'13.5px', fontWeight: active ? 700 : 500, transition:'.15s',
    }}>
      <i className={`fa-solid ${icon}`} style={{ fontSize:'13px' }} />
      {children}
    </button>
  )
}

function Modal({ title, onClose, children }) {
  return (
    <div style={{ position:'fixed', inset:0, zIndex:50, display:'flex', alignItems:'center', justifyContent:'center', padding:'16px', background:'rgba(8,15,30,.5)' }} onClick={e=>e.target===e.currentTarget&&onClose()}>
      <div style={{ background:'var(--card)', borderRadius:'18px', width:'100%', maxWidth:'400px', boxShadow:'0 24px 60px rgba(0,0,0,.25)', animation:'popIn .2s' }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'20px 24px', borderBottom:'1px solid var(--border)' }}>
          <h3 style={{ fontSize:'16px', fontWeight:800 }}>{title}</h3>
          <button onClick={onClose} style={{ width:'32px', height:'32px', borderRadius:'8px', border:'1px solid var(--border)', background:'transparent', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', color:'var(--muted)' }}><i className="fa-solid fa-xmark" /></button>
        </div>
        <div style={{ padding:'24px' }}>{children}</div>
      </div>
    </div>
  )
}

// ── Overview ───────────────────────────────────────────────────────────────────
function OverviewTab({ lang }) {
  const [stats, setStats] = useState(null)
  useEffect(() => { fetch('/api/admin/stats',{credentials:'include'}).then(r=>r.json()).then(setStats) }, [])

  if (!stats) return <div style={{ textAlign:'center', padding:'48px', color:'var(--muted-2)' }}><i className="fa-solid fa-spinner" style={{ animation:'spin 0.7s linear infinite' }} /></div>

  const cards = [
    { label:lang==='ar'?'إجمالي المنخرطين':'Total adhérents', val:stats.customers, icon:'fa-users', color:'#1D4F91', bg:'rgba(29,79,145,.12)' },
    { label:lang==='ar'?'منخرطون نشطون':'Adhérents actifs', val:stats.active_customers, icon:'fa-user-check', color:'#22C55E', bg:'rgba(34,197,94,.12)' },
    { label:lang==='ar'?'قراءات مسجلة':'Relevés enregistrés', val:stats.readings, icon:'fa-gauge-high', color:'#F97316', bg:'rgba(249,115,22,.12)' },
    { label:lang==='ar'?'فواتير صادرة':'Factures émises', val:stats.bills, icon:'fa-file-invoice', color:'#8B5CF6', bg:'rgba(139,92,246,.12)' },
    { label:lang==='ar'?'مدفوعات':'Paiements', val:stats.payments, icon:'fa-credit-card', color:'#0891B2', bg:'rgba(8,145,178,.12)' },
    { label:lang==='ar'?'سجل العمليات':'Entrées d\'audit', val:stats.audit_entries, icon:'fa-scroll', color:'#64748B', bg:'rgba(100,116,139,.12)' },
  ]

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:'16px' }}>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:'16px' }}>
        {cards.map(c=>(
          <div key={c.label} style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', padding:'18px', boxShadow:'var(--shadow-sm)', display:'flex', alignItems:'center', gap:'14px' }}>
            <div style={{ width:'46px', height:'46px', borderRadius:'13px', background:c.bg, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <i className={`fa-solid ${c.icon}`} style={{ fontSize:'19px', color:c.color }} />
            </div>
            <div>
              <div style={{ fontSize:'28px', fontWeight:800, letterSpacing:'-.03em' }}>{c.val}</div>
              <div style={{ fontSize:'13px', color:'var(--muted)', fontWeight:600, marginTop:'2px' }}>{c.label}</div>
            </div>
          </div>
        ))}
      </div>

      {stats.current_tariff && (
        <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', padding:'20px' }}>
          <div style={{ fontSize:'15px', fontWeight:700, marginBottom:'16px' }}>{lang==='ar'?'التعريفة الحالية':'Tarif en vigueur'}</div>
          <div style={{ display:'flex', gap:'32px' }}>
            <div>
              <div style={{ fontSize:'12px', color:'var(--muted-2)' }}>{lang==='ar'?'ثمن م³':'Prix m³'}</div>
              <div style={{ fontSize:'24px', fontWeight:800, color:'var(--orange)', marginTop:'4px' }}>{stats.current_tariff.price_per_m3} DH/m³</div>
            </div>
            <div>
              <div style={{ fontSize:'12px', color:'var(--muted-2)' }}>{lang==='ar'?'الصيانة':'Maintenance'}</div>
              <div style={{ fontSize:'24px', fontWeight:800, marginTop:'4px' }}>{stats.current_tariff.maintenance_fee} DH</div>
            </div>
            <div>
              <div style={{ fontSize:'12px', color:'var(--muted-2)' }}>{lang==='ar'?'سارية من':'Depuis'}</div>
              <div style={{ fontSize:'16px', fontWeight:700, color:'var(--muted)', marginTop:'4px' }}>{stats.current_tariff.effective_from}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Users ──────────────────────────────────────────────────────────────────────
function UsersTab({ currentUserId, lang }) {
  const [users, setUsers] = useState([])
  const [pwModal, setPwModal] = useState(null)
  const [newPw, setNewPw] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => { fetch('/api/admin/users',{credentials:'include'}).then(r=>r.json()).then(setUsers) }, [])

  async function changePassword() {
    if (newPw.length<4) { setError(lang==='ar'?'كلمة المرور قصيرة جداً':'Trop court (min 4)'); return }
    setSaving(true); setError('')
    const res = await fetch(`/api/admin/users/${pwModal.id}/password`,{method:'PUT',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:newPw})})
    setSaving(false)
    if (res.ok) {
      setPwModal(null); setNewPw('')
      setSuccess(lang==='ar'?'تم تغيير كلمة المرور':'Mot de passe modifié')
      setTimeout(()=>setSuccess(''),3000)
    } else { const d=await res.json(); setError(d.error) }
  }

  async function changeRole(uid, role) {
    await fetch(`/api/admin/users/${uid}/role`,{method:'PUT',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({role})})
    const res = await fetch('/api/admin/users',{credentials:'include'})
    setUsers(await res.json())
  }

  const thStyle = { textAlign:'start', padding:'13px 20px', fontSize:'11px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.05em', borderBottom:'1px solid var(--border)' }
  const tdStyle = { padding:'14px 20px', fontSize:'13px', borderBottom:'1px solid var(--border-2)' }

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:'14px' }}>
      {success && <div style={{ background:'rgba(34,197,94,.1)', border:'1px solid rgba(34,197,94,.3)', borderRadius:'10px', padding:'12px 16px', fontSize:'13px', color:'#16A34A' }}>{success}</div>}
      <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', overflow:'hidden' }}>
        <table style={{ borderCollapse:'collapse' }}>
          <thead>
            <tr>
              {['#', lang==='ar'?'المستخدم':'Utilisateur', lang==='ar'?'الدور':'Rôle', lang==='ar'?'كلمة المرور':'Mot de passe', lang==='ar'?'تغيير الدور':'Changer le rôle'].map(h=>(
                <th key={h} style={thStyle}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map(u=>(
              <tr key={u.id} style={{ transition:'background .12s' }}
                onMouseEnter={e=>e.currentTarget.style.background='var(--card-2)'}
                onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                <td style={{ ...tdStyle, color:'var(--muted-2)', fontFamily:'monospace' }}>{u.id}</td>
                <td style={{ ...tdStyle, fontWeight:700 }}>{u.username}</td>
                <td style={tdStyle}>
                  <span style={{ fontSize:'11.5px', fontWeight:700, padding:'4px 10px', borderRadius:'20px', background:u.role==='admin'?'rgba(249,115,22,.12)':'rgba(29,79,145,.12)', color:u.role==='admin'?'var(--orange)':'var(--primary-2)' }}>
                    {u.role==='admin'?(lang==='ar'?'مسؤول':'Admin'):(lang==='ar'?'مشغل':'Opérateur')}
                  </span>
                </td>
                <td style={tdStyle}>
                  <button onClick={()=>{setPwModal(u);setNewPw('');setError('')}} style={{ height:'33px', padding:'0 14px', borderRadius:'8px', border:'1px solid var(--border)', background:'var(--bg)', color:'var(--text)', fontSize:'13px', fontWeight:600, cursor:'pointer' }}>
                    <i className="fa-solid fa-key" style={{ marginRight:'6px', fontSize:'12px' }} />
                    {lang==='ar'?'تغيير':'Modifier'}
                  </button>
                </td>
                <td style={tdStyle}>
                  {u.id!==currentUserId ? (
                    <select value={u.role} onChange={e=>changeRole(u.id,e.target.value)} style={{ ...SELECT, height:'33px' }}>
                      <option value="operator">{lang==='ar'?'مشغل':'Opérateur'}</option>
                      <option value="admin">{lang==='ar'?'مسؤول':'Admin'}</option>
                    </select>
                  ) : <span style={{ color:'var(--muted-2)', fontSize:'12px' }}>—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pwModal && (
        <Modal title={`${lang==='ar'?'تغيير كلمة المرور':'Changer le mot de passe'} — ${pwModal.username}`} onClose={()=>setPwModal(null)}>
          <div style={{ display:'flex', flexDirection:'column', gap:'14px' }}>
            <input type="password" value={newPw} onChange={e=>setNewPw(e.target.value)} onKeyDown={e=>e.key==='Enter'&&changePassword()} placeholder={lang==='ar'?'كلمة المرور الجديدة':'Nouveau mot de passe'} style={INPUT} autoFocus />
            {error && <div style={{ color:'var(--danger)', fontSize:'13px' }}>{error}</div>}
            <div style={{ display:'flex', gap:'10px' }}>
              <button onClick={changePassword} disabled={saving} style={{ flex:1, height:'44px', background:saving?'#FDA96E':'var(--orange)', border:'none', borderRadius:'11px', color:'#fff', fontSize:'14px', fontWeight:700, cursor:'pointer' }}>
                {saving?'...':(lang==='ar'?'حفظ':'Enregistrer')}
              </button>
              <button onClick={()=>setPwModal(null)} style={{ flex:1, height:'44px', background:'var(--bg)', border:'1px solid var(--border)', borderRadius:'11px', color:'var(--text)', fontSize:'14px', fontWeight:600, cursor:'pointer' }}>
                {lang==='ar'?'إلغاء':'Annuler'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

// ── Tariffs ────────────────────────────────────────────────────────────────────
function TariffsTab({ lang }) {
  const [tariffs, setTariffs] = useState([])
  const [form, setForm] = useState({ price_per_m3:'4.00', maintenance_fee:'10.00', membership_fee:'1.00', effective_from:'' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/tariffs',{credentials:'include'})
    setTariffs(await res.json())
  }, [])

  useEffect(() => { load() }, [load])

  async function addTariff() {
    if (!form.effective_from) { setError(lang==='ar'?'التاريخ مطلوب':'Date requise'); return }
    setSaving(true); setError('')
    const res = await fetch('/api/admin/tariffs',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)})
    const data = await res.json()
    setSaving(false)
    if (res.ok) {
      setSuccess(lang==='ar'?'تم حفظ التعريفة':'Tarif enregistré')
      setTimeout(()=>setSuccess(''),3000); load()
    } else { setError(data.error) }
  }

  const thStyle = { textAlign:'start', padding:'13px 18px', fontSize:'11px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.05em', borderBottom:'1px solid var(--border)' }
  const tdStyle = { padding:'13px 18px', fontSize:'13px', borderBottom:'1px solid var(--border-2)' }

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:'16px' }}>
      <div style={{ background:'rgba(245,158,11,.1)', border:'1px solid rgba(245,158,11,.3)', borderRadius:'12px', padding:'14px 18px', fontSize:'13px', color:'#B45309' }}>
        <i className="fa-solid fa-triangle-exclamation" style={{ marginRight:'8px' }} />
        {lang==='ar'?'إضافة تعريفة جديدة لن تؤثر على الفواتير السابقة':'L\'ajout d\'une nouvelle tarification n\'affecte pas les factures précédentes'}
      </div>

      <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', padding:'20px' }}>
        <div style={{ fontSize:'15px', fontWeight:700, marginBottom:'16px' }}>{lang==='ar'?'إضافة تعريفة جديدة':'Nouvelle tarification'}</div>
        <div style={{ display:'flex', gap:'12px', flexWrap:'wrap', alignItems:'flex-end' }}>
          {[
            { label:lang==='ar'?'ثمن م³':'Prix m³ (DH)', key:'price_per_m3' },
            { label:lang==='ar'?'الصيانة':'Maintenance (DH)', key:'maintenance_fee' },
            { label:lang==='ar'?'الانخراط':'Adhésion (DH)', key:'membership_fee' },
          ].map(f=>(
            <div key={f.key}>
              <label style={{ display:'block', fontSize:'11px', fontWeight:700, color:'var(--muted)', marginBottom:'6px', textTransform:'uppercase' }}>{f.label}</label>
              <input type="number" step="0.01" min="0" value={form[f.key]} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))} style={{ ...INPUT, width:'120px', height:'40px' }} />
            </div>
          ))}
          <div>
            <label style={{ display:'block', fontSize:'11px', fontWeight:700, color:'var(--muted)', marginBottom:'6px', textTransform:'uppercase' }}>{lang==='ar'?'سارية من':'Date d\'effet'}</label>
            <input type="date" value={form.effective_from} onChange={e=>setForm(p=>({...p,effective_from:e.target.value}))} style={{ ...INPUT, width:'160px', height:'40px' }} />
          </div>
          <button onClick={addTariff} disabled={saving} style={{ height:'40px', padding:'0 18px', background:'var(--orange)', border:'none', borderRadius:'10px', color:'#fff', fontSize:'14px', fontWeight:700, cursor:'pointer' }}>
            {saving?'...':(lang==='ar'?'إضافة':'Ajouter')}
          </button>
        </div>
        {error && <div style={{ color:'var(--danger)', fontSize:'13px', marginTop:'10px' }}>{error}</div>}
        {success && <div style={{ color:'var(--green)', fontSize:'13px', marginTop:'10px' }}>{success}</div>}
      </div>

      <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', overflow:'hidden' }}>
        <table style={{ borderCollapse:'collapse' }}>
          <thead>
            <tr>
              {['#', lang==='ar'?'ثمن م³':'Prix m³', lang==='ar'?'الصيانة':'Maintenance', lang==='ar'?'الانخراط':'Adhésion', lang==='ar'?'سارية من':'Date d\'effet', lang==='ar'?'تاريخ الإضافة':'Ajouté le'].map(h=>(
                <th key={h} style={thStyle}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tariffs.map((t,idx)=>(
              <tr key={t.id} style={{ background:idx===0?'rgba(249,115,22,.04)':'transparent', transition:'background .12s' }}
                onMouseEnter={e=>e.currentTarget.style.background=idx===0?'rgba(249,115,22,.08)':'var(--card-2)'}
                onMouseLeave={e=>e.currentTarget.style.background=idx===0?'rgba(249,115,22,.04)':'transparent'}>
                <td style={{ ...tdStyle, color:'var(--muted-2)', fontFamily:'monospace' }}>{t.id}</td>
                <td style={{ ...tdStyle, fontWeight:800, color:idx===0?'var(--orange)':'var(--text)' }}>
                  {t.price_per_m3} DH/m³
                  {idx===0 && <span style={{ marginLeft:'8px', fontSize:'10.5px', fontWeight:700, background:'rgba(249,115,22,.12)', color:'var(--orange)', borderRadius:'20px', padding:'2px 8px' }}>{lang==='ar'?'حالي':'Actuel'}</span>}
                </td>
                <td style={tdStyle}>{t.maintenance_fee} DH</td>
                <td style={tdStyle}>{t.membership_fee} DH</td>
                <td style={tdStyle}>{t.effective_from}</td>
                <td style={{ ...tdStyle, color:'var(--muted-2)', fontSize:'12px' }}>{t.created_at?.slice(0,10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Audit ──────────────────────────────────────────────────────────────────────
const ACTION_META = {
  add_customer:    { fr:'Ajout adhérent',      ar:'إضافة منخرط',      color:'#22C55E' },
  edit_customer:   { fr:'Modification adhérent', ar:'تعديل منخرط',     color:'#0891B2' },
  add_payment:     { fr:'Paiement enregistré', ar:'تسجيل أداء',     color:'#8B5CF6' },
  change_password: { fr:'Changement MDP',    ar:'تغيير كلمة مرور', color:'#F97316' },
  change_role:     { fr:'Changement rôle',   ar:'تغيير الدور',      color:'#F97316' },
  add_tariff:      { fr:'Nouveau tarif',     ar:'إضافة تعريفة',     color:'#EF4444' },
}

function AuditTab({ lang }) {
  const [entries, setEntries] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const PER_PAGE = 50

  const load = useCallback(async(p=0) => {
    const res = await fetch(`/api/admin/audit?limit=${PER_PAGE}&offset=${p*PER_PAGE}`,{credentials:'include'})
    const data = await res.json()
    setEntries(data.entries||[]); setTotal(data.total||0)
  }, [])

  useEffect(() => { load(page) }, [load, page])

  const thStyle = { textAlign:'start', padding:'12px 18px', fontSize:'11px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.05em', borderBottom:'1px solid var(--border)' }
  const tdStyle = { padding:'12px 16px', fontSize:'13px', borderBottom:'1px solid var(--border-2)' }

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:'14px' }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <span style={{ fontSize:'13px', color:'var(--muted-2)' }}>{total} {lang==='ar'?'عملية مسجلة':'entrées au total'}</span>
        <button onClick={()=>load(page)} style={{ height:'34px', padding:'0 14px', borderRadius:'9px', border:'1px solid var(--border)', background:'var(--card)', color:'var(--text)', fontSize:'13px', fontWeight:600, cursor:'pointer' }}>
          <i className="fa-solid fa-rotate" style={{ marginRight:'6px', fontSize:'12px' }} />{lang==='ar'?'تحديث':'Actualiser'}
        </button>
      </div>

      <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', overflow:'hidden' }}>
        <div style={{ overflowX:'auto' }}>
          <table style={{ borderCollapse:'collapse', minWidth:'700px' }}>
            <thead>
              <tr>
                {['#', lang==='ar'?'المستخدم':'Utilisateur', lang==='ar'?'العملية':'Action', lang==='ar'?'الكيان':'Entité', lang==='ar'?'التفاصيل':'Détails', lang==='ar'?'التاريخ':'Date'].map(h=>(
                  <th key={h} style={thStyle}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {entries.length===0 ? (
                <tr><td colSpan={6} style={{ textAlign:'center', padding:'40px', color:'var(--muted-2)' }}>
                  {lang==='ar'?'لا توجد عمليات مسجلة':'Aucune entrée'}
                </td></tr>
              ) : entries.map(e=>{
                const meta = ACTION_META[e.action]||{fr:e.action,ar:e.action,color:'#64748B'}
                return (
                  <tr key={e.id} style={{ transition:'background .12s' }}
                    onMouseEnter={ev=>ev.currentTarget.style.background='var(--card-2)'}
                    onMouseLeave={ev=>ev.currentTarget.style.background='transparent'}>
                    <td style={{ ...tdStyle, color:'var(--muted-2)', fontFamily:'monospace' }}>{e.id}</td>
                    <td style={{ ...tdStyle, fontWeight:700 }}>{e.username||'—'}</td>
                    <td style={tdStyle}>
                      <span style={{ fontSize:'11.5px', fontWeight:700, padding:'3px 9px', borderRadius:'20px', background:meta.color+'20', color:meta.color }}>
                        {lang==='ar'?meta.ar:meta.fr}
                      </span>
                    </td>
                    <td style={{ ...tdStyle, color:'var(--muted)' }}>{e.entity}{e.entity_id?` #${e.entity_id}`:''}</td>
                    <td style={{ ...tdStyle, color:'var(--muted-2)', maxWidth:'200px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{e.detail||'—'}</td>
                    <td style={{ ...tdStyle, color:'var(--muted-2)', fontFamily:'monospace', fontSize:'12px' }}>{e.created_at?.slice(0,16).replace('T',' ')}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {total>PER_PAGE && (
        <div style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:'12px' }}>
          <button onClick={()=>setPage(p=>Math.max(0,p-1))} disabled={page===0} style={{ height:'36px', padding:'0 16px', borderRadius:'9px', border:'1px solid var(--border)', background:'var(--card)', color:'var(--text)', fontSize:'13px', fontWeight:600, cursor:'pointer', opacity:page===0?.4:1 }}>
            {lang==='ar'?'السابق':'Précédent'}
          </button>
          <span style={{ fontSize:'13px', color:'var(--muted)' }}>{page+1} / {Math.ceil(total/PER_PAGE)}</span>
          <button onClick={()=>setPage(p=>p+1)} disabled={(page+1)*PER_PAGE>=total} style={{ height:'36px', padding:'0 16px', borderRadius:'9px', border:'1px solid var(--border)', background:'var(--card)', color:'var(--text)', fontSize:'13px', fontWeight:600, cursor:'pointer', opacity:(page+1)*PER_PAGE>=total?.4:1 }}>
            {lang==='ar'?'التالي':'Suivant'}
          </button>
        </div>
      )}
    </div>
  )
}

// ── Main ───────────────────────────────────────────────────────────────────────
export default function Admin() {
  const { user } = useAuth()
  const { lang } = useTheme()
  const navigate = useNavigate()
  const [tab, setTab] = useState('overview')

  useEffect(() => {
    if (user && user.role !== 'admin') navigate('/dashboard')
  }, [user, navigate])

  return (
    <Layout>
      <div style={{ display:'flex', flexDirection:'column', gap:'20px', animation:'fadeIn .3s' }}>
        {/* Tabs */}
        <div style={{ display:'flex', gap:'6px', background:'var(--card)', border:'1px solid var(--border)', borderRadius:'13px', padding:'6px', boxShadow:'var(--shadow-sm)', width:'fit-content' }}>
          {TABS_CONFIG.map(t=>(
            <TabBtn key={t.key} active={tab===t.key} onClick={()=>setTab(t.key)} icon={t.icon}>
              {lang==='ar'?t.ar:t.fr}
            </TabBtn>
          ))}
        </div>

        {tab==='overview'  && <OverviewTab lang={lang} />}
        {tab==='users'     && <UsersTab currentUserId={user?.id} lang={lang} />}
        {tab==='tariffs'   && <TariffsTab lang={lang} />}
        {tab==='audit'     && <AuditTab lang={lang} />}
      </div>
    </Layout>
  )
}
