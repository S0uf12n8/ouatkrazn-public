import { useState, useEffect } from 'react'
import Chart from 'react-apexcharts'
import Layout from '../components/Layout'
import { useTheme } from '../context/ThemeContext'

const MONTHS_SHORT_FR = ['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Aoû','Sep','Oct','Nov','Déc']
const MONTHS_SHORT_AR = ['يناير','فبراير','مارس','أبريل','ماي','يونيو','يوليوز','غشت','شتنبر','أكتوبر','نونبر','دجنبر']
const MONTHS_FR = ['','Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre']
const MONTHS_AR = ['','يناير','فبراير','مارس','أبريل','ماي','يونيو','يوليوز','غشت','شتنبر','أكتوبر','نونبر','دجنبر']

const SELECT = { height:'42px', padding:'0 14px', background:'var(--card)', border:'1px solid var(--border)', borderRadius:'11px', color:'var(--text)', fontSize:'14px', fontWeight:600, cursor:'pointer' }

// Year dropdown range: from 2023 (historical) up to 2040 (generated, not hardcoded)
const YEARS = Array.from({ length: 2040 - 2023 + 1 }, (_, i) => 2023 + i)

const TABS_CONFIG = [
  { key:'annual',      fr:'Rapport annuel',   ar:'التقرير السنوي' },
  { key:'outstanding', fr:'Impayés',           ar:'المتأخرات' },
]

function TabBtn({ active, onClick, children }) {
  return (
    <button onClick={onClick} style={{
      display:'flex', alignItems:'center', gap:'8px', padding:'10px 16px', borderRadius:'9px',
      border:'none', cursor:'pointer', fontFamily:'inherit',
      background: active ? 'var(--primary-2)' : 'transparent',
      color: active ? '#fff' : 'var(--muted)',
      fontSize:'13.5px', fontWeight: active ? 700 : 500, transition:'.15s',
    }}>
      {children}
    </button>
  )
}

export default function Reports() {
  const { dark, lang } = useTheme()
  const [year, setYear] = useState(new Date().getFullYear())
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [tab, setTab] = useState('annual')
  const [report, setReport] = useState(null)
  const [outstanding, setOutstanding] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const MONTHS = lang==='ar' ? MONTHS_AR : MONTHS_FR
  const MONTHS_SHORT = lang==='ar' ? MONTHS_SHORT_AR : MONTHS_SHORT_FR
  const chartColor = dark ? '#E6EDF5' : '#0F172A'
  const cardBorder = dark ? '#1E293B' : '#E2EBF4'

  async function loadReport() {
    setLoading(true); setError('')
    try {
      const res = await fetch(`/api/reports/annual?year=${year}`, { credentials:'include' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setReport(data)
    } catch(e) { setError(e.message||'Erreur de chargement') }
    finally { setLoading(false) }
  }

  async function loadOutstanding() {
    const res = await fetch('/api/reports/outstanding', { credentials:'include' })
    const data = await res.json()
    setOutstanding(Array.isArray(data) ? data : [])
  }

  useEffect(() => {
    if (tab==='annual') loadReport()
    if (tab==='outstanding') loadOutstanding()
  }, [tab, year])

  const revenueData = report?.months?.map(m=>m.total_paid||0) || new Array(12).fill(0)
  const collectionData = report?.months?.map(m=>m.total_due>0 ? Math.round((m.total_paid/m.total_due)*100) : 0) || new Array(12).fill(0)

  const chartRevOpts = {
    chart: { type:'bar', toolbar:{show:false}, background:'transparent' },
    theme: { mode:dark?'dark':'light' },
    colors: ['#1D4F91'],
    plotOptions: { bar:{ borderRadius:6, columnWidth:'55%' } },
    xaxis: { categories:MONTHS_SHORT, labels:{style:{colors:chartColor,fontSize:'11px'}}, axisBorder:{show:false}, axisTicks:{show:false} },
    yaxis: { labels:{style:{colors:chartColor,fontSize:'11px'}, formatter:v=>`${v} DH`} },
    grid: { borderColor:cardBorder, strokeDashArray:4 },
    dataLabels: { enabled:false },
    tooltip: { theme:dark?'dark':'light' },
  }

  const chartCollOpts = {
    chart: { type:'line', toolbar:{show:false}, background:'transparent' },
    theme: { mode:dark?'dark':'light' },
    colors: ['#22C55E'],
    stroke: { curve:'smooth', width:2.5 },
    xaxis: { categories:MONTHS_SHORT, labels:{style:{colors:chartColor,fontSize:'11px'}}, axisBorder:{show:false}, axisTicks:{show:false} },
    yaxis: { min:0, max:100, labels:{style:{colors:chartColor,fontSize:'11px'}, formatter:v=>`${v}%`} },
    grid: { borderColor:cardBorder, strokeDashArray:4 },
    dataLabels: { enabled:false },
    tooltip: { theme:dark?'dark':'light' },
  }

  const thStyle = { textAlign:'start', padding:'12px 18px', fontSize:'11px', fontWeight:700, color:'var(--muted)', textTransform:'uppercase', letterSpacing:'.05em', borderBottom:'1px solid var(--border)' }
  const tdStyle = { padding:'12px 18px', fontSize:'13px', borderBottom:'1px solid var(--border-2)' }

  return (
    <Layout>
      <div style={{ display:'flex', flexDirection:'column', gap:'20px', animation:'fadeIn .3s' }}>
        {/* Toolbar */}
        <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:'12px' }}>
          <select value={year} onChange={e=>setYear(+e.target.value)} style={SELECT}>
            {YEARS.map(y=><option key={y}>{y}</option>)}
          </select>
          <select value={month} onChange={e=>setMonth(+e.target.value)} style={SELECT}>
            {MONTHS.slice(1).map((m,i)=><option key={i+1} value={i+1}>{m}</option>)}
          </select>
          <div style={{ flex:1 }} />
          {tab==='annual' && (
            <>
              <button
                onClick={()=>window.open(`/api/reports/monthly/${year}/${month}/pdf`, '_blank')}
                style={{ display:'flex', alignItems:'center', gap:'8px', height:'42px', padding:'0 16px', background:'var(--card)', border:'1px solid var(--primary-2)', borderRadius:'11px', color:'var(--primary-2)', fontSize:'13.5px', fontWeight:700, cursor:'pointer' }}>
                <i className="fa-solid fa-file-pdf" style={{ fontSize:'14px' }} />
                {lang==='ar' ? 'التقرير الشهري PDF' : 'Rapport mensuel PDF'}
              </button>
              <button
                onClick={()=>window.open(`/api/reports/annual/${year}/pdf`, '_blank')}
                style={{ display:'flex', alignItems:'center', gap:'8px', height:'42px', padding:'0 16px', background:'var(--primary-2)', border:'none', borderRadius:'11px', color:'#fff', fontSize:'13.5px', fontWeight:700, cursor:'pointer' }}>
                <i className="fa-solid fa-file-pdf" style={{ fontSize:'14px' }} />
                {lang==='ar' ? 'التقرير السنوي PDF' : 'Rapport annuel PDF'}
              </button>
            </>
          )}
          {tab==='outstanding' && (
            <button
              onClick={()=>window.open(`/api/reports/unpaid/${year}/${month}/pdf`, '_blank')}
              style={{ display:'flex', alignItems:'center', gap:'8px', height:'42px', padding:'0 16px', background:'var(--danger, #EF4444)', border:'none', borderRadius:'11px', color:'#fff', fontSize:'13.5px', fontWeight:700, cursor:'pointer' }}>
              <i className="fa-solid fa-file-pdf" style={{ fontSize:'14px' }} />
              {lang==='ar' ? 'تصدير قائمة المتأخرات' : 'Exporter impayés PDF'}
            </button>
          )}
        </div>

        {/* Tabs */}
        <div style={{ display:'flex', gap:'6px', background:'var(--card)', border:'1px solid var(--border)', borderRadius:'13px', padding:'6px', boxShadow:'var(--shadow-sm)', width:'fit-content' }}>
          {TABS_CONFIG.map(t=>(
            <TabBtn key={t.key} active={tab===t.key} onClick={()=>setTab(t.key)}>
              {lang==='ar'?t.ar:t.fr}
            </TabBtn>
          ))}
        </div>

        {error && <div style={{ background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:'10px', padding:'12px 16px', fontSize:'13px', color:'var(--danger)' }}>{error}</div>}

        {/* Annual */}
        {tab==='annual' && (
          loading ? (
            <div style={{ textAlign:'center', padding:'48px', color:'var(--muted-2)' }}>
              <i className="fa-solid fa-spinner" style={{ animation:'spin 0.7s linear infinite', marginRight:'8px' }} />Chargement...
            </div>
          ) : report && (
            <>
              {/* Summary cards */}
              <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:'16px' }}>
                {[
                  { label:lang==='ar'?'إجمالي الفوترة':'Total facturé', val:`${report.totals?.total_due?.toFixed(2)||0} DH`, icon:'fa-file-invoice', iconBg:'rgba(29,79,145,.12)', iconColor:'#1D4F91' },
                  { label:lang==='ar'?'إجمالي المحصل':'Total encaissé', val:`${report.totals?.total_paid?.toFixed(2)||0} DH`, icon:'fa-check-circle', iconBg:'rgba(34,197,94,.12)', iconColor:'#22C55E' },
                  { label:lang==='ar'?'إجمالي المصاريف':'Total dépenses', val:`${report.total_expenses?.toFixed(2)||0} DH`, icon:'fa-arrow-trend-down', iconBg:'rgba(239,68,68,.12)', iconColor:'#EF4444' },
                  { label:lang==='ar'?'الرصيد الصافي':'Solde net', val:`${report.net_balance?.toFixed(2)||0} DH`, icon:'fa-scale-balanced', iconBg:report.net_balance>=0?'rgba(34,197,94,.12)':'rgba(239,68,68,.12)', iconColor:report.net_balance>=0?'#22C55E':'#EF4444' },
                ].map(c=>(
                  <div key={c.label} style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', padding:'18px', boxShadow:'var(--shadow-sm)', position:'relative', overflow:'hidden' }}>
                    <div style={{ width:'42px', height:'42px', borderRadius:'12px', background:c.iconBg, display:'flex', alignItems:'center', justifyContent:'center' }}>
                      <i className={`fa-solid ${c.icon}`} style={{ fontSize:'17px', color:c.iconColor }} />
                    </div>
                    <div style={{ fontSize:'25px', fontWeight:800, letterSpacing:'-.03em', marginTop:'14px' }}>{c.val}</div>
                    <div style={{ fontSize:'13px', color:'var(--muted)', marginTop:'6px', fontWeight:600 }}>{c.label}</div>
                  </div>
                ))}
              </div>

              {/* Charts */}
              <div style={{ display:'grid', gridTemplateColumns:'1.3fr 1fr', gap:'16px' }}>
                <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', padding:'20px' }}>
                  <div style={{ fontSize:'15px', fontWeight:700, letterSpacing:'-.02em' }}>{lang==='ar'?'الإيرادات الشهرية':'Revenus mensuels'}</div>
                  <div style={{ fontSize:'12px', color:'var(--muted-2)', marginBottom:'8px' }}>{year}</div>
                  <Chart options={chartRevOpts} series={[{name:'DH',data:revenueData}]} type="bar" height={280} />
                </div>
                <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', padding:'20px' }}>
                  <div style={{ fontSize:'15px', fontWeight:700, letterSpacing:'-.02em' }}>{lang==='ar'?'نسبة التحصيل':'Taux de recouvrement'}</div>
                  <div style={{ fontSize:'12px', color:'var(--muted-2)', marginBottom:'8px' }}>{lang==='ar'?'بالنسبة المئوية':'En pourcentage'}</div>
                  <Chart options={chartCollOpts} series={[{name:'%',data:collectionData}]} type="line" height={280} />
                </div>
              </div>

              {/* Monthly breakdown */}
              <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', overflow:'hidden' }}>
                <div style={{ overflowX:'auto' }}>
                  <table style={{ borderCollapse:'collapse', minWidth:'700px' }}>
                    <thead>
                      <tr>
                        {[lang==='ar'?'الشهر':'Mois', lang==='ar'?'منخرطون':'Adhérents', lang==='ar'?'مفوتر':'Facturé', lang==='ar'?'محصل':'Encaissé', lang==='ar'?'مصاريف':'Dépenses', lang==='ar'?'صافي':'Solde net', lang==='ar'?'متأخرات':'Impayés'].map(h=>(
                          <th key={h} style={thStyle}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.months?.map(m=>(
                        <tr key={m.month} style={{ opacity:m.customers_billed===0?.4:1, transition:'background .12s' }}
                          onMouseEnter={e=>e.currentTarget.style.background='var(--card-2)'}
                          onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                          <td style={{ ...tdStyle, fontWeight:600 }}>{MONTHS[m.month]}</td>
                          <td style={{ ...tdStyle, textAlign:'center', color:'var(--muted)' }}>{m.customers_billed}</td>
                          <td style={{ ...tdStyle, textAlign:'end', color:'var(--text)' }}>{m.total_due?.toFixed(2)} DH</td>
                          <td style={{ ...tdStyle, textAlign:'end', fontWeight:700, color:'var(--green)' }}>{m.total_paid?.toFixed(2)} DH</td>
                          <td style={{ ...tdStyle, textAlign:'end', color:'var(--danger)' }}>{m.expenses?.toFixed(2)} DH</td>
                          <td style={{ ...tdStyle, textAlign:'end', fontWeight:700, color:m.net>=0?'var(--green)':'var(--danger)' }}>{m.net?.toFixed(2)} DH</td>
                          <td style={{ ...tdStyle, textAlign:'end', color:'var(--warn)' }}>{m.outstanding?.toFixed(2)} DH</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )
        )}

        {/* Outstanding */}
        {tab==='outstanding' && (
          <div style={{ background:'var(--card)', border:'1px solid var(--border)', borderRadius:'14px', boxShadow:'var(--shadow-sm)', overflow:'hidden' }}>
            <div style={{ overflowX:'auto' }}>
              <table style={{ borderCollapse:'collapse' }}>
                <thead>
                  <tr>
                    {[lang==='ar'?'الرقم':'N°', lang==='ar'?'الاسم':'Nom', lang==='ar'?'العداد':'Compteur', lang==='ar'?'فواتير غير مدفوعة':'Factures impayées', lang==='ar'?'المتأخرات DH':'Montant DH'].map(h=>(
                      <th key={h} style={thStyle}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {outstanding.length===0 ? (
                    <tr><td colSpan={5} style={{ textAlign:'center', padding:'40px', color:'var(--muted-2)' }}>
                      {lang==='ar'?'لا توجد متأخرات':'Aucun impayé'}
                    </td></tr>
                  ) : outstanding.map(r=>(
                    <tr key={r.id} style={{ transition:'background .12s' }}
                      onMouseEnter={e=>e.currentTarget.style.background='rgba(239,68,68,.04)'}
                      onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                      <td style={{ ...tdStyle, fontWeight:700, color:'var(--primary-2)' }}>{String(r.id).padStart(3,'0')}</td>
                      <td style={{ ...tdStyle, fontWeight:600 }}>{r.name}</td>
                      <td style={{ ...tdStyle, color:'var(--muted)', fontFamily:'monospace' }}>{r.meter_number}</td>
                      <td style={{ ...tdStyle, textAlign:'center', fontWeight:700, color:'var(--warn)' }}>{r.unpaid_count}</td>
                      <td style={{ ...tdStyle, fontWeight:800, color:'var(--danger)' }}>{r.total_outstanding?.toFixed(2)} DH</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </div>
    </Layout>
  )
}
