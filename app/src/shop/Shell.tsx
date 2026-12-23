import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../lib/supabase'
import type { Feedback, Role } from '../lib/types'
import { useReload } from './ReloadContext'
import { useNavCounts } from './navCounts'
import { Button } from '../ui/Button'
import { Logo } from '../ui/Logo'
import { Dialog } from '../ui/Dialog'
import { ChangePasswordForm } from './ChangePassword'
import { useToast } from '../ui/Toast'
import { disablePush, enablePush, getPushSubscription, pushSupported } from '../lib/webpush'

interface NavItem {
  key: string
  label: string
  path: string
  // "manager" = owner or sales (everything except user management / settings)
  managerOnly?: boolean
  ownerOnly?: boolean
  // the owner, plus anyone listed in raptor_price_users
  raptorOnly?: boolean
  // Dealer program isn't in use yet — nav hidden, routes/code untouched.
  // Flip to true whenever a dealer account gets set up.
  hidden?: boolean
  count?: (c: ReturnType<typeof useNavCounts>) => number | undefined
}

const DEALERS_ENABLED = false
// Bundles aren't in use yet — nav hidden, routes/code untouched.
const BUNDLES_ENABLED = false

const NAV: NavItem[] = [
  { key: 'board', label: 'Job board', path: '/', count: (c) => c.openTickets },
  { key: 'todo', label: 'To-do list', path: '/todo' },
  { key: 'intake', label: 'New intake', path: '/intake' },
  { key: 'sale', label: 'Parts sale', path: '/sale' },
  { key: 'quotes', label: 'Quotes and Invoicing', path: '/quotes' },
  { key: 'inventory', label: 'Inventory', path: '/inventory', count: (c) => c.parts },
  { key: 'bundles', label: 'Bundles', path: '/bundles', hidden: !BUNDLES_ENABLED, count: (c) => c.bundles },
  { key: 'trailers', label: 'Trailer builds', path: '/trailers' },
  { key: 'customers', label: 'Customers', path: '/customers', count: (c) => c.customers },
  { key: 'drones', label: 'Drone history', path: '/drones' },
  {
    key: 'orders',
    label: 'Dealer orders',
    path: '/orders',
    managerOnly: true,
    hidden: !DEALERS_ENABLED,
    count: (c) => (c.pendingOrders > 0 ? c.pendingOrders : undefined),
  },
  { key: 'dealers', label: 'Dealers', path: '/dealers', managerOnly: true, hidden: !DEALERS_ENABLED, count: (c) => c.dealers },
  { key: 'invoices', label: 'Invoicing', path: '/invoices', count: (c) => c.invoices },
  { key: 'counts', label: 'Inventory count', path: '/counts' },
  {
    key: 'purchase-orders',
    label: 'Purchase orders',
    path: '/purchase-orders',
    // open orders, plus requests waiting to be placed
    count: (c) => (c.openPOs + c.openRequests > 0 ? c.openPOs + c.openRequests : undefined),
  },
  { key: 'reports', label: 'Reports', path: '/reports', managerOnly: true },
  {
    key: 'price-check',
    label: 'Raptor prices',
    path: '/price-check',
    raptorOnly: true,
    count: (c) => (c.priceDiffs > 0 ? c.priceDiffs : undefined),
  },
  { key: 'users', label: 'Users', path: '/users', ownerOnly: true },
  { key: 'feedback', label: 'Report a problem', path: '/feedback', count: (c) => (c.openFeedback > 0 ? c.openFeedback : undefined) },
]

// The books are a separate site with their own sign-in; only people who can open them get the link.
const BOOKS_URL = 'https://red-solutions-books.vercel.app'

const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', sales: 'Sales', tech: 'Tech' }

export function Shell() {
  const { identity } = useAuth()
  if (identity?.kind !== 'staff') return null
  return <ShellInner role={identity.profile.role} name={identity.profile.name} userId={identity.profile.id} />
}

function ShellInner({ role, name, userId }: { role: Role; name: string; userId: string }) {
  const isOwner = role === 'owner'
  const isManager = role === 'owner' || role === 'sales'
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { key } = useReload()
  const [seesRaptor, setSeesRaptor] = useState(isOwner)
  useEffect(() => {
    supabase.rpc('can_use_raptor_prices').then(({ data }) => setSeesRaptor(data === true))
  }, [userId])
  const counts = useNavCounts(key, isManager, seesRaptor)

  // Remember the last page visited (other than this feedback form itself)
  // so "Report a problem" can tell what page the issue actually happened
  // on, instead of just "/feedback".
  useEffect(() => {
    if (location.pathname !== '/feedback') {
      sessionStorage.setItem('rs_last_path', location.pathname + location.search)
    }
  }, [location])
  const items = NAV.filter((n) => !n.hidden && (!n.ownerOnly || isOwner) && (!n.managerOnly || isManager) && (!n.raptorOnly || seesRaptor))
  const toast = useToast()
  const [hasBooks, setHasBooks] = useState(false)
  useEffect(() => {
    supabase
      .schema('erp')
      .rpc('my_role')
      .then(({ data }) => setHasBooks(!!data))
  }, [userId])
  const [pinOpen, setPinOpen] = useState(false)
  const [pushOn, setPushOn] = useState(false)
  const [pushBusy, setPushBusy] = useState(false)
  const [bannerDismissed, setBannerDismissed] = useState(() => {
    try {
      return localStorage.getItem('rs_push_banner_dismissed') === '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    if (!pushSupported()) return
    getPushSubscription().then((sub) => setPushOn(!!sub))
  }, [])

  function dismissBanner() {
    setBannerDismissed(true)
    try {
      localStorage.setItem('rs_push_banner_dismissed', '1')
    } catch {
      // ignore — banner just won't be remembered across reloads
    }
  }

  const showPushBanner =
    pushSupported() && !pushOn && !bannerDismissed && typeof Notification !== 'undefined' && Notification.permission !== 'denied'

  async function togglePush() {
    setPushBusy(true)
    try {
      if (pushOn) {
        await disablePush()
        setPushOn(false)
        toast('Notifications turned off')
      } else {
        await enablePush(userId)
        setPushOn(true)
        dismissBanner()
        toast('Notifications turned on')
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not change notification settings')
    }
    setPushBusy(false)
  }

  // Let a reporter know their issue got fixed, once, the next time
  // they're anywhere in the app -- not just if they happen to revisit
  // "Report a problem".
  useEffect(() => {
    supabase.rpc('my_feedback').then(({ data }) => {
      const unseen = ((data as Feedback[]) ?? []).filter((r) => r.status === 'resolved' && !r.reporter_seen)
      for (const r of unseen) {
        toast(`Your reported issue was resolved: "${r.message.slice(0, 80)}${r.message.length > 80 ? '…' : ''}"`)
        supabase.rpc('ack_feedback_seen', { p_id: r.id })
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="app-shell">
      <aside
        className="no-print"
        style={{
          borderRight: '2px solid var(--color-divider)',
          padding: '20px 16px',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Logo height={52} />
        <div className="kicker" style={{ marginTop: 16, marginBottom: 16 }}>
          Repair &amp; inventory
        </div>
        <nav className="shell-nav">
          {items.map((item) => {
            const count = item.count?.(counts)
            return (
              <NavLink
                key={item.key}
                to={item.path}
                end={item.path === '/'}
                style={({ isActive }) => ({
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 6px',
                  fontSize: 13,
                  color: 'inherit',
                  background: isActive ? 'color-mix(in srgb, var(--color-text) 6%, transparent)' : 'transparent',
                })}
              >
                {({ isActive }) => (
                  <>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        background: isActive ? 'var(--color-accent)' : 'transparent',
                        border: isActive ? 'none' : '1px solid var(--color-divider)',
                        flex: 'none',
                      }}
                    />
                    <span style={{ flex: 1 }}>{item.label}</span>
                    {count !== undefined && (
                      <span style={{ fontSize: 11, opacity: 0.6 }}>{count}</span>
                    )}
                  </>
                )}
              </NavLink>
            )
          })}
        </nav>
        <div style={{ fontSize: 11, opacity: 0.5, marginTop: 16 }}>
          QuickBooks: RedSolutions LLC
        </div>
      </aside>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <header
          className="no-print"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 12,
            padding: '14px 24px',
            borderBottom: '2px solid var(--color-divider)',
          }}
        >
          <div style={{ marginRight: 'auto', fontSize: 13 }}>
            <strong>{name}</strong>{' '}
            <span style={{ opacity: 0.6 }}>{ROLE_LABEL[role]}</span>
          </div>
          {pushSupported() && (
            <Button variant="ghost" onClick={togglePush} disabled={pushBusy}>
              {pushOn ? 'Notifications on' : 'Enable notifications'}
            </Button>
          )}
          <Button variant="ghost" onClick={() => setPinOpen(true)}>
            Change password
          </Button>
          <Button variant="ghost" onClick={() => signOut()}>
            Sign out
          </Button>
          {hasBooks && (
            <a className="btn btn-secondary" href={BOOKS_URL} target="_blank" rel="noopener noreferrer">
              Books
            </a>
          )}
          <Button variant="secondary" onClick={() => navigate('/inventory')}>
            Inventory
          </Button>
          <Button variant="primary" onClick={() => navigate('/intake')}>
            New intake
          </Button>
        </header>
        {showPushBanner && (
          <div
            className="no-print"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '10px 24px',
              background: 'color-mix(in srgb, var(--color-accent) 12%, transparent)',
              borderBottom: '2px solid var(--color-divider)',
              fontSize: 13,
            }}
          >
            <span>Turn on notifications to know the moment something you reported gets fixed.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="primary" onClick={togglePush} disabled={pushBusy}>
                Enable notifications
              </Button>
              <Button variant="ghost" onClick={dismissBanner}>
                Not now
              </Button>
            </div>
          </div>
        )}
        <main style={{ flex: 1, padding: 24 }}>
          <Outlet />
        </main>
      </div>

      {pinOpen && (
        <Dialog
          title="Change your password"
          onClose={() => setPinOpen(false)}
          actions={
            <Button variant="ghost" onClick={() => setPinOpen(false)}>
              Cancel
            </Button>
          }
        >
          <ChangePasswordForm
            onDone={() => {
              setPinOpen(false)
              toast('Password updated')
            }}
          />
        </Dialog>
      )}
    </div>
  )
}
