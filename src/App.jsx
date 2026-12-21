import { useEffect, useState } from 'react'
import { Installers, Measurements, useCloudList, jobCode } from './Modules'
import Auth, { ResetPassword } from './Auth'
import { supabase } from './supabase'

const teams = ['Team A', 'Team B', 'Team C', 'Team D']
const menuItems = ['Dashboard', 'Installation Jobs', 'Schedule', 'Installers', 'Measurements', 'Settings']
const emptyForm = { customer: '', room: '', date: '', endDate: '', installer: '' }
const card = 'dr-card bg-white rounded-2xl border border-[#eee5d6] shadow-sm'

// Company appearance: saved by the owner, applied to everyone in the company
const defaultTheme = {
  primary: '#710d18', background: '#f8f7f4', sidebar: '#710d18', card: '#ffffff',
  heading: '#65101b', body: '#1e293b', sidebarText: '#ffffff', accent: '#f4c84b', font: 'Default',
}
const fonts = {
  Default: 'ui-sans-serif, system-ui, sans-serif',
  Poppins: "'Poppins', sans-serif",
  Inter: "'Inter', sans-serif",
  Roboto: "'Roboto', sans-serif",
  Montserrat: "'Montserrat', sans-serif",
  'Playfair Display': "'Playfair Display', serif",
}
const themeFields = [
  ['primary', 'Theme color'], ['background', 'Background color'], ['sidebar', 'Sidebar color'],
  ['card', 'Card color'], ['heading', 'Heading text'], ['body', 'Body text'], ['sidebarText', 'Sidebar text'], ['accent', 'Selected menu color'],
]
const emptyBrand = { id: null, name: '', logo: null, theme: {} }

// Dark or light text, whichever is readable on the given color
const readable = hex => {
  const n = parseInt(hex.slice(1), 16)
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 160 ? '#1f2937' : '#ffffff'
}

// Overrides the fixed Drapify colors, so every page follows the company theme
function themeCss(t) {
  const font = t.font === 'Default'
    ? ''
    : `@import url('https://fonts.googleapis.com/css2?family=${t.font.replace(/ /g, '+')}:wght@400;600;700&display=swap');\n`
  return `${font}
.dr-theme { --primary: ${t.primary}; --on-primary: ${readable(t.primary)}; --bg: ${t.background}; --side: ${t.sidebar};
  --side-text: ${t.sidebarText}; --card: ${t.card}; --heading: ${t.heading}; --body: ${t.body};
  --accent: ${t.accent}; --on-accent: ${readable(t.accent)};
  --side-soft: color-mix(in srgb, ${t.sidebar} 85%, white); }
.dr-theme[class~="bg-[#f8f7f4]"] { background-color: var(--bg) !important; color: var(--body) !important; }
.dr-theme [class~="bg-[#710d18]"] { background-color: var(--primary) !important; color: var(--on-primary) !important; }
.dr-theme [class~="text-[#710d18]"] { color: var(--primary) !important; }
.dr-theme [class~="border-[#710d18]"] { border-color: var(--primary) !important; }
.dr-theme [class~="ring-[#710d18]"] { --tw-ring-color: var(--primary) !important; }
.dr-theme [class~="text-[#65101b]"] { color: var(--heading) !important; }
.dr-theme .dr-card { background-color: var(--card) !important; }
.dr-theme .dr-side { background-color: var(--side) !important; color: var(--side-text) !important; }
.dr-theme .dr-side :is([class~="text-white"], [class~="text-red-100"], [class~="text-[#ffd45c]"], [class~="text-[#e7bd57]"]) { color: var(--side-text) !important; }
.dr-theme .dr-side [class~="bg-[#f4c84b]"] { background-color: var(--accent) !important; color: var(--on-accent) !important; }
.dr-theme .dr-side [class~="bg-[#8a2630]"] { background-color: var(--side-soft) !important; }
.dr-theme .dr-side [class~="hover:bg-[#8a2630]"]:hover { background-color: var(--side-soft) !important; }`
}

// Local na petsa (UTC ang toISOString, kaya mali bago mag-8 AM sa PH)
const toDateString = d =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const parseDate = s => new Date(s + 'T00:00:00')
const isWeekend = s => parseDate(s).getDay() % 6 === 0
const byDateTime = (a, b) =>
  a.date.localeCompare(b.date) || a.endDate.localeCompare(b.endDate)

const fixedHolidays = {
  '01-01': "New Year's Day", '04-09': 'Araw ng Kagitingan', '05-01': 'Labor Day',
  '06-12': 'Independence Day', '08-21': 'Ninoy Aquino Day', '11-01': "All Saints' Day",
  '11-30': 'Bonifacio Day', '12-08': 'Immaculate Conception', '12-25': 'Christmas Day',
  '12-30': 'Rizal Day', '12-31': 'Last Day of the Year',
}
const special2026 = {
  '2026-02-17': 'Chinese New Year',
  '2026-11-02': "All Souls' Day",
  '2026-12-24': 'Christmas Eve',
}

function getHoliday(dateString) {
  const year = Number(dateString.slice(0, 4))

  // National Heroes Day: huling Lunes ng August
  const heroes = new Date(year, 7, 31)
  while (heroes.getDay() !== 1) heroes.setDate(heroes.getDate() - 1)
  if (dateString === toDateString(heroes)) return 'National Heroes Day'

  // Easter Sunday
  const a = year % 19, b = Math.floor(year / 100), c = year % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114

  // Holy Week (weekdays lang; weekend na ang iba)
  for (const [name, offset] of [['Maundy Thursday', -3], ['Good Friday', -2]]) {
    const date = new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1 + offset)
    if (dateString === toDateString(date)) return name
  }

  return fixedHolidays[dateString.slice(5)] || special2026[dateString] || null
}

function loadJobs() {
  try {
    const saved = JSON.parse(localStorage.getItem('drapify-jobs')) || []
    return saved.map((job, i) => (job.no ? job : { ...job, no: i + 1 }))
  } catch {
    return []
  }
}

const toJob = job => ({
  id: job.id,
  no: job.job_no,
  customer: job.customer,
  room: job.room || '',
  date: job.job_date,
  // lumang job na walang end date = isang araw lang
  endDate: job.end_date || job.job_date,
  installer: job.installer,
  // 'Scheduled' no longer exists: the date does that automatically
  status: job.status === 'Scheduled' ? 'Pending' : job.status,
  deletedAt: job.deleted_at,
})

// Round photo, or the first letter when there is no photo
function Avatar({ url, name, className = 'h-10 w-10' }) {
  return url
    ? <img src={url} alt="" className={`${className} shrink-0 rounded-full object-cover`} />
    : (
      <div className={`${className} flex shrink-0 items-center justify-center rounded-full bg-[#710d18] font-bold text-[#ffd45c]`}>
        {(name || '?')[0].toUpperCase()}
      </div>
    )
}

function JobTable({ jobs, emptyText, onStatus, onEdit, onDelete }) {
  const headers = ['ID', 'Customer', 'Room / Area', 'Start Date', 'End Date', 'Installer']
  if (onStatus) headers.push('Status')
  if (onEdit) headers.push('Actions')

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-left">
        <thead className="bg-[#faf7f0] text-slate-500">
          <tr>{headers.map(h => <th key={h} className="p-3">{h}</th>)}</tr>
        </thead>
        <tbody>
          {jobs.map(job => (
            <tr key={job.id} className="border-t">
              <td className="p-3 whitespace-nowrap">{jobCode(job)}</td>
              <td className="p-3 font-semibold">{job.customer}</td>
              <td className="p-3">{job.room || '—'}</td>
              <td className="p-3">{job.date}</td>
              <td className="p-3">{job.endDate}</td>
              <td className="p-3">{job.installer}</td>
              {onStatus && (
                <td className="p-3">
                  <select value={job.status} onChange={e => onStatus(job.id, e.target.value)}
                    className="border rounded-lg p-2">
                    <option>Pending</option>
                    <option>Completed</option>
                  </select>
                </td>
              )}
              {onEdit && (
                <td className="p-3">
                  <div className="flex gap-3">
                    <button onClick={() => onEdit(job)} className="text-blue-700 font-semibold">Edit</button>
                    <button onClick={() => onDelete(job)} className="text-red-700 font-semibold">Delete</button>
                  </div>
                </td>
              )}
            </tr>
          ))}
          {jobs.length === 0 && (
            <tr>
              <td colSpan={headers.length} className="p-6 text-center text-slate-400">{emptyText}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function App() {
  const [activePage, setActivePage] = useState('Dashboard')
  const [selectedStat, setSelectedStat] = useState('')
  const [jobs, setJobs] = useState([])
  const [jobsLoading, setJobsLoading] = useState(true)
  const [deletedJobs, setDeletedJobs] = useState([])
  const [showDeleted, setShowDeleted] = useState(false)
  const [onlineUsers, setOnlineUsers] = useState([])
  const [team, setTeam] = useState([])
  const [approved, setApproved] = useState([])
  const [newApproved, setNewApproved] = useState('')
  const [brand, setBrand] = useState(emptyBrand)
  const company = brand.name
  const [themeDraft, setThemeDraft] = useState(null)
  const [showPassword, setShowPassword] = useState(false)
  const [accountTab, setAccountTab] = useState('Profile')
  const [profileName, setProfileName] = useState(null)
  const [companyName, setCompanyName] = useState(null)
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' })
  const [menuOpen, setMenuOpen] = useState(false)
  const [deleteStep, setDeleteStep] = useState(0)
  const [deleteEmail, setDeleteEmail] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [searchName, setSearchName] = useState('')
  const [pendingSearch, setPendingSearch] = useState('')
  const [selectedDate, setSelectedDate] = useState('')
  const [calendarMonth, setCalendarMonth] = useState(new Date())

  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [recovering, setRecovering] = useState(false)

  const [installers, installerStore] = useCloudList('installers', session)
  const [measurements, measurementStore] = useCloudList('measurements', session)

  useEffect(() => {
    let mounted = true

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (mounted) {
        setSession(session)
        setAuthLoading(false)
      }
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // The person opened the reset link from the email
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)

      // Pag-log out, bumalik sa Dashboard sa susunod na log in
      if (event === 'SIGNED_OUT') {
        setActivePage('Dashboard')
        setSelectedStat('')
        setForm(emptyForm)
        setEditingId(null)
        setJobs([])
        setDeletedJobs([])
        setTeam([])
        setApproved([])
        setBrand(emptyBrand)
        setThemeDraft(null)
      }
      setSession(session)
      setAuthLoading(false)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!session) return

    async function fetchJobs() {
      setJobsLoading(true)

      const { data, error } = await supabase
        .from('installation_jobs')
        .select('*')
        .order('job_no', { ascending: true })

      if (error) {
        alert('Failed to load jobs: ' + error.message)
      } else {
        const all = data.map(toJob)
        setJobs(all.filter(j => !j.deletedAt))
        setDeletedJobs(all.filter(j => j.deletedAt))
      }

      setJobsLoading(false)
    }

    fetchJobs()
  }, [session])

  // Company name, logo and appearance (loaded right after login)
  useEffect(() => {
    if (!session) return

    supabase
      .from('businesses')
      .select('id, business_name, logo_url, theme')
      .maybeSingle()
      .then(({ data }) => {
        if (data) setBrand({ id: data.id, name: data.business_name, logo: data.logo_url, theme: data.theme || {} })
      })

    // The owner changes the design: everyone in the company sees it
    const channel = supabase
      .channel('live-company')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'businesses' }, ({ new: row }) => {
        setBrand(current => (current.id === row.id
          ? { id: row.id, name: row.business_name, logo: row.logo_url, theme: row.theme || {} }
          : current))
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [session?.user?.id])

  // Accounts and approved emails of this company (loaded when the Account page opens)
  useEffect(() => {
    if (!session || activePage !== 'Settings') return

    supabase
      .from('profiles')
      .select('id, full_name, email, role, avatar_url')
      .order('full_name', { ascending: true })
      .then(({ data, error }) => {
        if (error) return alert('Failed to load accounts: ' + error.message)
        setTeam(data)
      })

    supabase
      .from('approved_emails')
      .select('email')
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (error) return alert('Failed to load approved emails: ' + error.message)
        setApproved(data)
      })
  }, [session?.user?.id, activePage])

  // Live updates for jobs made by other users
  useEffect(() => {
    if (!session) return

    const channel = supabase
      .channel('live-installation-jobs')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'installation_jobs' }, payload => {
        if (payload.eventType === 'DELETE') {
          setJobs(current => current.filter(j => j.id !== payload.old.id))
          setDeletedJobs(current => current.filter(j => j.id !== payload.old.id))
          return
        }

        const job = toJob(payload.new)
        const without = list => list.filter(j => j.id !== job.id)
        const upsert = list => (list.some(j => j.id === job.id)
          ? list.map(j => (j.id === job.id ? job : j))
          : [...list, job])

        if (job.deletedAt) {
          setJobs(without)
          setDeletedJobs(upsert)
        } else {
          setDeletedJobs(without)
          setJobs(upsert)
        }
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [session?.user?.id])

  // Who is online now: Supabase Presence, shared per business
  useEffect(() => {
    if (!session) return

    let channel
    let cancelled = false

    async function trackPresence() {
      const { data: profile } = await supabase
        .from('profiles')
        .select('business_id')
        .eq('id', session.user.id)
        .single()

      if (cancelled || !profile) return

      channel = supabase.channel(`presence-${profile.business_id}`, {
        config: { presence: { key: session.user.id } },
      })

      channel
        .on('presence', { event: 'sync' }, () => {
          setOnlineUsers(Object.values(channel.presenceState()).map(list => list[0]))
        })
        .subscribe(async status => {
          if (status === 'SUBSCRIBED') {
            await channel.track({
              email: session.user.email,
              name: session.user.user_metadata?.full_name || '',
            })
          }
        })
    }

    trackPresence()

    return () => {
      cancelled = true
      if (channel) supabase.removeChannel(channel)
      setOnlineUsers([])
    }
  }, [session?.user?.id])

  const field = name => ({
    required: true,
    value: form[name],
    onChange: e => setForm({ ...form, [name]: e.target.value }),
    className: 'border rounded-lg p-3 bg-white',
  })

  function resetForm() {
    setForm(emptyForm)
    setEditingId(null)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (form.endDate < form.date) return alert('End date must be on or after the start date.')
    if ([form.date, form.endDate].some(d => isWeekend(d) || getHoliday(d)))
      return alert("Jobs can't start or end on a weekend or holiday.")

    if (!editingId && form.date < today) return alert("The start date can't be in the past.")

    const hasConflict = jobs.some(job =>
      job.id !== editingId && job.installer === form.installer &&
      form.date <= job.endDate && form.endDate >= job.date
    )
    if (hasConflict) return alert('This team already has a job on these dates.')

    const values = {
      customer: form.customer,
      room: form.room,
      job_date: form.date,
      end_date: form.endDate,
      installer: form.installer,
    }

    try {
      if (editingId) {
        // select().single() para mag-error kung walang row na na-update
        const { error } = await supabase
          .from('installation_jobs')
          .update(values)
          .eq('id', editingId)
          .select()
          .single()

        if (error) throw error

        setJobs(jobs.map(job => (job.id === editingId ? { ...job, ...form } : job)))
      } else {
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('business_id')
          .eq('id', session.user.id)
          .single()

        if (profileError) throw profileError

        const nextNo = // Deleted jobs keep their number, so it is never reused
        Math.max(0, ...jobs.concat(deletedJobs).map(job => Number(job.no) || 0)) + 1

        const { data, error } = await supabase
          .from('installation_jobs')
          .insert({ ...values, service: '', business_id: profile.business_id, job_no: nextNo, status: 'Pending' })
          .select()
          .single()

        if (error) throw error

        setJobs([...jobs, {
          ...form,
          id: data.id,
          no: data.job_no,
          status: data.status,
        }])
      }

      resetForm()
    } catch (error) {
      alert('Failed to save job: ' + error.message)
    }
  }

  function editJob({ id, status, no, deletedAt, ...details }) {
    setForm(details)
    setEditingId(id)
  }

  // Soft delete: the job moves to the history and keeps its ID
  async function deleteJob(job) {
    if (!window.confirm(`Delete the job for ${job.customer}? It will be moved to the Trash.`)) return

    const deletedAt = new Date().toISOString()
    const { error } = await supabase
      .from('installation_jobs')
      .update({ deleted_at: deletedAt })
      .eq('id', job.id)
      .select()
      .single()

    if (error) return alert('Failed to delete job: ' + error.message)

    setJobs(current => current.filter(j => j.id !== job.id))
    setDeletedJobs(current => [...current, { ...job, deletedAt }])
    if (editingId === job.id) resetForm()
  }

  async function restoreJob(job) {
    const conflict = jobs.some(j => j.installer === job.installer && job.date <= j.endDate && job.endDate >= j.date)
    if (conflict) return alert('Cannot restore: this team already has a job on these dates.')

    const { error } = await supabase
      .from('installation_jobs')
      .update({ deleted_at: null })
      .eq('id', job.id)
      .select()
      .single()

    if (error) return alert('Failed to restore job: ' + error.message)

    setDeletedJobs(current => current.filter(j => j.id !== job.id))
    setJobs(current => [...current, { ...job, deletedAt: null }])
  }

  // Removes a job from the deleted history for good
  async function purgeJob(job) {
    if (!window.confirm(`Permanently delete the job for ${job.customer}? It cannot be restored.`)) return

    const { error } = await supabase
      .from('installation_jobs')
      .delete()
      .eq('id', job.id)
      .select()
      .single()

    if (error) return alert('Failed to delete permanently: ' + error.message)

    setDeletedJobs(current => current.filter(j => j.id !== job.id))
  }

  const updateStatus = async (id, status) => {
    // select().single() para mag-error kung walang row na na-update
    const { error } = await supabase
      .from('installation_jobs')
      .update({ status })
      .eq('id', id)
      .select()
      .single()

    if (error) return alert('Failed to update status: ' + error.message)

    setJobs(current => current.map(job => (job.id === id ? { ...job, status } : job)))
  }

  async function addApproved(e) {
    e.preventDefault()
    const mail = newApproved.trim().toLowerCase()

    const { error } = await supabase.from('approved_emails').insert({ email: mail })
    if (error) return alert('Could not add the email: ' + error.message)

    setApproved(current => [...current, { email: mail }])
    setNewApproved('')
  }

  async function removeApproved(mail) {
    if (!window.confirm(`Remove ${mail} from the approved list?`)) return

    const { error } = await supabase.from('approved_emails').delete().eq('email', mail).select().single()
    if (error) return alert('Could not remove the email: ' + error.message)

    setApproved(current => current.filter(a => a.email !== mail))
  }

  async function saveName(e) {
    e.preventDefault()
    const name = (profileName ?? displayName).trim()
    if (!name) return

    const { error } = await supabase.rpc('update_my_name', { p_name: name })
    if (error) return alert('Could not save your name: ' + error.message)

    await supabase.auth.updateUser({ data: { full_name: name } })
    setTeam(current => current.map(p => (p.id === session.user.id ? { ...p, full_name: name } : p)))
    setProfileName(null)
    alert('Name updated.')
  }

  async function changePassword(e) {
    e.preventDefault()
    if (passwords.next.length < 6) return alert('The new password needs at least 6 characters.')
    if (passwords.next !== passwords.confirm) return alert('The new passwords do not match.')

    const { error: checkError } = await supabase.auth.signInWithPassword({ email, password: passwords.current })
    if (checkError) return alert('Your current password is wrong.')

    const { error } = await supabase.auth.updateUser({ password: passwords.next })
    if (error) return alert('Could not change the password: ' + error.message)

    setPasswords({ current: '', next: '', confirm: '' })
    setShowPassword(false)
    alert('Password changed.')
  }

  async function uploadAvatar(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return alert('Use a PNG, JPG or WEBP image.')
    if (file.size > 2 * 1024 * 1024) return alert('The image must be 2 MB or smaller.')

    const path = `${session.user.id}/avatar`
    const { error } = await supabase.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type })
    if (error) return alert('Upload failed: ' + error.message)

    const url = `${supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl}?v=${Date.now()}`
    const { error: saveError } = await supabase.rpc('set_my_avatar', { p_url: url })
    if (saveError) return alert('Could not save your photo: ' + saveError.message)

    setTeam(current => current.map(p => (p.id === session.user.id ? { ...p, avatar_url: url } : p)))
  }

  async function removeAvatar() {
    await supabase.storage.from('avatars').remove([`${session.user.id}/avatar`])
    const { error } = await supabase.rpc('set_my_avatar', { p_url: null })
    if (error) return alert('Could not remove your photo: ' + error.message)

    setTeam(current => current.map(p => (p.id === session.user.id ? { ...p, avatar_url: null } : p)))
  }

  // Owner only: the database functions check the role again
  async function saveCompanyName(e) {
    e.preventDefault()
    const name = (companyName ?? company).trim()
    if (!name) return

    const { error } = await supabase.rpc('update_company', { p_name: name, p_theme: null })
    if (error) return alert('Could not save the company name: ' + error.message)

    // The owner profile name is the company name
    await supabase.rpc('update_my_name', { p_name: name })
    await supabase.auth.updateUser({ data: { full_name: name } })

    setBrand(current => ({ ...current, name }))
    setCompanyName(null)
  }

  async function uploadLogo(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return alert('Use a PNG, JPG or WEBP image.')
    if (file.size > 2 * 1024 * 1024) return alert('The image must be 2 MB or smaller.')

    const path = `${brand.id}/logo`
    const { error } = await supabase.storage.from('company-logos').upload(path, file, { upsert: true, contentType: file.type })
    if (error) return alert('Upload failed: ' + error.message)

    const url = `${supabase.storage.from('company-logos').getPublicUrl(path).data.publicUrl}?v=${Date.now()}`
    const { error: saveError } = await supabase.rpc('set_company_logo', { p_url: url })
    if (saveError) return alert('Could not save the logo: ' + saveError.message)

    setBrand(current => ({ ...current, logo: url }))
  }

  async function removeLogo() {
    if (!window.confirm('Remove the company logo?')) return

    await supabase.storage.from('company-logos').remove([`${brand.id}/logo`])
    const { error } = await supabase.rpc('set_company_logo', { p_url: null })
    if (error) return alert('Could not remove the logo: ' + error.message)

    setBrand(current => ({ ...current, logo: null }))
  }

  async function saveAppearance() {
    const { error } = await supabase.rpc('update_company', { p_name: null, p_theme: themeDraft })
    if (error) return alert('Could not save the appearance: ' + error.message)

    setBrand(current => ({ ...current, theme: themeDraft }))
    setThemeDraft(null)
  }

  function closeDelete() {
    setDeleteStep(0)
    setDeleteEmail('')
    setDeletePassword('')
  }

  // Step 1: the account password
  async function verifyPassword(e) {
    e.preventDefault()
    if (!isOwner) return alert('Only the company owner can delete the company.')

    const { error } = await supabase.auth.signInWithPassword({ email, password: deletePassword })
    if (error) return alert('Wrong password.')

    setDeletePassword('')
    setDeleteStep(2)
  }

  // Step 2: the email typed again
  function verifyEmail(e) {
    e.preventDefault()

    if (deleteEmail.trim().toLowerCase() !== email.toLowerCase()) {
      return alert('The email does not match your account email.')
    }

    setDeleteStep(3)
  }

  // Step 3: "Are you sure?" The database function checks the owner role again.
  async function deleteCompany() {
    if (!isOwner) return alert('Only the company owner can delete the company.')

    const { error } = await supabase.rpc('delete_my_company')
    if (error) return alert('Could not delete the company: ' + error.message)

    await supabase.auth.signOut({ scope: 'local' })
    window.location.reload()
  }

  const today = toDateString(new Date())
  // Weekend at holiday sa gitna ng range ay hindi araw ng trabaho
  const jobsOn = d => (isWeekend(d) || getHoliday(d) ? [] : jobs.filter(j => d >= j.date && d <= j.endDate))
  const statFilters = {
    'Total Jobs': () => true,
    'Pending Jobs': j => j.status === 'Pending',
    'Completed Jobs': j => j.status === 'Completed',
    "Today's Schedule": j => jobsOn(today).includes(j),
  }

  const sortedJobs = [...jobs].sort(byDateTime)
  const searchedJobs = sortedJobs.filter(j => `${jobCode(j)} ${j.customer}`.toLowerCase().includes(searchName.toLowerCase()))
  const selectedDayJobs = selectedDate ? sortedJobs.filter(j => jobsOn(selectedDate).includes(j)) : []
  const availableTeams = teams.filter(team => !selectedDayJobs.some(j => j.installer === team))

  const year = calendarMonth.getFullYear()
  const month = calendarMonth.getMonth()
  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8f7f4]">
        <p className="text-[#710d18] font-semibold">Loading Drapify...</p>
      </div>
    )
  }

  if (recovering) {
    return <ResetPassword onDone={() => setRecovering(false)} />
  }

  if (!session) {
    return <Auth />
  }

  const email = session.user.email
  const displayName = session.user.user_metadata?.full_name || email
  const isOwner = team.find(p => p.id === session.user.id)?.role === 'owner'
  // The owner sees a live preview while editing; everyone else gets the saved design
  const theme = { ...defaultTheme, ...(themeDraft || brand.theme) }
  // The owner is pinned on top, everyone else is alphabetical
  const sortedTeam = [...team].sort((a, b) =>
    (b.role === 'owner') - (a.role === 'owner') ||
    (a.full_name || a.email || '').localeCompare(b.full_name || b.email || ''))
  const myAvatar = team.find(p => p.id === session.user.id)?.avatar_url

  // The owner is the company: same name and same picture. Employees get a profile.
  const tabs = isOwner ? ['Company', 'Accounts', 'Appearance'] : ['Profile', 'Accounts']
  const activeTab = tabs.includes(accountTab) ? accountTab : tabs[0]

  const signedIn = (name, photo) => (
    <section className={`${card} p-6 mb-6`}>
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400 mb-4">Signed in as</h3>
      <div className="flex items-center gap-4">
        <Avatar url={photo} name={name} className="h-16 w-16 text-2xl" />
        <div className="min-w-0">
          <p className="font-semibold text-lg">{name}</p>
          <p className="text-sm text-slate-500 break-all">{email}</p>
        </div>
      </div>
    </section>
  )

  const passwordSection = (
    <section className={`${card} p-6`}>
      <button onClick={() => setShowPassword(!showPassword)} className="text-sm font-semibold text-[#710d18]">
        Change password
      </button>
      {showPassword && (
        <form onSubmit={changePassword} className="mt-4 grid max-w-sm gap-3">
          {[['current', 'Current password'], ['next', 'New password'], ['confirm', 'Confirm new password']].map(([key, label]) => (
            <input key={key} required type="password" placeholder={label} value={passwords[key]}
              onChange={e => setPasswords({ ...passwords, [key]: e.target.value })}
              className="border rounded-md px-3 py-2 text-sm" />
          ))}
          <button className="bg-[#710d18] text-white text-sm px-3 py-2 rounded-md justify-self-start">Save new password</button>
        </form>
      )}
    </section>
  )

  return (
    <div className="dr-theme min-h-screen bg-[#f8f7f4] flex text-slate-800" style={{ fontFamily: fonts[theme.font] }}>
      <style>{themeCss(theme)}</style>
      <aside className="dr-side w-56 shrink-0 bg-[#710d18] text-white p-4 flex flex-col min-h-screen">
        <div className="mb-8 flex items-center gap-3">
          <Avatar url={brand.logo} name={company || 'Drapify'} className="h-11 w-11 text-lg ring-2 ring-white/30" />
          <h1 className="min-w-0 break-words text-sm font-semibold leading-tight text-[#ffd45c]">{company || 'Drapify'}</h1>
        </div>

        <p className="text-xs font-bold text-[#e7bd57] uppercase tracking-widest mb-4">Main Menu</p>
        <nav className="space-y-2">
          {menuItems.map(item => (
            <button key={item} onClick={() => { setActivePage(item); setThemeDraft(null) }}
              className={`w-full text-left px-4 py-3 rounded-xl text-sm font-medium ${
                activePage === item ? 'bg-[#f4c84b] text-[#5c1018]' : 'hover:bg-[#8a2630]'
              }`}>
              {item}
            </button>
          ))}
          <button
            onClick={async () => {
              if (!window.confirm('Log out of Drapify?')) return
              const { error } = await supabase.auth.signOut()
              if (error) alert(error.message)
            }}
            className="w-full text-left px-4 py-3 rounded-xl text-sm font-medium hover:bg-[#8a2630]">
            Log Out
          </button>
        </nav>

        <div className="mt-auto p-4 bg-[#8a2630] rounded-xl">
          <p className="text-xs text-red-100">Manage your installation business in one place.</p>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-6 md:p-10">
        {activePage === 'Dashboard' && (
          <>
            <header className="mb-8">
              <h2 className="text-lg font-medium text-slate-400">Dashboard</h2>
              <style>{`@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700&display=swap');`}</style>
              <h1 className="text-4xl md:text-5xl font-bold leading-tight mt-3 text-[#65101b]"
                style={{ fontFamily: theme.font === 'Default' ? "'Playfair Display', Georgia, serif" : fonts[theme.font] }}>
                Welcome to {company || 'Drapify'}
              </h1>
              <p className="text-slate-500 mt-2">Manage your curtain installation operations.</p>
            </header>

            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 mb-8">
              {Object.entries(statFilters).map(([title, filter]) => {
                const clickable = title !== 'Total Jobs'
                const Card = clickable ? 'button' : 'div'
                return (
                  <Card key={title}
                    onClick={clickable ? () => { setSelectedStat(title); setPendingSearch('') } : undefined}
                    className={`text-left p-6 ${card} ${clickable ? 'transition hover:shadow-md hover:-translate-y-1' : ''} ${
                      selectedStat === title ? 'ring-2 ring-[#710d18]' : ''
                    }`}>
                    <p className="text-sm text-slate-500">{title}</p>
                    <h3 className="text-3xl font-bold mt-3 text-[#710d18]">{jobs.filter(filter).length}</h3>
                    {clickable && <p className="text-xs text-slate-400 mt-3">Click to view details →</p>}
                  </Card>
                )
              })}
            </section>

            {selectedStat && (
              <section className={`${card} p-6`}>
                <div className="flex justify-between items-center mb-5">
                  <h3 className="text-xl font-bold text-[#65101b]">{selectedStat}</h3>
                  <button onClick={() => setSelectedStat('')} className="text-sm text-red-700 font-semibold">Close</button>
                </div>
                {selectedStat === 'Pending Jobs' && (
                  <input aria-label="Search pending jobs by customer name" placeholder="Search customer name..."
                    value={pendingSearch} onChange={e => setPendingSearch(e.target.value)}
                    className="border rounded-lg p-3 w-full mb-4" />
                )}
                <JobTable
                  jobs={sortedJobs.filter(statFilters[selectedStat]).filter(j =>
                    selectedStat !== 'Pending Jobs' ||
                    `${jobCode(j)} ${j.customer}`.toLowerCase().includes(pendingSearch.trim().toLowerCase())
                  )}
                  emptyText={selectedStat === 'Pending Jobs' && pendingSearch.trim()
                    ? 'No matching customer.'
                    : 'No jobs found in this category.'} />
              </section>
            )}
          </>
        )}

        {activePage === 'Installation Jobs' && (
          <>
            <section className={`${card} p-6 mb-8`}>
              <h3 className="text-lg font-bold text-[#65101b] mb-5">
                {editingId ? 'Edit Installation Job' : 'Add New Installation Job'}
              </h3>
              <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <input placeholder="Customer Name" {...field('customer')} />
                <input placeholder="Room/Area" {...field('room')} />
                <label className="text-sm text-slate-500">
                  Start date
                  <input type="date" {...field('date')} className="border rounded-lg p-3 bg-white w-full" />
                </label>
                <label className="text-sm text-slate-500">
                  End date
                  <input type="date" min={form.date} {...field('endDate')} className="border rounded-lg p-3 bg-white w-full" />
                </label>
                <select aria-label="Team" {...field('installer')}>
                  <option value="">Select Team</option>
                  {teams.map(team => <option key={team}>{team}</option>)}
                </select>
                <div className="md:col-span-2 flex gap-3">
                  <button type="submit" className="bg-[#710d18] text-white px-5 py-3 rounded-lg">
                    {editingId ? 'Save Changes' : 'Add Job'}
                  </button>
                  {editingId && (
                    <button type="button" onClick={resetForm} className="border px-5 py-3 rounded-lg">Cancel</button>
                  )}
                </div>
              </form>
            </section>

            <section className={`${card} overflow-hidden`}>
              <div className="p-6">
                <h3 className="text-lg font-bold text-[#65101b]">Installation Job Records</h3>
                <p className="text-sm text-slate-400 mt-1">View and manage your customer installations.</p>
                <input placeholder="Search customer name..." value={searchName}
                  onChange={e => setSearchName(e.target.value)} className="border rounded-lg p-3 w-full mt-4" />
              </div>
              <JobTable jobs={searchedJobs} onStatus={updateStatus} onEdit={editJob} onDelete={deleteJob}
                emptyText={jobs.length ? 'No matching customer.' : 'No installation jobs yet.'} />
            </section>

            <section className={`${card} p-6 mt-8`}>
              <button onClick={() => setShowDeleted(!showDeleted)} className="text-sm font-semibold text-[#710d18]">
                {showDeleted ? '▾' : '▸'} Trash
              </button>
              {showDeleted && (
                <div className="overflow-x-auto mt-4">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-[#faf7f0] text-slate-500">
                      <tr>{['ID', 'Customer', 'Room/Area', 'Dates', 'Team', 'Deleted on', 'Actions'].map(h => <th key={h} className="p-3">{h}</th>)}</tr>
                    </thead>
                    <tbody>
                      {deletedJobs.map(job => (
                        <tr key={job.id} className="border-t">
                          <td className="p-3">{jobCode(job)}</td>
                          <td className="p-3 font-semibold">{job.customer}</td>
                          <td className="p-3">{job.room || '—'}</td>
                          <td className="p-3">{job.date} to {job.endDate}</td>
                          <td className="p-3">{job.installer}</td>
                          <td className="p-3">{new Date(job.deletedAt).toLocaleDateString()}</td>
                          <td className="p-3">
                            <div className="flex gap-3 font-semibold">
                              <button onClick={() => restoreJob(job)} className="text-blue-700">Restore</button>
                              <button onClick={() => purgeJob(job)} className="text-red-700">Delete permanently</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {deletedJobs.length === 0 && (
                        <tr><td colSpan={7} className="p-6 text-center text-slate-400">Trash is empty.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        {activePage === 'Schedule' && (
          <section className={`${card} p-6`}>
            <div className="flex justify-between items-center mb-6">
              <div>
                <h3 className="text-xl font-bold text-[#65101b]">Installation Schedule</h3>
                <p className="text-sm text-slate-400">View appointments and team availability</p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setCalendarMonth(new Date(year, month - 1, 1))} className="border rounded-lg px-3 py-2">Previous</button>
                <button onClick={() => setCalendarMonth(new Date(year, month + 1, 1))} className="border rounded-lg px-3 py-2">Next</button>
              </div>
            </div>

            <h4 className="text-lg font-bold text-[#710d18] mb-4">
              {calendarMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' })}
            </h4>

            <div className="grid grid-cols-7 gap-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div key={day} className="text-center text-sm font-bold text-slate-500">{day}</div>
              ))}
              {Array.from({ length: firstWeekday }, (_, i) => <div key={`empty-${i}`} />)}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const date = toDateString(new Date(year, month, i + 1))
                const dayJobs = jobsOn(date)
                const holiday = getHoliday(date)
                // Past dates look the same as weekends and holidays: they cannot be booked
                const unavailable = date < today || isWeekend(date) || holiday ||
                  teams.every(team => dayJobs.some(j => j.installer === team))

                return (
                  <button key={date} onClick={() => setSelectedDate(date)} title={holiday || undefined}
                    className={`min-h-16 rounded-lg border p-2 text-sm font-semibold ${
                      selectedDate === date ? 'border-[#710d18] ring-2 ring-[#710d18]' : 'border-slate-200'
                    } ${unavailable ? 'bg-yellow-100 text-yellow-800' : 'bg-slate-50 text-slate-700'}`}>
                    {i + 1}
                    {dayJobs.length > 0 && <span className="block text-xs font-normal">{dayJobs.length}</span>}
                  </button>
                )
              })}
            </div>

            <div className="flex gap-4 mt-4 text-xs text-slate-500">
              <span>🟨 Unavailable</span>
              <span>⬜ Available</span>
            </div>

            {selectedDate && (
              <div className="mt-8 border-t pt-6">
                <h4 className="font-bold text-[#65101b] text-lg">{parseDate(selectedDate).toDateString()}</h4>

                {selectedDate < today || isWeekend(selectedDate) || getHoliday(selectedDate) ? (
                  <p className="text-yellow-700 text-sm mt-4">
                    {selectedDate < today ? 'This date has already passed.' : 'No available teams on this date.'}
                  </p>
                ) : (
                  <>
                    <h5 className="font-semibold mt-4 mb-2">Available Teams</h5>
                    <div className="flex flex-wrap gap-2">
                      {availableTeams.map(team => (
                        <span key={team} className="bg-green-100 text-green-700 px-3 py-2 rounded-lg text-sm">{team}</span>
                      ))}
                      {availableTeams.length === 0 && <p className="text-red-600 text-sm">No available teams.</p>}
                    </div>
                  </>
                )}

                <h5 className="font-semibold mt-6 mb-2">{selectedDate < today ? 'Past appointments' : 'Appointments'}</h5>
                {selectedDayJobs.map(job => (
                  <div key={job.id} className="border rounded-lg p-3 mb-2 text-sm">
                    <p className="font-semibold">{jobCode(job)} · {job.customer}</p>
                    <p className="text-slate-500">{job.room}</p>
                    <p>{job.date} to {job.endDate} · {job.installer}</p>
                  </div>
                ))}
                {selectedDayJobs.length === 0 && <p className="text-slate-400 text-sm">No appointments on this date.</p>}
              </div>
            )}
          </section>
        )}

        {activePage === 'Settings' && (
          <>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-bold text-[#65101b]">Settings</h2>

              {isOwner && (
                <div className="relative">
                  <button onClick={() => setMenuOpen(!menuOpen)} aria-label="More options"
                    className="rounded-lg px-3 py-1 text-2xl leading-none text-slate-500 hover:bg-slate-200">
                    ⋯
                  </button>
                  {menuOpen && (
                    <>
                      <div className="fixed inset-0" onClick={() => setMenuOpen(false)} />
                      <div className="absolute right-0 z-10 mt-2 w-48 overflow-hidden rounded-lg border bg-white shadow-lg">
                        <button onClick={() => { setMenuOpen(false); setDeleteStep(1) }}
                          className="w-full px-4 py-3 text-left font-semibold text-red-700 hover:bg-red-50">
                          Delete company
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="mb-6 flex gap-2 border-b">
              {tabs.map(tab => (
                <button key={tab} onClick={() => { setAccountTab(tab); setThemeDraft(null) }}
                  className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${
                    activeTab === tab ? 'border-[#710d18] text-[#710d18]' : 'border-transparent text-slate-500'
                  }`}>
                  {tab}
                </button>
              ))}
            </div>

            {activeTab === 'Profile' && (
            <>
            {signedIn(displayName, myAvatar)}

            <section className={`${card} p-6 mb-6`}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400 mb-3">Your name</h3>
              <form onSubmit={saveName} className="flex gap-2">
                <input required value={profileName ?? displayName} onChange={e => setProfileName(e.target.value)}
                  className="border rounded-md px-3 py-2 text-sm w-72 max-w-full" />
                <button className="bg-[#710d18] text-white text-sm px-3 py-2 rounded-md">Save</button>
              </form>
            </section>

            <section className={`${card} p-6 mb-6`}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400 mb-3">Your photo</h3>
              <div className="flex items-center gap-4 text-sm">
                <label className="cursor-pointer rounded-md bg-[#710d18] px-3 py-2 text-white">
                  {myAvatar ? 'Change photo' : 'Upload photo'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={uploadAvatar} />
                </label>
                {myAvatar && <button onClick={removeAvatar} className="font-semibold text-red-700">Remove photo</button>}
              </div>
              <p className="mt-2 text-xs text-slate-400">PNG, JPG or WEBP, up to 2 MB.</p>
            </section>

            {passwordSection}
            </>
            )}

            {activeTab === 'Accounts' && (
            <>

            <section className={`${card} p-6`}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400 mb-4">
                Accounts ({team.length}) · {onlineUsers.length} online
              </h3>
              <ul className="space-y-3">
                {sortedTeam.map(p => {
                  const online = onlineUsers.some(u => u.email === p.email)
                  return (
                    <li key={p.id} className="flex items-center gap-3">
                      <div className="relative shrink-0">
                        <Avatar url={p.role === 'owner' ? brand.logo : p.avatar_url}
                          name={p.role === 'owner' ? company : p.full_name || p.email} className="h-10 w-10" />
                        <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${online ? 'bg-green-500' : 'bg-slate-300'}`} />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {p.role === 'owner' ? 'Owner' : p.full_name || p.email}{p.email === email && <span className="text-slate-400 font-normal"> (you)</span>}
                        </p>
                        {p.email && <p className="text-sm text-slate-500 break-all">{p.email}</p>}
                      </div>
                      <span className={`ml-auto text-xs ${online ? 'text-green-600' : 'text-slate-400'}`}>
                        {online ? 'Online' : 'Offline'}
                      </span>
                    </li>
                  )
                })}
                {team.length === 0 && <li className="text-slate-400 text-sm">Loading...</li>}
              </ul>
            </section>

            {isOwner && (
            <section className={`${card} p-4 mt-6`}>
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400 mb-1">
                Approved emails ({approved.length})
              </h3>
              <p className="text-sm text-slate-500 mb-3">
                Only these emails can create an account in {company || 'your company'}.
              </p>

              {isOwner && (
                <form onSubmit={addApproved} className="flex gap-2 mb-3">
                  <input type="email" required placeholder="employee@email.com" value={newApproved}
                    onChange={e => setNewApproved(e.target.value)}
                    className="border rounded-md px-3 py-1.5 text-sm w-64 max-w-full min-w-0" />
                  <button className="bg-[#710d18] text-white text-sm px-3 py-1.5 rounded-md">Add</button>
                </form>
              )}

              <ul className="space-y-2">
                {approved.map(a => (
                  <li key={a.email} className="flex items-center justify-between gap-3 text-sm">
                    <span className="break-all">{a.email}</span>
                    {isOwner && a.email !== email.toLowerCase() && (
                      <button onClick={() => removeApproved(a.email)} className="text-red-700 font-semibold">Remove</button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            )}
            </>
            )}

            {activeTab === 'Company' && isOwner && (
              <>
                {signedIn(company || displayName, brand.logo)}

                <section className={`${card} p-6 mb-6`}>
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400 mb-3">Company name</h3>
                  <form onSubmit={saveCompanyName} className="flex gap-2">
                    <input required value={companyName ?? company} onChange={e => setCompanyName(e.target.value)}
                      className="border rounded-md px-3 py-2 text-sm w-72 max-w-full" />
                    <button className="bg-[#710d18] text-white text-sm px-3 py-2 rounded-md">Save</button>
                  </form>
                  <p className="mt-2 text-xs text-slate-400">This is also your name as the owner.</p>
                </section>

                <section className={`${card} p-6 mb-6`}>
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400 mb-3">Company logo</h3>
                  <div className="flex items-center gap-4 text-sm">
                    <label className="cursor-pointer rounded-md bg-[#710d18] px-3 py-2 text-white">
                      {brand.logo ? 'Change photo' : 'Upload photo'}
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={uploadLogo} />
                    </label>
                    {brand.logo && <button onClick={removeLogo} className="font-semibold text-red-700">Remove photo</button>}
                  </div>
                  <p className="mt-2 text-xs text-slate-400">The logo is also your owner photo. PNG, JPG or WEBP, up to 2 MB.</p>
                </section>

                {passwordSection}
              </>
            )}

            {activeTab === 'Appearance' && isOwner && (
              <section className={`${card} p-6`}>
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400 mb-1">Appearance</h3>
                <p className="mb-4 text-sm text-slate-500">
                  Changes show right away. Save to apply them to everyone in {company}.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  {themeFields.map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between gap-3 text-sm">
                      {label}
                      <input type="color" value={theme[key]} onChange={e => setThemeDraft({ ...theme, [key]: e.target.value })}
                        className="h-9 w-14 cursor-pointer rounded border" />
                    </label>
                  ))}
                  <label className="flex items-center justify-between gap-3 text-sm">
                    Font style
                    <select value={theme.font} onChange={e => setThemeDraft({ ...theme, font: e.target.value })}
                      className="rounded-md border bg-white px-3 py-2">
                      {Object.keys(fonts).map(f => <option key={f}>{f}</option>)}
                    </select>
                  </label>
                </div>
                <div className="mt-6 flex flex-wrap gap-2">
                  <button onClick={saveAppearance} disabled={!themeDraft}
                    className="rounded-md bg-[#710d18] px-3 py-2 text-sm text-white disabled:opacity-40">Save</button>
                  <button onClick={() => setThemeDraft({ ...defaultTheme })} className="rounded-md border px-3 py-2 text-sm">Reset to default</button>
                  <button onClick={() => setThemeDraft(null)} disabled={!themeDraft} className="rounded-md border px-3 py-2 text-sm disabled:opacity-40">Cancel</button>
                </div>
              </section>
            )}

            {deleteStep > 0 && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
                  {deleteStep === 1 && (
                    <form onSubmit={verifyPassword} className="space-y-3">
                      <h3 className="text-xl font-bold text-red-700">Delete company</h3>
                      <p className="text-sm text-slate-500">Step 1 of 3: confirm that it is you.</p>
                      <label className="block text-sm font-semibold text-slate-700">
                        Enter your password
                        <input required type="password" value={deletePassword} autoFocus
                          onChange={e => setDeletePassword(e.target.value)}
                          className="mt-1 w-full border rounded-lg p-3 font-normal" />
                      </label>
                      <div className="flex justify-end gap-3 pt-2">
                        <button type="button" onClick={closeDelete} className="border px-4 py-2 rounded-lg">Cancel</button>
                        <button className="bg-red-700 text-white px-4 py-2 rounded-lg">Continue</button>
                      </div>
                    </form>
                  )}

                  {deleteStep === 2 && (
                    <form onSubmit={verifyEmail} className="space-y-3">
                      <h3 className="text-xl font-bold text-red-700">Confirm email</h3>
                      <p className="text-sm text-slate-500">Step 2 of 3: type your account email, {email}</p>
                      <label className="block text-sm font-semibold text-slate-700">
                        Confirm your email
                        <input required type="email" value={deleteEmail} autoFocus
                          onChange={e => setDeleteEmail(e.target.value)}
                          className="mt-1 w-full border rounded-lg p-3 font-normal" />
                      </label>
                      <div className="flex justify-end gap-3 pt-2">
                        <button type="button" onClick={closeDelete} className="border px-4 py-2 rounded-lg">Cancel</button>
                        <button className="bg-red-700 text-white px-4 py-2 rounded-lg">Continue</button>
                      </div>
                    </form>
                  )}

                  {deleteStep === 3 && (
                    <div className="space-y-3">
                      <h3 className="text-xl font-bold text-red-700">Are you sure?</h3>
                      <p className="text-sm font-bold text-slate-800">
                        This permanently deletes {company}: all jobs, installers, measurements, approved emails and every
                        account in this company. This cannot be undone.
                      </p>
                      <div className="flex justify-end gap-3 pt-2">
                        <button onClick={closeDelete} className="border px-4 py-2 rounded-lg">Cancel</button>
                        <button onClick={deleteCompany} className="bg-red-700 text-white px-4 py-2 rounded-lg">
                          Yes, delete company
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
        {activePage === 'Installers' && (
          <Installers installers={installers} store={installerStore} jobs={jobs} teams={teams} />
        )}
        {activePage === 'Measurements' && (
          <Measurements measurements={measurements} store={measurementStore} jobs={jobs} />
        )}
      </main>
    </div>
  )
}

export default App
