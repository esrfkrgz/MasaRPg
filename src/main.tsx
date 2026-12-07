import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { prepareBoot } from './narrator/save';

// Kayıt (varsa) App kurulmadan önce okunur; App ilk değerlerini ondan alır.
prepareBoot()
  .catch(() => undefined)
  .then(() => {
    createRoot(document.getElementById('root')!).render(<App />);
  });
