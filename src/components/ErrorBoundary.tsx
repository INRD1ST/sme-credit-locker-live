import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Last-resort safety net: keeps the app from showing a blank screen if a runtime
 * error occurs. Offers a reload or clearing local browser settings (Fireworks key).
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { hasError: true, errorMessage: error instanceof Error ? error.message : String(error ?? 'Unknown error') };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('SME Credit Locker runtime error:', error, info.componentStack);
  }

  private handleReset = (): void => {
    try {
      localStorage.removeItem('sme_credit_locker_state_v1');
      localStorage.removeItem('sme_credit_locker_settings_v1');
      sessionStorage.removeItem('sme_credit_locker_session_key_v1');
    } catch {
      // storage may be unavailable
    }
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="hero-grid flex min-h-screen items-center justify-center bg-navy-950 px-5 py-10">
        <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-white p-7 text-center shadow-modal">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <AlertTriangle className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold tracking-tight text-navy-950">Something went wrong in the vault</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-slate-500">
            An unexpected runtime error occurred. Reload the app to continue — your locker data is stored safely in Supabase.
            If the problem persists, clear the local browser settings and reload.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn btn-primary h-10 px-4"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Reload app
            </button>
            <button type="button" onClick={this.handleReset} className="btn btn-danger h-10 px-4">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Clear local settings &amp; reload
            </button>
          </div>
          {this.state.errorMessage && (
            <details className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left">
              <summary className="cursor-pointer text-[11px] font-extrabold text-slate-600">Technical details</summary>
              <p className="mt-1.5 break-words font-mono text-[10.5px] leading-relaxed text-slate-600">{this.state.errorMessage}</p>
            </details>
          )}
          <p className="mt-4 text-[11px] text-slate-400">
            This clears saved browser settings (such as the Fireworks API key) only. Supabase lockers, documents and consents are not affected.
          </p>
        </div>
      </div>
    );
  }
}
