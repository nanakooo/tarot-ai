import { useLayoutEffect } from 'react'

// Native modal behavior: focus containment, inert background and focus restoration.
// Open before GSAP measures the card-table geometry, close on cleanup (StrictMode safe).
export function useModalDialog(ref) {
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [ref])
}
