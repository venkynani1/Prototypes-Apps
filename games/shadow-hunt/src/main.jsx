import { createRoot } from 'react-dom/client'
import { initStore } from './lib/store.js'
import App from './App.jsx'
import './styles.css'

const root = createRoot(document.getElementById('root'))
initStore()
  .then(() => root.render(<App />))
  .catch((e) => root.render(<div className="page"><h2>Could not connect</h2><p>{String(e.message || e)}</p></div>))
