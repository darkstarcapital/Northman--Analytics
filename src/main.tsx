import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import {
  installCapacitorApiFetchBridge,
  isNativeCapacitor,
} from './utils/capacitorBridge';

installCapacitorApiFetchBridge();

if (!isNativeCapacitor() && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(<App />);
