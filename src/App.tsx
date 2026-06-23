import { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ChevronLeft, 
  ChevronRight, 
  CheckCircle2, 
  Circle, 
  Settings, 
  Trophy,
  Calendar as CalendarIcon,
  X,
  Plus,
  Trash2,
  Sparkles,
  Crown,
  Sun,
  Moon,
  GraduationCap,
  Linkedin,
  ExternalLink,
  User,
  Cloud,
  RefreshCw,
  LogOut,
  AlertCircle,
  GripVertical,
  ChevronUp,
  ChevronDown,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  Bot,
  KeyRound,
  CheckCircle,
  Loader2
} from 'lucide-react';
import confetti from 'canvas-confetti';

import { HabitHistory, HabitTask } from './types';
import { formatDate, getDaysInMonth, getFirstDayOfMonth } from './utils/dateHelpers';
import { audioEngine } from './utils/audio';
import Companion from './components/Companion';
import { googleDriveService } from './utils/googleDriveService';
import { useAppContext } from './context/AppContext';
import AIAssistant from './components/AIAssistant';
import { extractTasksFromText } from './utils/aiTaskExtractor';

// Dashboard and achievement service imports
import Dashboard from './components/Dashboard';
import { calculateStatsAndMilestones, MILESTONES, Milestone } from './utils/achievementService';

export default function App() {
  // --- Global Context for AI/Prioritization features ---
  const { state: appState, dispatch: appDispatch } = useAppContext();

  // AI API Key settings UI state
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [apiKeyInput, setApiKeyInput] = useState<string>('');
  const [selectedModel, setSelectedModel] = useState<string>('gemini-2.0-flash');
  const [apiKeyTestStatus, setApiKeyTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [apiKeyTestMessage, setApiKeyTestMessage] = useState<string>('');

  // Smart Task Add State
  const [smartTaskInput, setSmartTaskInput] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);

  // --- State Management ---
  const [hasStarted, setHasStarted] = useState<boolean>(false);
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [lightCompanion, setLightCompanion] = useState<'auto' | 'white_cat' | 'black_witch_cat' | 'wise_owl' | 'dog_expedition' | 'mighty_lion'>('auto');
  const [darkCompanion, setDarkCompanion] = useState<'auto' | 'white_cat' | 'black_witch_cat' | 'wise_owl' | 'dog_expedition' | 'mighty_lion'>('auto');
  const [syncCompanions, setSyncCompanions] = useState<boolean>(false);
  const companionType = darkMode ? darkCompanion : lightCompanion;
  
  // Dashboard & UX Customization States
  const [currentView, setCurrentView] = useState<'tracker' | 'dashboard' | 'assistant'>('tracker');
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const [monthlyGoal, setMonthlyGoal] = useState<number>(60);
  const [unlockedMilestones, setUnlockedMilestones] = useState<string[]>([]);
  const [activeMilestoneCelebration, setActiveMilestoneCelebration] = useState<Milestone | null>(null);

  // Start with 3 tasks for 1st use, as requested, utilizing new HabitTask structures
  const [tasks, setTasks] = useState<HabitTask[]>([
    { name: "Morning Meditation", type: "evergreen" }, 
    { name: "Drink 2L Water", type: "evergreen" }, 
    { name: "Exercise 30 mins", type: "evergreen" }
  ]);
  
  const [selectedDate, setSelectedDate] = useState<string>(formatDate(new Date()));
  const [history, setHistory] = useState<HabitHistory>({});
  const [viewDate, setViewDate] = useState<Date>(new Date()); // For Calendar Navigation
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [showCelebration, setShowCelebration] = useState<boolean>(false);
  const [showDevInfo, setShowDevInfo] = useState<boolean>(false);
  const [isRecentlyCompleted, setIsRecentlyCompleted] = useState<boolean>(false);
  const [companionAction, setCompanionAction] = useState<{ type: 'check' | 'uncheck' | 'complete_all'; timestamp: number } | null>(null);

  // --- Google Drive State Integration & Subscription ---
  const [driveState, setDriveState] = useState(() => googleDriveService.getState());
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  useEffect(() => {
    // Initialize google auth listener
    googleDriveService.init();

    // Subscribe to state changes and sync component state reactively
    const unsubscribe = googleDriveService.subscribe((state) => {
      setDriveState(state);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // Manual Backup Action
  const handleCloudBackup = async () => {
    setSyncFeedback({ type: 'info', message: 'Saving tasks and progress to Google Drive...' });
    const payload = {
      tasks,
      history,
      hasStarted,
      companionType,
      lightCompanion,
      darkCompanion,
      syncCompanions,
      monthlyGoal,
      updatedAt: new Date().toISOString()
    };
    const success = await googleDriveService.saveToDrive(payload);
    if (success) {
      setSyncFeedback({ type: 'success', message: 'History backup successfully saved to Google Drive!' });
    } else {
      const currentErr = googleDriveService.getState().error || 'Failed to save file. Check details.';
      setSyncFeedback({ type: 'error', message: `Backup failed: ${currentErr}` });
    }
    setTimeout(() => setSyncFeedback(null), 5000);
  };

  // --- Migration and Visibility Helpers ---
  const migrateTasksList = (list: any[]): HabitTask[] => {
    if (!list || !Array.isArray(list)) return [];
    return list.map((t) => {
      if (typeof t === 'string') {
        return { name: t, type: 'evergreen' };
      }
      return {
        name: t.name || 'Unnamed Habit',
        type: t.type || 'evergreen',
        endDate: t.endDate,
        category: t.category,
        colorCode: t.colorCode
      };
    });
  };

  const getVisibleTasksForDate = useCallback((dateStr: string) => {
    return tasks.map((task, originalIndex) => ({ ...task, originalIndex }))
      .filter(({ type, endDate, originalIndex }) => {
        if (type === 'evergreen') return true;
        
        if (endDate && dateStr > endDate) {
          return false;
        }
        
        if (type === 'target_quest') {
          const completionDate = Object.keys(history).find(d => history[d]?.includes(originalIndex));
          if (completionDate) {
            return dateStr === completionDate;
          }
        }
        
        return true;
      });
  }, [tasks, history]);

  const visibleTasksForSelectedDate = useMemo(() => {
    return getVisibleTasksForDate(selectedDate);
  }, [selectedDate, getVisibleTasksForDate]);

  // Manual Restore Action
  const handleCloudRestore = async () => {
    const confirmRestore = window.confirm(
      "Are you sure you want to load data from Google Drive? This will replace your local routines and history records with the backup file."
    );
    if (!confirmRestore) return;

    setSyncFeedback({ type: 'info', message: 'Fetching file from Google Drive...' });
    const data = await googleDriveService.loadFromDrive();
    if (data) {
      if (Array.isArray(data.tasks)) setTasks(migrateTasksList(data.tasks));
      if (data.history) setHistory(data.history);
      if (typeof data.hasStarted === 'boolean') setHasStarted(data.hasStarted);
      if (typeof data.syncCompanions === 'boolean') {
        setSyncCompanions(data.syncCompanions);
      }
      
      const validCompanions = ['auto', 'white_cat', 'black_witch_cat', 'wise_owl', 'dog_expedition', 'mighty_lion'];
      
      if (data.lightCompanion && validCompanions.includes(data.lightCompanion)) {
        setLightCompanion(data.lightCompanion);
      } else if (data.companionType && validCompanions.includes(data.companionType)) {
        setLightCompanion(data.companionType);
      }
      
      if (data.darkCompanion && validCompanions.includes(data.darkCompanion)) {
        setDarkCompanion(data.darkCompanion);
      } else if (data.companionType && validCompanions.includes(data.companionType)) {
        setDarkCompanion(data.companionType);
      }
      
      if (typeof data.monthlyGoal === 'number' && data.monthlyGoal > 0) setMonthlyGoal(data.monthlyGoal);
      
      setSyncFeedback({ type: 'success', message: 'Backup successfully loaded! Local state updated.' });
      audioEngine?.playSuccessChime?.();
    } else {
      const currentErr = googleDriveService.getState().error || 'No backup found under Google Drive.';
      setSyncFeedback({ type: 'error', message: `Restore failed: ${currentErr}` });
    }
    setTimeout(() => setSyncFeedback(null), 5000);
  };

  const handleGoogleLogin = async () => {
    try {
      await googleDriveService.signIn();
      setSyncFeedback({ type: 'success', message: 'Successfully signed in with Google! You can now write and restore progress.' });
      setTimeout(() => setSyncFeedback(null), 5000);
    } catch (err: any) {
      setSyncFeedback({ type: 'error', message: err.message || 'Login cancelled.' });
      setTimeout(() => setSyncFeedback(null), 5000);
    }
  };

  const handleGoogleLogout = async () => {
    await googleDriveService.signOut();
    setSyncFeedback({ type: 'info', message: 'Signed out of Google session.' });
    setTimeout(() => setSyncFeedback(null), 4000);
  };

  // --- Daily Completion Percentage for Shih Tzu Happiness ---
  const currentDateCompletionPercentage = useMemo(() => {
    const visibleCount = visibleTasksForSelectedDate.length;
    if (visibleCount === 0) return 100;
    const currentDayHistory = history[selectedDate] || [];
    const visibleCompletions = currentDayHistory.filter(idx => 
      visibleTasksForSelectedDate.some(vt => vt.originalIndex === idx)
    );
    return Math.min(100, Math.round((visibleCompletions.length / visibleCount) * 100));
  }, [history, selectedDate, visibleTasksForSelectedDate]);

  // --- Streaks Calculator ---
  const currentStreak = useMemo(() => {
    let streakCount = 0;
    const checkDate = new Date();
    const todayStr = formatDate(checkDate);
    
    const isDayComplete = (dateStr: string) => {
      const visibleTasks = getVisibleTasksForDate(dateStr);
      if (visibleTasks.length === 0) return false;
      const dayHistory = history[dateStr] || [];
      const completedVisible = dayHistory.filter(idx => 
        visibleTasks.some(vt => vt.originalIndex === idx)
      );
      return completedVisible.length === visibleTasks.length;
    };

    const isTodayComplete = isDayComplete(todayStr);

    // Start checking backwards
    let currentCheck = new Date();
    if (!isTodayComplete) {
      currentCheck.setDate(currentCheck.getDate() - 1);
    }

    while (true) {
      const checkStr = formatDate(currentCheck);
      if (isDayComplete(checkStr)) {
        streakCount++;
        currentCheck.setDate(currentCheck.getDate() - 1);
      } else {
        break;
      }
    }
    return streakCount;
  }, [history, getVisibleTasksForDate]);

  // --- Local Storage Logic ---
  useEffect(() => {
    try {
      const savedData = localStorage.getItem('habit-tracker-data');
      if (savedData) {
        const { 
          tasks: savedTasks, 
          history: savedHistory, 
          hasStarted: savedStarted, 
          darkMode: savedDarkMode,
          companionType: savedCompanionType,
          lightCompanion: savedLightCompanion,
          darkCompanion: savedDarkCompanion,
          syncCompanions: savedSyncCompanions,
          soundMuted: savedSoundMuted,
          unlockedMilestones: savedUnlocked,
          currentView: savedView,
          monthlyGoal: savedMonthlyGoal
        } = JSON.parse(savedData);
        if (Array.isArray(savedTasks) && savedTasks.length >= 1 && savedTasks.length <= 10) {
          setTasks(migrateTasksList(savedTasks));
        }
        if (savedHistory && typeof savedHistory === 'object') {
          setHistory(savedHistory);
        }
        if (typeof savedStarted === 'boolean') {
          setHasStarted(savedStarted);
        }
        if (typeof savedDarkMode === 'boolean') {
          setDarkMode(savedDarkMode);
        }
        
        if (typeof savedSyncCompanions === 'boolean') {
          setSyncCompanions(savedSyncCompanions);
        }

        const validCompanions = ['auto', 'white_cat', 'black_witch_cat', 'wise_owl', 'dog_expedition', 'mighty_lion'];

        if (savedLightCompanion && validCompanions.includes(savedLightCompanion)) {
          setLightCompanion(savedLightCompanion as any);
        } else if (savedCompanionType && validCompanions.includes(savedCompanionType)) {
          setLightCompanion(savedCompanionType as any);
        }

        if (savedDarkCompanion && validCompanions.includes(savedDarkCompanion)) {
          setDarkCompanion(savedDarkCompanion as any);
        } else if (savedCompanionType && validCompanions.includes(savedCompanionType)) {
          setDarkCompanion(savedCompanionType as any);
        }
        if (typeof savedSoundMuted === 'boolean') {
          setSoundMuted(savedSoundMuted);
          audioEngine.setMuted(savedSoundMuted);
        }
        if (typeof savedMonthlyGoal === 'number' && savedMonthlyGoal > 0) {
          setMonthlyGoal(savedMonthlyGoal);
        }
        if (Array.isArray(savedUnlocked)) {
          setUnlockedMilestones(savedUnlocked);
        } else if (savedHistory) {
          // Fallback check to avoid empty unlock lists if user has records
          const stats = calculateStatsAndMilestones(savedHistory, migrateTasksList(savedTasks || tasks));
          setUnlockedMilestones(stats.unlockedList);
        }
        if (savedView === 'tracker' || savedView === 'dashboard' || savedView === 'assistant') {
          setCurrentView(savedView);
        }
      }
    } catch (e) {
      console.error("Error reading habit data from localStorage", e);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('habit-tracker-data', JSON.stringify({ 
      tasks, 
      history, 
      hasStarted, 
      darkMode, 
      companionType,
      lightCompanion,
      darkCompanion,
      syncCompanions,
      soundMuted,
      unlockedMilestones,
      currentView,
      monthlyGoal
    }));
  }, [tasks, history, hasStarted, darkMode, companionType, lightCompanion, darkCompanion, syncCompanions, soundMuted, unlockedMilestones, currentView, monthlyGoal]);

  // Hook state to service
  useEffect(() => {
    audioEngine.setMuted(soundMuted);
  }, [soundMuted]);

  // Sync local API key input with context value
  useEffect(() => {
    if (appState.aiApiKey && !apiKeyInput) {
      setApiKeyInput(appState.aiApiKey);
    }
  }, [appState.aiApiKey]);

  // --- Check for newly unlocked milestones ---
  const checkMilestoneUnlocks = (currentHistory: HabitHistory) => {
    // Only check if we are in started view to avoid popups on startup load
    if (!hasStarted) return;
    const stats = calculateStatsAndMilestones(currentHistory, tasks);
    const newUnlocked = stats.unlockedList;
    
    // Find if there is any milestone in newUnlocked that is not in the existing unlockedMilestones
    const newlyEarned = newUnlocked.filter(id => !unlockedMilestones.includes(id));
    
    if (newlyEarned.length > 0) {
      // Pick the first newly earned achievement
      const achievedId = newlyEarned[0];
      const milestone = MILESTONES.find(m => m.id === achievedId);
      if (milestone) {
        // Trigger celebration modal
        setActiveMilestoneCelebration(milestone);
        audioEngine.playLevelUpSound();
        
        // Massive celebratory fireworks
        confetti({
          particleCount: 180,
          spread: 85,
          origin: { y: 0.45 },
          colors: ['#10b981', '#06b6d4', '#eab308', '#ec4899', '#6366f1']
        });
      }
      setUnlockedMilestones(newUnlocked);
    }
  };

  // --- Logic Handlers ---
  const toggleTask = (taskIndex: number) => {
    const currentDayHistory = history[selectedDate] || [];
    const isChecking = !currentDayHistory.includes(taskIndex);
    let newDayHistory: number[];

    if (currentDayHistory.includes(taskIndex)) {
      newDayHistory = currentDayHistory.filter(i => i !== taskIndex);
    } else {
      newDayHistory = [...currentDayHistory, taskIndex];
    }

    const updatedHistory = { ...history, [selectedDate]: newDayHistory };
    setHistory(updatedHistory);

    // Audio check pop or damp uncheck bong depending on state
    if (isChecking) {
      audioEngine.playCheckPop();
    } else {
      audioEngine.playUncheckBong();
    }

    const visibleCount = visibleTasksForSelectedDate.length;
    const visibleCompletions = newDayHistory.filter(idx => 
      visibleTasksForSelectedDate.some(vt => vt.originalIndex === idx)
    );
    const isAllVisibleCompleted = visibleCount > 0 && visibleCompletions.length === visibleCount;

    // Companion dialogue trigger
    if (isChecking) {
      if (isAllVisibleCompleted) {
        setCompanionAction({ type: 'complete_all', timestamp: Date.now() });
      } else {
        setCompanionAction({ type: 'check', timestamp: Date.now() });
      }
    } else {
      setCompanionAction({ type: 'uncheck', timestamp: Date.now() });
    }

    // Celebration Trigger: If all current tasks are completed
    if (isChecking && isAllVisibleCompleted) {
      audioEngine.playSuccessChime();
      triggerCelebration();
    }

    // Interactive milestone unlock verifier
    checkMilestoneUnlocks(updatedHistory);
  };

  const triggerCelebration = () => {
    setShowCelebration(true);
    setIsRecentlyCompleted(true);
    confetti({
      particleCount: 150,
      spread: 70,
      origin: { y: 0.6 },
      colors: darkMode ? ['#22d3ee', '#a78bfa', '#f59e0b'] : ['#3b82f6', '#10b981', '#f59e0b']
    });
    
    // Clear overlay celebration
    setTimeout(() => {
      setShowCelebration(false);
    }, 3000);

    // Turn off active container pulse after exactly 2 seconds
    setTimeout(() => {
      setIsRecentlyCompleted(false);
    }, 2000);
  };

  // --- Settings Handlers ---
  const moveTask = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === tasks.length - 1) return;
    
    const partnerIndex = direction === 'up' ? index - 1 : index + 1;
    const reordered = [...tasks];
    const temp = reordered[index];
    reordered[index] = reordered[partnerIndex];
    reordered[partnerIndex] = temp;
    setTasks(reordered);

    // Map history indices so completions correspond correctly to swapped habits
    const updatedHistory: HabitHistory = {};
    Object.keys(history).forEach((dateStr) => {
      const dayHistory = history[dateStr] || [];
      const newDayHistory = dayHistory.map((idx) => {
        if (idx === index) return partnerIndex;
        if (idx === partnerIndex) return index;
        return idx;
      });
      updatedHistory[dateStr] = newDayHistory;
    });
    setHistory(updatedHistory);
    audioEngine.playCheckPop();
  };

  const removeTaskInSettings = (indexToRemove: number) => {
    if (tasks.length <= 1) return; // Must keep at least one habit
    
    // Update tasks
    const newTasks = tasks.filter((_, idx) => idx !== indexToRemove);
    setTasks(newTasks);

    // Shift indexes in history map to prevent wrong tasks from staying finished
    const updatedHistory: HabitHistory = {};
    Object.keys(history).forEach((dateStr) => {
      const dayHistory = history[dateStr] || [];
      const newDayHistory = dayHistory
        .filter((idx) => idx !== indexToRemove)
        .map((idx) => (idx > indexToRemove ? idx - 1 : idx));
      updatedHistory[dateStr] = newDayHistory;
    });
    setHistory(updatedHistory);
  };

  const addTaskInSettings = () => {
    if (tasks.length >= 10) return;
    setTasks([...tasks, { name: `New Habit ${tasks.length + 1}`, type: "evergreen" }]);
  };

  const handleSmartAdd = async (e?: any) => {
    if (e) e.preventDefault();
    if (!smartTaskInput.trim()) return;
    
    if (!appState.aiApiKey) {
      setSyncFeedback({ type: 'error', message: 'Please set your Gemini API Key in Settings first.' });
      setTimeout(() => setSyncFeedback(null), 4000);
      return;
    }

    setIsExtracting(true);
    try {
      const extractedTasks = await extractTasksFromText(
        smartTaskInput,
        appState.aiApiKey,
        appState.aiModel
      );
      
      setTasks(prevTasks => [...prevTasks, ...extractedTasks]);
      setSmartTaskInput('');
      setSyncFeedback({ type: 'success', message: `Added ${extractedTasks.length} task(s) successfully!` });
      setTimeout(() => setSyncFeedback(null), 3000);
    } catch (err: any) {
      setSyncFeedback({ type: 'error', message: `Failed to extract: ${err.message}` });
      setTimeout(() => setSyncFeedback(null), 4000);
    } finally {
      setIsExtracting(false);
    }
  };

  // --- Calendar Month Navigation ---
  const handlePrevMonth = () => {
    setViewDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setViewDate(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  // --- Calendar Rendering Logic ---
  const days = useMemo(() => {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const daysCount = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);
    const dayArray: (Date | null)[] = [];

    // Padding for start of month
    for (let i = 0; i < firstDay; i++) {
      dayArray.push(null);
    }
    // Actual days
    for (let d = 1; d <= daysCount; d++) {
      dayArray.push(new Date(year, month, d));
    }
    return dayArray;
  }, [viewDate]);

  return (
    <div id="content-layout" className={`min-h-screen font-sans selection:bg-blue-100 selection:text-blue-800 transition-colors duration-300 ${
      darkMode 
        ? 'bg-slate-950 text-slate-100 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900 via-slate-950 to-neutral-950' 
        : 'bg-slate-50 text-slate-900'
    }`}>
      
      <AnimatePresence mode="wait">
        {!hasStarted ? (
          /* Landing Screen */
          <motion.div 
            key="landing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={`fixed inset-0 flex items-center justify-center p-4 z-45 transition-colors duration-300 ${
              darkMode ? 'bg-slate-950' : 'bg-slate-50'
            }`}
          >
            {/* Decorative Grid Background Accent */}
            <div className={`absolute inset-0 bg-[linear-gradient(to_right,#e2e8f0_1px,transparent_1px),linear-gradient(to_bottom,#e2e8f0_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_50%,#000_70%,transparent_100%)] opacity-60 pointer-events-none ${
              darkMode ? 'opacity-15 invert' : 'opacity-60'
            }`} />
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.5, ease: "easeOut" }}
              className={`relative max-w-lg w-full rounded-[32px] p-8 md:p-12 text-center z-10 overflow-hidden border ${
                darkMode 
                  ? 'bg-slate-900/90 border-slate-800 shadow-[0_24px_60px_rgba(0,0,0,0.6)] shadow-cyan-500/10' 
                  : 'bg-white border-slate-100 shadow-[0_24px_60px_rgba(148,163,184,0.18)]'
              }`}
            >
              {/* Distinctive Top Line Accent */}
              <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-cyan-400 via-indigo-500 to-amber-400 animate-[pulse_3s_infinite]" />
              
              {/* Dark mode switcher on landing page */}
              <div className="absolute top-6 right-6">
                <button 
                  id="btn-landing-toggle-theme"
                  onClick={() => setDarkMode(!darkMode)}
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
                    darkMode 
                      ? 'bg-slate-850 border-slate-800 text-yellow-400 hover:bg-slate-800' 
                      : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                  }`}
                  aria-label="Toggle Theme"
                >
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>

              <div className="mb-6 flex justify-center">
                <div id="landing-icon-container" className={`w-16 h-16 rounded-2xl flex items-center justify-center border shadow-sm ${
                  darkMode ? 'bg-indigo-950/50 border-indigo-900' : 'bg-blue-50 border-blue-100'
                }`}>
                  <Sparkles className={`w-8 h-8 animate-[pulse_2s_infinite] ${
                    darkMode ? 'text-indigo-400 drop-shadow-[0_0_8px_rgba(129,140,248,0.8)]' : 'text-blue-500'
                  }`} />
                </div>
              </div>

              <h1 id="landing-title" className={`text-4xl md:text-5xl font-black tracking-tight leading-none mb-4 lowercase transition-all ${
                darkMode 
                  ? 'text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-blue-400 to-indigo-400 drop-shadow-[0_0_15px_rgba(34,211,238,0.5)]' 
                  : 'text-slate-800'
              }`}>
                let's get to work
              </h1>
              
              <p id="landing-subtitle" className={`font-medium text-sm md:text-base mb-8 max-w-sm mx-auto leading-relaxed ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}>
                Welcome to <span className={darkMode ? "text-cyan-400" : "text-slate-850 font-semibold"}>HabitFlow</span>. Track habits, unlock neon milestones, and master your routines.
              </p>

              <motion.button
                id="btn-enter-app"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => setHasStarted(true)}
                className={`w-full text-base font-bold py-4 rounded-2xl transition-all cursor-pointer select-none border ${
                  darkMode 
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-[0_4px_20px_rgba(34,211,238,0.25)] border-transparent' 
                    : 'bg-slate-800 hover:bg-slate-900 text-white shadow-lg shadow-slate-800/15 border-slate-700'
                }`}
              >
                Enter Habit Flow
              </motion.button>

              {/* Google Drive Connection Row on Home Page */}
              <div className="mt-5 border-t border-dashed border-slate-200/40 dark:border-slate-800/80 pt-4">
                {syncFeedback && (
                  <div className={`p-2.5 mb-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    syncFeedback.type === 'success' 
                      ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' 
                      : syncFeedback.type === 'error'
                      ? 'bg-red-500/10 border border-red-500/20 text-red-400'
                      : 'bg-indigo-500/10 border border-indigo-500/20 text-indigo-400'
                  }`}>
                    {syncFeedback.type === 'error' ? <AlertCircle className="w-3.5 h-3.5" /> : null}
                    <span>{syncFeedback.message}</span>
                  </div>
                )}

                {!driveState.isLoggedIn ? (
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    id="btn-landing-google-signin"
                    className={`w-full flex items-center justify-center gap-2.5 px-4 py-3 border rounded-2xl transition-all cursor-pointer font-bold text-xs md:text-sm hover:shadow-md active:scale-[0.98] ${
                      darkMode
                        ? 'bg-slate-850 hover:bg-slate-800 border-slate-700 text-slate-200'
                        : 'bg-white hover:bg-slate-50 border-slate-250 text-slate-700 shadow-sm'
                    }`}
                  >
                    <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-4 h-4 shrink-0 block">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                    </svg>
                    <span>Back up on Google Drive</span>
                  </button>
                ) : (
                  <div className={`p-2.5 rounded-2xl border flex items-center justify-between ${
                    darkMode ? 'bg-slate-850/60 border-slate-800' : 'bg-slate-50 border-slate-150'
                  }`}>
                    <div className="flex items-center gap-2 min-w-0 text-left">
                      {driveState.userProfile?.photoURL ? (
                        <img 
                          src={driveState.userProfile.photoURL} 
                          alt="Google profile" 
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-full border border-slate-300"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-[10px] font-bold">
                          <User className="w-3 h-3" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <span className={`block text-[11px] font-bold truncate ${darkMode ? 'text-slate-200' : 'text-slate-850'}`}>
                          Connected: {driveState.userProfile?.displayName || 'Active Member'}
                        </span>
                        <span className="block text-[9px] text-slate-400 truncate">
                          Drive auto-sync active
                        </span>
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        id="btn-landing-google-signout"
                        onClick={handleGoogleLogout}
                        title="Sign out from Google Session"
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer text-[10px] font-bold flex items-center gap-1 ${
                          darkMode ? 'hover:bg-slate-800 text-slate-400 hover:text-red-400' : 'hover:bg-slate-200 text-slate-500 hover:text-red-600'
                        }`}
                      >
                        <LogOut className="w-3 h-3" />
                        <span className="hidden sm:inline text-[9px]">Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        ) : (
          /* Main Workspace Flow */
          <motion.div 
            key="dashboard"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4 }}
            className="p-4 md:p-8 pt-16 md:pt-20"
          >
            <div className="max-w-6xl mx-auto">
              
              {/* Header with relative container for absolute positioning of top-center Shih Tzu companion */}
              <header id="app-header" className="flex flex-col sm:flex-row justify-between items-center gap-4 mb-8 relative">
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className={`text-3xl font-extrabold tracking-tight transition-all duration-300 ${
                      darkMode 
                        ? 'text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-indigo-400 drop-shadow-[0_0_10px_rgba(34,211,238,0.6)]' 
                        : 'text-slate-800'
                    }`}>HabitFlow</h1>
                    <span id="streak-badge" className={`text-xs font-bold px-2.5 py-1 rounded-md border flex items-center gap-1 transition-all duration-300 ${
                      darkMode 
                        ? 'bg-amber-950/40 text-amber-400 border-amber-800/60 shadow-[0_0_8px_rgba(245,158,11,0.25)]' 
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      Streaks 🔥: {currentStreak}
                    </span>
                  </div>
                  <p className={`font-medium text-xs md:text-sm mt-0.5 ${
                    darkMode ? 'text-slate-400' : 'text-slate-500'
                  }`}>Track your consistency, master your life.</p>
                </div>

                {/* Standalone Companion centrally aligned (Cat for light theme, Owl for dark theme, or custom chosen partner) */}
                <div id="companion-positioner" className="sm:absolute sm:left-1/2 sm:-translate-x-1/2 sm:top-[-20.5px] z-20">
                  <Companion 
                    tasksCompleted={history[selectedDate]?.length || 0} 
                    totalTasks={tasks.length} 
                    theme={darkMode ? 'dark' : 'light'} 
                    companionType={companionType}
                    companionAction={companionAction}
                  />
                </div>

                <div className="flex gap-2 items-center">
                  {/* About Dev Dropdown Component */}
                  <div className="relative">
                    <button 
                      id="btn-dev-info-toggle"
                      onClick={() => setShowDevInfo(!showDevInfo)}
                      className={`px-3.5 py-2.5 text-sm font-semibold rounded-2xl shadow-sm border transition-all cursor-pointer flex items-center gap-1.5 ${
                        darkMode 
                          ? 'bg-slate-900 border-slate-800 text-indigo-400 hover:text-indigo-300 hover:bg-slate-850' 
                          : 'bg-white border-slate-200 text-slate-600 hover:text-slate-50 hover:text-slate-800'
                      }`}
                      aria-label="About Developer"
                    >
                      <User className="w-4 h-4 text-indigo-400" />
                      <span className="hidden sm:inline">About Dev</span>
                    </button>
                  </div>

                  <button 
                    id="btn-return-landing"
                    onClick={() => setHasStarted(false)}
                    className={`px-4 py-2 text-sm font-semibold rounded-2xl shadow-sm border transition-all cursor-pointer ${
                      darkMode 
                        ? 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-850 hover:text-white' 
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                    }`}
                  >
                    Home
                  </button>
                  <button 
                    id="btn-header-toggle-dark"
                    onClick={() => setDarkMode(!darkMode)}
                    className={`p-3 rounded-2xl border shadow-sm hover:shadow transition-all cursor-pointer ${
                      darkMode 
                        ? 'bg-slate-900 border-slate-800 text-yellow-400 hover:text-yellow-300 hover:bg-slate-800' 
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-800'
                    }`}
                    aria-label="Toggle Theme"
                  >
                    {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
                  </button>
                  <button 
                    id="btn-settings-open"
                    onClick={() => setShowSettings(true)}
                    aria-label="Settings"
                    className={`p-3 rounded-2xl shadow-sm hover:shadow transition-all border cursor-pointer ${
                      darkMode 
                        ? 'bg-slate-900 border-slate-800 text-indigo-400 hover:text-indigo-300 hover:bg-slate-850' 
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Settings className="w-5 h-5" />
                  </button>
                </div>
              </header>

              {/* View Switcher Segmented Tabs Option */}
              <div id="nav-segmented-tabs" className="flex justify-center mb-8 select-none">
                <div className={`p-1 rounded-2xl border flex gap-1 ${
                  darkMode ? 'bg-slate-900/50 border-slate-800' : 'bg-white border-slate-200/60 shadow-sm'
                }`}>
                  <button
                    type="button"
                    id="tab-view-tracker"
                    onClick={() => {
                      setCurrentView('tracker');
                      audioEngine.playCheckPop();
                    }}
                    className={`px-5 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                      currentView === 'tracker'
                        ? darkMode
                          ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black shadow-[0_0_12px_rgba(34,211,238,0.25)]'
                          : 'bg-slate-800 text-white shadow-md'
                        : darkMode
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 animate-pulse" />
                    <span>Daily Tracker</span>
                  </button>
                  <button
                    type="button"
                    id="tab-view-dashboard"
                    onClick={() => {
                      setCurrentView('dashboard');
                      audioEngine.playCheckPop();
                    }}
                    className={`px-5 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                      currentView === 'dashboard'
                        ? darkMode
                          ? 'bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black shadow-[0_0_12px_rgba(34,211,238,0.25)]'
                          : 'bg-slate-800 text-white shadow-md'
                        : darkMode
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    <span>Consistency Hub</span>
                  </button>
                  <button
                    type="button"
                    id="tab-view-assistant"
                    onClick={() => {
                      setCurrentView('assistant');
                      audioEngine.playCheckPop();
                    }}
                    className={`px-5 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-1.5 transition-all cursor-pointer relative ${
                      currentView === 'assistant'
                        ? darkMode
                          ? 'bg-gradient-to-r from-violet-500 to-cyan-400 text-slate-950 font-black shadow-[0_0_12px_rgba(139,92,246,0.25)]'
                          : 'bg-slate-800 text-white shadow-md'
                        : darkMode
                          ? 'text-slate-400 hover:text-slate-200'
                          : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>AI Assistant</span>
                    {appState.aiConversation.length > 0 && currentView !== 'assistant' && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-violet-500 rounded-full animate-pulse border-2 border-white dark:border-slate-900" />
                    )}
                  </button>
                </div>
              </div>

              {/* 
                CRITICAL FIX (Issue #2): All views are always mounted but hidden via display.
                This prevents the AI Assistant from losing conversation context on tab switch.
                Previously used conditional rendering which unmounted/remounted components.
              */}

              {/* Dashboard View */}
              <div style={{ display: currentView === 'dashboard' ? 'block' : 'none' }}>
                <Dashboard
                  history={history}
                  tasks={tasks}
                  darkMode={darkMode}
                  soundMuted={soundMuted}
                  monthlyGoal={monthlyGoal}
                  onToggleSound={() => setSoundMuted(!soundMuted)}
                  onBackToTracker={() => setCurrentView('tracker')}
                />
              </div>

              {/* AI Assistant View */}
              <div style={{ display: currentView === 'assistant' ? 'block' : 'none' }}>
                <AIAssistant 
                  darkMode={darkMode} 
                  tasks={tasks} 
                  history={history} 
                  currentStreak={calculateStatsAndMilestones(history, tasks).longestStreak}
                  isVisible={currentView === 'assistant'}
                  onTasksAdded={(newTasks) => setTasks(prev => [...prev, ...newTasks])}
                />
              </div>

              {/* Tracker View */}
              <div style={{ display: currentView === 'tracker' ? 'block' : 'none' }}>
                <div id="main-grid" className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                
                {/* Left Column: Calendar */}
                <section id="calendar-section" className={`rounded-3xl p-6 border transition-all duration-300 lg:col-span-7 ${
                  darkMode 
                    ? 'bg-slate-900/40 border-slate-800/80 shadow-[0_12px_40px_rgba(0,0,0,0.5)] shadow-indigo-950/10' 
                    : 'bg-white border-slate-100 shadow-xl shadow-slate-200/60'
                }`}>
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-xl font-bold flex items-center gap-2">
                      <CalendarIcon className={`w-5 h-5 ${darkMode ? 'text-indigo-400' : 'text-blue-500'}`} />
                      <span className={darkMode ? 'text-indigo-200' : 'text-slate-800'}>
                        {viewDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
                      </span>
                    </h2>
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => {
                          const today = new Date();
                          setSelectedDate(formatDate(today));
                          setViewDate(today);
                        }}
                        className={`text-xs px-3 py-1.5 rounded-xl font-bold transition-all border cursor-pointer ${
                          darkMode 
                            ? 'bg-slate-800/80 border-slate-700 text-indigo-300 hover:text-indigo-200 hover:bg-slate-700' 
                            : 'bg-slate-50 border-slate-200 text-blue-600 hover:text-blue-700 hover:bg-slate-100'
                        }`}
                      >
                        Today
                      </button>
                      <div className="flex gap-1 border-l pl-2 dark:border-slate-850 border-slate-150">
                        <button 
                          id="btn-prev-month"
                          onClick={handlePrevMonth} 
                          className={`p-2 rounded-xl transition-colors cursor-pointer ${
                            darkMode ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-100 text-slate-600'
                          }`}
                          aria-label="Previous Month"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button 
                          id="btn-next-month"
                          onClick={handleNextMonth} 
                          className={`p-2 rounded-xl transition-colors cursor-pointer ${
                            darkMode ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-100 text-slate-600'
                          }`}
                          aria-label="Next Month"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-2">
                    {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
                      <div key={d} className={`text-center text-xs font-bold uppercase tracking-wider mb-2 ${
                        darkMode ? 'text-slate-500' : 'text-slate-400'
                      }`}>{d}</div>
                    ))}
                    {days.map((date, i) => {
                      if (!date) return <div key={`empty-${i}`} className="aspect-square" />;
                      const dateStr = formatDate(date);
                      const dayHistory = history[dateStr] || [];
                      
                      const visibleTasksForDate = getVisibleTasksForDate(dateStr);
                      const visibleCount = visibleTasksForDate.length;
                      const completedCount = dayHistory.filter(idx => 
                        visibleTasksForDate.some(vt => vt.originalIndex === idx)
                      ).length;
                      
                      const isSelected = selectedDate === dateStr;
                      const isToday = formatDate(new Date()) === dateStr;
                      const hasGoals = visibleCount > 0;
                      const isFullyCompleted = hasGoals && completedCount === visibleCount;

                      return (
                        <motion.button
                          whileHover={{ scale: 1.05 }}
                          whileTap={{ scale: 0.95 }}
                          key={dateStr}
                          id={`btn-date-${dateStr}`}
                          onClick={() => setSelectedDate(dateStr)}
                          className={`
                            relative aspect-square rounded-2xl flex flex-col items-center justify-between p-1.5 pb-2.5 transition-all border cursor-pointer select-none
                            ${isSelected 
                              ? darkMode 
                                ? 'border-cyan-500 ring-4 ring-cyan-500/10 bg-cyan-950/20 shadow-[0_0_12px_rgba(34,211,238,0.25)]' 
                                : 'border-blue-500 ring-4 ring-blue-100/60 bg-blue-50/20' 
                              : darkMode
                                ? 'border-slate-800'
                                : 'border-slate-100'
                            }
                            ${isToday 
                              ? darkMode 
                                ? 'bg-indigo-950/40 font-bold border-indigo-700/60 text-indigo-300 shadow-[0_0_10px_rgba(99,102,241,0.25)]' 
                                : 'bg-blue-50/50 font-bold border-blue-200 text-blue-700' 
                              : darkMode
                                ? 'bg-slate-900/50 text-slate-300 hover:bg-slate-800/80 shadow-inner'
                                : 'bg-slate-50/80 hover:bg-slate-100'
                            }
                            ${isFullyCompleted 
                              ? darkMode
                                ? 'bg-gradient-to-b from-amber-950/40 via-amber-950/20 to-slate-900 border-amber-500 shadow-[0_0_15px_rgba(245,158,11,0.45)] ring-2 ring-amber-500/20'
                                : 'bg-gradient-to-b from-amber-50 to-amber-100/60 border-amber-400 shadow-[0_3px_10px_rgba(245,158,11,0.2)] ring-2 ring-amber-200/50'
                              : ''
                            } 
                          `}
                        >
                          {/* FLOATING CROWN ICON SIT ELEGANTLY ON TOP FOR COMPLETED DAYS */}
                          {isFullyCompleted && (
                            <div className="absolute -top-[11px] left-1/2 transform -translate-x-1/2 z-10 drop-shadow-[0_2px_4px_rgba(245,158,11,0.5)]">
                              <Crown className="w-5.5 h-5.5 text-amber-400 fill-amber-300 animate-[bounce_3s_infinite]" />
                            </div>
                          )}

                          <span className={`text-xs md:text-sm ${
                            isSelected 
                              ? darkMode ? 'text-cyan-400 font-bold' : 'text-blue-600 font-bold' 
                              : isFullyCompleted
                                ? 'text-amber-500 font-extrabold'
                                : darkMode ? 'text-slate-300' : 'text-slate-700 font-semibold'
                          }`}>{date.getDate()}</span>
                          
                          {/* Visual Progress Indicators (Dots) */}
                          <div className="flex flex-wrap justify-center gap-0.5 mt-1 px-1 max-w-[90%] mx-auto">
                            {visibleTasksForDate.map((vt) => {
                              const isCompleted = dayHistory.includes(vt.originalIndex);
                              return (
                                <div 
                                  key={vt.originalIndex}
                                  className={`w-1.5 h-1.5 rounded-full transition-all duration-200 ${
                                    isCompleted 
                                      ? isFullyCompleted
                                        ? 'bg-amber-400 shadow-[0_0_4px_rgba(245,158,11,0.5)]'
                                        : darkMode 
                                          ? 'bg-cyan-400 shadow-[0_0_5px_rgba(34,211,238,0.8)]' 
                                          : 'bg-emerald-500' 
                                      : darkMode 
                                        ? 'bg-slate-800' 
                                        : 'bg-slate-200'
                                  }`}
                                />
                              );
                            })}
                          </div>
                          
                          {/* Full Completion Gold Inner Halo */}
                          {isFullyCompleted && (
                            <div className="absolute inset-0 rounded-2xl border border-amber-400/30 pointer-events-none" />
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                </section>

                {/* Right Column: Task List */}
                <section id="tasks-section" className="lg:col-span-5 flex flex-col gap-6">
                  <div className={`rounded-3xl p-6 border transition-all duration-300 flex-1 relative ${
                    isRecentlyCompleted
                      ? darkMode
                        ? 'bg-slate-900/60 border-cyan-500 shadow-[0_0_25px_rgba(34,211,238,0.35)] animate-[pulse_1s_infinite]'
                        : 'bg-emerald-50/60 border-emerald-400 shadow-[0_0_25px_rgba(16,185,129,0.25)] animate-[pulse_1s_infinite]'
                      : darkMode 
                        ? 'bg-slate-900/40 border-slate-800/80 shadow-[0_12px_40px_rgba(0,0,0,0.5)] shadow-indigo-950/10' 
                        : 'bg-white border-slate-100 shadow-xl shadow-slate-200/60'
                  }`}>
                    <div className="flex justify-between items-end mb-6">
                      <div>
                        <h2 className={`text-2xl font-bold ${darkMode ? 'text-slate-100' : 'text-slate-800'}`}>Daily Tasks</h2>
                        <p className={`font-medium text-xs md:text-sm mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                          {new Date(selectedDate.replace(/-/g, '/')).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className={`text-3xl font-black ${darkMode ? 'text-cyan-400 drop-shadow-[0_0_10px_rgba(34,211,238,0.6)]' : 'text-blue-600'}`}>
                          {visibleTasksForSelectedDate.filter(vt => history[selectedDate]?.includes(vt.originalIndex)).length}
                        </span>
                        <span className={`font-bold ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>/{visibleTasksForSelectedDate.length}</span>
                      </div>
                    </div>

                    {/* AI Smart Task Input */}
                    <form onSubmit={handleSmartAdd} className={`mb-6 relative flex items-center rounded-2xl border transition-all ${
                      darkMode ? 'bg-slate-900 border-slate-700 focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500 shadow-inner' : 'bg-slate-50 border-slate-200 focus-within:border-indigo-400 focus-within:ring-1 focus-within:ring-indigo-400'
                    }`}>
                      <div className={`absolute left-3 p-1.5 rounded-lg ${darkMode ? 'bg-indigo-950 text-indigo-400' : 'bg-indigo-100 text-indigo-600'}`}>
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        value={smartTaskInput}
                        onChange={(e) => setSmartTaskInput(e.target.value)}
                        placeholder="Type to create... (e.g., 'Finish math assignment by Friday')"
                        className={`w-full py-3.5 pl-12 pr-14 text-sm outline-none bg-transparent font-medium ${
                          darkMode ? 'text-slate-200 placeholder:text-slate-500' : 'text-slate-800 placeholder:text-slate-400'
                        }`}
                        disabled={isExtracting}
                      />
                      <button
                        type="submit"
                        disabled={!smartTaskInput.trim() || isExtracting}
                        className={`absolute right-2 p-2 rounded-xl transition-all font-bold text-xs flex items-center justify-center ${
                          !smartTaskInput.trim() || isExtracting
                            ? 'opacity-50 cursor-not-allowed text-slate-400 bg-transparent'
                            : darkMode
                              ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-[0_0_10px_rgba(79,70,229,0.4)]'
                              : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-200'
                        }`}
                      >
                        {isExtracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                      </button>
                    </form>

                    {/* Progress Bar with neon colors and glows */}
                    <div className={`w-full h-2.5 rounded-full mb-6 overflow-hidden ${
                      darkMode ? 'bg-slate-800' : 'bg-slate-100'
                    }`}>
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{ 
                          width: `${
                            visibleTasksForSelectedDate.length > 0 
                              ? (visibleTasksForSelectedDate.filter(vt => history[selectedDate]?.includes(vt.originalIndex)).length / visibleTasksForSelectedDate.length) * 100 
                              : 0
                          }%` 
                        }}
                        className={`h-full transition-colors duration-500 ${
                          visibleTasksForSelectedDate.length > 0 &&
                          visibleTasksForSelectedDate.filter(vt => history[selectedDate]?.includes(vt.originalIndex)).length === visibleTasksForSelectedDate.length
                            ? 'bg-gradient-to-r from-amber-400 to-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.5)]' 
                            : darkMode 
                              ? 'bg-gradient-to-r from-cyan-450 to-blue-500 shadow-[0_0_10px_rgba(34,211,238,0.5)]'
                              : 'bg-emerald-500'
                        }`}
                      />
                    </div>

                    <div className="space-y-3">
                      {visibleTasksForSelectedDate.length === 0 ? (
                        <div className={`text-center py-8 text-sm font-semibold ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                          No active routines for this day.
                        </div>
                      ) : (
                        visibleTasksForSelectedDate.map(({ name, type, endDate, category, colorCode, originalIndex }) => {
                          const isDone = history[selectedDate]?.includes(originalIndex);
                          
                          // Use the custom colorCode if present, otherwise fallback based on type
                          const defaultColor = type === 'target_quest' ? 'rose' : type === 'daily_sprint' ? 'blue' : 'slate';
                          const themeColor = colorCode || defaultColor;

                          let cardBg = '';
                          let cardBorder = '';
                          let textStyle = '';
                          let checkboxColor = '';
                          
                          if (isDone) {
                            cardBg = darkMode ? `bg-${themeColor}-950/20` : `bg-${themeColor}-50`;
                            cardBorder = darkMode ? `border-${themeColor}-800/50` : `border-${themeColor}-200`;
                            textStyle = darkMode ? 'text-slate-500 line-through' : 'text-slate-400 line-through';
                            checkboxColor = darkMode ? `text-${themeColor}-500 fill-${themeColor}-900/40` : `text-${themeColor}-500 fill-${themeColor}-100`;
                          } else {
                            cardBg = darkMode ? 'bg-slate-850 hover:bg-slate-800' : 'bg-white hover:bg-slate-50';
                            cardBorder = darkMode ? 'border-slate-700/80 hover:border-slate-600' : 'border-slate-200 hover:border-slate-300';
                            textStyle = darkMode ? 'text-slate-200' : 'text-slate-700';
                            checkboxColor = darkMode ? 'text-slate-600' : 'text-slate-300';
                          }

                          let badgeText = '';
                          if (endDate) {
                            badgeText = `Due ${endDate}`;
                          } else {
                            badgeText = type === 'target_quest' ? 'Quest' : type === 'daily_sprint' ? 'Sprint' : 'Daily';
                          }

                          const typeBadgeBg = isDone
                            ? darkMode ? `bg-${themeColor}-900/30 text-${themeColor}-400 border-${themeColor}-800/50` : `bg-${themeColor}-100 text-${themeColor}-600 border-${themeColor}-200`
                            : darkMode ? 'bg-slate-800 text-slate-400 border-slate-700' : 'bg-slate-100 text-slate-500 border-slate-200';
                          
                          const categoryBadgeBg = isDone
                            ? darkMode ? `bg-${themeColor}-900/20 text-${themeColor}-500 border-${themeColor}-900/50` : `bg-${themeColor}-50 text-${themeColor}-500 border-${themeColor}-100`
                            : darkMode ? `bg-${themeColor}-900/40 text-${themeColor}-400 border-${themeColor}-800` : `bg-${themeColor}-50 text-${themeColor}-600 border-${themeColor}-200`;

                          return (
                            <motion.div
                              key={originalIndex}
                              layout
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ 
                                opacity: 1, 
                                y: 0,
                                scale: 1
                              }}
                              onClick={() => toggleTask(originalIndex)}
                              className={`
                                group flex items-start p-4 rounded-3xl border cursor-pointer transition-all select-none gap-3 justify-between shadow-sm ${cardBg} ${cardBorder}
                              `}
                            >
                              <div className="flex items-start gap-3 w-full">
                                {/* Tactile Checkbox: whileTap scale down, spring pulse draw */}
                                <motion.div 
                                  whileTap={{ scale: 0.82 }}
                                  className="shrink-0 mt-0.5 cursor-pointer"
                                  animate={{ 
                                    scale: isDone ? [1, 1.15, 1] : 1,
                                  }}
                                  transition={{ duration: 0.25 }}
                                >
                                  {isDone ? (
                                    <CheckCircle2 className={`w-6 h-6 transition-all ${checkboxColor} drop-shadow-[0_0_6px_rgba(16,185,129,0.3)]`} />
                                  ) : (
                                    <Circle className={`w-6 h-6 transition-all ${checkboxColor}`} />
                                  )}
                                </motion.div>
                                
                                <div className="flex flex-col gap-1 align-left text-left w-full">
                                  <span className={`font-semibold text-sm md:text-base leading-snug ${textStyle}`}>
                                    {name}
                                  </span>
                                  <div className="flex gap-2 flex-wrap">
                                    {category && (
                                      <span className={`inline-flex items-center text-[10px] font-bold px-2.5 py-0.5 rounded-full border fit-content w-max ${categoryBadgeBg}`}>
                                        {category}
                                      </span>
                                    )}
                                    <span className={`inline-flex items-center text-[10px] font-bold px-2.5 py-0.5 rounded-full border fit-content w-max ${typeBadgeBg}`}>
                                      {badgeText}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </motion.div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </section>
              </div>
              </div>
            </div>

            {/* Settings Modal */}
            <AnimatePresence>
              {showSettings && (
                <motion.div 
                  id="settings-modal-backdrop"
                  initial={{ opacity: 0 }} 
                  animate={{ opacity: 1 }} 
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
                >
                  <motion.div 
                    id="settings-modal-content"
                    initial={{ scale: 0.9, y: 20 }} 
                    animate={{ scale: 1, y: 0 }} 
                    exit={{ scale: 0.9, y: 20 }}
                    className={`rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl relative max-h-[90vh] overflow-y-auto border ${
                      darkMode 
                        ? 'bg-slate-900 border-slate-800 text-slate-100 shadow-cyan-500/5' 
                        : 'bg-white border-slate-100 text-slate-900'
                    }`}
                  >
                    <div className="flex justify-between items-center mb-6">
                      <div>
                        <h3 className="text-xl font-bold">Your Routine Goals</h3>
                        <p className={`text-xs font-semibold mt-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                          Configure 1 to 10 daily habits
                        </p>
                      </div>
                      <button 
                        id="btn-settings-close"
                        onClick={() => setShowSettings(false)}
                        className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                          darkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
                        }`}
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    {/* Dark Mode Switcher Option (Neon colors and glow) */}
                    <div className={`p-4 rounded-2xl border flex items-center justify-between mb-6 transition-all ${
                      darkMode 
                        ? 'bg-slate-800/40 border-slate-700/60 shadow-[0_0_15px_rgba(99,102,241,0.15)]' 
                        : 'bg-slate-50 border-slate-200'
                    }`}>
                      <div className="flex items-center gap-3">
                        {darkMode ? (
                          <div className="w-8 h-8 rounded-lg bg-indigo-950/60 flex items-center justify-center border border-indigo-700">
                            <Moon className="w-4 h-4 text-indigo-400 drop-shadow-[0_0_5px_rgba(129,140,248,0.8)]" />
                          </div>
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-amber-50 flex items-center justify-center border border-amber-200">
                            <Sun className="w-4 h-4 text-amber-500" />
                          </div>
                        )}
                        <div>
                          <span className="font-bold text-xs md:text-sm block">Neon Dark Mode</span>
                          <span className="text-[10px] text-slate-400 font-semibold">Toggles glow accents</span>
                        </div>
                      </div>
                      
                      <button
                        type="button"
                        id="btn-toggle-darkmode"
                        onClick={() => setDarkMode(!darkMode)}
                        aria-label="Toggle neon mode"
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                          darkMode ? 'bg-indigo-500' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                            darkMode ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Focus Companion Selector Option */}
                    <div className={`p-4 rounded-2xl border mb-6 transition-all ${
                      darkMode 
                        ? 'bg-slate-800/40 border-slate-700/60 shadow-[0_0_15px_rgba(99,102,241,0.15)]' 
                        : 'bg-slate-50 border-slate-200'
                    }`}>
                      <div className="mb-3">
                        <span className="font-bold text-xs md:text-sm block">Focus Companion</span>
                        <span className="text-[10px] text-slate-400 font-semibold">
                          Choose routine partner (Editing {darkMode ? '🌙 Dark mode pet' : '☀️ Light mode pet'})
                        </span>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: 'auto', label: 'Auto (Default) ✨' },
                          { id: 'white_cat', label: 'White Cat 🐾' },
                          { id: 'black_witch_cat', label: 'Witch Cat 🔮' },
                          { id: 'wise_owl', label: 'Wise Owl 🦉' },
                          { id: 'dog_expedition', label: 'Explorer Dog 🧭' },
                          { id: 'mighty_lion', label: 'Royal Lion 👑' }
                        ].map((companion) => (
                          <button
                            key={companion.id}
                            type="button"
                            id={`btn-select-companion-${companion.id}`}
                            onClick={() => {
                              if (syncCompanions) {
                                setLightCompanion(companion.id as any);
                                setDarkCompanion(companion.id as any);
                              } else {
                                if (darkMode) {
                                  setDarkCompanion(companion.id as any);
                                } else {
                                  setLightCompanion(companion.id as any);
                                }
                              }
                              audioEngine?.playCheckPop?.();
                            }}
                            className={`px-3 py-2 text-xs font-bold rounded-xl border cursor-pointer transition-all ${
                              companionType === companion.id
                                ? darkMode
                                  ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.25)]'
                                  : 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                : darkMode
                                  ? 'bg-slate-900 border-slate-800 text-slate-350 hover:bg-slate-850 hover:text-white'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-800'
                            }`}
                          >
                            {companion.label}
                          </button>
                        ))}
                      </div>

                      {/* Sync Companions Across Themes Toggle Option */}
                      <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-200/20">
                        <div>
                          <span className="font-bold text-[11px] block">Use same pet for both themes</span>
                          <span className="text-[9px] text-slate-400 mt-0.5 block">Syncs selection across Light and Dark</span>
                        </div>
                        <button
                          type="button"
                          id="btn-toggle-sync-companions"
                          onClick={() => {
                            const nextSync = !syncCompanions;
                            setSyncCompanions(nextSync);
                            if (nextSync) {
                              const currentSelected = darkMode ? darkCompanion : lightCompanion;
                              setLightCompanion(currentSelected);
                              setDarkCompanion(currentSelected);
                            }
                            audioEngine?.playCheckPop?.();
                          }}
                          aria-label="Use same companion for both themes"
                          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            syncCompanions ? 'bg-indigo-500' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                              syncCompanions ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Google Drive Cloud Sync Panel */}
                    <div className={`p-4 rounded-2xl border mb-6 transition-all ${
                      darkMode 
                        ? 'bg-slate-800/40 border-slate-700/60 shadow-[0_0_15px_rgba(99,102,241,0.15)]' 
                        : 'bg-slate-50 border-slate-200'
                    }`}>
                      <div className="flex items-center justify-between mb-3">
                        <div>
                          <span className="font-bold text-xs md:text-sm block flex items-center gap-1.5">
                            <Cloud className={`w-4 h-4 ${driveState.isLoggedIn ? 'text-cyan-400' : 'text-slate-400'}`} />
                            Cloud Synchronization
                          </span>
                          <span className="text-[10px] text-slate-400 font-semibold block mt-0.5">Save your routines on Google Drive</span>
                        </div>
                        {driveState.isLoggedIn && (
                          <div className="flex items-center gap-1">
                            <span className={`w-2 h-2 rounded-full ${
                              driveState.driveConnectionStatus === 'syncing' ? 'bg-amber-400 animate-pulse' :
                              driveState.driveConnectionStatus === 'error' ? 'bg-red-500' : 'bg-emerald-400'
                            }`} />
                            <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400">
                              {driveState.driveConnectionStatus === 'syncing' ? 'Syncing...' :
                               driveState.driveConnectionStatus === 'error' ? 'Error' : 'Synced'}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Sync Feedback Alert */}
                      {syncFeedback && (
                        <div className={`p-2.5 mb-4 rounded-xl text-xs font-semibold flex items-start gap-2 ${
                          syncFeedback.type === 'success' 
                            ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' 
                            : syncFeedback.type === 'error'
                            ? 'bg-red-500/10 border border-red-500/20 text-red-400'
                            : 'bg-indigo-500/10 border border-indigo-500/20 text-indigo-400'
                        }`}>
                          {syncFeedback.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> : null}
                          <span>{syncFeedback.message}</span>
                        </div>
                      )}

                      {!driveState.isLoggedIn ? (
                        <div className="flex flex-col items-center justify-center p-3 text-center">
                          <p className="text-[11px] font-medium text-slate-400 mb-3.5 leading-relaxed row-auto">
                            Connect your Google account safely to automatically back up habits & tracking consistency data.
                          </p>
                          <button
                            type="button"
                            id="btn-google-signin"
                            onClick={handleGoogleLogin}
                            className="w-full flex items-center justify-center gap-3 px-4 py-3 bg-white text-slate-755 border border-slate-300 rounded-xl hover:bg-slate-50 active:bg-slate-100 transition-all cursor-pointer font-bold text-xs md:text-sm hover:shadow-md active:scale-[0.98]"
                          >
                            <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-5 h-5 shrink-0 block">
                              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                            </svg>
                            <span>Sign in with Google</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className={`p-2.5 rounded-xl border flex items-center justify-between ${
                            darkMode ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-150'
                          }`}>
                            <div className="flex items-center gap-2.5 min-w-0">
                              {driveState.userProfile?.photoURL ? (
                                <img 
                                  src={driveState.userProfile.photoURL} 
                                  alt="Google profile" 
                                  referrerPolicy="no-referrer"
                                  className="w-7 h-7 rounded-full border border-slate-300"
                                />
                              ) : (
                                <div className="w-7 h-7 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs font-bold">
                                  <User className="w-3.5 h-3.5" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <span className={`block text-xs font-bold truncate ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                                  {driveState.userProfile?.displayName || 'Active Member'}
                                </span>
                                <span className="block text-[9px] text-slate-400 truncate font-mono">
                                  {driveState.userProfile?.email}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              id="btn-google-signout"
                              onClick={handleGoogleLogout}
                              title="Sign out from Google Session"
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                                darkMode ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-105 text-slate-500'
                              }`}
                            >
                              <LogOut className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              id="btn-cloud-backup"
                              disabled={driveState.driveConnectionStatus === 'syncing'}
                              onClick={handleCloudBackup}
                              className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                                driveState.driveConnectionStatus === 'syncing'
                                  ? 'opacity-60 cursor-not-allowed'
                                  : darkMode
                                    ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/20'
                                    : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-600 border-indigo-200'
                              }`}
                            >
                              <Cloud className="w-3.5 h-3.5" />
                              <span>Back up now</span>
                            </button>

                            <button
                              type="button"
                              id="btn-cloud-restore"
                              disabled={driveState.driveConnectionStatus === 'syncing'}
                              onClick={handleCloudRestore}
                              className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                                driveState.driveConnectionStatus === 'syncing'
                                  ? 'opacity-60 cursor-not-allowed'
                                  : darkMode
                                    ? 'bg-slate-900 border-slate-800 text-slate-350 hover:bg-slate-850 hover:text-white'
                                    : 'bg-white border-slate-250 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${driveState.driveConnectionStatus === 'syncing' ? 'animate-spin' : ''}`} />
                              <span>Load Backup</span>
                            </button>
                          </div>

                          {driveState.lastSynced && (
                            <div className="text-[9px] text-center font-mono font-medium text-slate-400">
                              Last Backup: {driveState.lastSynced}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
                      <AnimatePresence initial={false}>
                        {tasks.map((t, i) => (
                          <motion.div 
                            key={`habit-row-${i}`}
                            layout
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            transition={{ type: "spring", stiffness: 500, damping: 30 }}
                            className={`flex flex-col gap-2.5 p-3.5 rounded-2xl border transition-all text-left ${
                              darkMode ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-100'
                            }`}
                          >
                            <div className="flex gap-2 items-center">
                              {/* Grip drag handle icon for visual cue */}
                              <div 
                                className={`p-1 select-none flex items-center cursor-grab ${
                                  darkMode ? 'text-slate-650' : 'text-slate-350'
                                }`}
                                title="Re-order grip"
                              >
                                <GripVertical className="w-4 h-4 shrink-0" />
                              </div>

                              {/* Up/Down arrows with layout transitions */}
                              <div className="flex flex-col gap-0.5 shrink-0 select-none">
                                <button
                                  type="button"
                                  id={`btn-reorder-up-${i}`}
                                  disabled={i === 0}
                                  onClick={() => moveTask(i, 'up')}
                                  className={`p-0.5 rounded transition-all cursor-pointer ${
                                    i === 0
                                      ? 'opacity-35 cursor-not-allowed'
                                      : darkMode ? 'text-slate-400 hover:bg-slate-800' : 'text-slate-500 hover:bg-slate-100'
                                  }`}
                                >
                                  <ChevronUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  id={`btn-reorder-down-${i}`}
                                  disabled={i === tasks.length - 1}
                                  onClick={() => moveTask(i, 'down')}
                                  className={`p-0.5 rounded transition-all cursor-pointer ${
                                    i === tasks.length - 1
                                      ? 'opacity-35 cursor-not-allowed'
                                      : darkMode ? 'text-slate-400 hover:bg-slate-800' : 'text-slate-500 hover:bg-slate-100'
                                  }`}
                                >
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <span className={`text-xs font-mono font-bold w-5 text-center ${
                                darkMode ? 'text-indigo-400' : 'text-slate-400'
                              }`}>{(i + 1).toString().padStart(2, '0')}</span>

                              <input
                                id={`input-habit-${i}`}
                                value={t.name || ''}
                                onChange={(e) => {
                                  const newTasks = [...tasks];
                                  newTasks[i] = { ...newTasks[i], name: e.target.value };
                                  setTasks(newTasks);
                                }}
                                className={`flex-1 px-3 py-2 border rounded-xl focus:ring-2 focus:bg-white outline-none transition-all text-xs md:text-sm font-semibold ${
                                  darkMode 
                                    ? 'bg-slate-800 border-slate-700 text-slate-100 focus:text-slate-900 focus:ring-cyan-500' 
                                    : 'bg-white border-slate-200 text-slate-700 focus:ring-blue-500'
                                }`}
                                placeholder={`Habit name`}
                              />

                              {tasks.length > 1 && (
                                <button
                                  type="button"
                                  id={`btn-remove-habit-${i}`}
                                  onClick={() => removeTaskInSettings(i)}
                                  className={`p-2 rounded-lg transition-colors cursor-pointer shrink-0 ${
                                    darkMode ? 'text-slate-500 hover:text-red-400 hover:bg-slate-800' : 'text-slate-400 hover:text-red-500 hover:bg-red-50'
                                  }`}
                                  title="Delete Habit"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-3 pl-12 mt-1">
                              <div className="flex flex-col gap-0.5 min-w-[130px]">
                                <label className={`text-[10px] font-bold ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Class Type</label>
                                <select
                                  id={`select-habit-type-${i}`}
                                  value={t.type || 'evergreen'}
                                  onChange={(e) => {
                                    const newTasks = [...tasks];
                                    const newType = e.target.value as any;
                                    newTasks[i] = { 
                                      ...newTasks[i], 
                                      type: newType,
                                      // If user switches to evergreen, end date clears. Else init with a week from now.
                                      endDate: newType === 'evergreen' ? undefined : newTasks[i].endDate || formatDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
                                    };
                                    setTasks(newTasks);
                                  }}
                                  className={`px-2 py-1.5 border rounded-lg text-[11px] font-bold outline-none transition-colors ${
                                    darkMode 
                                      ? 'bg-slate-800 border-slate-700 text-slate-200 focus:border-cyan-500' 
                                      : 'bg-white border-slate-200 text-slate-700 focus:border-blue-500'
                                  }`}
                                >
                                  <option value="evergreen">Evergreen Routine 🟢</option>
                                  <option value="target_quest">Milestone Quest 🔴</option>
                                  <option value="daily_sprint">Daily Sprint 🟡</option>
                                </select>
                              </div>

                              {t.type && t.type !== 'evergreen' && (
                                <div className="flex flex-col gap-0.5">
                                  <label className={`text-[10px] font-bold ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>Target End Date</label>
                                  <input
                                    type="date"
                                    id={`input-habit-date-${i}`}
                                    value={t.endDate || ''}
                                    onChange={(e) => {
                                      const newTasks = [...tasks];
                                      newTasks[i] = { 
                                        ...newTasks[i], 
                                        endDate: e.target.value
                                      };
                                      setTasks(newTasks);
                                    }}
                                    className={`px-2 py-1 border rounded-lg text-[11px] font-mono font-bold outline-none transition-colors ${
                                      darkMode 
                                        ? 'bg-slate-800 border-slate-700 text-slate-200 focus:border-cyan-500' 
                                        : 'bg-white border-slate-200 text-slate-700 focus:border-blue-500'
                                    }`}
                                  />
                                </div>
                              )}
                            </div>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>

                    {tasks.length < 10 && (
                      <button
                        type="button"
                        id="btn-add-habit"
                        onClick={addTaskInSettings}
                        className={`w-full mt-4 border-2 border-dashed font-bold py-2.5 rounded-xl transition-all cursor-pointer text-sm flex items-center justify-center gap-1.5 ${
                          darkMode 
                            ? 'border-slate-800 hover:border-cyan-500 shadow-inner hover:text-cyan-400 text-slate-400 bg-slate-950/40 hover:bg-slate-900/40' 
                            : 'border-slate-200 hover:border-blue-500 hover:text-blue-600 text-slate-500 bg-slate-50/50 hover:bg-white'
                        }`}
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add New Habit</span>
                        <span className="text-xs font-normal opacity-70">({tasks.length}/10)</span>
                      </button>
                    )}

                    {/* Monthly Goal Setting Option */}
                    <div className={`p-4 rounded-2xl border mt-6 transition-all ${
                      darkMode 
                        ? 'bg-slate-800/40 border-slate-700/60 shadow-[0_0_15px_rgba(99,102,241,0.15)]' 
                        : 'bg-slate-50 border-slate-200'
                    }`}>
                      <div className="mb-3">
                        <span className="font-bold text-xs md:text-sm block">Monthly Completion Target</span>
                        <span className="text-[10px] text-slate-400 font-semibold block mt-0.5">How many total habit check-offs do you aim to complete this month?</span>
                      </div>
                      
                      <div className="flex items-center gap-3">
                        <input
                          type="number"
                          id="input-monthly-goal"
                          min="1"
                          max="999"
                          value={monthlyGoal}
                          onChange={(e) => {
                            const val = parseInt(e.target.value) || 0;
                            setMonthlyGoal(Math.max(1, Math.min(999, val)));
                          }}
                          className={`w-28 px-3.5 py-2 border rounded-xl outline-none text-sm font-extrabold text-center transition-all ${
                            darkMode 
                              ? 'bg-slate-850 hover:bg-slate-800 border-slate-700 text-cyan-350 focus:ring-cyan-500/50 focus:border-cyan-500' 
                              : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800 focus:ring-blue-500/50 focus:border-blue-500'
                          }`}
                        />
                        <span className="text-xs font-bold text-slate-400">Completions</span>
                      </div>
                    </div>

                    {/* AI API Key Section */}
                    <div className={`p-4 rounded-2xl border mt-6 transition-all ${
                      darkMode 
                        ? 'bg-slate-800/40 border-slate-700/60 shadow-[0_0_15px_rgba(99,102,241,0.15)]' 
                        : 'bg-slate-50 border-slate-200'
                    }`}>
                      <div className="mb-3">
                        <span className="font-bold text-xs md:text-sm block flex items-center gap-1.5">
                          <KeyRound className={`w-4 h-4 ${darkMode ? 'text-violet-400' : 'text-violet-500'}`} />
                          AI Assistant Settings
                        </span>
                        <span className="text-[10px] text-slate-400 font-semibold block mt-0.5">
                          Configure your Gemini API key and model. Stored locally only.
                        </span>
                      </div>

                      <div className="flex flex-col gap-2 mb-4">
                        <div className="relative">
                          <input
                            type={showApiKey ? 'text' : 'password'}
                            id="input-ai-api-key"
                            value={apiKeyInput || appState.aiApiKey}
                            onChange={(e) => setApiKeyInput(e.target.value)}
                            placeholder="Paste your Gemini API key here..."
                            className={`w-full px-3.5 py-2.5 pr-10 border rounded-xl outline-none text-xs font-mono font-semibold transition-all ${
                              darkMode 
                                ? 'bg-slate-850 hover:bg-slate-800 border-slate-700 text-slate-200 focus:ring-violet-500/50 focus:border-violet-500 placeholder:text-slate-600' 
                                : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800 focus:ring-violet-500/50 focus:border-violet-500 placeholder:text-slate-400'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowApiKey(!showApiKey)}
                            className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg transition-colors cursor-pointer ${
                              darkMode ? 'text-slate-500 hover:text-slate-300' : 'text-slate-400 hover:text-slate-600'
                            }`}
                            title={showApiKey ? 'Hide key' : 'Show key'}
                          >
                            {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>

                        <div className="relative">
                          <select
                            value={selectedModel || appState.aiModel}
                            onChange={(e) => {
                              setSelectedModel(e.target.value);
                              appDispatch({ type: 'SET_AI_MODEL', payload: e.target.value });
                            }}
                            className={`w-full px-3.5 py-2.5 border rounded-xl outline-none text-xs font-semibold appearance-none cursor-pointer transition-all ${
                              darkMode 
                                ? 'bg-slate-850 hover:bg-slate-800 border-slate-700 text-slate-200 focus:ring-violet-500/50 focus:border-violet-500' 
                                : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800 focus:ring-violet-500/50 focus:border-violet-500'
                            }`}
                          >
                            <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
                            <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
                            <option value="gemini-2.0-flash-lite">Gemini 2.0 Flash Lite</option>
                            <option value="gemini-1.5-flash">Gemini 1.5 Flash</option>
                            <option value="gemini-1.5-flash-8b">Gemini 1.5 Flash-8B</option>
                            <option value="gemini-2.5-pro">Gemini 2.5 Pro</option>
                          </select>
                          <ChevronDown className={`absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${darkMode ? 'text-slate-500' : 'text-slate-400'}`} />
                        </div>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          id="btn-save-api-key"
                          onClick={() => {
                            if (apiKeyInput.trim()) {
                              appDispatch({ type: 'SET_AI_API_KEY', payload: apiKeyInput.trim() });
                              setApiKeyTestStatus('success');
                              setApiKeyTestMessage('API key saved successfully!');
                              setTimeout(() => setApiKeyTestStatus('idle'), 3000);
                            }
                          }}
                          disabled={!apiKeyInput.trim()}
                          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                            !apiKeyInput.trim()
                              ? 'opacity-50 cursor-not-allowed'
                              : darkMode
                                ? 'bg-violet-500/10 border-violet-500/30 text-violet-300 hover:bg-violet-500/20'
                                : 'bg-violet-50 hover:bg-violet-100 text-violet-600 border-violet-200'
                          }`}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Save Key</span>
                        </button>

                        <button
                          type="button"
                          id="btn-test-api-key"
                          onClick={async () => {
                            if (!apiKeyInput.trim()) return;
                            setApiKeyTestStatus('testing');
                            setApiKeyTestMessage('Testing connection...');
                            try {
                              const { GoogleGenAI } = await import('@google/genai');
                              const ai = new GoogleGenAI({ apiKey: apiKeyInput.trim() });
                              const response = await ai.models.generateContent({
                                model: selectedModel || appState.aiModel,
                                contents: 'Reply with just the word "connected" to confirm the API is working.',
                              });
                              if (response.text) {
                                setApiKeyTestStatus('success');
                                setApiKeyTestMessage('Connection successful! Key is valid.');
                                appDispatch({ type: 'SET_AI_API_KEY', payload: apiKeyInput.trim() });
                              } else {
                                setApiKeyTestStatus('error');
                                setApiKeyTestMessage('Invalid response from API.');
                              }
                            } catch (err: any) {
                              setApiKeyTestStatus('error');
                              const errMsg = err?.message || 'Unknown error';
                              if (errMsg.includes('API_KEY') || errMsg.includes('401') || errMsg.includes('403')) {
                                setApiKeyTestMessage('Invalid API key. Please check and try again.');
                              } else if (errMsg.includes('429') || errMsg.includes('quota') || errMsg.includes('RESOURCE_EXHAUSTED')) {
                                setApiKeyTestMessage('Quota exceeded or Free Tier unavailable in your region. Check Google Cloud billing.');
                              } else {
                                setApiKeyTestMessage(`Test failed: ${errMsg}`);
                              }
                            }
                            setTimeout(() => {
                              setApiKeyTestStatus('idle');
                              setApiKeyTestMessage('');
                            }, 5000);
                          }}
                          disabled={!apiKeyInput.trim() || apiKeyTestStatus === 'testing'}
                          className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                            !apiKeyInput.trim() || apiKeyTestStatus === 'testing'
                              ? 'opacity-50 cursor-not-allowed'
                              : darkMode
                                ? 'bg-slate-900 border-slate-800 text-slate-350 hover:bg-slate-850 hover:text-white'
                                : 'bg-white border-slate-250 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {apiKeyTestStatus === 'testing' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          <span>Test</span>
                        </button>

                        {appState.aiApiKey && (
                          <button
                            type="button"
                            id="btn-clear-api-key"
                            onClick={() => {
                              appDispatch({ type: 'SET_AI_API_KEY', payload: '' });
                              setApiKeyInput('');
                              setApiKeyTestStatus('idle');
                            }}
                            className={`p-2 rounded-xl border transition-all cursor-pointer ${
                              darkMode
                                ? 'border-slate-800 text-red-400 hover:bg-red-950/30'
                                : 'border-slate-200 text-red-500 hover:bg-red-50'
                            }`}
                            title="Remove saved API key"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Test Result Feedback */}
                      {apiKeyTestStatus !== 'idle' && apiKeyTestMessage && (
                        <div className={`mt-3 p-2.5 rounded-xl text-[11px] font-semibold flex items-center gap-2 ${
                          apiKeyTestStatus === 'success'
                            ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
                            : apiKeyTestStatus === 'error'
                            ? 'bg-red-500/10 border border-red-500/20 text-red-400'
                            : 'bg-indigo-500/10 border border-indigo-500/20 text-indigo-400'
                        }`}>
                          {apiKeyTestStatus === 'success' ? (
                            <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                          ) : apiKeyTestStatus === 'error' ? (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                          )}
                          <span>{apiKeyTestMessage}</span>
                        </div>
                      )}

                      {appState.aiApiKey && (
                        <div className={`mt-2 text-[9px] font-mono font-medium text-center ${darkMode ? 'text-emerald-500' : 'text-emerald-600'}`}>
                          ✓ Key saved · AI Assistant is active
                        </div>
                      )}
                    </div>
                    
                    <button 
                      id="btn-settings-save"
                      onClick={() => setShowSettings(false)}
                      className={`w-full mt-6 font-bold py-3.5 rounded-xl transition-all cursor-pointer text-sm border-0 ${
                        darkMode 
                          ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/10 hover:brightness-110' 
                          : 'bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-500/20'
                      }`}
                    >
                      Save Goals
                    </button>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Celebration Overlay */}
            <AnimatePresence>
              {showCelebration && (
                <motion.div 
                  id="celebration-overlay"
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.5 }}
                  className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-none p-4"
                >
                  <div className={`border-4 p-8 md:p-12 rounded-[40px] shadow-2xl flex flex-col items-center max-w-sm w-full backdrop-blur-md ${
                    darkMode 
                      ? 'bg-slate-900/95 border-amber-400 shadow-amber-500/10' 
                      : 'bg-white/95 border-amber-400'
                  }`}>
                    <Trophy className="w-16 h-16 text-amber-500 mb-4 animate-bounce" />
                    <h2 className={`text-3xl md:text-4xl font-black text-center tracking-tight ${
                      darkMode 
                        ? 'text-transparent bg-clip-text bg-gradient-to-r from-amber-400 to-yellow-300 drop-shadow-[0_0_10px_rgba(245,158,11,0.6)]' 
                        : 'text-slate-800'
                    }`}>PERFECT DAY!</h2>
                    <p className={`mt-2 font-semibold text-center ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                      You've crushed all your routine goals!
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Milestone Unlock Modal */}
            <AnimatePresence>
              {activeMilestoneCelebration && (
                <motion.div 
                  id="milestone-celebrate-backdrop"
                  initial={{ opacity: 0 }} 
                  animate={{ opacity: 1 }} 
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-[110] flex items-center justify-center p-4 cursor-default"
                  onClick={() => setActiveMilestoneCelebration(null)}
                >
                  <motion.div 
                    id="milestone-celebrate-content"
                    initial={{ scale: 0.85, y: 30 }} 
                    animate={{ scale: 1, y: 0 }} 
                    exit={{ scale: 0.85, y: 30 }}
                    transition={{ type: "spring", damping: 25, stiffness: 350 }}
                    onClick={(e) => e.stopPropagation()}
                    className={`rounded-[32px] p-6 md:p-8 max-w-sm w-full text-center border relative shadow-2xl overflow-hidden ${
                      darkMode 
                        ? 'bg-slate-900 border-slate-800 text-slate-100 shadow-[0_12px_50px_rgba(0,0,0,0.8)] shadow-cyan-950/10' 
                        : 'bg-white border-slate-100 text-slate-900 shadow-2xl shadow-slate-200/50'
                    }`}
                  >
                    {/* Top sparkling glows */}
                    <div className="absolute top-0 inset-x-0 h-2 bg-gradient-to-r from-emerald-400 via-cyan-400 to-indigo-500 animate-pulse" />

                    <div className="relative mt-2 flex flex-col items-center">
                      <div className="absolute -top-3 right-4 text-emerald-400 animate-bounce">
                        <Sparkles className="w-5 h-5" />
                      </div>

                      {/* Floating Reward Badge Badge Display icon */}
                      <div className={`w-24 h-24 rounded-[32px] mb-6 flex items-center justify-center text-5xl relative border ${
                        activeMilestoneCelebration.badgeType === 'bronze' ? 'bg-amber-500/10 border-amber-600/30' :
                        activeMilestoneCelebration.badgeType === 'silver' ? 'bg-slate-400/10 border-slate-400/30' :
                        activeMilestoneCelebration.badgeType === 'gold' ? 'bg-yellow-500/10 border-yellow-400/30' :
                        'bg-cyan-500/15 border-cyan-400/30 shadow-[0_0_20px_rgba(34,211,238,0.3)] animate-pulse'
                      }`}>
                        <span>{activeMilestoneCelebration.icon}</span>
                        <div className="absolute -bottom-1 -right-1 p-1 rounded-lg bg-emerald-500 text-white border-2 border-white dark:border-slate-900 text-[10px] font-bold">
                          ✓
                        </div>
                      </div>

                      <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-450">
                        Milestone Unlocked!
                      </span>
                      
                      <h3 className="text-2xl mt-1 font-black leading-tight">
                        {activeMilestoneCelebration.title}
                      </h3>

                      <p className={`text-xs font-semibold mt-1 px-2 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                        {activeMilestoneCelebration.badgeType.toUpperCase()} TIER ACHIEVEMENT
                      </p>

                      <div className={`my-5 p-4 rounded-2xl border text-xs leading-relaxed font-semibold text-center ${
                        darkMode ? 'bg-slate-950/60 border-slate-800/80 text-slate-350 font-medium' : 'bg-slate-50 border-slate-150 text-slate-600'
                      }`}>
                        "{activeMilestoneCelebration.description}"
                      </div>

                      <p className="text-[11px] font-mono font-bold text-indigo-400 animate-pulse">
                        ⭐ Consistency level up rewarded! ⭐
                      </p>

                      <button 
                        type="button"
                        id="btn-milestone-claim"
                        onClick={() => setActiveMilestoneCelebration(null)}
                        className={`w-full mt-6 font-bold py-3.5 rounded-xl transition-all cursor-pointer text-sm border-0 flex items-center justify-center gap-1.5 ${
                          darkMode 
                            ? 'bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500 text-slate-950 font-black shadow-lg shadow-cyan-500/10 hover:brightness-110 shadow-cyan-300/10' 
                            : 'bg-slate-850 hover:bg-slate-900 text-white shadow-lg'
                        }`}
                      >
                        <span>Awesome, Keep it up!</span>
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* About Dev Dropdown Modal - Portal-style viewport layout to ensure full screen interaction boundaries on mobile */}
      <AnimatePresence>
        {showDevInfo && (
          <>
            {/* Backdrop layer to close modal */}
            <div 
              className="fixed inset-0 z-[60] bg-slate-950/45 backdrop-blur-xs cursor-default" 
              onClick={() => setShowDevInfo(false)} 
            />
            
            <motion.div
              id="dev-profile-modal"
              initial={{ opacity: 0, y: 15, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 15, scale: 0.96 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className={`fixed top-24 right-4 sm:right-8 md:right-12 z-[70] w-[calc(100vw-2rem)] sm:w-85 rounded-3xl p-5 border shadow-2xl backdrop-blur-md transition-all duration-300 ${
                darkMode 
                  ? 'bg-slate-900/80 border-white/15 text-slate-100 shadow-[0_12px_45px_rgba(0,0,0,0.6)]' 
                  : 'bg-white/85 border-slate-200/60 text-slate-900 shadow-[0_12px_45px_rgba(148,163,184,0.18)]'
              }`}
            >
              <div className="flex justify-between items-start mb-4">
                <h4 className={`font-extrabold text-[10px] uppercase tracking-widest ${
                  darkMode ? 'text-indigo-350' : 'text-indigo-600'
                }`}>Developer Profile</h4>
                <button 
                  onClick={() => setShowDevInfo(false)}
                  className={`transition-colors cursor-pointer ${
                    darkMode ? 'text-slate-400 hover:text-indigo-300' : 'text-slate-500 hover:text-indigo-600'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              
              <div className="flex items-center gap-3.5 mb-4">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center border font-black text-base select-none shadow-sm transition-transform duration-300 hover:rotate-3 ${
                  darkMode 
                    ? 'bg-indigo-950/40 border-indigo-500/20 text-indigo-300 overflow-hidden' 
                    : 'bg-indigo-50/50 border-indigo-200/60 text-indigo-600'
                }`}>
                  AS
                </div>
                <div className="flex-1">
                  <h3 id="dev-name" className="font-black text-base tracking-tight leading-tight">Aditya Shrivastava</h3>
                  <p className={`text-[10px] font-extrabold uppercase tracking-widest flex items-center gap-1.5 mt-1 ${
                    darkMode ? 'text-indigo-350' : 'text-slate-500/90'
                  }`}>
                    <GraduationCap className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Student Innovator</span>
                  </p>
                </div>
              </div>
              
              <p id="dev-description" className={`text-xs leading-relaxed mb-4 font-medium p-3.5 rounded-2xl border ${
                darkMode 
                  ? 'bg-slate-950/40 border-slate-800/40 text-slate-300' 
                  : 'bg-slate-50/60 border-slate-100 text-slate-600'
              }`}>
                Dual-degree student at <span className={`font-extrabold ${darkMode ? 'text-indigo-300' : 'text-indigo-600'}`}>BITS Pilani</span> & <span className={`font-extrabold ${darkMode ? 'text-indigo-300' : 'text-indigo-600'}`}>IIT Madras</span>. As a focused product engineer, I specialize in building minimalist, high-performance interfaces and intelligent digital tools.
              </p>

              {/* Skills Bar Section */}
              <div className="mb-4" id="dev-skills-section">
                <h5 className="font-extrabold text-[10px] uppercase tracking-widest text-slate-400/80 mb-2.5">Skills</h5>
                <div className="flex flex-wrap gap-2">
                  {/* Applied AI */}
                  <div 
                    id="badge-applied-ai"
                    className={`px-3 py-1.5 rounded-full text-[10px] font-bold tracking-wide border cursor-default transition-all duration-300 flex items-center gap-1.5 hover:scale-[1.03] ${
                      darkMode 
                        ? 'bg-blue-500/10 text-blue-300 border-blue-500/20 hover:bg-blue-500/20 hover:shadow-[0_0_12px_rgba(59,130,246,0.5)] hover:border-blue-500/40' 
                        : 'bg-blue-50 text-blue-700 border-blue-100 hover:bg-blue-100 hover:shadow-[0_0_10px_rgba(59,130,246,0.2)]'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                    Applied AI
                  </div>

                  {/* Python */}
                  <div 
                    id="badge-python"
                    className={`px-3 py-1.5 rounded-full text-[10px] font-bold tracking-wide border cursor-default transition-all duration-300 flex items-center gap-1.5 hover:scale-[1.03] ${
                      darkMode 
                        ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20 hover:bg-emerald-500/20 hover:shadow-[0_0_12px_rgba(16,185,129,0.5)] hover:border-emerald-500/40' 
                        : 'bg-emerald-50 text-emerald-700 border-emerald-100 hover:bg-emerald-100 hover:shadow-[0_0_10px_rgba(16,185,129,0.2)]'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Python
                  </div>

                  {/* Vibecoding */}
                  <div 
                    id="badge-vibecoding"
                    className={`px-3 py-1.5 rounded-full text-[10px] font-bold tracking-wide border cursor-default transition-all duration-300 flex items-center gap-1.5 hover:scale-[1.03] ${
                      darkMode 
                        ? 'bg-purple-500/10 text-purple-300 border-purple-500/20 hover:bg-purple-500/20 hover:shadow-[0_0_12px_rgba(168,85,247,0.5)] hover:border-purple-500/40' 
                        : 'bg-purple-50 text-purple-700 border-purple-100 hover:bg-purple-100 hover:shadow-[0_0_10px_rgba(168,85,247,0.2)]'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse" />
                    Vibecoding
                  </div>
                </div>
              </div>
              
              <a 
                id="dev-linkedin-link"
                href="https://www.linkedin.com/in/aditya-s-96905b373/"
                target="_blank"
                rel="noopener noreferrer"
                className={`w-full py-3 px-4 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 transform hover:-translate-y-0.5 active:translate-y-0 transition-all duration-300 shadow-sm ${
                  darkMode 
                    ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-500/15 hover:shadow-indigo-500/30' 
                    : 'bg-indigo-50 hover:bg-indigo-100/80 text-indigo-700'
                }`}
              >
                <Linkedin className="w-4 h-4 shrink-0 fill-current" />
                <span>Connect on LinkedIn</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </a>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
