import { useState, type ReactNode } from 'react';
import { ResultRateVisibilityContext } from '../contexts/ResultRateVisibilityContext';

export function ResultRateVisibilityProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const toggle = () => setVisible(current => !current);

  return <ResultRateVisibilityContext.Provider value={{ visible, toggle }}>{children}</ResultRateVisibilityContext.Provider>;
}
