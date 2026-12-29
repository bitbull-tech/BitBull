import { useState } from 'react'
import { api, type AppConfig, type SaygmConnectState } from './api'
import { DittoConnect } from './DittoConnect'
import { SaygmConnect } from './SaygmConnect'
import { LinkFallback } from './LinkFallback'
import { IconCheck } from './icons'

/**
 * "Finish setting up", shown above the chat on a fresh install until both are done. BitBull
 * starts without keys, so installing never asks for one in a terminal or a file:
 *
 *  1. Models, from either provider (one is enough; the other can be added in Settings later):
 *     SayGM: Connect with SayGM, a sign-in (or sign-up) in the browser that gives BitBull its
 *     own key; or paste a key, saved like any key in Settings (the vault when unlocked).
 *     AskLinus: paste a key from asklinus.ai. It picks the model for each request itself.
 *  2. Ditto (memory): Connect Ditto, a sign-in in the browser with no key to copy.
 */
export function FirstRun({ cfg, onSaygmReady }: { cfg: AppConfig; onSaygmReady: () => void }) {
  const [saygm, setSaygm] = useState(cfg.setup?.saygm ?? true)
  const [ditto, setDitto] = useState(cfg.setup?.ditto ?? true)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [later, setLater] = useState(false)
  const [sg, setSg] = useState<SaygmConnectState | null>(null)
  const [paste, setPaste] = useState(false)
  // which provider this step is setting up
  const [prov, setProv] = useState<'saygm' | 'asklinus'>('saygm')
  const [done, setDone] = useState<'saygm' | 'asklinus'>(cfg.providers?.main ?? 'saygm')
  // Connect is offered when this BitBull has a client id; otherwise (or if you prefer) paste a key
  const canConnect = !!sg?.available
  const signup = sg?.signupUrl ?? 'https://saygm.com'

  if ((saygm && ditto) || later) return null

  const saveKey = async () => {
    const v = key.trim()
    if (!v) return
    if (/\s|["'“”]/.test(v) || v.length < 12) {
      setMsg(`That doesn't look like a whole key (no spaces or quotes). Copy it again from ${prov === 'asklinus' ? 'AskLinus' : 'SayGM'}.`)
      return
    }
    if (prov === 'asklinus') {
      setBusy(true)
      setMsg(null)
      try {
        await api.updateSettings({ ASKLINUS_API_KEY: v })
        // the key is only kept if AskLinus accepts it
        const status = await api.status()
        if (!status.asklinus?.ok) {
          await api.updateSettings({ ASKLINUS_API_KEY: null })
          setMsg(`AskLinus didn't accept that key${status.asklinus?.error ? ` (${status.asklinus.error.slice(0, 120)})` : ''}. Check it and try again.`)
          return
        }
        setKey('')
        setDone('asklinus')
        setSaygm(true)
        onSaygmReady()
      } catch (e) {
        setMsg(e instanceof Error ? e.message.replace(/^\d+ /, '') : String(e))
      } finally {
        setBusy(false)
      }
      return
    }
    setBusy(true)
    setMsg(null)
    try {
      await api.updateSettings({ SAYGM_API_KEY: v })
      // the key is only kept if SayGM accepts it
      const status = await api.status()
      if (!status.saygm.ok) {
        await api.updateSettings({ SAYGM_API_KEY: null })
        setMsg(`SayGM didn't accept that key${status.saygm.error ? ` (${status.saygm.error.slice(0, 120)})` : ''}. Check it and try again.`)
        return
      }
      setKey('')
      setSaygm(true)
      onSaygmReady()
    } catch (e) {
      setMsg(e instanceof Error ? e.message.replace(/^\d+ /, '') : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="firstrun" aria-label="Finish setting up">
      <div className="firstrun-head">
        <strong>Finish setting up</strong>
        <button className="link" onClick={() => setLater(true)} title="Hide until you reload; both are also under Settings → Integrations">
          Later
        </button>
      </div>
      <div className={`firstrun-step ${saygm ? 'done' : ''}`}>
        <span className="firstrun-n">{saygm ? <IconCheck size={14} /> : '1'}</span>
        <div className="firstrun-main">
          <b>Models: {saygm ? (done === 'asklinus' ? 'AskLinus' : 'SayGM') : 'SayGM or AskLinus'}</b>
          {saygm ? (
            <span className="muted small">Connected.</span>
          ) : (
            <>
              <div className="seg mini" role="radiogroup" aria-label="Model provider to set up">
                <button type="button" role="radio" aria-checked={prov === 'saygm'} className={prov === 'saygm' ? 'on' : ''} onClick={() => (setProv('saygm'), setMsg(null), setKey(''))}>
                  SayGM
                </button>
                <button type="button" role="radio" aria-checked={prov === 'asklinus'} className={prov === 'asklinus' ? 'on' : ''} onClick={() => (setProv('asklinus'), setMsg(null), setKey(''))}>
                  AskLinus
                </button>
              </div>
              <span className="muted small">
                {prov === 'saygm'
                  ? 'One key for a whole catalogue of models: you pick the model for each chat.'
                  : 'One key and one model: AskLinus sends each request to the model that fits it.'}{' '}
                One provider is enough to start; you can add the other under Settings → Integrations.
              </span>
              {prov === 'asklinus' ? (
                <>
                  <span className="muted small">
                    <a href="https://asklinus.ai/account/#keys" target="_blank" rel="noreferrer">
                      Get a key at asklinus.ai
                    </a>{' '}
                    (Account → API keys), then paste it here.
                  </span>
                  <form
                    className="firstrun-key"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void saveKey()
                    }}
                  >
                    <input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste your AskLinus key" aria-label="AskLinus key" />
                    <button className="btn sm" type="submit" disabled={!key.trim() || busy}>
                      {busy ? 'Checking…' : 'Save'}
                    </button>
                  </form>
                  {msg && <span className="small lv-error-text">{msg}</span>}
                  <LinkFallback url="https://asklinus.ai/account/#keys" what="the AskLinus link" />
                </>
              ) : (
                <>
              <SaygmConnect
                compact
                onState={setSg}
                onConnected={() => {
                  setSaygm(true)
                  onSaygmReady()
                }}
              />
              {canConnect && !paste && (
                <button type="button" className="link small" onClick={() => setPaste(true)}>
                  I already have a key to paste
                </button>
              )}
              {(!canConnect || paste) && (
                <>
              <span className="muted small">
                <a href={signup} target="_blank" rel="noreferrer">
                  Get a key at saygm.com
                </a>
                , then paste it here.
              </span>
              <form
                className="firstrun-key"
                onSubmit={(e) => {
                  e.preventDefault()
                  void saveKey()
                }}
              >
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="Paste your SayGM key"
                  aria-label="SayGM key"
                />
                <button className="btn sm" type="submit" disabled={!key.trim() || busy}>
                  {busy ? 'Checking…' : 'Save'}
                </button>
              </form>
              {msg && <span className="small lv-error-text">{msg}</span>}
              <LinkFallback url={signup} what="the SayGM link" />
                </>
              )}
                </>
              )}
            </>
          )}
        </div>
      </div>
      <div className={`firstrun-step ${ditto ? 'done' : ''}`}>
        <span className="firstrun-n">{ditto ? <IconCheck size={14} /> : '2'}</span>
        <div className="firstrun-main">
          <b>Memory: Ditto</b>
          {ditto ? (
            <span className="muted small">Connected.</span>
          ) : (
            <>
              <span className="muted small">Long-term memory across every chat and model. Sign in (or sign up free) in your browser; there is no key to copy.</span>
              <DittoConnect ditto={cfg.ditto} onConnected={() => setDitto(true)} />
            </>
          )}
        </div>
      </div>
    </section>
  )
}
