import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { useReload } from './ReloadContext'
import type { Profile, TodoDoneEntry, TodoList } from '../lib/types'
import { Button } from '../ui/Button'
import { Input, Textarea } from '../ui/Field'

export function ToDo() {
  const { identity } = useAuth()
  const { bump } = useReload()
  const isOwner = identity?.kind === 'staff' && identity.profile.role === 'owner'
  const myId = identity?.kind === 'staff' ? identity.profile.id : null

  const [list, setList] = useState<TodoList | null>(null)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(false)
  const [savingList, setSavingList] = useState(false)

  const [doneLog, setDoneLog] = useState<TodoDoneEntry[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [doneText, setDoneText] = useState('')
  const [logging, setLogging] = useState(false)

  async function load() {
    const [listRes, logRes, profilesRes] = await Promise.all([
      supabase.from('todo_list').select('*').single(),
      supabase.from('todo_done_log').select('*').order('created_at', { ascending: false }),
      supabase.from('profiles').select('*'),
    ])
    setList((listRes.data as TodoList) ?? null)
    setDoneLog((logRes.data as TodoDoneEntry[]) ?? [])
    setProfiles((profilesRes.data as Profile[]) ?? [])
  }

  useEffect(() => {
    load()
  }, [])

  function nameFor(id: string | null) {
    if (!id) return '—'
    return profiles.find((p) => p.id === id)?.name ?? '—'
  }

  function startEditing() {
    setDraft(list?.text ?? '')
    setEditing(true)
  }

  async function saveList() {
    if (!myId) return
    setSavingList(true)
    await supabase.from('todo_list').update({ text: draft, updated_at: new Date().toISOString(), updated_by: myId }).eq('id', true)
    setSavingList(false)
    setEditing(false)
    bump()
    load()
  }

  async function logDone() {
    if (!doneText.trim() || !myId) return
    setLogging(true)
    await supabase.from('todo_done_log').insert({ text: doneText.trim(), created_by: myId })
    setDoneText('')
    setLogging(false)
    bump()
    load()
  }

  async function removeDoneEntry(id: number) {
    await supabase.from('todo_done_log').delete().eq('id', id)
    bump()
    load()
  }

  return (
    <div style={{ maxWidth: 720 }}>
      <h2 style={{ margin: 0 }}>Shop to-do list</h2>
      <p className="muted" style={{ marginTop: 4 }}>
        {isOwner ? 'Post or update the list for the shop to work through.' : "What's on the list for the shop right now."}
      </p>

      <div className="card" style={{ padding: 16, marginTop: 16 }}>
        {editing ? (
          <>
            <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} style={{ minHeight: 320 }} autoFocus />
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <Button variant="primary" onClick={saveList} disabled={savingList}>
                Save list
              </Button>
              <Button variant="secondary" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <>
            {list?.text ? (
              <div style={{ whiteSpace: 'pre-wrap' }}>{list.text}</div>
            ) : (
              <p className="muted" style={{ margin: 0 }}>Nothing posted yet.</p>
            )}
            {list?.updated_at && (
              <div className="muted" style={{ fontSize: 11, marginTop: 10 }}>
                Last updated by {nameFor(list.updated_by)} · {new Date(list.updated_at).toLocaleString()}
              </div>
            )}
            {isOwner && (
              <div style={{ marginTop: 10 }}>
                <Button variant="secondary" onClick={startEditing}>
                  Edit list
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      <h3 style={{ marginTop: 32, marginBottom: 8 }}>What got done</h3>
      <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
        Type in what you finished off the list — doesn't need to match it word for word.
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <Input
          placeholder="e.g. Winterized the Ahrens 31 gal"
          value={doneText}
          onChange={(e) => setDoneText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') logDone()
          }}
        />
        <Button variant="primary" onClick={logDone} disabled={logging || !doneText.trim()}>
          Log it
        </Button>
      </div>

      {doneLog.length > 0 && (
        <div style={{ marginTop: 16 }}>
          {doneLog.map((d) => (
            <div key={d.id} className="card" style={{ padding: 12, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1 }}>
                <div>{d.text}</div>
                <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                  {nameFor(d.created_by)} · {new Date(d.created_at).toLocaleString()}
                </div>
              </div>
              {isOwner && (
                <button className="btn btn-ghost" onClick={() => removeDoneEntry(d.id)}>
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
