import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import './index.css'
// Global styles, in the order they used to load (some screens now load later, so their
// stylesheets must not depend on those screens being opened)
import 'bootstrap/dist/css/bootstrap.min.css'
import './components/Auth/LoginPage.css'
import './App.css'
import './components/Reports/FinancialReport.css'
import App from './App.jsx'
import './responsive.css'
import { queryClient, persistOptions } from './lib/queryClient'
import { disableBrowserAutofill } from './lib/noAutofill'

disableBrowserAutofill()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <App />
    </PersistQueryClientProvider>
  </StrictMode>,
)
