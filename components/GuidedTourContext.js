// Shares guided-tour launch intent, debug event stream, and inspection hooks across routes.
// Coordinates the /home play button handoff with the /after-hours room tour runner.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { appendDebugLog, createDebugEvent } from './workbench/tourEngine.mjs';

const TOUR_SESSION_KEY = 'afterhours-guided-tour-intent';

const GuidedTourContext = createContext({
  tourRequested: false,
  requestTour: () => {},
  consumeTourRequest: () => false,
  clearTourRequest: () => {},
  debugLog: [],
  emitTourEvent: () => {},
  clearDebugLog: () => {},
  setTourSnapshot: () => {},
});

export const useGuidedTour = () => useContext(GuidedTourContext);

export default function GuidedTourProvider({ children }) {
  const [tourRequested, setTourRequested] = useState(false);
  const tourRequestedRef = useRef(false);
  const [debugLog, setDebugLog] = useState([]);
  const snapshotRef = useRef({ active: false, paused: false, stepId: null });

  const emitTourEvent = useCallback((type, detail = {}) => {
    const entry = createDebugEvent(type, detail);
    setDebugLog(prev => appendDebugLog(prev, entry));
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent(entry.event, { detail: entry }));
      } catch {
        // Ignore CustomEvent dispatch errors in restricted environments.
      }
      if (process.env.NODE_ENV !== 'production' || window.__afterHoursTourDebug) {
        // eslint-disable-next-line no-console
        console.debug(`[AfterHoursTour] ${entry.event}`, detail);
      }
    }
    return entry;
  }, []);

  const setTourSnapshot = useCallback((next) => {
    snapshotRef.current = { ...snapshotRef.current, ...next };
    if (typeof window !== 'undefined') {
      window.__afterHoursTour = {
        ...snapshotRef.current,
        getLog: () => debugLog,
      };
    }
  }, [debugLog]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.__afterHoursTour = {
        ...snapshotRef.current,
        getLog: () => debugLog,
      };
    }
  }, [debugLog]);

  const requestTour = useCallback((source = 'home_play_button') => {
    tourRequestedRef.current = true;
    setTourRequested(true);
    try {
      sessionStorage.setItem(TOUR_SESSION_KEY, JSON.stringify({ requestedAt: Date.now(), source }));
    } catch {
      // Ignore storage errors in private browsing.
    }
    emitTourEvent('requested', { source });
  }, [emitTourEvent]);

  const consumeTourRequest = useCallback(() => {
    let active = tourRequestedRef.current;
    if (!active && typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get('tour') === '1') active = true;
        const stored = sessionStorage.getItem(TOUR_SESSION_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && Date.now() - parsed.requestedAt < 120000) active = true;
        }
      } catch {
        // Ignore parse/storage failures.
      }
    }
    tourRequestedRef.current = false;
    setTourRequested(false);
    try {
      sessionStorage.removeItem(TOUR_SESSION_KEY);
    } catch {
      // Ignore storage errors.
    }
    return active;
  }, []);

  const clearTourRequest = useCallback(() => {
    tourRequestedRef.current = false;
    setTourRequested(false);
    try {
      sessionStorage.removeItem(TOUR_SESSION_KEY);
    } catch {
      // Ignore storage errors.
    }
  }, []);

  const clearDebugLog = useCallback(() => setDebugLog([]), []);

  return (
    <GuidedTourContext.Provider
      value={{
        tourRequested,
        requestTour,
        consumeTourRequest,
        clearTourRequest,
        debugLog,
        emitTourEvent,
        clearDebugLog,
        setTourSnapshot,
      }}
    >
      {children}
    </GuidedTourContext.Provider>
  );
}
