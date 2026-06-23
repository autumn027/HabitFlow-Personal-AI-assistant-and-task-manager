import React, { createContext, useContext, useReducer, useEffect, ReactNode } from 'react';

// --- Types ---
export interface AIMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

export interface PrioritizedTask {
  originalIndex: number;
  name: string;
  score: number;
  reasons: string[];
}

export interface ScheduledReminder {
  id: string;
  taskIndex: number;
  taskName: string;
  time: string; // HH:mm
  days: string[]; // ['Mon', 'Tue', ...]
  enabled: boolean;
}

export interface AppContextState {
  aiApiKey: string;
  aiModel: string;
  aiConversation: AIMessage[];
  prioritizedTasks: PrioritizedTask[];
  lastPrioritizedAt: string | null;
  scheduledReminders: ScheduledReminder[];
}

// --- Actions ---
type AppAction =
  | { type: 'SET_AI_API_KEY'; payload: string }
  | { type: 'SET_AI_MODEL'; payload: string }
  | { type: 'ADD_AI_MESSAGE'; payload: AIMessage }
  | { type: 'CLEAR_AI_CONVERSATION' }
  | { type: 'SET_PRIORITIZED_TASKS'; payload: PrioritizedTask[] }
  | { type: 'CLEAR_PRIORITIZED_TASKS' }
  | { type: 'ADD_REMINDER'; payload: ScheduledReminder }
  | { type: 'REMOVE_REMINDER'; payload: string }
  | { type: 'TOGGLE_REMINDER'; payload: string }
  | { type: 'HYDRATE'; payload: Partial<AppContextState> };

const STORAGE_KEY = 'habitflow-app-context';

const initialState: AppContextState = {
  aiApiKey: '',
  aiModel: 'gemini-2.0-flash',
  aiConversation: [],
  prioritizedTasks: [],
  lastPrioritizedAt: null,
  scheduledReminders: [],
};

function appReducer(state: AppContextState, action: AppAction): AppContextState {
  switch (action.type) {
    case 'SET_AI_API_KEY':
      return { ...state, aiApiKey: action.payload };

    case 'SET_AI_MODEL':
      return { ...state, aiModel: action.payload };

    case 'ADD_AI_MESSAGE':
      return {
        ...state,
        aiConversation: [...state.aiConversation, action.payload],
      };

    case 'CLEAR_AI_CONVERSATION':
      return { ...state, aiConversation: [] };

    case 'SET_PRIORITIZED_TASKS':
      return {
        ...state,
        prioritizedTasks: action.payload,
        lastPrioritizedAt: new Date().toISOString(),
      };

    case 'CLEAR_PRIORITIZED_TASKS':
      return {
        ...state,
        prioritizedTasks: [],
        lastPrioritizedAt: null,
      };

    case 'ADD_REMINDER':
      return {
        ...state,
        scheduledReminders: [...state.scheduledReminders, action.payload],
      };

    case 'REMOVE_REMINDER':
      return {
        ...state,
        scheduledReminders: state.scheduledReminders.filter(r => r.id !== action.payload),
      };

    case 'TOGGLE_REMINDER':
      return {
        ...state,
        scheduledReminders: state.scheduledReminders.map(r =>
          r.id === action.payload ? { ...r, enabled: !r.enabled } : r
        ),
      };

    case 'HYDRATE':
      return { ...state, ...action.payload };

    default:
      return state;
  }
}

// --- Context ---
interface AppContextValue {
  state: AppContextState;
  dispatch: React.Dispatch<AppAction>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

// --- Provider ---
export function AppContextProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(appReducer, initialState);

  // Hydrate from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        dispatch({ type: 'HYDRATE', payload: parsed });
      }
    } catch (e) {
      console.error('Error hydrating AppContext from localStorage', e);
    }
  }, []);

  // Persist to localStorage on every state change
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('Error persisting AppContext to localStorage', e);
    }
  }, [state]);

  return (
    <AppContext.Provider value={{ state, dispatch }}>
      {children}
    </AppContext.Provider>
  );
}

// --- Hook ---
export function useAppContext(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useAppContext must be used within an AppContextProvider');
  }
  return context;
}
