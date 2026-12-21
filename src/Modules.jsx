import { Fragment, useEffect, useState } from 'react'
import { supabase } from './supabase'

const card = 'dr-card bg-white rounded-2xl border border-[#eee5d6] shadow-sm'
const input = 'border rounded-lg p-3 bg-white w-full'

export const jobCode = job => String(job.no).padStart(4, '0')

// A list stored in Supabase, shared by everyone in the same business
export function useCloudList(table, session) {
  const [items, setItems] = useState([])
  const userId = session?.user?.id

  useEffect(() => {
    if (!userId) {
      setItems([])
      return
    }

    let cancelled = false

    supabase
      .from(table)
      .select('id, data')
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) return alert(`Failed to load ${table}: ${error.message}`)
        setItems(data.map(row => ({ ...row.data, id: row.id })))
      })

    return () => { cancelled = true }
  }, [table, userId])

  // Live updates: changes made by other users show up without a refresh
  useEffect(() => {
    if (!userId) return

    const channel = supabase
      .channel(`live-${table}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, payload => {
        if (payload.eventType === 'DELETE') {
          setItems(current => current.filter(i => i.id !== payload.old.id))
          return
        }
        const item = { ...payload.new.data, id: payload.new.id }
        setItems(current => (current.some(i => i.id === item.id)
          ? current.map(i => (i.id === item.id ? item : i))
          : [...current, item]))
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [table, userId])

  const store = {
    async save(item) {
      const { id, ...data } = item

      if (id) {
        const { error } = await supabase.from(table).update({ data }).eq('id', id).select().single()
        if (error) { alert('Failed to save: ' + error.message); return false }
        setItems(current => current.map(i => (i.id === id ? item : i)))
        return true
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('business_id')
        .eq('id', userId)
        .single()
      if (profileError) { alert('Failed to save: ' + profileError.message); return false }

      const { data: row, error } = await supabase
        .from(table)
        .insert({ business_id: profile.business_id, data })
        .select('id')
        .single()
      if (error) { alert('Failed to save: ' + error.message); return false }

      setItems(current => [...current, { ...data, id: row.id }])
      return true
    },

    async remove(id) {
      const { error } = await supabase.from(table).delete().eq('id', id).select().single()
      if (error) { alert('Failed to delete: ' + error.message); return false }
      setItems(current => current.filter(i => i.id !== id))
      return true
    },
  }

  return [items, store]
}

// Dropdown that lists "ID name date" but shows only the name once chosen
function Picker({ value, options, empty, onChange, required }) {
  const [open, setOpen] = useState(false)
  const selected = options.find(o => o.value === value)

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(!open)} className={`${input} text-left flex justify-between items-center`}>
        <span className={selected ? 'text-slate-800' : 'text-slate-400'}>{selected ? selected.short : empty}</span>
        <span className="text-slate-400">▾</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0" onClick={() => setOpen(false)} />
          <ul className="absolute z-10 mt-1 w-full max-h-60 overflow-auto rounded-lg border bg-white shadow-lg">
            {options.map(o => (
              <li key={o.value}>
                <button type="button" onClick={() => { onChange(o.value); setOpen(false) }}
                  className="w-full text-left px-3 py-2 text-slate-700 hover:bg-[#faf7f0]">{o.label}</button>
              </li>
            ))}
            {options.length === 0 && <li className="px-3 py-2 text-slate-400">{empty}</li>}
          </ul>
        </>
      )}
      {required && (
        <input tabIndex={-1} required value={value} onChange={() => {}}
          className="absolute inset-0 opacity-0 pointer-events-none" />
      )}
    </div>
  )
}

// Shared page: summary cards, add/edit form, records table
function Records({ title, noun, store, fields, columns, stats, rows, filters, prepare = x => x, detail, detailLabel, inlineAdd, removeMessage, defaults = {} }) {
  const [form, setForm] = useState(null)
  const [openId, setOpenId] = useState(null)
  const blank = Object.fromEntries(fields.map(f => [f.name, f.options && !f.empty ? f.options[0] : '']))
  Object.assign(blank, defaults)

  async function save(e) {
    e.preventDefault()
    if (await store.save(prepare(form))) setForm(null)
  }

  async function remove(id) {
    if (!window.confirm(removeMessage || `Delete this ${noun}?`)) return
    if (await store.remove(id) && form?.id === id) setForm(null)
  }

  return (
    <>
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold text-[#65101b]">{title}</h2>
        {!inlineAdd && <button onClick={() => setForm(blank)} className="bg-[#710d18] text-white px-5 py-3 rounded-lg">+ Add {noun}</button>}
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {stats.map(([label, value]) => (
          <div key={label} className={`${card} p-5`}>
            <p className="text-3xl font-bold text-[#710d18]">{value}</p>
            <p className="text-sm text-slate-500">{label}</p>
          </div>
        ))}
      </div>

      {form && (
        <form onSubmit={save} className={`${card} p-6 mb-6 grid grid-cols-1 md:grid-cols-2 gap-4`}>
          {fields.filter(f => !f.show || f.show(form)).map(f => {
            const props = {
              className: input,
              value: form[f.name],
              required: !f.optional?.(form),
              onChange: e => setForm({ ...form, [f.name]: e.target.value, ...f.fill?.(e.target.value) }),
              readOnly: f.readOnly?.(form),
            }
            const Wrap = f.picker ? 'div' : 'label'
            return (
              <Wrap key={f.name} className="text-sm text-slate-500">
                {f.label}
                {f.picker ? (
                  <Picker value={form[f.name]} options={f.options} empty={f.empty} required={props.required}
                    onChange={v => setForm({ ...form, [f.name]: v, ...f.fill?.(v) })} />
                ) : f.options ? (
                  <select {...props}>
                    {f.empty && <option value="">{f.empty}</option>}
                    {f.options.map(o => <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}
                  </select>
                ) : (
                  <input {...props} type={f.type || 'text'} min={f.type === 'number' ? f.min ?? 0.01 : undefined} step={f.type === 'number' ? f.step ?? 'any' : undefined} />
                )}
              </Wrap>
            )
          })}
          <div className="md:col-span-2 flex gap-3">
            <button className="bg-[#710d18] text-white px-5 py-3 rounded-lg">Save {noun}</button>
            <button type="button" onClick={() => setForm(null)} className="border px-5 py-3 rounded-lg">Cancel</button>
          </div>
        </form>
      )}

      <section className={`${card} p-6`}>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          {filters}
          {inlineAdd && <button onClick={() => setForm(blank)} className="bg-[#710d18] text-white text-sm px-3 py-2 rounded-lg whitespace-nowrap ml-auto">+ Add {noun}</button>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#faf7f0] text-slate-500">
              <tr>{[...columns.map(c => c[0]), 'Actions'].map(h => <th key={h} className="p-3">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map(item => (
                <Fragment key={item.id}>
                <tr className="border-t align-top">
                  {columns.map(([h, show]) => <td key={h} className="p-3">{show(item)}</td>)}
                  <td className="p-3">
                    <div className="flex gap-3 font-semibold">
                      <button onClick={() => setForm({ ...blank, ...item })} className="text-blue-700">Edit</button>
                      <button onClick={() => remove(item.id)} className="text-red-700">Delete</button>
                      {detail && <button onClick={() => setOpenId(openId === item.id ? null : item.id)}>{detailLabel}</button>}
                    </div>
                  </td>
                </tr>
                {openId === item.id && (
                  <tr className="bg-[#faf7f0]"><td colSpan={columns.length + 1} className="p-4">{detail(item)}</td></tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="text-center text-slate-400 py-6">No records found.</p>}
        </div>
      </section>
    </>
  )
}

export function Installers({ installers, store, jobs, teams }) {
  const [search, setSearch] = useState('')
  // Assigned only while today falls within the team's unfinished job dates
  const now = new Date()
  const today = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  const busy = team => jobs.some(j => j.installer === team && j.status !== 'Completed' && j.date <= today && today <= j.endDate)
  const live = installers.map(i => ({
    ...i,
    availability: i.availability === 'Unavailable' ? 'Unavailable' : busy(i.team) ? 'Assigned' : 'Available',
  }))
  const count = status => live.filter(i => i.availability === status).length

  return (
    <Records title="Installer Management" noun="Installer" store={store}
      fields={[
        { name: 'name', label: 'Full Name' },
        { name: 'phone', label: 'Contact Number', type: 'tel', optional: () => true },
        { name: 'email', label: 'Email Address', type: 'email', optional: () => true },
        { name: 'team', label: 'Assigned Team', options: teams },
        { name: 'employment', label: 'Employment Status', options: ['Full-time', 'Part-time', 'Contract'] },
        { name: 'availability', label: 'Availability', options: ['Available', 'Unavailable'] },
      ]}
      stats={[['Total Installers', installers.length], ['Available', count('Available')], ['Assigned', count('Assigned')], ['Unavailable', count('Unavailable')]]}
      filters={<input placeholder="Search installer..." value={search} onChange={e => setSearch(e.target.value)} className="border rounded-lg p-3 flex-1 min-w-0" />}
      rows={live.filter(i => i.name.toLowerCase().includes(search.toLowerCase()))}
      columns={[
        ['Name', i => <b>{i.name}</b>],
        ['Contact', i => <>{i.phone}<br />{i.email}</>],
        ['Team', i => i.team],
        ['Employment', i => i.employment],
        ['Status', i => i.availability],
      ]}
      inlineAdd detailLabel="History"
      detail={i => {
        const done = jobs.filter(j => j.installer === i.team && j.status === 'Completed')
        return (
          <ul className="mt-2 text-slate-500">
            {done.map(j => <li key={j.id}>{jobCode(j)}, {j.date}: {j.customer}{j.room && `, ${j.room}`}</li>)}
            {done.length === 0 && <li>No completed team jobs yet.</li>}
          </ul>
        )
      }} />
  )
}

const objects = ['Window', 'Door', 'Wall', 'Room', 'Ceiling', 'Other']
const statuses = ['Pending', 'Measured', 'Verified', 'For Revision']
const dimensions = {
  Window: ['width', 'height', 'depth'], Door: ['width', 'height', 'depth'],
  Wall: ['width', 'height', 'depth'], Room: ['width', 'length', 'height'],
  Ceiling: ['width', 'length'], Floor: ['width', 'length'],
  Other: ['width', 'height', 'length', 'depth'],
}
const curtainObjects = ['Window', 'Door', 'Other']
const hasCurtain = f => curtainObjects.includes(f.objectType)
const objectName = m => (m.objectType === 'Other' ? m.objectName || 'Other' : m.objectType)
const sizeText = m => {
  const parts = dimensions[m.objectType].filter(d => m[d]).map(d => `${d[0].toUpperCase()}: ${m[d]}`)
  return parts.length ? `${parts.join(' × ')} ${m.unit}` : 'Not yet measured'
}

export function Measurements({ measurements, store, jobs }) {
  const [filter, setFilter] = useState({ search: '', date: '', status: '' })
  const [showTrash, setShowTrash] = useState(false)
  const jobOf = id => jobs.find(j => String(j.id) === String(id))
  // Fills in older records and keeps the customer name in sync with the job
  const all = measurements.map(m => ({
    objectType: 'Window', unit: 'cm', objectName: '', ...m,
    customer: jobOf(m.jobId)?.customer || m.customer || '',
    room: jobOf(m.jobId)?.room || m.room || '',
  }))
  // Deleted measurements stay in the trash until they are removed permanently
  const items = all.filter(m => !m.deletedAt)
  const trash = all.filter(m => m.deletedAt)
  const count = status => items.filter(m => m.status === status).length

  const moveToTrash = id => {
    const raw = measurements.find(x => x.id === id)
    return store.save({ ...raw, deletedAt: new Date().toISOString() })
  }

  async function restore(m) {
    const { deletedAt, ...rest } = measurements.find(x => x.id === m.id)
    await store.save(rest)
  }

  async function purge(m) {
    if (!window.confirm('Permanently delete this measurement? It cannot be restored.')) return
    await store.remove(m.id)
  }

  const jobText = m => {
    const job = jobOf(m.jobId)
    return job ? `${job.room || 'Job'} (${job.date})` : m.jobId ? 'Job deleted' : 'Not linked'
  }

  const size = (name, label) => ({
    name, label, type: 'number',
    show: f => dimensions[f.objectType].includes(name),
    // depth is always optional; all sizes are optional while Pending
    optional: f => f.status === 'Pending' || name === 'depth' || (f.objectType === 'Other' && name !== 'width'),
  })
  const optional = () => true

  const fields = [
    { name: 'jobId', label: 'Customer', empty: jobs.length ? 'Select customer' : 'Add an installation job first',
      picker: true,
      options: jobs.map(j => ({ value: String(j.id), label: `${jobCode(j)} ${j.customer} (${j.date})`, short: j.customer })),
      // Room / Area comes from the installation job
      fill: id => (jobOf(id)?.room ? { room: jobOf(id).room } : {}) },
    { name: 'property', label: 'Location' },
    { name: 'room', label: 'Room / Area', readOnly: f => Boolean(jobOf(f.jobId)?.room) },
    { name: 'objectType', label: 'Object Type', options: objects },
    { name: 'objectName', label: 'Type the object or area', show: f => f.objectType === 'Other' },
    { name: 'doorType', label: 'Door Type', options: ['Swing', 'Sliding', 'Folding', 'Other'], show: f => f.objectType === 'Door' },
    size('width', 'Width'), size('height', 'Height'), size('length', 'Length'), size('depth', 'Depth (optional)'),
    { name: 'unit', label: 'Unit', options: ['cm', 'm', 'mm'] },
    { name: 'curtainType', label: 'Curtain Type', options: ['Not Applicable', 'Blackout', 'Sheer', 'Dimout', 'Decorative', 'Other'], show: hasCurtain },
    { name: 'mounting', label: 'Mounting Type', options: ['Not Applicable', 'Inside', 'Outside', 'Wall Mount', 'Ceiling Mount'], show: hasCurtain },
    { name: 'track', label: 'Track / Rod Type', optional, show: hasCurtain },
    { name: 'requirements', label: 'Installation Requirements', optional },
    { name: 'notes', label: 'Additional Notes', optional },
    { name: 'date', label: 'Date Recorded', type: 'date' },
    { name: 'status', label: 'Status', options: statuses },
  ]

  // Clears values from fields that are hidden for the chosen object
  const prepare = form => ({
    ...form,
    customer: jobOf(form.jobId)?.customer || '',
    room: jobOf(form.jobId)?.room || form.room,
    ...Object.fromEntries(fields.filter(f => f.show && !f.show(form)).map(f => [f.name, ''])),
  })

  const pick = (key, label, options) => (
    <select aria-label={label} value={filter[key]} className="border rounded-lg p-3 bg-white"
      onChange={e => setFilter({ ...filter, [key]: e.target.value })}>
      <option value="">{label}</option>
      {options.map(o => <option key={o}>{o}</option>)}
    </select>
  )
  const now = new Date()
  const today = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)

  return (
    <>
    <Records title="Measurements" noun="Measurement" store={{ ...store, remove: moveToTrash }}
      removeMessage="Move this measurement to the Trash?"
      fields={fields} prepare={prepare} defaults={{ date: today }}
      stats={[['Total Records', items.length], ['Pending', count('Pending')], ['Verified', count('Verified')], ['For Revision', count('For Revision')]]}
      filters={<>
        <input placeholder="Search" value={filter.search} className="border rounded-lg p-3 flex-1"
          onChange={e => setFilter({ ...filter, search: e.target.value })} />
        {pick('status', 'All statuses', statuses)}
        <input type="date" aria-label="Filter by date" value={filter.date} className="border rounded-lg p-3"
          onChange={e => setFilter({ ...filter, date: e.target.value })} />
      </>}
      rows={items.filter(m =>
        `${jobOf(m.jobId) ? jobCode(jobOf(m.jobId)) : ''} ${m.customer} ${objectName(m)}`.toLowerCase().includes(filter.search.toLowerCase()) &&
        (!filter.status || m.status === filter.status) &&
        (!filter.date || m.date === filter.date))}
      columns={[
        ['ID', m => (jobOf(m.jobId) ? jobCode(jobOf(m.jobId)) : '—')], ['Customer', m => <b>{m.customer}</b>], ['Location', m => m.property || '—'],
        ['Room / Area', m => m.room], ['Object', objectName], ['Dimensions', sizeText],
        ['Installer Team', m => jobOf(m.jobId)?.installer || '—'], ['Status', m => m.status],
        ['Notes', m => m.notes || '—'],
      ]}
      inlineAdd
      detailLabel="View"
      detail={m => (
        <dl className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <div><dt className="text-slate-500">Customer</dt><dd className="font-semibold">{m.customer}</dd></div>
          {fields.filter(f => f.name !== 'jobId' && m[f.name]).map(f => (
            <div key={f.name}><dt className="text-slate-500">{f.label}</dt><dd className="font-semibold">{m[f.name]}</dd></div>
          ))}
          <div><dt className="text-slate-500">Installation Job</dt><dd className="font-semibold">{jobText(m)}</dd></div>
        </dl>
      )} />

    <section className={`${card} p-6 mt-8`}>
      <button onClick={() => setShowTrash(!showTrash)} className="text-sm font-semibold text-[#710d18]">
        {showTrash ? '▾' : '▸'} Trash
      </button>
      {showTrash && (
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#faf7f0] text-slate-500">
              <tr>{['ID', 'Customer', 'Room/Area', 'Object', 'Dimensions', 'Deleted on', 'Actions'].map(h => <th key={h} className="p-3">{h}</th>)}</tr>
            </thead>
            <tbody>
              {trash.map(m => (
                <tr key={m.id} className="border-t">
                  <td className="p-3">{jobOf(m.jobId) ? jobCode(jobOf(m.jobId)) : '—'}</td>
                  <td className="p-3 font-semibold">{m.customer}</td>
                  <td className="p-3">{m.room || '—'}</td>
                  <td className="p-3">{objectName(m)}</td>
                  <td className="p-3">{sizeText(m)}</td>
                  <td className="p-3">{new Date(m.deletedAt).toLocaleDateString()}</td>
                  <td className="p-3">
                    <div className="flex gap-3 font-semibold">
                      <button onClick={() => restore(m)} className="text-blue-700">Restore</button>
                      <button onClick={() => purge(m)} className="text-red-700">Delete permanently</button>
                    </div>
                  </td>
                </tr>
              ))}
              {trash.length === 0 && (
                <tr><td colSpan={7} className="p-6 text-center text-slate-400">Trash is empty.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
    </>
  )
}
