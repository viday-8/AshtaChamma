import { Component, type ErrorInfo, type ReactNode } from 'react';

import { t } from '../i18n';
interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Catches any render-time error so the tester sees a recovery screen
 * instead of a blank page. Recovery never loses saved data: "Try again"
 * just re-renders, and "Reload" reloads the page.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  private handleTryAgain = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return (
        <div role="alert" className="error-screen">
          <h1>{t('Something went wrong')}</h1>
          <p>{t('The game hit an unexpected problem. Your saved game (if any) has not been deleted.')}</p>
          <details>
            <summary>{t('Technical details')}</summary>
            <pre>{this.state.error.message}</pre>
          </details>
          <div className="error-actions">
            <button type="button" onClick={this.handleTryAgain}>
              {t('Try again')}
            </button>
            <button type="button" onClick={() => window.location.reload()}>
              {t('Reload page')}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
