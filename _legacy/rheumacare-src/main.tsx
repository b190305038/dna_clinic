import { createRoot } from 'react-dom/client';

import App from './App';
import { installMockApi } from './mock/server';

import './index.css';

// Frontend-only mockup: every /api/* request is answered in the browser from
// demo data kept in localStorage. There is no backend.
installMockApi();

createRoot(document.getElementById('root')!).render(<App />);
