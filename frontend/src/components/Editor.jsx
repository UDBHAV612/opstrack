import { useLayoutEffect, useRef } from 'react'
import { severities } from '../incidents.js'

export default function Editor({ kind, record, opener, services, busy, error, onClose, onSave }) {
  const dialog = useRef(null)
  const incident = kind === 'incident'
  const action = record ? 'Edit' : 'New'

  useLayoutEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  function dismiss() {
    if (busy) return
    dialog.current.close()
    opener.focus()
    onClose()
  }

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const description = form.get('description').trim()
    if (!incident) {
      onSave({ name: form.get('name').trim(), description })
      return
    }
    const fields = {
      title: form.get('title').trim(),
      description,
      severity: form.get('severity'),
      assignee: form.get('assignee').trim() || null,
    }
    if (!record) fields.serviceId = form.get('serviceId')
    onSave(fields)
  }

  return (
    <dialog ref={dialog} className="editor" aria-labelledby="editor-title" onCancel={event => {
      event.preventDefault()
      dismiss()
    }}>
      <form onSubmit={submit}>
        <h2 id="editor-title">{action} {kind}</h2>
        {incident ? <>
          <label>Title<input name="title" required defaultValue={record?.title} /></label>
          {!record && <label>Service
            <select name="serviceId" required defaultValue="">
              <option value="" disabled>Select a service</option>
              {services.map(service => <option key={service._id} value={service._id}>{service.name}</option>)}
            </select>
          </label>}
          <label>Severity
            <select name="severity" defaultValue={record?.severity || 'medium'}>
              {severities.map(severity => <option key={severity}>{severity}</option>)}
            </select>
          </label>
          <label>Assignee<input name="assignee" defaultValue={record?.assignee ?? ''} /></label>
        </> : <label>Name<input name="name" required defaultValue={record?.name} /></label>}
        <label>Description<textarea name="description" rows="4" defaultValue={record?.description} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" disabled={busy} onClick={dismiss}>Cancel</button>
          <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
    </dialog>
  )
}
