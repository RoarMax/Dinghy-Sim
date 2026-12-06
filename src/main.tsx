/**
 * @file main.tsx
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * React entry point for Single-Handed Racing Dinghy Sim — mounts our App component into #root!
 */

import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);
