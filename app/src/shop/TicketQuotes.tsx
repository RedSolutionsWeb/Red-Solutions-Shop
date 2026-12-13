import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { Quote, QuoteSettings } from '../lib/types'
import { Button } from '../ui/Button'
import { statusTag } from './Quotes'

// On a repair ticket: start a repair quote (parts + labor before the work) and list the ticket's quotes.
export function TicketQuotes({ ticketId, customerId, status }: { ticketId: string; customerId: number | null; status: string }) {
  const navigate = useNavigate()
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    supabase.from('quotes').select('*').eq('ticket_id', ticketId).order('created_at', { ascending: false }).then(({ data }) => setQuotes((data as Quote[]) ?? []))
  }, [ticketId])

  async function start() {
    setError('')
    const { data: s } = await supabase.from('quote_settings').select('*').maybeSingle()
    const days = (s as QuoteSettings | null)?.default_valid_days ?? 30
    const { data, error } = await supabase
      .from('quotes')
      .insert({ kind: 'repair', ticket_id: ticketId, customer_id: customerId, title: 'Repair estimate', valid_until: new Date(Date.now() + days * 86400000).toISOString().slice(0, 10) })
      .select()
      .single()
    if (error) return setError(error.message)
    navigate(`/quotes/${(data as Quote).id}`)
  }

  if (status === 'invoiced' && !quotes.length) return null
  return (
    <div style={{ marginBottom: 16 }}>
      <div className="kicker" style={{ marginBottom: 6 }}>Quote</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {quotes.map((q) => (
          <button key={q.id} className="btn btn-secondary" onClick={() => navigate(`/quotes/${q.id}`)}>
            {q.id} {statusTag(q)}
          </button>
        ))}
        {status !== 'invoiced' && <Button onClick={start}>{quotes.length ? 'New quote' : 'Quote this repair'}</Button>}
      </div>
      {error && <p style={{ color: 'var(--color-accent)', margin: '6px 0 0' }}>{error}</p>}
    </div>
  )
}
