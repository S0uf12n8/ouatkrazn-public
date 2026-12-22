import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import ProtectedRoute from './components/ProtectedRoute'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Customers from './pages/Customers'
import Readings from './pages/Readings'
import Bills from './pages/Bills'
import Payments from './pages/Payments'
import Reports from './pages/Reports'
import Admin from './pages/Admin'

function Protected({ children }) {
  return <ProtectedRoute>{children}</ProtectedRoute>
}

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/dashboard"  element={<Protected><Dashboard /></Protected>} />
            <Route path="/customers"  element={<Protected><Customers /></Protected>} />
            <Route path="/readings"   element={<Protected><Readings /></Protected>} />
            <Route path="/bills"      element={<Protected><Bills /></Protected>} />
            <Route path="/payments"   element={<Protected><Payments /></Protected>} />
            <Route path="/reports"    element={<Protected><Reports /></Protected>} />
            <Route path="/admin"      element={<Protected><Admin /></Protected>} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </BrowserRouter>
      </ThemeProvider>
    </AuthProvider>
  )
}
