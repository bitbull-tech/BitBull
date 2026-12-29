import { useEffect, useState } from 'react'
import { api, type IntegrationId, type IntegrationInfo, type BuiltInIntegration, type Project, type ProjectInput } from './api'
import { IconCheck, IconTrash, IconX } from './icons'
import { POUND_ROLES } from './Pound'

export const PROJECT_COLORS = ['indigo', 'teal', 'amber', 'rose', 'sky', 'violet', 'lime', 'slate'] as const

export function ProjectDialog({
  project,
  pound,
  onOpenPound,
  onClose,
  onSaved,
  onDeleted,
}: {
  project: Project | null
  /** a new project that starts with a BitBull Pound (the tick can still be cleared) */
  pound?: boolean
  onOpenPound?: (p: Project) => void
  onClose: () => void
  onSaved: (p: Project, withPound: boolean) => void
  onDeleted: (id: string) => void
}) {
  const [form, setForm] = useState<ProjectInput>({
    name: project?.name ?? '',
    description: project?.description ?? '',
    instructions: project?.instructions ?? '',
    color: project?.color ?? 'indigo',
    integrations: project?.integrations ?? [],
    dittoSync: project?.dittoSync ?? false,
  })
  const [withPound, setWithPound] = useState(!!pound)
  const [available, setAvailable] = useState<IntegrationInfo[]>([])
  const [builtIn, setBuiltIn] = useState<BuiltInIntegration[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void api.integrations().then((r) => (setAvailable(r.integrations), setBuiltIn(r.builtIn ?? []))).catch(() => {})
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const toggle = (id: IntegrationId) =>
    setForm((f) => {
      const cur = f.integrations ?? []
      return { ...f, integrations: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] }
    })

  const save = async () => {
    if (!form.name.trim()) return setError('Give the project a name')
    setSaving(true)
    setError(null)
    try {
      const r = project ? await api.updateProject(project.id, form) : await api.createProject(form)
      onSaved(r.project, !project && withPound)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal narrow" role="dialog" aria-label={project ? 'Edit project' : 'New project'}>
        <header className="modal-head">
          <h2>{project ? 'Project settings' : pound ? 'New BitBull Pound project' : 'New project'}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </header>
        <form
          className="modal-body form"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <label>
            <span>Name</span>
            <input autoFocus value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="What shall we name your project?" />
          </label>
          <div className="field">
            <span>Colour</span>
            <div className="swatches">
              {PROJECT_COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  className={`swatch pc-${c} ${form.color === c ? 'on' : ''}`}
                  onClick={() => setForm({ ...form, color: c })}
                  aria-label={c}
                >
                  {form.color === c && <IconCheck size={13} />}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>The Pound</span>
            {project ? (
              <button type="button" className="pound-call" onClick={() => onOpenPound?.(project)}>
                <span className="pound-call-dogs">
                  {POUND_ROLES.map((r) => (
                    <img key={r.id} src={r.head} width={38} height={38} alt="" draggable={false} />
                  ))}
                </span>
                <span className="pound-call-text">
                  <b>Call the BitBull Pound</b>
                  <small>A team of dogs for this project, each on the model you choose: one plans and hands out the work, the others code, review, test and research.</small>
                </span>
              </button>
            ) : (
              <label className={`pound-call ${withPound ? 'on' : ''}`}>
                <input type="checkbox" checked={withPound} onChange={(e) => setWithPound(e.target.checked)} />
                <span className="pound-call-dogs">
                  {POUND_ROLES.map((r) => (
                    <img key={r.id} src={r.head} width={38} height={38} alt="" draggable={false} />
                  ))}
                </span>
                <span className="pound-call-text">
                  <b>Call the BitBull Pound</b>
                  <small>
                    {withPound
                      ? 'The pound is coming: when you create the project you pick a model for each dog.'
                      : 'A team of dogs for this project, each on the model you choose: one plans and hands out the work, the others code, review, test and research.'}
                  </small>
                </span>
              </label>
            )}
          </div>
          <label>
            <span>Description</span>
            <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What this project is about" />
          </label>
          <label>
            <span>Instructions for the agent</span>
            <textarea
              rows={6}
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              placeholder={'Applied to every chat in this project: what it is for, style and language, rules, where the sources live…'}
            />
          </label>
          <div className="field">
            <span>Integrations for this project</span>
            <small className="muted">All off until you tick them. Your model providers (SayGM, AskLinus) and Ditto (memory) are the only things on everywhere: every model you have a key for can be picked in any project.</small>
            <div className="int-list">
              {available.map((i) => (
                <label key={i.id} className={`int-row ${i.configured ? '' : 'off'}`}>
                  <input type="checkbox" checked={form.integrations?.includes(i.id) ?? false} onChange={() => toggle(i.id)} />
                  <div>
                    <b>{i.name}</b>
                    <small>{i.configured ? (i.hasMcp ? 'Set up · its tools are available when ticked' : 'Set up · off in this project until ticked') : 'Not set up yet: see Settings → Integrations'}</small>
                  </div>
                </label>
              ))}
              {builtIn.map((i) => (
                <label key={i.id} className={`int-row ${i.configured ? '' : 'off'}`}>
                  <input type="checkbox" checked={form.integrations?.includes(i.id) ?? false} onChange={() => toggle(i.id)} />
                  <div>
                    <b>{i.name}</b>
                    <small>
                      {i.blurb} {i.configured ? 'Set up · its tools are available when ticked' : 'Not set up yet: see Settings → Integrations'}
                    </small>
                  </div>
                </label>
              ))}
            </div>
            <small className="muted">Mail, calendars, Discord and Telegram are for BitBull Bots only: a project’s agent has a shell and the open web, and those would give it a way to carry private messages out.</small>
          </div>
          <div className="field">
            <span>Memory</span>
            <label className="int-row">
              <input type="checkbox" checked={!!form.dittoSync} onChange={(e) => setForm({ ...form, dittoSync: e.target.checked })} />
              <div>
                <b>Ditto sync</b>
                <small>
                  Ditto is this project's record: seeded from its imported docs and memory (right-click the project → Sync to Ditto now), and the agent saves
                  durable facts and decisions after every turn.{project?.dittoSyncedAt ? ` Last sync ${new Date(project.dittoSyncedAt).toLocaleString()}.` : ''}
                </small>
              </div>
            </label>
          </div>
          {project && <p className="muted small">Workspace: <code>{project.workspace}</code></p>}
          {error && <p className="error">{error}</p>}
          <div className="form-actions">
            {project && (
              <button
                type="button"
                className="btn danger"
                onClick={async () => {
                  if (!confirm(`Delete project “${project.name}”? Its chats move to Chats and its files stay on disk.`)) return
                  await api.deleteProject(project.id)
                  onDeleted(project.id)
                }}
              >
                <IconTrash size={14} /> Delete project
              </button>
            )}
            <span className="grow" />
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={saving}>{saving ? 'Saving…' : project ? 'Save' : 'Create project'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
