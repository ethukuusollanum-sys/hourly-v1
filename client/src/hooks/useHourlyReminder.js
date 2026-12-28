import { useEffect, useRef } from 'react'

export default function useHourlyReminder(enabled) {
  const lastRef = useRef(null)

  useEffect(() => {
    if (!enabled) return
    if (typeof Notification === 'undefined') return

    let id = null
    let cancelled = false

    function start() {
      if (cancelled || id) return
      const now = new Date()
      lastRef.current = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}`
      id = setInterval(() => {
        const now2 = new Date()
        const key = `${now2.getFullYear()}-${now2.getMonth()}-${now2.getDate()}-${now2.getHours()}`
        if (lastRef.current === key) return
        lastRef.current = key
        const n = new Notification('Hourly Tracker', {
          body: `What are you working on at ${now2.getHours() % 12 || 12}:00 ${now2.getHours() >= 12 ? 'PM' : 'AM'}?`,
          icon: '/icons/icon-192.png',
        })
        n.onclick = () => { window.focus() }
      }, 60000)
    }

    // Previously: requestPermission() was fired and permission checked
    // synchronously right after, so a user granting permission in the prompt
    // never got reminders until the next reload.
    if (Notification.permission === 'granted') start()
    else if (Notification.permission === 'default') {
      Notification.requestPermission().then(p => { if (p === 'granted') start() }).catch(() => {})
    }

    return () => { cancelled = true; if (id) clearInterval(id) }
  }, [enabled])
}
