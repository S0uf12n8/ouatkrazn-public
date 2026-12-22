import { Component } from 'react'

/**
 * Catches any rendering/runtime error in the React tree and shows a friendly
 * bilingual (Arabic / French) message instead of a blank white screen.
 * Uses inline styles on purpose so it stays functional even if styling or
 * other app code is what broke.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error, info) {
    // Kept in the browser console for debugging; never shown to the user.
    console.error('Application error:', error, info)
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#f1f5f9',
          fontFamily: 'Inter, Tahoma, Arial, sans-serif',
          padding: '24px',
        }}
      >
        <div
          style={{
            maxWidth: '460px',
            width: '100%',
            background: '#ffffff',
            borderRadius: '16px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.08)',
            padding: '36px 32px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '44px', marginBottom: '12px' }}>⚠️</div>

          <p
            dir="rtl"
            style={{
              fontSize: '18px',
              fontWeight: 700,
              color: '#0f172a',
              margin: '0 0 6px',
            }}
          >
            حدث خطأ غير متوقع في التطبيق
          </p>
          <p
            dir="rtl"
            style={{ fontSize: '14px', color: '#475569', margin: '0 0 18px' }}
          >
            يرجى إعادة تحميل الصفحة. إذا استمرت المشكلة، أعد تشغيل التطبيق.
          </p>

          <p
            style={{
              fontSize: '16px',
              fontWeight: 700,
              color: '#0f172a',
              margin: '0 0 6px',
            }}
          >
            Une erreur inattendue est survenue
          </p>
          <p style={{ fontSize: '14px', color: '#475569', margin: '0 0 24px' }}>
            Veuillez recharger la page. Si le problème persiste, redémarrez
            l'application.
          </p>

          <button
            onClick={() => window.location.reload()}
            style={{
              background: '#2563eb',
              color: '#ffffff',
              border: 'none',
              borderRadius: '10px',
              padding: '12px 28px',
              fontSize: '15px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            إعادة التحميل / Recharger
          </button>
        </div>
      </div>
    )
  }
}
