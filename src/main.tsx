import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

try {
  registerSW({immediate: true});
} catch {
  // Ignore service worker registration errors in restricted contexts.
}

// Hosted site password gate: when the login cookie is gone, the server answers
// API calls with 401 + X-Zamansiz-Gate. The service worker may still serve the
// cached app shell, so send the user to the login page from here.
// Some embedded hosts lock window.fetch as a readonly property, so only wrap it
// when the property descriptor allows it and never block app mounting.
try {
  const nativeFetch = window.fetch.bind(window);
  const wrappedFetch: typeof window.fetch = async (...args) => {
    const response = await nativeFetch(...args);
    if (
      response.status === 401 &&
      response.headers.get('X-Zamansiz-Gate') === 'login-required'
    ) {
      const next = window.location.pathname + window.location.search;
      window.location.assign(`/login?next=${encodeURIComponent(next)}`);
    }
    return response;
  };
  const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
  if (!desc || desc.writable) {
    window.fetch = wrappedFetch;
  } else if (desc.configurable) {
    Object.defineProperty(window, 'fetch', {
      value: wrappedFetch,
      configurable: true,
      writable: true,
    });
  }
} catch {
  // Fallback handled in parseApiJsonResponse when window.fetch is non-configurable.
}

createRoot(document.getElementById('root')!).render(<App />);
