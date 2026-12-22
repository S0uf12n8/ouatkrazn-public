import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

const MENU = [
  { path: '/dashboard', icon: 'fa-house',          labelFr: 'Tableau de bord', labelAr: 'لوحة القيادة' },
  { path: '/customers', icon: 'fa-users',           labelFr: 'Adhérents',       labelAr: 'المنخرطون' },
  { path: '/readings',  icon: 'fa-gauge-high',      labelFr: 'Relevés',         labelAr: 'قراءات العدادات' },
  { path: '/bills',     icon: 'fa-file-invoice',    labelFr: 'Factures',        labelAr: 'الفواتير' },
  { path: '/payments',  icon: 'fa-credit-card',     labelFr: 'Paiements',       labelAr: 'المدفوعات' },
  { path: '/reports',   icon: 'fa-chart-line',      labelFr: 'Rapports',        labelAr: 'التقارير' },
]

const PAGE_TITLES = {
  '/dashboard': { fr: 'Tableau de bord', ar: 'لوحة القيادة', sub: 'Vue d\'ensemble de l\'association' },
  '/customers': { fr: 'Adhérents', ar: 'المنخرطون', sub: 'Gestion des adhérents' },
  '/readings':  { fr: 'Relevés de compteurs', ar: 'قراءات العدادات', sub: 'Saisie mensuelle' },
  '/bills':     { fr: 'Factures', ar: 'الفواتير', sub: 'Factures mensuelles' },
  '/payments':  { fr: 'Paiements', ar: 'المدفوعات', sub: 'Historique des paiements' },
  '/reports':   { fr: 'Rapports', ar: 'التقارير', sub: 'Rapports financiers' },
  '/admin':     { fr: 'Paramètres', ar: 'الإعدادات', sub: 'Administration du système' },
}

function getInitials(name) {
  if (!name) return '?'
  return name.slice(0, 2).toUpperCase()
}

export default function Layout({ children }) {
  const { user, logout } = useAuth()
  const { dark, lang, toggleDark, toggleLang } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const [logoOk, setLogoOk] = useState(true)

  const isAdmin = user?.role === 'admin'
  const allMenu = isAdmin ? [...MENU, { path: '/admin', icon: 'fa-gear', labelFr: 'Paramètres', labelAr: 'الإعدادات' }] : MENU
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  const pageInfo = PAGE_TITLES[location.pathname] || { fr: '', ar: '', sub: '' }
  const pageTitle = lang === 'ar' ? pageInfo.ar : pageInfo.fr

  async function handleLogout() {
    await logout()
    navigate('/login')
  }

  return (
    <div dir={dir} data-theme={dark ? 'dark' : 'light'} style={{
      display: 'flex', minHeight: '100vh',
      background: 'var(--bg)', color: 'var(--text)',
      fontFamily: '\'Plus Jakarta Sans\', sans-serif',
      WebkitFontSmoothing: 'antialiased',
      letterSpacing: '-.01em',
    }}>

      {/* Sidebar */}
      <aside style={{
        width: '268px', flexShrink: 0,
        background: 'linear-gradient(176deg,#143E73 0%,#0F2F5A 60%,#0C2950 100%)',
        color: '#fff', display: 'flex', flexDirection: 'column',
        height: '100vh', position: 'sticky', top: 0,
      }}>
        {/* Logo */}
        <div style={{ padding: '22px 20px 18px', display: 'flex', alignItems: 'center', gap: '15px' }}>
          {logoOk ? (
            <img
              src="/logo/logo.png"
              alt="Logo"
              onError={() => setLogoOk(false)}
              style={{
                width: '56px', height: '56px', borderRadius: '13px',
                objectFit: 'contain', background: 'rgba(255,255,255,.08)',
                boxShadow: '0 6px 16px rgba(0,0,0,.28)', flexShrink: 0,
              }}
            />
          ) : (
            <div style={{
              width: '56px', height: '56px', borderRadius: '13px',
              background: 'linear-gradient(150deg,#2E74C9,#1D4F91)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '30px', boxShadow: '0 6px 16px rgba(0,0,0,.28)', flexShrink: 0,
            }}>
              💧
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: '12.5px', lineHeight: 1.25, letterSpacing: '-.01em' }}>
              جمعية وتكرازن للتنمية و الاعمال الجتماعية
            </div>
            <div style={{ fontSize: '9.5px', color: 'rgba(213,228,247,.7)', marginTop: '4px', lineHeight: 1.2 }}>
              Association Watkrazen pour Développement et les Affaires Sociales
            </div>
          </div>
        </div>

        <div style={{ padding: '6px 16px 4px', fontSize: '10.5px', fontWeight: 700, letterSpacing: '.12em', color: 'rgba(190,210,238,.55)', textTransform: 'uppercase' }}>
          {lang === 'ar' ? 'القائمة' : 'Navigation'}
        </div>

        {/* Nav */}
        <nav style={{ flex: 1, overflowY: 'auto', padding: '4px 12px 12px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
          {allMenu.map(item => {
            const active = location.pathname === item.path
            const label = lang === 'ar' ? item.labelAr : item.labelFr
            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                style={{
                  position: 'relative', width: '100%',
                  textAlign: dir === 'rtl' ? 'right' : 'left',
                  display: 'flex', alignItems: 'center', gap: '13px',
                  padding: '11px 14px', borderRadius: '11px', border: 'none',
                  cursor: 'pointer', fontFamily: 'inherit', fontSize: '14px',
                  fontWeight: active ? 600 : 500, letterSpacing: '-.01em',
                  background: active ? 'rgba(255,255,255,.14)' : 'transparent',
                  color: active ? '#fff' : 'rgba(221,233,250,.82)',
                  transition: 'background .15s',
                }}
                onMouseEnter={e => { if (!active) e.currentTarget.style.background = 'rgba(255,255,255,.08)' }}
                onMouseLeave={e => { if (!active) e.currentTarget.style.background = 'transparent' }}
              >
                {active && (
                  <span style={{
                    position: 'absolute',
                    insetInlineStart: '-12px', top: '50%', transform: 'translateY(-50%)',
                    width: '4px', height: '22px', borderRadius: '0 4px 4px 0',
                    background: 'var(--orange)',
                  }} />
                )}
                <i className={`fa-solid ${item.icon}`} style={{
                  fontSize: '15px', width: '20px', textAlign: 'center',
                  color: active ? '#EAF3FF' : 'rgba(180,205,238,.85)',
                }} />
                <span style={{ flex: 1 }}>{label}</span>
              </button>
            )
          })}
        </nav>

        {/* User footer */}
        <div style={{ padding: '14px 16px 18px', borderTop: '1px solid rgba(255,255,255,.1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '9px 10px', borderRadius: '13px', background: 'rgba(255,255,255,.07)' }}>
            <div style={{
              width: '38px', height: '38px', borderRadius: '11px',
              background: 'linear-gradient(145deg,#F97316,#EA580C)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: 800, fontSize: '14px', color: '#fff', flexShrink: 0,
            }}>
              {getInitials(user?.username)}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '13.5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.username}
              </div>
              <div style={{ fontSize: '11.5px', color: 'rgba(200,218,242,.7)', whiteSpace: 'nowrap' }}>
                {user?.role === 'admin' ? 'Administrateur' : 'Opérateur'}
              </div>
            </div>
            <button
              onClick={handleLogout}
              title={lang === 'ar' ? 'خروج' : 'Déconnexion'}
              style={{
                width: '34px', height: '34px', borderRadius: '10px', border: 'none',
                cursor: 'pointer', background: 'rgba(255,255,255,.08)',
                color: 'rgba(220,233,250,.85)', display: 'flex', alignItems: 'center',
                justifyContent: 'center', transition: '.15s', flexShrink: 0,
              }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,.22)'; e.currentTarget.style.color = '#fff' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,.08)'; e.currentTarget.style.color = 'rgba(220,233,250,.85)' }}
            >
              <i className="fa-solid fa-right-from-bracket" style={{ fontSize: '14px' }} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {/* Topbar */}
        <header style={{
          position: 'sticky', top: 0, zIndex: 50, height: '66px', flexShrink: 0,
          background: 'color-mix(in srgb, var(--card) 86%, transparent)',
          backdropFilter: 'blur(10px)',
          borderBottom: '1px solid var(--border)',
          display: 'flex', alignItems: 'center', gap: '14px', padding: '0 22px',
        }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
              <h1 style={{ margin: 0, fontSize: '19px', fontWeight: 800, letterSpacing: '-.025em', whiteSpace: 'nowrap' }}>
                {pageTitle}
              </h1>
              <span style={{ fontSize: '13px', color: 'var(--muted-2)', fontWeight: 500, whiteSpace: 'nowrap' }}>
                {pageInfo.sub}
              </span>
            </div>
          </div>

          {/* Lang toggle */}
          <button
            onClick={toggleLang}
            style={{
              display: 'flex', alignItems: 'center', gap: '8px', height: '40px', padding: '0 13px',
              borderRadius: '11px', border: '1px solid var(--border)', background: 'var(--card)',
              color: 'var(--text)', cursor: 'pointer', fontSize: '13px', fontWeight: 600, transition: '.15s', flexShrink: 0,
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--primary-2)'; e.currentTarget.style.color = 'var(--primary-2)' }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text)' }}
          >
            <i className="fa-solid fa-language" style={{ fontSize: '15px' }} />
            <span>{lang === 'fr' ? 'العربية' : 'Français'}</span>
          </button>

          {/* Theme toggle */}
          <button
            onClick={toggleDark}
            style={{
              width: '40px', height: '40px', borderRadius: '11px',
              border: '1px solid var(--border)', background: 'var(--card)',
              color: 'var(--text)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', transition: '.15s', flexShrink: 0,
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--primary-2)'; e.currentTarget.style.color = 'var(--primary-2)' }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.color = 'var(--text)' }}
          >
            <i className={`fa-solid ${dark ? 'fa-sun' : 'fa-moon'}`} style={{ fontSize: '15px' }} />
          </button>

          {/* User badge */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: '8px', height: '40px', padding: '0 12px',
            borderRadius: '11px', border: '1px solid var(--border)', background: 'var(--card)', flexShrink: 0,
          }}>
            <div style={{
              width: '26px', height: '26px', borderRadius: '8px',
              background: 'linear-gradient(145deg,#F97316,#EA580C)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '11px', fontWeight: 800, color: '#fff',
            }}>
              {getInitials(user?.username)}
            </div>
            <span style={{ fontSize: '13px', fontWeight: 600 }}>{user?.username}</span>
            {isAdmin && (
              <span style={{
                fontSize: '10px', fontWeight: 700, background: 'var(--orange)',
                color: '#fff', borderRadius: '20px', padding: '2px 7px',
              }}>Admin</span>
            )}
          </div>
        </header>

        {/* Page content */}
        <main style={{ flex: 1, overflowY: 'auto', padding: '24px 24px 40px' }}>
          {children}
        </main>
      </div>
    </div>
  )
}
