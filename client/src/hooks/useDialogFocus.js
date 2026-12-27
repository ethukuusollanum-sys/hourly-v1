import { useEffect, useRef } from 'react'

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Dialog focus management for modals that stay mounted while closed
 * (open=false) as well as ones mounted only while open (open=true).
 *
 * - On open: remembers the previously focused element and focuses
 *   [data-dialog-initial], else [autofocus], else the first focusable
 *   element, else the dialog container itself.
 * - Tab / Shift+Tab are trapped inside the dialog. Events originating
 *   outside the container are ignored, so a nested dialog (e.g. the
 *   confirm dialog over the activity modal) keeps control.
 * - Escape calls onClose when provided; omit it when the modal already
 *   handles Escape itself (dirty-check / destructive-confirm flows).
 * - On close/unmount: focus returns to the previously focused element.
 *
 * Returns a ref to attach to the dialog container element.
 */
export default function useDialogFocus(open, onClose) {
  const containerRef = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const container = containerRef.current
    if (!container) return
    const previouslyFocused = document.activeElement

    const initial =
      container.querySelector('[data-dialog-initial]') ||
      container.querySelector('[autofocus]') ||
      container.querySelector(FOCUSABLE)
    ;(initial || container).focus()

    function handleKey(e) {
      if (e.key === 'Escape') {
        if (onCloseRef.current) {
          e.stopPropagation()
          onCloseRef.current()
        }
        return
      }
      if (e.key !== 'Tab') return
      // Only trap when focus is inside this dialog; a nested dialog
      // rendered elsewhere in the tree handles its own trapping.
      if (!container.contains(document.activeElement)) return
      const items = [...container.querySelectorAll(FOCUSABLE)].filter(
        el => el.offsetParent !== null || el === document.activeElement
      )
      if (!items.length) {
        e.preventDefault()
        container.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKey, true)
    return () => {
      document.removeEventListener('keydown', handleKey, true)
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus()
      }
    }
  }, [open])

  return containerRef
}
