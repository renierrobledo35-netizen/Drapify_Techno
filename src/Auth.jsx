import { useState } from 'react'
import { supabase } from './supabase'

const titles = {
  login: ['Welcome Back'],
  company: ['Create your company', 'Register your curtain business. The company email will be your account email.'],
  join: ['Join your company', 'Use the email your company owner approved.'],
  forgot: ['Forgot password', 'Enter your email and we will send you a reset link.'],
}

const inputClass =
  'w-full border border-gray-200 rounded-xl px-4 py-3 outline-none focus:border-[#710d18]'

function Shell({ title, subtitle, children }) {
  return (
    <div className="min-h-screen bg-[#f8f7f4] flex items-center justify-center p-5">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-lg border border-[#eee5d6] p-8">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-[#710d18]">Drapify</h1>
          <p className="text-gray-500 mt-2">Installation Management</p>
        </div>
        <h2 className="text-2xl font-bold text-gray-800 mb-2">{title}</h2>
        <p className="text-gray-500 text-sm mb-6">{subtitle}</p>
        {children}
      </div>
    </div>
  )
}

// Shown after the person opens the reset link from the email
export function ResetPassword({ onDone }) {
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  async function save(e) {
    e.preventDefault()
    setLoading(true)
    setMessage('')

    const { error } = await supabase.auth.updateUser({ password })
    setLoading(false)

    if (error) return setMessage(error.message)
    onDone()
  }

  return (
    <Shell title="Set a new password" subtitle="Choose a new password for your account.">
      <form onSubmit={save} className="space-y-4">
        <input className={inputClass} type="password" placeholder="New password (minimum 6 characters)"
          minLength={6} required value={password} onChange={e => setPassword(e.target.value)} />
        <button disabled={loading}
          className="w-full bg-[#710d18] text-white py-3 rounded-xl font-semibold hover:bg-[#590a13] disabled:opacity-50">
          {loading ? 'Please wait...' : 'Save new password'}
        </button>
      </form>
      {message && <p className="text-sm text-center mt-4 text-[#710d18]">{message}</p>}
    </Shell>
  )
}

export default function Auth() {
  const [mode, setMode] = useState('login')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')

  const [form, setForm] = useState({
    companyName: '',
    companyEmail: '',
    fullName: '',
    email: '',
    password: '',
  })

  const set = name => e => setForm({ ...form, [name]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setMessage('')

    const companyEmail = form.companyEmail.trim().toLowerCase()
    // The owner signs in with the company email itself
    const email = mode === 'company' ? companyEmail : form.email.trim()
    const fullName = form.fullName.trim()

    try {
      if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        })
        if (error) throw error
        setMessage('If this email has an account, a reset link is on its way. Check your inbox and spam folder.')
        return
      }

      if (mode === 'login') {
        // The account email must belong to the company email that was typed
        const { data: status, error: checkError } = await supabase.rpc('login_status', {
          p_company_email: companyEmail,
          p_member_email: email,
        })
        if (checkError) throw checkError
        if (status === 'email') throw new Error('No account found for this email.')
        if (status === 'company') throw new Error('This email does not belong to that company email.')

        const { error } = await supabase.auth.signInWithPassword({ email, password: form.password })
        if (error) {
          throw new Error(error.message === 'Invalid login credentials' ? 'Wrong password.' : error.message)
        }
        return
      }

      if (mode === 'join') {
        const { data: problem, error: checkError } = await supabase.rpc('check_join', {
          p_company_email: companyEmail,
          p_member_email: email,
        })
        if (checkError) throw checkError
        if (problem) throw new Error(problem)
      }

      const { error } = await supabase.auth.signUp({
        email,
        password: form.password,
        options: {
          data: mode === 'company'
            ? {
                signup_type: 'company',
                company_name: form.companyName.trim(),
                company_email: companyEmail,
                full_name: form.companyName.trim(),
              }
            : { signup_type: 'member', company_email: companyEmail, full_name: fullName },
        },
      })
      if (error) throw error

      setMessage(mode === 'company'
        ? 'Company created! Log in with the company email in both email fields.'
        : 'Account created! You can now log in with your company email and your email.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }

  const go = target => { setMode(target); setMessage('') }

  const link = (target, label) => (
    <button type="button" onClick={() => go(target)} className="text-[#710d18] font-bold">{label}</button>
  )

  return (
    <Shell title={titles[mode][0]} subtitle={titles[mode][1]}>
      <form onSubmit={handleSubmit} className="space-y-4">

        {mode === 'company' && (
          <input className={inputClass} placeholder="Company Name" required
            value={form.companyName} onChange={set('companyName')} />
        )}

        {mode !== 'forgot' && (
          <input className={inputClass} type="email" placeholder="Company Email" required
            value={form.companyEmail} onChange={set('companyEmail')} />
        )}

        {mode === 'join' && (
          <input className={inputClass} placeholder="Your Full Name" required
            value={form.fullName} onChange={set('fullName')} />
        )}

        {mode !== 'company' && (
          <input className={inputClass} type="email"
            placeholder={mode === 'login' || mode === 'forgot' ? 'Your Email' : 'Your Email Address'} required
            value={form.email} onChange={set('email')} />
        )}

        {mode !== 'forgot' && (
          <input className={inputClass} type="password"
            placeholder="Password (minimum 6 characters)" minLength={6} required
            value={form.password} onChange={set('password')} />
        )}

        {mode === 'login' && (
          <div className="text-right text-sm -mt-2">{link('forgot', 'Forgot password?')}</div>
        )}

        <button type="submit" disabled={loading}
          className="w-full bg-[#710d18] text-white py-3 rounded-xl font-semibold hover:bg-[#590a13] disabled:opacity-50">
          {loading
            ? 'Please wait...'
            : mode === 'login' ? 'Log In' : mode === 'forgot' ? 'Send reset link' : 'Create Account'}
        </button>
      </form>

      {message && <p className="text-sm text-center mt-4 text-[#710d18]">{message}</p>}

      <div className="text-center text-sm text-gray-500 mt-6 space-x-3">
        {mode !== 'login' && link('login', 'Log In')}
        {mode !== 'company' && link('company', 'Create company')}
        {mode !== 'join' && link('join', 'Join a company')}
      </div>
    </Shell>
  )
}
