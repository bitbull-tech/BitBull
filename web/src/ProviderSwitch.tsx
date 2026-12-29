/**
 * The main model provider, and what is left to spend with it (server/src/provider.ts, balances.ts).
 *
 * One switch does both: choosing SayGM or AskLinus here makes it the provider new chats start
 * on and background work runs on, and the balance beside it is that provider's. Both stay in
 * every model picker whichever is chosen. A provider with no key can't be chosen.
 */
import { useCallback, useEffect, useState } from 'react'
import { api, type AppConfig, type Balances, type ProviderId } from './api'

const usd = (n: number) => `$${n.toFixed(n < 10 ? 2 : n < 1000 ? 1 : 0)}`
export const PROVIDER_NAME: Record<ProviderId, string> = { saygm: 'SayGM', asklinus: 'AskLinus' }

export function ProviderSwitch({ onChanged, compact }: { onChanged?: () => void; compact?: boolean }) {
  const [prov, setProv] = useState<AppConfig['providers'] | null>(null)
  const [bal, setBal] = useState<Balances | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const load = useCallback(async (refresh = false) => {
    await Promise.all([api.config().then((c) => setProv(c.providers ?? null), () => {}), api.balances(refresh).then(setBal, () => {})])
  }, [])
  useEffect(() => void load(), [load])

  if (!prov) return null
  const main = prov.main
  const choose = async (p: ProviderId) => {
    if (p === main || busy) return
    // no key BitBull can read: say why and what to do, rather than a button that does nothing
    if (!prov[p]) {
      setErr(
        prov.locked?.includes(p)
          ? `BitBull can't read a ${PROVIDER_NAME[p]} key right now: your stored keys are locked, as they are after every restart. Press Unlock in the bar at the top of BitBull (or Settings → Configuration → Vault), then switch. If you never added a ${PROVIDER_NAME[p]} key, add one under Settings → Integrations → ${PROVIDER_NAME[p]}.`
          : `BitBull has no ${PROVIDER_NAME[p]} key yet. Add one under Settings → Integrations → ${PROVIDER_NAME[p]}, then switch here.`,
      )
      return
    }
    setBusy(true)
    setErr(null)
    try {
      await api.updateSettings({ MODEL_PROVIDER: p })
      await load(true)
      onChanged?.()
    } catch (e) {
      setErr(e instanceof Error ? e.message.replace(/^\d+ /, '') : String(e))
    } finally {
      setBusy(false)
    }
  }
  const b = bal?.[main]
  const spentToday = main === 'asklinus' ? bal?.asklinus.spentToday : undefined
  return (
    <div className={`provider-switch ${compact ? 'compact' : ''}`}>
      <div className="provider-switch-row">
        <span className="muted small">Main provider</span>
        <div className="seg mini" role="radiogroup" aria-label="Main model provider">
          {(['saygm', 'asklinus'] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={main === p}
              className={`${main === p ? 'on' : ''} ${prov[p] ? '' : 'nokey'}`}
              aria-disabled={!prov[p]}
              disabled={busy}
              title={prov[p] ? (p === 'asklinus' ? 'AskLinus picks the model for each request itself' : 'You pick each chat’s model from SayGM’s catalogue') : `Add a ${PROVIDER_NAME[p]} key under Settings → Integrations first`}
              onClick={() => void choose(p)}
            >
              {PROVIDER_NAME[p]}
              {!prov[p] && <span className="provider-nokey"> · {(p === 'asklinus' && prov.asklinusLocked) || prov.locked?.includes(p) ? 'locked' : 'no key'}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="provider-balance" title={b?.ok ? `Read from ${PROVIDER_NAME[main]} with your API key just now` : b?.note}>
        <span className="muted small">
          {PROVIDER_NAME[main]} {b?.ok && b.amount === undefined && spentToday !== undefined ? 'spent today' : 'balance'}
        </span>
        {!bal ? (
          <span className="muted small">Checking…</span>
        ) : b?.ok && b.amount !== undefined ? (
          <strong>{usd(b.amount)}</strong>
        ) : b?.ok && spentToday !== undefined ? (
          <strong>{usd(spentToday)}</strong>
        ) : (
          <span className="muted small">{b?.note ?? 'Not available'}</span>
        )}
        {b?.ok && b.amount !== undefined && spentToday !== undefined && <span className="muted small">{usd(spentToday)} spent today</span>}
        {b?.ok && b.amount === undefined && b.note && <span className="muted small">{b.note}</span>}
      </div>
      {!compact && (
        <small className="muted">
          {main === 'asklinus'
            ? 'New chats start on AskLinus, which sends each request to the model that fits it, and titles and other background work run there too.'
            : 'New chats start on your default SayGM model, and titles and other background work run on your small model.'}{' '}
          {prov.saygm && prov.asklinus ? 'Both stay in every model picker.' : `Add a ${PROVIDER_NAME[main === 'saygm' ? 'asklinus' : 'saygm']} key under Settings → Integrations to switch.`}
        </small>
      )}
      {err && (
        <p className="error small" role="alert">
          {err}
        </p>
      )}
    </div>
  )
}
