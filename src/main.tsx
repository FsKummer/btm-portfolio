import { createRoot } from 'react-dom/client'
import { Analytics } from '@vercel/analytics/react'
import '@fontsource/press-start-2p/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/ibm-plex-mono/latin-600.css'
import './index.css'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    {/* Keep private co-op invites and query parameters out of page views. */}
    {import.meta.env.PROD && (
      <Analytics beforeSend={(event) => ({ ...event, url: event.url.split(/[?#]/, 1)[0] })} />
    )}
  </>,
)
