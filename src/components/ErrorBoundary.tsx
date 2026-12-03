import { Component, type ReactNode } from 'react';

type Props = {
  children: ReactNode;
  // Shown in place of the children after a render or lazy-load error.
  fallback?: ReactNode;
  onError?: () => void;
};

// Contains a failure (a thrown render, or a lazy chunk that did not load) to
// one part of the page.
export default class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError?.();
  }
  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
