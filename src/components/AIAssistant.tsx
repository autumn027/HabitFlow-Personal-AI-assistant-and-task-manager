import React, { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Send,
  Sparkles,
  Trash2,
  Bot,
  User,
  AlertCircle,
  Loader2,
  KeyRound
} from 'lucide-react';
import { useAppContext, AIMessage } from '../context/AppContext';
import { HabitHistory, HabitTask } from '../types';

interface AIAssistantProps {
  darkMode: boolean;
  tasks: HabitTask[];
  history: HabitHistory;
  currentStreak: number;
  isVisible?: boolean;
  onTasksAdded?: (newTasks: HabitTask[]) => void;
}

export default function AIAssistant({ darkMode, tasks, history, currentStreak, isVisible = true, onTasksAdded }: AIAssistantProps) {
  const { state, dispatch } = useAppContext();
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const conversation = state.aiConversation;
  const apiKey = state.aiApiKey;
  const aiModel = state.aiModel || 'gemini-2.0-flash';

  // Auto-scroll to bottom when new messages arrive or when tab becomes visible
  useEffect(() => {
    if (scrollRef.current && isVisible) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [conversation.length, isVisible]);

  // Build system context about user's habits
  const habitContext = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const completedToday = history[todayStr] || [];
    const taskSummary = tasks.map((t, i) => {
      const done = completedToday.includes(i);
      return `${i + 1}. "${t.name}" (${t.type}${t.endDate ? `, deadline: ${t.endDate}` : ''}) — ${done ? '✅ Done' : '⬜ Pending'}`;
    }).join('\n');

    return `You are a friendly, motivational AI habit coach inside the HabitFlow app. 
The user has ${tasks.length} habits. Their current streak is ${currentStreak} days.

Today's habits:
${taskSummary}

Be concise, encouraging, and actionable. Use emoji sparingly. If asked about prioritization, suggest which habits to focus on based on their tracking history. Keep responses under 150 words unless the user asks for detailed analysis. 
      Completed Tasks Today: ${completedToday}
      Longest Streak: ${currentStreak} days

      --- INTENT ROUTING RULES ---
      1. CASUAL CHAT: If the user is asking for advice, motivation, or general questions, respond conversationally as a helpful habit coach. Keep responses encouraging and concise.
      2. TASK SCHEDULING (CRITICAL): If the user explicitly mentions tasks, deadlines, or scheduling (e.g., "I have to complete...", "Remind me to...", "Add a task to..."), STOP being conversational. Output ONLY a valid JSON array of tasks, and nothing else. Do not use markdown blocks for the JSON.
      
      --- JSON OUTPUT FORMAT ---
      If routing to Task Scheduling, output an array of objects:
      [
        {
          "name": "Task name",
          "type": "target_quest",
          "endDate": "YYYY-MM-DD",
          "category": "Auto-detected category",
          "colorCode": "Tailwind color prefix"
        }
      ]
      
      --- CATEGORIZATION LOGIC ---
      - Academic/School/Assignments: category "Class 10th", colorCode "red"
      - Errands/Chores: category "Errands", colorCode "amber"
      - Personal/Trips: category "Personal", colorCode "violet"
      - Work: category "Work", colorCode "blue"
      - Health/Fitness: category "Health", colorCode "emerald"
    `;
  }, [tasks, history, currentStreak]);

  const handleSend = async () => {
    if (!inputText.trim() || isLoading) return;

    if (!apiKey) {
      setError('Please add your AI API key in Settings first.');
      return;
    }

    const userMessage: AIMessage = {
      role: 'user',
      content: inputText.trim(),
      timestamp: Date.now(),
    };

    dispatch({ type: 'ADD_AI_MESSAGE', payload: userMessage });
    setInputText('');
    setError(null);
    setIsLoading(true);

    try {
      // Dynamic import of the genai SDK
      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({ apiKey });

      // Build conversation history for the API
      const historyForApi = [...conversation, userMessage].map(msg => ({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      }));

      const response = await ai.models.generateContent({
        model: aiModel,
        contents: historyForApi,
        config: {
          systemInstruction: habitContext,
        }
      });

      const assistantText = response.text || 'I couldn\'t generate a response. Please try again.';

      let parsedTasks: HabitTask[] | null = null;
      try {
        const jsonMatch = assistantText.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (Array.isArray(parsed) && parsed.length > 0 && parsed[0].name) {
            parsedTasks = parsed;
          }
        }
      } catch (e) {
        // Not a valid JSON array, treat as normal conversational text
      }

      if (parsedTasks && onTasksAdded) {
        onTasksAdded(parsedTasks);
        dispatch({ type: 'ADD_AI_MESSAGE', payload: {
          role: 'assistant',
          content: `✅ I've extracted and added ${parsedTasks.length} task(s) directly to your dashboard!`,
          timestamp: Date.now(),
        }});
      } else {
        const assistantMessage: AIMessage = {
          role: 'assistant',
          content: assistantText,
          timestamp: Date.now(),
        };

        dispatch({ type: 'ADD_AI_MESSAGE', payload: assistantMessage });
      }
    } catch (err: any) {
      console.error('AI Assistant error:', err);
      const errMsg = err?.message || 'Failed to get AI response';
      if (errMsg.includes('API_KEY') || errMsg.includes('401') || errMsg.includes('403')) {
        setError('Invalid API key. Please check your key in Settings.');
      } else if (errMsg.includes('429') || errMsg.includes('quota') || errMsg.includes('RESOURCE_EXHAUSTED')) {
        setError('Quota exceeded or Free Tier unavailable in your region. Check your Google Cloud billing setup.');
      } else {
        setError(errMsg);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleClearConversation = () => {
    dispatch({ type: 'CLEAR_AI_CONVERSATION' });
    setError(null);
  };

  if (!apiKey) {
    return (
      <div className="space-y-8 pb-16">
        <section className="flex flex-col items-center justify-center py-16">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className={`max-w-md w-full text-center p-8 rounded-3xl border ${
              darkMode
                ? 'bg-slate-900/50 border-slate-800/80'
                : 'bg-white border-slate-100 shadow-xl shadow-slate-200/60'
            }`}
          >
            <div className={`w-16 h-16 rounded-2xl mx-auto mb-6 flex items-center justify-center border ${
              darkMode ? 'bg-indigo-950/50 border-indigo-900' : 'bg-indigo-50 border-indigo-100'
            }`}>
              <KeyRound className={`w-8 h-8 ${darkMode ? 'text-indigo-400' : 'text-indigo-500'}`} />
            </div>
            <h3 className={`text-xl font-black mb-2 ${darkMode ? 'text-slate-100' : 'text-slate-800'}`}>
              API Key Required
            </h3>
            <p className={`text-sm font-medium mb-6 leading-relaxed ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              To use the AI Assistant, add your Gemini API key in the <strong>Settings</strong> panel. Your key stays private in your browser and is never sent to any external server.
            </p>
            <div className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${
              darkMode
                ? 'bg-amber-500/10 border border-amber-500/20 text-amber-400'
                : 'bg-amber-50 border border-amber-200 text-amber-700'
            }`}>
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>Open Settings → scroll to "AI API Key" → paste your key</span>
            </div>
          </motion.div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <section className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className={`text-2xl md:text-3xl font-black ${
            darkMode
              ? 'text-transparent bg-clip-text bg-gradient-to-r from-violet-400 to-cyan-400 drop-shadow-[0_0_10px_rgba(139,92,246,0.4)]'
              : 'text-slate-800'
          }`}>AI Assistant</h2>
          <p className={`text-xs md:text-sm font-semibold mt-1 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Your personal habit coach powered by Gemini AI
          </p>
        </div>
        {conversation.length > 0 && (
          <button
            id="btn-clear-conversation"
            onClick={handleClearConversation}
            className={`py-2 px-4 rounded-xl font-bold text-xs transition-all cursor-pointer border flex items-center gap-1.5 ${
              darkMode
                ? 'bg-slate-900 border-slate-800 text-red-400 hover:bg-red-950/30 hover:border-red-900'
                : 'bg-white border-slate-200 text-red-500 hover:bg-red-50 hover:border-red-200'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Chat</span>
          </button>
        )}
      </section>

      {/* Chat Container */}
      <div className={`rounded-3xl border overflow-hidden flex flex-col transition-all ${
        darkMode
          ? 'bg-slate-900/40 border-slate-800/80 shadow-[0_12px_40px_rgba(0,0,0,0.5)]'
          : 'bg-white border-slate-100 shadow-xl shadow-slate-200/60'
      }`} style={{ height: 'min(65vh, 520px)' }}>
        
        {/* Messages Scroll Area */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
          {conversation.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-12">
              <div className={`w-14 h-14 rounded-2xl mb-4 flex items-center justify-center border ${
                darkMode ? 'bg-violet-950/40 border-violet-900/50' : 'bg-violet-50 border-violet-100'
              }`}>
                <Sparkles className={`w-7 h-7 ${darkMode ? 'text-violet-400 animate-pulse' : 'text-violet-500'}`} />
              </div>
              <h3 className={`font-bold text-base mb-1 ${darkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                Start a Conversation
              </h3>
              <p className={`text-xs font-medium max-w-xs leading-relaxed ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
                Ask for habit advice, motivation, or analysis. I know about your current habits and streaks!
              </p>
              <div className="flex flex-wrap gap-2 mt-4 justify-center">
                {[
                  'What should I focus on today?',
                  'How can I improve my consistency?',
                  'Motivate me!'
                ].map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => {
                      setInputText(suggestion);
                      inputRef.current?.focus();
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                      darkMode
                        ? 'bg-slate-800/60 border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-violet-300'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-violet-50 hover:text-violet-700 hover:border-violet-200'
                    }`}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {conversation.map((msg, idx) => (
                <motion.div
                  key={`${msg.timestamp}-${idx}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'assistant' && (
                    <div className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center border mt-0.5 ${
                      darkMode ? 'bg-violet-950/50 border-violet-900/50' : 'bg-violet-50 border-violet-100'
                    }`}>
                      <Bot className={`w-4 h-4 ${darkMode ? 'text-violet-400' : 'text-violet-600'}`} />
                    </div>
                  )}
                  <div className={`max-w-[80%] p-3.5 rounded-2xl text-sm font-medium leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? darkMode
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white rounded-br-lg'
                        : 'bg-slate-800 text-white rounded-br-lg'
                      : darkMode
                        ? 'bg-slate-800/60 border border-slate-700/60 text-slate-200 rounded-bl-lg'
                        : 'bg-slate-50 border border-slate-100 text-slate-700 rounded-bl-lg'
                  }`}>
                    {msg.content}
                  </div>
                  {msg.role === 'user' && (
                    <div className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center border mt-0.5 ${
                      darkMode ? 'bg-cyan-950/50 border-cyan-900/50' : 'bg-blue-50 border-blue-100'
                    }`}>
                      <User className={`w-4 h-4 ${darkMode ? 'text-cyan-400' : 'text-blue-600'}`} />
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          )}

          {/* Loading indicator */}
          {isLoading && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex gap-3 justify-start"
            >
              <div className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center border mt-0.5 ${
                darkMode ? 'bg-violet-950/50 border-violet-900/50' : 'bg-violet-50 border-violet-100'
              }`}>
                <Bot className={`w-4 h-4 ${darkMode ? 'text-violet-400' : 'text-violet-600'}`} />
              </div>
              <div className={`p-3.5 rounded-2xl rounded-bl-lg flex items-center gap-2 ${
                darkMode ? 'bg-slate-800/60 border border-slate-700/60' : 'bg-slate-50 border border-slate-100'
              }`}>
                <Loader2 className={`w-4 h-4 animate-spin ${darkMode ? 'text-violet-400' : 'text-violet-500'}`} />
                <span className={`text-xs font-semibold ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  Thinking...
                </span>
              </div>
            </motion.div>
          )}
        </div>

        {/* Error Banner */}
        {error && (
          <div className={`mx-4 mb-2 p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
            darkMode
              ? 'bg-red-500/10 border border-red-500/20 text-red-400'
              : 'bg-red-50 border border-red-200 text-red-600'
          }`}>
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Input Bar */}
        <div className={`p-3 md:p-4 border-t ${
          darkMode ? 'border-slate-800 bg-slate-900/60' : 'border-slate-100 bg-slate-50/50'
        }`}>
          <div className="flex gap-2 items-center">
            <input
              ref={inputRef}
              id="ai-chat-input"
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask your AI habit coach..."
              disabled={isLoading}
              className={`flex-1 px-4 py-3 rounded-xl border outline-none text-sm font-medium transition-all ${
                darkMode
                  ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500'
                  : 'bg-white border-slate-200 text-slate-700 placeholder:text-slate-400 focus:ring-2 focus:ring-violet-500/50 focus:border-violet-500'
              } ${isLoading ? 'opacity-60' : ''}`}
            />
            <button
              id="btn-send-ai-message"
              onClick={handleSend}
              disabled={!inputText.trim() || isLoading}
              className={`p-3 rounded-xl font-bold transition-all cursor-pointer border-0 shrink-0 ${
                inputText.trim() && !isLoading
                  ? darkMode
                    ? 'bg-gradient-to-r from-violet-500 to-cyan-500 text-white shadow-lg shadow-violet-500/20 hover:brightness-110'
                    : 'bg-slate-800 text-white shadow-md hover:bg-slate-900'
                  : darkMode
                    ? 'bg-slate-800 text-slate-600 cursor-not-allowed'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
