import { createRoot } from 'react-dom/client';

import App from './App';
import './index.css';

// Frontend-only demo: all data lives in the browser (localStorage). There is no backend.
createRoot(document.getElementById('root')!).render(<App />);
