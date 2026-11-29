import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[VayuAI ErrorBoundary]', error.message, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="min-h-[60vh] flex items-center justify-center p-6 bg-[var(--vayu-bg)] text-[var(--vayu-text)]"
        >
          <div className="vayu-surface rounded-2xl p-8 max-w-md w-full text-center space-y-4">
            <div className="w-11 h-11 rounded-xl bg-[#EF4444]/15 text-[#EF4444] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h1 className="font-display text-lg font-bold">Something went wrong</h1>
            <p className="text-xs sm:text-sm text-[var(--vayu-muted)] leading-relaxed">
              VayuAI encountered an unexpected display error. Your locally saved settings and favourites remain intact.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="vayu-pressable h-10 px-4 rounded-xl bg-[#16865B] dark:bg-[#20B879] text-white dark:text-[#071B17] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Try Again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="vayu-pressable h-10 px-4 rounded-xl border border-[var(--vayu-border-strong)] bg-[var(--vayu-surface)] text-sm font-medium cursor-pointer"
              >
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
