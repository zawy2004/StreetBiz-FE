import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react';

import { Icon } from '@/components/common';

type Props = {
  children: ReactNode;
  /** What failed, in the user's words: "Không hiển thị được mô hình 3D". */
  title: string;
  /** Height of the box that takes the section's place, so the page does not jump. */
  className?: string;
};
type State = { error: Error | null; attempt: number };

/**
 * Keeps a crash inside one section (a map, a 3D preview) instead of the whole page: without it
 * the error reaches AppErrorBoundary and the vendor loses the screen they were on. "Thử lại"
 * remounts the section from scratch.
 */
export class SectionErrorBoundary extends Component<Props, State> {
  state: State = { error: null, attempt: 0 };

  static getDerivedStateFromError(error: Error): Pick<State, 'error'> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`Section error (${this.props.title}):`, error, info.componentStack);
  }

  render() {
    const { error, attempt } = this.state;
    if (!error) {
      // A new key on retry gives the children a fresh mount (a new map instance).
      return <Fragment key={attempt}>{this.props.children}</Fragment>;
    }
    return (
      <div
        role="alert"
        className={`flex flex-col items-center justify-center gap-sm rounded-[16px] bg-sunken p-md text-center ring-1 ring-border ${this.props.className ?? ''}`}
      >
        <Icon name="alert-circle-outline" size={28} color="currentColor" className="text-muted" />
        <p className="text-body-md font-semibold text-text">{this.props.title}</p>
        <p className="max-w-xs text-body-sm text-muted">
          Phần này gặp sự cố khi hiển thị. Các thông tin khác trên trang vẫn dùng bình thường.
        </p>
        <button
          type="button"
          onClick={() => this.setState((s) => ({ error: null, attempt: s.attempt + 1 }))}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-card px-md text-label font-semibold text-primary ring-1 ring-border transition-colors hover:bg-tint-primary"
        >
          <Icon name="rotate-right" size={18} color="currentColor" />
          Thử lại
        </button>
      </div>
    );
  }
}
