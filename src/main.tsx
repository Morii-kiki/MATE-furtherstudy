import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/academy.css'
import App from './App.tsx'
import { installClientErrorReporter } from './utils/clientErrorReporter'

installClientErrorReporter()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
