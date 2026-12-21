import React, { createContext, useContext, useEffect, useState } from 'react';

export interface ClockContextValue {
  /** null means live IST wall clock; "HH:MM" means simulated demo clock */
  simulatedTime: string | null;
  setSimulatedTime: (hhmm: string | null) => void;
  clockLabel: string;
  isSimulated: boolean;
  queryString: string;
}

const STORAGE_KEY = 'breakbite_demo_clock';

const ClockContext = createContext<ClockContextValue | undefined>(undefined);

export const CLOCK_PRESETS: Array<{ label: string; shortLabel: string; value: string | null; hint: string }> = [
  { label: 'Live IST', shortLabel: 'Live', value: null, hint: 'Current system time' },
  { label: '10:50 AM', shortLabel: '10:50', value: '10:50', hint: 'Early Reserve open' },
  { label: '10:58 AM', shortLabel: '10:58', value: '10:58', hint: 'Safe Quick-Pick (proposal demo)' },
  { label: '11:00 AM', shortLabel: '11:00', value: '11:00', hint: 'Exact 15-min cutoff' },
  { label: '11:02 AM', shortLabel: '11:02', value: '11:02', hint: 'After cutoff (blocked)' },
];

export function ClockProvider({ children }: { children: React.ReactNode }) {
  const [simulatedTime, setSimulatedTimeState] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'LIVE') return null;
      if (saved && /^\d{2}:\d{2}$/.test(saved)) return saved;
      // Default to 10:58 AM demo clock on first load so BreakClock 11:15 wave works anytime of day
      return '10:58';
    } catch {
      return '10:58';
    }
  });

  const setSimulatedTime = (hhmm: string | null) => {
    setSimulatedTimeState(hhmm);
    try {
      localStorage.setItem(STORAGE_KEY, hhmm ?? 'LIVE');
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    const onKey = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setSimulatedTimeState(e.newValue === 'LIVE' ? null : e.newValue);
      }
    };
    window.addEventListener('storage', onKey);
    return () => window.removeEventListener('storage', onKey);
  }, []);

  const isSimulated = simulatedTime !== null;
  const clockLabel = isSimulated ? `${simulatedTime} SIM` : 'Live IST';
  const queryString = isSimulated ? `at_time=${encodeURIComponent(simulatedTime!)}` : '';

  return (
    <ClockContext.Provider value={{ simulatedTime, setSimulatedTime, clockLabel, isSimulated, queryString }}>
      {children}
    </ClockContext.Provider>
  );
}

export function useClock() {
  const ctx = useContext(ClockContext);
  if (!ctx) throw new Error('useClock must be used inside ClockProvider');
  return ctx;
}
