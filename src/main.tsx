import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {installBrowserApi} from './api/browserApi.ts';
import './index.css';

// Build estático (GitHub Pages, `vite build --mode pages`): as rotas /api/* são resolvidas no navegador.
if (import.meta.env.MODE === 'pages') {
  installBrowserApi();
}

createRoot(document.getElementById('root')!).render(<App />);
