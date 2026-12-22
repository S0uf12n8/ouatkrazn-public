import { useState, useEffect, useCallback } from 'react'
import Layout from '../components/Layout'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

const EMPTY_FORM = { name: '', meter_number: '', address: '', phone: '', active: 1 }

const AVATAR_COLORS = ['#1D4F91','#F97316','#22C55E','#8B5CF6','#0891B2','#EC4899']
function avatarColor(id) { return AVATAR_COLORS[id % AVATAR_COLORS.length] }
function initials(name) { return name ? name.trim().split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase() : '?' }

function StatusBadge({ active, lang }) {
  const s = active
    ? { color: '#22C55E', bg: 'rgba(34,197,94,.12)', label: lang==='ar' ? 'نشط' : 'Actif' }
    : { color: '#EF4444', bg: 'rgba(239,68,68,.12)', label: lang==='ar' ? 'غير نشط' : 'Inactif' }
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:'6px', fontSize:'11.5px', fontWeight:700, color:s.color, background:s.bg, padding:'4px 10px', borderRadius:'20px', whiteSpace:'nowrap' }}>
      <span style={{ width:'6px', height:'6px', borderRadius:'50%', background:s.color }} />
      {s.label}
    </span>
  )
}

function Modal({ title, onClose, children }) {
  return (
    <div style={{ position:'fixed', inset:0, zIndex:50, display:'flex', alignItems:'center', justifyContent:'center', padding:'16px', background:'rgba(8,15,30,.5)' }} onClick={e => e.target===e.currentTarget && onClose()}>
      <div style={{ background:'var(--card)', borderRadius:'18px', width:'100%', maxWidth:'480px', boxShadow:'0 24px 60px rgba(0,0,0,.25)', animation:'popIn .2s' }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'20px 24px', borderBottom:'1px solid var(--border)' }}>
          <h3 style={{ fontSize:'16px', fontWeight:800, letterSpacing:'-.02em' }}>{title}</h3>
          <button onClick={onClose} style={{ width:'32px', height:'32px', borderRadius:'8px', border:'1px solid var(--border)', background:'transparent', color:'var(--muted)', cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' }}>
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
        <div style={{ padding:'24px' }}>{children}</div>
      </div>
    </div>
  )
}

function Field({ label, children }) {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:'6px' }}>
      <label style={{ fontSize:'11.5px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.05em' }}>{label}</label>
      {children}
    </div>
  )
}

const INPUT_STYLE = {
  height:'42px', padding:'0 12px', border:'1.5px solid var(--border)', borderRadius:'10px',
  background:'var(--bg)', color:'var(--text)', fontSize:'14px', outline:'none', width:'100%',
}

export default function Customers() {
  const { user } = useAuth()
  const { lang } = useTheme()
  const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editId, setEditId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [confirm, setConfirm] = useState(null)      // { kind:'deactivate'|'delete', customer }
  const [confirmBusy, setConfirmBusy] = useState(false)
  const [confirmError, setConfirmError] = useState('')

  const t = {
    title: lang==='ar' ? 'المنخرطون' : 'Adhérents',
    search: lang==='ar' ? 'بحث بالاسم أو رقم العداد...' : 'Rechercher par nom ou N° compteur...',
    add: lang==='ar' ? 'إضافة منخرط' : 'Ajouter un adhérent',
    edit: lang==='ar' ? 'تعديل' : 'Modifier',
    colId: lang==='ar' ? 'الرقم' : 'N°',
    colMeter: lang==='ar' ? 'العداد' : 'Compteur',
    colName: lang==='ar' ? 'الاسم' : 'Nom',
    colAddress: lang==='ar' ? 'العنوان' : 'Adresse',
    colPhone: lang==='ar' ? 'الهاتف' : 'Téléphone',
    colStatus: lang==='ar' ? 'الحالة' : 'Statut',
    colActions: lang==='ar' ? 'إجراءات' : 'Actions',
    allStatuses: lang==='ar' ? 'جميع الحالات' : 'Tous les statuts',
    active: lang==='ar' ? 'نشط' : 'Actif',
    inactive: lang==='ar' ? 'غير نشط' : 'Inactif',
    noResults: lang==='ar' ? 'لا توجد نتائج' : 'Aucun résultat',
    save: lang==='ar' ? 'حفظ' : 'Enregistrer',
    cancel: lang==='ar' ? 'إلغاء' : 'Annuler',
  }

  const fetchCustomers = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (search) params.set('q', search)
      if (statusFilter !== 'all') params.set('active', statusFilter === 'active' ? '1' : '0')
      const res = await fetch(`/api/customers?${params}`, { credentials: 'include' })
      const data = await res.json()
      setCustomers(Array.isArray(data) ? data : [])
    } finally {
      setLoading(false)
    }
  }, [search, statusFilter])

  useEffect(() => { fetchCustomers() }, [fetchCustomers])

  function openAdd() { setForm(EMPTY_FORM); setFormError(''); setEditId(null); setModal('form') }
  function openEdit(c) { setForm({ name:c.name, meter_number:c.meter_number, address:c.address||'', phone:c.phone||'', active:c.active }); setEditId(c.id); setFormError(''); setModal('form') }

  async function handleSave() {
    if (!form.name.trim() || !String(form.meter_number).trim()) { setFormError('الاسم ورقم العداد مطلوبان / Nom et N° compteur requis'); return }
    setSaving(true); setFormError('')
    try {
      const url = editId ? `/api/customers/${editId}` : '/api/customers'
      const method = editId ? 'PUT' : 'POST'
      const res = await fetch(url, { method, credentials:'include', headers:{'Content-Type':'application/json'}, body:JSON.stringify(form) })
      const data = await res.json()
      if (!res.ok) { setFormError(data.error); return }
      setModal(null)
      fetchCustomers()
    } catch { setFormError('Erreur de connexion') }
    finally { setSaving(false) }
  }

  // Deactivating requires confirmation; activating is immediate.
  function requestToggle(c) {
    if (c.active) { setConfirmError(''); setConfirm({ kind:'deactivate', customer:c }) }
    else { doToggle(c) }
  }
  async function doToggle(c) {
    await fetch(`/api/customers/${c.id}`, { method:'PUT', credentials:'include', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...c, active:c.active?0:1}) })
    fetchCustomers()
  }
  function requestDelete(c) { setConfirmError(''); setConfirm({ kind:'delete', customer:c }) }
  async function doDelete(c) {
    const res = await fetch(`/api/customers/${c.id}`, { method:'DELETE', credentials:'include' })
    if (!res.ok) {
      const data = await res.json().catch(()=>({}))
      throw new Error(data.error || (lang==='ar'?'تعذر الحذف':'Échec de la suppression'))
    }
    fetchCustomers()
  }
  async function runConfirm() {
    if (!confirm) return
    setConfirmBusy(true); setConfirmError('')
    try {
      if (confirm.kind === 'deactivate') await doToggle(confirm.customer)
      else if (confirm.kind === 'delete') await doDelete(confirm.customer)
      setConfirm(null)
    } catch (e) {
      setConfirmError(e.message || 'Erreur')
    } finally {
      setConfirmBusy(false)
    }
  }

  const btnStyle = (primary) => ({
    display:'flex', alignItems:'center', gap:'8px', height:'38px', padding:'0 14px',
    borderRadius:'9px', border:'1px solid var(--border)', background: primary ? 'var(--primary-2)' : 'var(--card)',
    color: primary ? '#fff' : 'var(--text)', fontSize:'13px', fontWeight:700, cursor:'pointer', transition:'.15s',
  })

  return (
    <Layout>
      <div style={{ animation:'fadeIn .3s' }}>
        {/* Toolbar */}
        <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:'12px', marginBottom:'18px' }}>
          <label style={{ display:'flex', alignItems:'center', gap:'9px', height:'42px', padding:'0 14px', background:'var(--card)', border:'1px solid var(--border)', borderRadius:'11px', flex:1, minWidth:'220px' }}>
            <i className="fa-solid fa-magnifying-glass" style={{ fontSize:'13px', color:'var(--muted-2)' }} />
            <input value={search} onChange={e=>setSearch(e.target.value)} placeholder={t.search}
              style={{ border:'none', outline:'none', background:'transparent', color:'var(--text)', fontSize:'14px', width:'100%' }} />
          </label>
          <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} style={{ height:'42px', padding:'0 14px', background:'var(--card)', border:'1px solid var(--border)', borderRadius:'11px', color:'var(--text)', fontSize:'14px', fontWeight:600 }}>
            <option value="all">{t.allStatuses}</option>
            <option value="active">{t.active}</option>
            <option value="inactive">{t.inactive}</option>
          </select>
          <button onClick={openAdd} style={{ display:'flex', alignItems:'center', gap:'9px', height:'42px', padding:'0 18px', background:'var(--primary-2)', border:'none', borderRadius:'11px', color:'#fff', fontSize:'14px', fontWeight:700, cursor:'pointer', boxShadow:'0 4px 12px var(--ring)' }}>
            <i className="fa-solid fa-plus" style={{ fontSize:'13px' }} />{t.add}
          </button>
        </div>

        {/* Table */}
        <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', overflow:'hidden' }}>
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse' }}>
              <thead>
                <tr>
                  {[t.colId, t.colMeter, t.colName, t.colAddress, t.colPhone, t.colStatus, t.colActions].map(h => (
                    <th key={h} style={{ textAlign:'start', padding:'13px 18px', fontSize:'11px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.05em', borderBottom:'1px solid var(--border)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={7} style={{ textAlign:'center', padding:'40px', color:'var(--muted-2)', fontSize:'14px' }}>
                    <i className="fa-solid fa-spinner" style={{ animation:'spin 0.7s linear infinite', marginRight:'8px' }} />
                    {lang==='ar' ? 'جاري التحميل...' : 'Chargement...'}
                  </td></tr>
                ) : customers.length === 0 ? (
                  <tr><td colSpan={7} style={{ textAlign:'center', padding:'40px', color:'var(--muted-2)', fontSize:'14px' }}>{t.noResults}</td></tr>
                ) : customers.map(c => (
                  <tr key={c.id} style={{ transition:'background .12s' }}
                    onMouseEnter={e=>e.currentTarget.style.background='var(--card-2)'}
                    onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                    <td style={{ padding:'13px 18px', fontSize:'13px', fontWeight:700, color:'var(--primary-2)', borderBottom:'1px solid var(--border-2)' }}>{String(c.id).padStart(3,'0')}</td>
                    <td style={{ padding:'13px 18px', fontSize:'13px', fontFamily:'monospace', color:'var(--muted)', borderBottom:'1px solid var(--border-2)' }}>{c.meter_number}</td>
                    <td style={{ padding:'13px 18px', borderBottom:'1px solid var(--border-2)' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:'11px' }}>
                        <div style={{ width:'34px', height:'34px', borderRadius:'50%', background:avatarColor(c.id), color:'#fff', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'12.5px', fontWeight:700, flexShrink:0 }}>
                          {initials(c.name)}
                        </div>
                        <span style={{ fontSize:'13.5px', fontWeight:600, whiteSpace:'nowrap' }}>{c.name}</span>
                      </div>
                    </td>
                    <td style={{ padding:'13px 18px', fontSize:'13px', color:'var(--muted)', borderBottom:'1px solid var(--border-2)' }}>{c.address||'—'}</td>
                    <td style={{ padding:'13px 18px', fontSize:'13px', borderBottom:'1px solid var(--border-2)', direction:'ltr', textAlign:'start' }}>{c.phone||'—'}</td>
                    <td style={{ padding:'13px 18px', borderBottom:'1px solid var(--border-2)', whiteSpace:'nowrap' }}><StatusBadge active={c.active} lang={lang} /></td>
                    <td style={{ padding:'13px 18px', borderBottom:'1px solid var(--border-2)', whiteSpace:'nowrap' }}>
                      <div style={{ display:'flex', alignItems:'center', justifyContent:'flex-end', gap:'7px' }}>
                        <button onClick={()=>openEdit(c)} style={btnStyle(false)}>
                          <i className="fa-solid fa-pen" style={{ fontSize:'12px' }} />{t.edit}
                        </button>
                        {user?.role==='admin' && (
                          <button onClick={()=>requestToggle(c)} style={{ ...btnStyle(false), color:c.active ? 'var(--danger)' : 'var(--green)', borderColor:c.active ? 'rgba(239,68,68,.3)' : 'rgba(34,197,94,.3)' }}>
                            <i className={`fa-solid ${c.active ? 'fa-ban' : 'fa-check'}`} style={{ fontSize:'12px' }} />
                            {c.active ? (lang==='ar'?'تعطيل':'Désactiver') : (lang==='ar'?'تفعيل':'Activer')}
                          </button>
                        )}
                        {user?.role==='admin' && (
                          <button onClick={()=>requestDelete(c)} title={lang==='ar'?'حذف':'Supprimer'}
                            style={{ ...btnStyle(false), color:'var(--danger)', borderColor:'rgba(239,68,68,.3)' }}>
                            <i className="fa-solid fa-trash" style={{ fontSize:'12px' }} />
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

      {modal === 'form' && (
        <Modal title={editId ? (lang==='ar'?'تعديل منخرط':'Modifier l\'adhérent') : (lang==='ar'?'إضافة منخرط':'Ajouter un adhérent')} onClose={()=>setModal(null)}>
          <div style={{ display:'flex', flexDirection:'column', gap:'16px' }}>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'14px' }}>
              <Field label={lang==='ar'?'الاسم والنسب *':'Nom complet *'}>
                <input value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} style={INPUT_STYLE} placeholder={lang==='ar'?'الاسم الكامل':'Prénom Nom'} />
              </Field>
              <Field label={lang==='ar'?'رقم العداد *':'N° Compteur *'}>
                <input value={form.meter_number} onChange={e=>setForm(f=>({...f,meter_number:e.target.value}))} style={INPUT_STYLE} placeholder="001" />
              </Field>
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'14px' }}>
              <Field label={lang==='ar'?'العنوان':'Adresse'}>
                <input value={form.address} onChange={e=>setForm(f=>({...f,address:e.target.value}))} style={INPUT_STYLE} placeholder={lang==='ar'?'اختياري':'Optionnel'} />
              </Field>
              <Field label={lang==='ar'?'الهاتف':'Téléphone'}>
                <input value={form.phone} onChange={e=>setForm(f=>({...f,phone:e.target.value}))} style={INPUT_STYLE} placeholder="0600000000" />
              </Field>
            </div>
            <label style={{ display:'flex', alignItems:'center', gap:'10px', cursor:'pointer' }}>
              <input type="checkbox" checked={!!form.active} onChange={e=>setForm(f=>({...f,active:e.target.checked?1:0}))} style={{ width:'16px', height:'16px' }} />
              <span style={{ fontSize:'14px', fontWeight:600 }}>{lang==='ar'?'منخرط نشط':'Adhérent actif'}</span>
            </label>
            {formError && (
              <div style={{ background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:'9px', padding:'10px 14px', fontSize:'13px', color:'var(--danger)' }}>{formError}</div>
            )}
            <div style={{ display:'flex', gap:'10px', paddingTop:'4px' }}>
              <button onClick={handleSave} disabled={saving} style={{ flex:1, height:'44px', background:saving?'#FDA96E':'var(--primary-2)', border:'none', borderRadius:'11px', color:'#fff', fontSize:'14px', fontWeight:700, cursor:saving?'not-allowed':'pointer' }}>
                {saving ? <i className="fa-solid fa-spinner" style={{ animation:'spin 0.7s linear infinite' }} /> : t.save}
              </button>
              <button onClick={()=>setModal(null)} style={{ flex:1, height:'44px', background:'var(--bg)', border:'1px solid var(--border)', borderRadius:'11px', color:'var(--text)', fontSize:'14px', fontWeight:600, cursor:'pointer' }}>
                {t.cancel}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirm && (
        <Modal
          title={confirm.kind==='delete'
            ? (lang==='ar'?'حذف المنخرط':'Supprimer l\'adhérent')
            : (lang==='ar'?'تعطيل المنخرط':'Désactiver l\'adhérent')}
          onClose={()=> { if (!confirmBusy) setConfirm(null) }}>
          <div style={{ display:'flex', flexDirection:'column', gap:'18px' }}>
            <div style={{ display:'flex', gap:'14px', alignItems:'flex-start' }}>
              <div style={{ width:'44px', height:'44px', borderRadius:'12px', flexShrink:0, display:'flex', alignItems:'center', justifyContent:'center', background: confirm.kind==='delete' ? 'rgba(239,68,68,.12)' : 'rgba(245,158,11,.12)' }}>
                <i className={`fa-solid ${confirm.kind==='delete'?'fa-trash':'fa-triangle-exclamation'}`} style={{ fontSize:'18px', color: confirm.kind==='delete' ? 'var(--danger)' : '#F59E0B' }} />
              </div>
              <div style={{ fontSize:'14px', lineHeight:1.55, fontWeight:600 }}>
                {confirm.kind==='delete'
                  ? (lang==='ar' ? 'هذا الإجراء لا يمكن التراجع عنه، سيتم حذف المنخرط نهائياً' : 'Cette action est irréversible, l\'adhérent sera supprimé définitivement')
                  : (lang==='ar' ? 'هل أنت متأكد من تعطيل هذا المنخرط؟' : 'Êtes-vous sûr de désactiver cet adhérent ?')}
                <div style={{ fontSize:'12.5px', fontWeight:500, color:'var(--muted)', marginTop:'6px' }}>{confirm.customer.name}</div>
              </div>
            </div>
            {confirmError && (
              <div style={{ background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:'9px', padding:'10px 14px', fontSize:'13px', color:'var(--danger)' }}>{confirmError}</div>
            )}
            <div style={{ display:'flex', gap:'10px' }}>
              <button onClick={runConfirm} disabled={confirmBusy} style={{ flex:1, height:'44px', background: confirm.kind==='delete' ? 'var(--danger)' : '#F59E0B', border:'none', borderRadius:'11px', color:'#fff', fontSize:'14px', fontWeight:700, cursor:confirmBusy?'not-allowed':'pointer' }}>
                {confirmBusy ? <i className="fa-solid fa-spinner" style={{ animation:'spin 0.7s linear infinite' }} />
                  : (confirm.kind==='delete' ? (lang==='ar'?'حذف نهائي':'Supprimer définitivement') : (lang==='ar'?'تعطيل':'Désactiver'))}
              </button>
              <button onClick={()=>setConfirm(null)} disabled={confirmBusy} style={{ flex:1, height:'44px', background:'var(--bg)', border:'1px solid var(--border)', borderRadius:'11px', color:'var(--text)', fontSize:'14px', fontWeight:600, cursor:confirmBusy?'not-allowed':'pointer' }}>
                {lang==='ar'?'إلغاء':'Annuler'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </Layout>
  )
}
