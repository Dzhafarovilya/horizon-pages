import '@fontsource-variable/roboto';
import '@fontsource-variable/roboto/wght-italic.css';
import './styles/index.css';
import { createRoot } from 'react-dom/client';
import App from './App';

createRoot(document.getElementById('root')!).render(<App />);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((error) => {
      console.warn('Horizon: не удалось зарегистрировать service worker', error);
    });
  });
}
