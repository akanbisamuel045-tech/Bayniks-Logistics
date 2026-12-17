import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';
import { installRiderAuthRefresh } from './services/authRefresh.service';
import { registerRiderMapCacheWorker } from './services/mapCache.service';

installRiderAuthRefresh();
void registerRiderMapCacheWorker();

class RiderErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected rider app error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#09090B] text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
          <h1 className="text-lg font-extrabold">Bayniks Rider encountered an error</h1>
          <p className="text-xs text-zinc-400 max-w-xs break-words">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-full bg-[#FF5722] text-white text-sm font-bold"
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RiderErrorBoundary>
      <App />
    </RiderErrorBoundary>
  </React.StrictMode>
);
