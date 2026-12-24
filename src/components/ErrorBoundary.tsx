import React from 'react';
import { EcranMessage } from './EcranMessage';
import { Button } from './ui/Button';

interface Props {
  children: React.ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Erreur non gérée dans l\'interface :', error, info.componentStack);
  }

  handleReload = () => {
    this.setState({ error: null });
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <EcranMessage
        titre="Cette page a rencontré un problème"
        action={<Button size="lg" onClick={this.handleReload}>Recharger</Button>}
      >
        <p>Tes ventes déjà enregistrées ne sont pas touchées. Recharge pour continuer.</p>
        {import.meta.env.DEV && <pre className="mt-3 max-h-40 overflow-auto rounded-lg bg-surface-muted p-3 text-xs text-danger">{this.state.error.message}</pre>}
      </EcranMessage>
    );
  }
}
