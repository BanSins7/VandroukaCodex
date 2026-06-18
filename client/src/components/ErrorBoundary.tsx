"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import styles from "./ErrorBoundary.module.scss";

interface Props {
  children: ReactNode;
  /** Кастомный fallback — если не передан, рендерится дефолтный */
  fallback?: ReactNode;
  /** Заголовок для дефолтного fallback */
  title?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // В продакшне здесь был бы Sentry / другой трекер
    console.error("[ErrorBoundary]", error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className={styles.wrap} role="alert">
          <div className={styles.inner}>
            <div className={styles.icon} aria-hidden="true">⚠</div>
            <h2 className={styles.title}>
              {this.props.title ?? "Что-то пошло не так"}
            </h2>
            <p className={styles.message}>
              {this.state.error?.message ?? "Произошла непредвиденная ошибка."}
            </p>
            <button
              type="button"
              className={styles.btn}
              onClick={this.handleReset}
            >
              Попробовать снова
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
