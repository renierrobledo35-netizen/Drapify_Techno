
import { useState } from 'react'
import { supabase } from './supabase'

export default function Auth() {
  const [isSignup, setIsSignup] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')

  const [form, setForm] = useState({
    fullName: '',
    businessName: '',
    email: '',
    password: '',
  })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setMessage('')

    try {
      if (isSignup) {
        const { error } = await supabase.auth.signUp({
          email: form.email,
          password: form.password,
          options: {
            data: {
              full_name: form.fullName,
              business_name: form.businessName,
            },
          },
        })

        if (error) throw error

        setMessage(
          'Account created! Check your email for the confirmation link if email confirmation is enabled.'
        )
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: form.email,
          password: form.password,
        })

        if (error) throw error
      }
    } catch (error) {
      setMessage(error.message)
    } finally {
      setLoading(false)
    }
  }

  const inputClass =
    'w-full border border-gray-200 rounded-xl px-4 py-3 outline-none focus:border-[#710d18]'

  return (
    <div className="min-h-screen bg-[#f8f7f4] flex items-center justify-center p-5">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-lg border border-[#eee5d6] p-8">

        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-[#710d18]">
            Drapify
          </h1>
          <p className="text-gray-500 mt-2">
            Installation Management
          </p>
        </div>

        <h2 className="text-2xl font-bold text-gray-800 mb-2">
          {isSignup ? 'Create your account' : 'Welcome Back'}
        </h2>

        <p className="text-gray-500 text-sm mb-6">
          {isSignup
            ? 'Register your installation business.'
            : 'Log in to manage your installation business.'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">

          {isSignup && (
            <>
              <input
                className={inputClass}
                placeholder="Full Name"
                required
                value={form.fullName}
                onChange={e =>
                  setForm({ ...form, fullName: e.target.value })
                }
              />

              <input
                className={inputClass}
                placeholder="Business Name"
                required
                value={form.businessName}
                onChange={e =>
                  setForm({ ...form, businessName: e.target.value })
                }
              />
            </>
          )}

          <input
            className={inputClass}
            type="email"
            placeholder="Email Address"
            required
            value={form.email}
            onChange={e =>
              setForm({ ...form, email: e.target.value })
            }
          />

          <input
            className={inputClass}
            type="password"
            placeholder="Password (minimum 6 characters)"
            minLength={6}
            required
            value={form.password}
            onChange={e =>
              setForm({ ...form, password: e.target.value })
            }
          />

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#710d18] text-white py-3 rounded-xl font-semibold hover:bg-[#590a13] disabled:opacity-50"
          >
            {loading
              ? 'Please wait...'
              : isSignup
                ? 'Create Account'
                : 'Log In'}
          </button>

        </form>

        {message && (
          <p className="text-sm text-center mt-4 text-[#710d18]">
            {message}
          </p>
        )}

        <p className="text-center text-sm text-gray-500 mt-6">
          {isSignup
            ? 'Already have an account?'
            : "Don't have an account?"}

          <button
            type="button"
            onClick={() => {
              setIsSignup(!isSignup)
              setMessage('')
            }}
            className="text-[#710d18] font-bold ml-1"
          >
            {isSignup ? 'Log In' : 'Sign Up'}
          </button>
        </p>

      </div>
    </div>
  )
}
