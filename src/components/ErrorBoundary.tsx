import React from 'react';
import { Button } from './ui/primitives';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4 shadow-xs">
            <h1 className="text-lg font-semibold text-[#312E81]">Something went wrong</h1>
            <p className="text-sm text-[#64748B] break-words">{this.state.message}</p>
            <Button onClick={() => window.location.reload()}>Reload Portal</Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
