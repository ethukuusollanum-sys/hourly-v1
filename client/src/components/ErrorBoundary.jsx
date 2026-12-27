import { Component } from 'react'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error) {
    console.error('App error:', error)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center' }}>
        <h1 style={{ fontSize: 18 }}>Something went wrong</h1>
        <p style={{ fontSize: 13.5, color: 'var(--tx2)', maxWidth: 340 }}>
          The app hit an unexpected error. Your logged data is safe — reloading usually fixes this.
        </p>
        <button className="btn bp" onClick={() => window.location.reload()}>Reload app</button>
      </div>
    )
  }
}
