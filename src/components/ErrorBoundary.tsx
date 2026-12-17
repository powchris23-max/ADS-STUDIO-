import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { captureNexifyException } from '../utils/telemetry';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Nexify ErrorBoundary caught:', error, errorInfo);
    captureNexifyException(error, 'ErrorBoundary');
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#09060d] text-white flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-3xl bg-[#160b1d] border border-white/10 p-6 text-center space-y-4">
            <img
              src="/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png"
              alt="Nexify"
              className="w-16 h-16 rounded-2xl mx-auto object-cover"
              referrerPolicy="no-referrer"
            />
            <h2 className="text-xl font-bold font-display">Something paused in Nexify</h2>
            <p className="text-sm text-white/70 break-words">
              {this.state.errorMessage.slice(0, 220)}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-pink-600 to-rose-400 text-white font-semibold text-sm hover:opacity-95 transition"
            >
              Reload Nexify
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
