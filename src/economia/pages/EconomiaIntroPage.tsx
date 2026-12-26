import React, { useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ECONOMIA_INTRO_SESSION_KEY,
  EconomiaIntroTransition,
} from '../components/EconomiaIntroTransition';

export function EconomiaIntroPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const rawMode = params.get('mode');
  const mode: 'to-economia' | 'to-terminal' =
    rawMode === 'to-terminal' ? 'to-terminal' : 'to-economia';

  const rawNext = params.get('next');
  const safeNext =
    rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//')
      ? rawNext
      : mode === 'to-terminal'
        ? '/'
        : '/economia';

  const handleComplete = useCallback(() => {
    try {
      if (mode === 'to-economia') {
        sessionStorage.setItem(ECONOMIA_INTRO_SESSION_KEY, '1');
      }
    } catch {
      // ignore storage errors
    }
    navigate(safeNext, { replace: true });
  }, [mode, navigate, safeNext]);

  return <EconomiaIntroTransition mode={mode} onComplete={handleComplete} />;
}
