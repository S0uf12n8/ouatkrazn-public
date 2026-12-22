import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPw, setShowPw] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(username, password)
      navigate('/dashboard')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'linear-gradient(160deg, #0D2B52 0%, #123A6D 50%, #0C2950 100%)',
      fontFamily: '\'Plus Jakarta Sans\', -apple-system, BlinkMacSystemFont, sans-serif',
      padding: '24px',
    }}>
      <div style={{ width: '100%', maxWidth: '420px' }}>
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: '32px' }}>
          <div style={{
            width: '72px', height: '72px', borderRadius: '20px',
            background: 'linear-gradient(150deg,#2E74C9,#1D4F91)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            margin: '0 auto 18px',
            boxShadow: '0 12px 32px rgba(0,0,0,.35)',
          }}>
            <i className="fa-solid fa-droplet" style={{ fontSize: '30px', color: '#EAF3FF' }} />
          </div>
          <h1 style={{ fontSize: '21px', fontWeight: 800, color: '#EAF3FF', letterSpacing: '-.01em', marginBottom: '8px', lineHeight: 1.3 }}>
            جمعية وتكرازن للتنمية و الاعمال الجتماعية
          </h1>
          <p style={{ fontSize: '13px', color: 'rgba(180,210,245,.7)', fontWeight: 500, lineHeight: 1.35 }}>
            Association Watkrazen pour Développement et les Affaires Sociales
          </p>
        </div>

        {/* Card */}
        <div style={{
          background: '#fff', borderRadius: '20px', padding: '36px 32px',
          boxShadow: '0 24px 60px rgba(0,0,0,.28)',
        }}>
          <div style={{ marginBottom: '28px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0F172A', letterSpacing: '-.02em', marginBottom: '4px' }}>
              Connexion / تسجيل الدخول
            </h2>
            <p style={{ fontSize: '13px', color: '#64748B' }}>
              Entrez vos identifiants pour accéder au système
            </p>
          </div>

          <form onSubmit={handleSubmit}>
            {/* Username */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#374151', marginBottom: '7px', textTransform: 'uppercase', letterSpacing: '.06em' }}>
                Nom d'utilisateur
              </label>
              <div style={{ position: 'relative' }}>
                <i className="fa-solid fa-user" style={{
                  position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)',
                  fontSize: '13px', color: '#94A3B8',
                }} />
                <input
                  type="text"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="username"
                  required
                  autoFocus
                  style={{
                    width: '100%', height: '46px', padding: '0 14px 0 40px',
                    border: '1.5px solid #E2E8F0', borderRadius: '11px',
                    fontSize: '14px', color: '#0F172A', outline: 'none',
                    transition: 'border-color .15s, box-shadow .15s',
                  }}
                  onFocus={e => { e.target.style.borderColor = '#1D4F91'; e.target.style.boxShadow = '0 0 0 3px rgba(29,79,145,.1)' }}
                  onBlur={e => { e.target.style.borderColor = '#E2E8F0'; e.target.style.boxShadow = 'none' }}
                />
              </div>
            </div>

            {/* Password */}
            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#374151', marginBottom: '7px', textTransform: 'uppercase', letterSpacing: '.06em' }}>
                Mot de passe
              </label>
              <div style={{ position: 'relative' }}>
                <i className="fa-solid fa-lock" style={{
                  position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)',
                  fontSize: '13px', color: '#94A3B8',
                }} />
                <input
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  style={{
                    width: '100%', height: '46px', padding: '0 44px 0 40px',
                    border: '1.5px solid #E2E8F0', borderRadius: '11px',
                    fontSize: '14px', color: '#0F172A', outline: 'none',
                    transition: 'border-color .15s, box-shadow .15s',
                  }}
                  onFocus={e => { e.target.style.borderColor = '#1D4F91'; e.target.style.boxShadow = '0 0 0 3px rgba(29,79,145,.1)' }}
                  onBlur={e => { e.target.style.borderColor = '#E2E8F0'; e.target.style.boxShadow = 'none' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPw(s => !s)}
                  style={{
                    position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)',
                    border: 'none', background: 'none', cursor: 'pointer', color: '#94A3B8', padding: '4px',
                  }}
                >
                  <i className={`fa-solid ${showPw ? 'fa-eye-slash' : 'fa-eye'}`} style={{ fontSize: '13px' }} />
                </button>
              </div>
            </div>

            {error && (
              <div style={{
                background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: '10px',
                padding: '10px 14px', marginBottom: '16px',
                fontSize: '13px', color: '#DC2626', display: 'flex', alignItems: 'center', gap: '8px',
              }}>
                <i className="fa-solid fa-circle-exclamation" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              style={{
                width: '100%', height: '48px', borderRadius: '12px', border: 'none',
                background: loading ? '#FDA96E' : 'linear-gradient(135deg,#F97316,#EA580C)',
                color: '#fff', fontSize: '15px', fontWeight: 700,
                cursor: loading ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
                transition: 'opacity .15s', boxShadow: '0 4px 16px rgba(249,115,22,.35)',
              }}
            >
              {loading ? (
                <>
                  <span style={{ width: '18px', height: '18px', border: '2px solid rgba(255,255,255,.4)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 0.7s linear infinite' }} />
                  Connexion...
                </>
              ) : (
                <>
                  <i className="fa-solid fa-right-to-bracket" />
                  Se connecter / دخول
                </>
              )}
            </button>
          </form>
        </div>

        <p style={{ textAlign: 'center', fontSize: '12px', color: 'rgba(180,210,245,.5)', marginTop: '24px' }}>
          جمعية وتكرازن للتنمية و الاعمال الجتماعية
        </p>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
