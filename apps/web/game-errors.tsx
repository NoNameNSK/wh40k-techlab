import { Component, createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { DecisionError, DecisionPrompt } from './decision-prompt';

type GameError = { message: string; title?: string; locate?: () => void };
const ReportError = createContext<(error: GameError) => void>(() => {});

export function useReportGameError() {
  return useContext(ReportError);
}

export function useGameError() {
  const [message, setMessage] = useState('');
  const report = useReportGameError();
  return [message, useCallback((value: string) => {
    setMessage(value);
    if (value) report({ message: value });
  }, [report])] as const;
}

const clientFailure = 'В интерфейсе игры произошла ошибка.';

class GameErrorBoundary extends Component<{ children: ReactNode; report: (error: GameError) => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.report({ message: clientFailure });
  }

  render() {
    return this.state.failed
      ? <main><p>{clientFailure}</p><button type="button" onClick={() => location.reload()}>Обновить игру</button></main>
      : this.props.children;
  }
}

export function GameErrors({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<GameError[]>([]);
  const report = useCallback((error: GameError) => {
    setQueue(current => current.some(entry => entry.message === error.message && entry.title === error.title)
      ? current : [...current, error]);
  }, []);
  useEffect(() => {
    const onError = () => report({ message: clientFailure });
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onError);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onError);
    };
  }, [report]);
  const dismiss = () => setQueue(current => current.slice(1));
  const error = queue[0];
  return <ReportError.Provider value={report}>
    <GameErrorBoundary report={report}>{children}</GameErrorBoundary>
    {error && <DecisionError.Provider value={undefined}>
      <DecisionPrompt key={error.message + ':' + error.title} title={error.title ?? 'Ошибка игры'} priority={100} portal onDismiss={dismiss}>
        <p role="alert">{error.message}</p>
        <div className="actions">
          {error.locate && <button type="button" onClick={() => { error.locate?.(); dismiss(); }}>Показать модель на поле</button>}
          <button type="button" onClick={dismiss}>Понятно</button>
        </div>
      </DecisionPrompt>
    </DecisionError.Provider>}
  </ReportError.Provider>;
}
