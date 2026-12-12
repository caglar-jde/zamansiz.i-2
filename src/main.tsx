import {Component, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (import.meta.env.PROD) {
  try {
    registerSW({immediate: true});
  } catch {
    // Ignore service worker registration errors in restricted contexts.
  }
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker
    .getRegistrations()
    .then((registrations) =>
      Promise.all(registrations.map((reg) => reg.unregister())),
    )
    .catch(() => {
      // Ignore unregister errors in restricted contexts.
    });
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

interface AppErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends Component<
  {children: ReactNode},
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {error: null};

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {error};
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f5f0e6] text-[#221f1c] p-6">
          <div className="max-w-md w-full rounded-2xl border border-[#e7dfd2] bg-[#fffdf9] p-6 shadow-sm space-y-3">
            <h1 className="text-xl font-semibold">Sayfa yüklenirken bir hata oluştu</h1>
            <p className="text-sm text-[#57534e]">
              {this.state.error.message || 'Beklenmeyen bir uygulama hatası meydana geldi.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center rounded-xl bg-[#1c1917] px-4 py-2 text-sm font-medium text-white hover:bg-[#292524]"
            >
              Sayfayı Yenile
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
