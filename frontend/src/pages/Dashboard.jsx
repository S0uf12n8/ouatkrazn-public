import { useEffect, useState } from 'react'
import Chart from 'react-apexcharts'
import Layout from '../components/Layout'
import { useTheme } from '../context/ThemeContext'
import { useNavigate } from 'react-router-dom'

const STAT_CARDS = [
  { key: 'total_customers',     icon: 'fa-users',          iconBg: 'rgba(29,79,145,.12)',  iconColor: '#1D4F91', labelFr: 'Total adhérents',    labelAr: 'إجمالي المنخرطين' },
  { key: 'bills_this_month',    icon: 'fa-file-invoice',   iconBg: 'rgba(249,115,22,.12)', iconColor: '#F97316', labelFr: 'Factures ce mois',   labelAr: 'فواتير هذا الشهر' },
  { key: 'collected_this_month',icon: 'fa-sack-dollar',    iconBg: 'rgba(34,197,94,.12)',  iconColor: '#22C55E', labelFr: 'Encaissé ce mois',   labelAr: 'المحصل هذا الشهر', suffix: ' DH' },
  { key: 'outstanding',         icon: 'fa-triangle-exclamation', iconBg: 'rgba(239,68,68,.12)', iconColor: '#EF4444', labelFr: 'Impayés en cours', labelAr: 'المتأخرات', suffix: ' DH' },
]

const STATUS = {
  paid:    { color: '#22C55E', bg: 'rgba(34,197,94,.12)',   label: 'Payé' },
  partial: { color: '#F59E0B', bg: 'rgba(245,158,11,.12)',  label: 'Partiel' },
  unpaid:  { color: '#EF4444', bg: 'rgba(239,68,68,.12)',   label: 'Impayé' },
}

const MONTHS_SHORT_FR = ['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Aoû','Sep','Oct','Nov','Déc']

export default function Dashboard() {
  const { dark, lang } = useTheme()
  const navigate = useNavigate()
  const [stats, setStats] = useState(null)
  const [report, setReport] = useState(null)
  const [recentBills, setRecentBills] = useState([])
  const [recentPayments, setRecentPayments] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/dashboard/stats', { credentials: 'include' })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(setStats)
      .catch(() => setError('Impossible de charger les données'))
  }, [])

  useEffect(() => {
    const y = new Date().getFullYear()
    fetch(`/api/reports/annual?year=${y}`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : null)
      .then(d => d && setReport(d))
      .catch(() => {})
  }, [])

  useEffect(() => {
    const today = new Date()
    fetch(`/api/bills?year=${today.getFullYear()}&month=${today.getMonth()+1}`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : [])
      .then(d => setRecentBills(Array.isArray(d) ? d.slice(0, 6) : []))
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetch('/api/payments', { credentials: 'include' })
      .then(r => r.ok ? r.json() : [])
      .then(d => setRecentPayments(Array.isArray(d) ? d.slice(0, 5) : []))
      .catch(() => {})
  }, [])

  const chartColor = dark ? '#E6EDF5' : '#0F172A'
  const cardColor = dark ? '#1E293B' : '#E2EBF4'

  const revenueData = report?.months?.map(m => m.total_paid || 0) || new Array(12).fill(0)
  const donutData = stats
    ? [stats.bills_this_month || 0, Math.max(0, (stats.total_customers || 0) - (stats.bills_this_month || 0))]
    : [0, 1]

  const chartRevOptions = {
    chart: { type: 'area', toolbar: { show: false }, background: 'transparent' },
    theme: { mode: dark ? 'dark' : 'light' },
    colors: ['#1D4F91'],
    fill: { type: 'gradient', gradient: { shadeIntensity: 1, opacityFrom: 0.35, opacityTo: 0.03 } },
    stroke: { curve: 'smooth', width: 2.5 },
    xaxis: { categories: MONTHS_SHORT_FR, labels: { style: { colors: chartColor, fontSize: '11px' } }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { style: { colors: chartColor, fontSize: '11px' }, formatter: v => `${v} DH` } },
    grid: { borderColor: cardColor, strokeDashArray: 4 },
    dataLabels: { enabled: false },
    tooltip: { theme: dark ? 'dark' : 'light' },
  }

  const chartDonutOptions = {
    chart: { type: 'donut', background: 'transparent' },
    theme: { mode: dark ? 'dark' : 'light' },
    colors: ['#1D4F91', '#E2EBF4'],
    labels: ['Facturés', 'Non facturés'],
    legend: { position: 'bottom', labels: { colors: chartColor } },
    plotOptions: { pie: { donut: { size: '70%', labels: { show: true, total: { show: true, label: 'Total', color: chartColor, fontSize: '13px', fontWeight: 700 } } } } },
    dataLabels: { enabled: false },
    tooltip: { theme: dark ? 'dark' : 'light' },
  }

  const t = {
    revenueTrend: lang === 'ar' ? 'تطور الإيرادات' : 'Évolution des recettes',
    invoiceStatus: lang === 'ar' ? 'حالة الفواتير' : 'État des factures',
    recentInvoices: lang === 'ar' ? 'آخر الفواتير' : 'Dernières factures',
    recentPayments: lang === 'ar' ? 'آخر المدفوعات' : 'Derniers paiements',
    viewAll: lang === 'ar' ? 'عرض الكل' : 'Voir tout',
    client: lang === 'ar' ? 'المنخرط' : 'Adhérent',
    invoice: lang === 'ar' ? 'الفاتورة' : 'Facture',
    date: lang === 'ar' ? 'التاريخ' : 'Date',
    amount: lang === 'ar' ? 'المبلغ' : 'Montant',
  }

  return (
    <Layout>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', animation: 'fadeIn .3s' }}>

        {error && (
          <div style={{ background: 'rgba(239,68,68,.1)', border: '1px solid rgba(239,68,68,.3)', borderRadius: '10px', padding: '12px 16px', fontSize: '13px', color: 'var(--danger)' }}>
            <i className="fa-solid fa-circle-exclamation" style={{ marginRight: '8px' }} />{error}
          </div>
        )}

        {/* Stat cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '16px' }}>
          {STAT_CARDS.map(c => (
            <div key={c.key} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', padding: '18px 18px 16px', boxShadow: 'var(--shadow-sm)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                <div style={{ width: '46px', height: '46px', borderRadius: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: c.iconBg }}>
                  <i className={`fa-solid ${c.icon}`} style={{ fontSize: '19px', color: c.iconColor }} />
                </div>
              </div>
              <div style={{ fontSize: '27px', fontWeight: 800, letterSpacing: '-.03em', marginTop: '14px', lineHeight: 1 }}>
                {stats ? (stats[c.key] !== undefined ? stats[c.key].toLocaleString('fr-MA') : '—') : (
                  <span style={{ display: 'inline-block', width: '80px', height: '28px', background: 'var(--border)', borderRadius: '6px' }} />
                )}
                {c.suffix && stats && <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--muted)' }}>{c.suffix}</span>}
              </div>
              <div style={{ fontSize: '13.5px', color: 'var(--muted)', marginTop: '7px', fontWeight: 600 }}>
                {lang === 'ar' ? c.labelAr : c.labelFr}
              </div>
            </div>
          ))}
        </div>

        {/* Charts row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.45fr .92fr 1.35fr', gap: '16px' }}>
          {/* Revenue chart */}
          <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', boxShadow: 'var(--shadow-sm)', padding: '20px' }}>
            <div style={{ fontSize: '15px', fontWeight: 700, letterSpacing: '-.02em', marginBottom: '4px' }}>{t.revenueTrend}</div>
            <div style={{ fontSize: '12px', color: 'var(--muted-2)', marginBottom: '8px' }}>
              {new Date().getFullYear()} — {lang === 'ar' ? 'الإيرادات المحصلة' : 'Recettes encaissées'}
            </div>
            <Chart options={chartRevOptions} series={[{ name: 'DH', data: revenueData }]} type="area" height={240} />
          </div>

          {/* Donut chart */}
          <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', boxShadow: 'var(--shadow-sm)', padding: '20px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: '15px', fontWeight: 700, letterSpacing: '-.02em', marginBottom: '4px' }}>{t.invoiceStatus}</div>
            <div style={{ fontSize: '12px', color: 'var(--muted-2)', marginBottom: '6px' }}>
              {lang === 'ar' ? 'هذا الشهر' : 'Ce mois-ci'}
            </div>
            <Chart options={chartDonutOptions} series={donutData} type="donut" height={240} />
          </div>

          {/* Recent invoices */}
          <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', boxShadow: 'var(--shadow-sm)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '18px 20px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: '15px', fontWeight: 700, letterSpacing: '-.02em' }}>{t.recentInvoices}</div>
              <button onClick={() => navigate('/bills')} style={{ border: 'none', background: 'transparent', color: 'var(--primary-2)', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer' }}>
                {t.viewAll} <i className="fa-solid fa-arrow-right" style={{ fontSize: '10px' }} />
              </button>
            </div>
            <div style={{ flex: 1, overflow: 'auto' }}>
              {recentBills.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', fontSize: '13px', color: 'var(--muted-2)' }}>
                  {lang === 'ar' ? 'لا توجد فواتير' : 'Aucune facture'}
                </div>
              ) : recentBills.map(b => {
                const s = STATUS[b.status] || STATUS.unpaid
                return (
                  <div key={b.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '11px 20px', borderTop: '1px solid var(--border-2)' }}>
                    <div style={{ width: '34px', height: '34px', borderRadius: '9px', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <i className="fa-solid fa-file-invoice" style={{ fontSize: '13px', color: 'var(--primary-2)' }} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '13px', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.customer_name}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--muted-2)' }}>#{b.id}</div>
                    </div>
                    <div style={{ textAlign: 'end' }}>
                      <div style={{ fontSize: '13px', fontWeight: 700 }}>{b.amount_due?.toFixed(2)} DH</div>
                      <span style={{ display: 'inline-block', marginTop: '3px', fontSize: '10.5px', fontWeight: 700, color: s.color, background: s.bg, padding: '2px 8px', borderRadius: '20px' }}>
                        {s.label}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Recent payments table */}
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: '14px', boxShadow: 'var(--shadow-sm)', overflow: 'hidden' }}>
          <div style={{ padding: '18px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: '15px', fontWeight: 700, letterSpacing: '-.02em' }}>{t.recentPayments}</div>
            <button onClick={() => navigate('/payments')} style={{ border: 'none', background: 'transparent', color: 'var(--primary-2)', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer' }}>
              {t.viewAll} <i className="fa-solid fa-arrow-right" style={{ fontSize: '10px' }} />
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  {['#', t.client, t.invoice, t.date, t.amount].map(h => (
                    <th key={h} style={{ textAlign: 'start', padding: '11px 20px', fontSize: '11px', fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.05em', borderTop: '1px solid var(--border-2)', borderBottom: '1px solid var(--border-2)' }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recentPayments.length === 0 ? (
                  <tr><td colSpan={5} style={{ textAlign: 'center', padding: '24px', fontSize: '13px', color: 'var(--muted-2)' }}>
                    {lang === 'ar' ? 'لا توجد مدفوعات' : 'Aucun paiement'}
                  </td></tr>
                ) : recentPayments.map(p => (
                  <tr key={p.id}>
                    <td style={{ padding: '13px 20px', fontSize: '13px', fontWeight: 700, color: 'var(--primary-2)', borderBottom: '1px solid var(--border-2)' }}>#{p.id}</td>
                    <td style={{ padding: '13px 20px', fontSize: '13px', borderBottom: '1px solid var(--border-2)' }}>{p.customer_name}</td>
                    <td style={{ padding: '13px 20px', fontSize: '13px', color: 'var(--muted)', borderBottom: '1px solid var(--border-2)' }}>#{p.bill_id}</td>
                    <td style={{ padding: '13px 20px', fontSize: '13px', color: 'var(--muted)', borderBottom: '1px solid var(--border-2)' }}>{p.paid_at?.slice(0,10)}</td>
                    <td style={{ padding: '13px 20px', fontSize: '13px', fontWeight: 700, color: 'var(--green)', borderBottom: '1px solid var(--border-2)' }}>{p.amount?.toFixed(2)} DH</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Layout>
  )
}
