import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class FirestoreErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected workspace error occurred.';
    try {
      const parsed = JSON.parse(readable) as { error?: string; operationType?: string };
      if (parsed?.error) {
        readable = `Workspace access error (${parsed.operationType ?? 'sync'}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: readable };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-nm-bg-primary text-nm-text-primary flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-lg border border-nm-border bg-nm-bg-card p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-nm-red">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h1 className="text-sm font-semibold tracking-wide uppercase">
                Session Interrupted
              </h1>
            </div>
            <p className="text-xs text-nm-text-secondary leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.assign('/');
              }}
              className="inline-flex h-9 items-center gap-2 rounded border border-nm-border bg-nm-bg-elevated px-4 text-xs font-medium text-nm-text-primary hover:border-nm-green cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Return to Terminal Overview</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
