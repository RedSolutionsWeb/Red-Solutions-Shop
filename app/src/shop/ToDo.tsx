import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { useReload } from './ReloadContext'
import type { Profile, Todo } from '../lib/types'
import { Button } from '../ui/Button'
import { Textarea } from '../ui/Field'

export function ToDo() {
  const { identity } = useAuth()
  const { bump } = useReload()
  const isOwner = identity?.kind === 'staff' && identity.profile.role === 'owner'
  const myId = identity?.kind === 'staff' ? identity.profile.id : null

  const [todos, setTodos] = useState<Todo[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    const [todosRes, profilesRes] = await Promise.all([
      supabase.from('todos').select('*').order('created_at', { ascending: true }),
      supabase.from('profiles').select('*'),
    ])
    setTodos((todosRes.data as Todo[]) ?? [])
    setProfiles((profilesRes.data as Profile[]) ?? [])
  }

  useEffect(() => {
    load()
  }, [])

  function nameFor(id: string | null) {
    if (!id) return '—'
    return profiles.find((p) => p.id === id)?.name ?? '—'
  }

  // A pasted bulleted/numbered list should become one to-do per line, not
  // one giant blob -- split on newlines and strip common list markers
  // ("-", "*", "•", "1.", "1)") off the front of each line.
  function splitItems(raw: string): string[] {
    return raw
      .split('\n')
      .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
      .filter(Boolean)
  }

  async function post() {
    if (!text.trim() || !myId) return
    const items = splitItems(text)
    if (items.length === 0) return
    setBusy(true)
    await supabase.from('todos').insert(items.map((item) => ({ text: item, created_by: myId })))
    setText('')
    setBusy(false)
    bump()
    load()
  }

  async function toggleDone(t: Todo) {
    if (t.done) {
      await supabase.from('todos').update({ done: false, done_at: null, done_by: null }).eq('id', t.id)
    } else {
      await supabase.from('todos').update({ done: true, done_at: new Date().toISOString(), done_by: myId }).eq('id', t.id)
    }
    bump()
    load()
  }

  async function remove(id: number) {
    await supabase.from('todos').delete().eq('id', id)
    bump()
    load()
  }

  const open = todos.filter((t) => !t.done)
  const done = todos.filter((t) => t.done)

  return (
    <div style={{ maxWidth: 720 }}>
      <h2 style={{ margin: 0 }}>Shop to-do list</h2>
      <p className="muted" style={{ marginTop: 4 }}>
        {isOwner ? 'Post things for the shop to get to.' : 'Things to get to in the shop. Check off what you finish.'}
      </p>

      {isOwner && (
        <div style={{ marginTop: 16 }}>
          <Textarea
            placeholder={'One task per line — paste a bulleted or numbered list and each line becomes its own item.\nSweep the back shop\nRestock shrink wrap'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) post()
            }}
            style={{ minHeight: 90 }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
            <span className="muted" style={{ fontSize: 11 }}>Ctrl/Cmd + Enter to post</span>
            <Button variant="primary" onClick={post} disabled={busy || !text.trim()}>
              Post
            </Button>
          </div>
        </div>
      )}

      <h3 style={{ marginTop: 32, marginBottom: 8 }}>To do ({open.length})</h3>
      {open.length === 0 && <p className="muted">Nothing on the list.</p>}
      {open.map((t) => (
        <div key={t.id} className="card" style={{ padding: 14, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 12 }}>
          <input type="checkbox" checked={false} onChange={() => toggleDone(t)} style={{ width: 18, height: 18 }} />
          <div style={{ flex: 1 }}>
            <div>{t.text}</div>
            <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
              Posted by {nameFor(t.created_by)} · {new Date(t.created_at).toLocaleDateString()}
            </div>
          </div>
          {isOwner && (
            <button className="btn btn-ghost" onClick={() => remove(t.id)}>
              ×
            </button>
          )}
        </div>
      ))}

      {done.length > 0 && (
        <>
          <h3 style={{ marginTop: 32, marginBottom: 8 }}>Done ({done.length})</h3>
          {done.map((t) => (
            <div
              key={t.id}
              className="card"
              style={{ padding: 14, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 12, opacity: 0.6 }}
            >
              <input type="checkbox" checked={true} onChange={() => toggleDone(t)} style={{ width: 18, height: 18 }} />
              <div style={{ flex: 1 }}>
                <div style={{ textDecoration: 'line-through' }}>{t.text}</div>
                <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                  Done by {nameFor(t.done_by)} {t.done_at ? `· ${new Date(t.done_at).toLocaleDateString()}` : ''}
                </div>
              </div>
              {isOwner && (
                <button className="btn btn-ghost" onClick={() => remove(t.id)}>
                  ×
                </button>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  )
}
