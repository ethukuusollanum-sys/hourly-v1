import { useState, useCallback, useRef, useEffect } from 'react'
import { AlertTriangle, X } from 'lucide-react'
import useDialogFocus from '../hooks/useDialogFocus'

export default function ConfirmModal() {
  const [state, setState] = useState({ isOpen: false, message: '', title: 'Confirm', confirmLabel: 'Delete', type: 'danger', cancelLabel: 'Cancel' })
  const resolveRef = useRef(null)
  const cancelBtnRef = useRef(null)
  const modalRef = useDialogFocus(state.isOpen)

  const confirm = useCallback((message, title = 'Confirm', confirmLabel = 'Delete', type = 'danger', cancelLabel = 'Cancel') => {
    return new Promise((resolve) => {
      // A second confirm must not orphan the first promise.
      resolveRef.current?.(false)
      resolveRef.current = resolve
      setState({ isOpen: true, message, title, confirmLabel, type, cancelLabel })
    })
  }, [])

  useEffect(() => {
    window.__confirm = confirm
    return () => { delete window.__confirm }
  }, [confirm])

  useEffect(() => {
    if (state.isOpen) {
      cancelBtnRef.current?.focus()
    }
  }, [state.isOpen])

  useEffect(() => {
    if (!state.isOpen) return
    function handleKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); handleCancel() }
      // No global Enter handler: Enter activates the focused button only,
      // so a stray keypress can never confirm a destructive action.
    }
    window.addEventListener('keydown', handleKey, true)
    return () => window.removeEventListener('keydown', handleKey, true)
  }, [state.isOpen])

  function handleConfirm() {
    const resolve = resolveRef.current; resolveRef.current = null; resolve?.(true)
    setState({ isOpen: false, message: '', title: 'Confirm', confirmLabel: 'Delete', type: 'danger', cancelLabel: 'Cancel' })
  }

  function handleCancel() {
    const resolve = resolveRef.current; resolveRef.current = null; resolve?.(false)
    setState({ isOpen: false, message: '', title: 'Confirm', confirmLabel: 'Delete', type: 'danger', cancelLabel: 'Cancel' })
  }

  if (!state.isOpen) return null

  return (
    <div className="ov" onClick={handleCancel}>
      <div className="modal modal-sm" ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="confirm-title" onClick={e => e.stopPropagation()} style={{ animation: 'su .25s ease' }}>
        <div className="mh" style={{ border: 'none', paddingBottom: 0 }}>
          <h2 id="confirm-title" className="mt2" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ width: 32, height: 32, borderRadius: 10, background: state.type === 'danger' ? 'color-mix(in srgb, var(--red) 12%, transparent)' : 'color-mix(in srgb, var(--or) 12%, transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <AlertTriangle size={16} color={state.type === 'danger' ? 'var(--red)' : 'var(--or)'} />
            </span>
            {state.title}
          </h2>
          <button className="ib" onClick={handleCancel} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="mb2" style={{ paddingTop: 8 }}>
          <p style={{ fontSize: 13.5, color: 'var(--tx2)', lineHeight: 1.6 }}>{state.message}</p>
        </div>
        <div className="mf" style={{ gap: 8 }}>
          <button className="btn bs bsm" ref={cancelBtnRef} data-dialog-initial onClick={handleCancel}>{state.cancelLabel}</button>
          <button className={`btn ${state.type === 'danger' ? 'bdr' : 'bp'} bsm`} onClick={handleConfirm}>{state.confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}
