import React from 'react';
import { Button } from './ui/primitives';
import { SspLogo } from './SspLogo';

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
        <div className="min-h-screen flex items-center justify-center bg-[#FAF8F5] p-6">
          <div className="max-w-md w-full bg-white border border-[#E7E5EC] rounded-2xl p-8 text-center space-y-4 shadow-[0_8px_28px_rgba(49,46,129,0.06)]">
            <SspLogo className="w-11 h-11 mx-auto" />
            <h1 className="text-lg font-bold text-[#241F5D]">Something went wrong</h1>
            <p className="text-sm text-[#52525B] break-words">{this.state.message}</p>
            <Button onClick={() => window.location.reload()}>Reload Portal</Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
