import { useEffect, useState } from 'react';
import { AdminPage } from './components/AdminPage';
import { LateView } from './components/LateView';

function isAdminHash(): boolean {
  return /^#\/?admin(?:\?.*)?$/i.test(window.location.hash);
}

export function App() {
  const [admin, setAdmin] = useState(isAdminHash);
  useEffect(() => {
    const onHash = () => setAdmin(isAdminHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return admin ? <AdminPage /> : <LateView />;
}
