'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  BarChart3,
  Bot,
  CalendarClock,
  Check,
  ChevronDown,
  Copy,
  Database,
  Loader2,
  Megaphone,
  MessageCircle,
  Mic,
  MicOff,
  PanelLeft,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Sparkles,
  Square,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { COLORS } from '@/core/components/theme/colors';
import type { AiConfigResponse } from '@/modules/integration/api/aiApi';
import {
  askAiAssistant,
  createBackendSession,
  createEmptySnapshot,
  deleteBackendSession,
  deleteFlevaroAiConfig,
  fetchAiProviderConfig,
  fetchAllCrmData,
  fetchBackendCrmSnapshot,
  getFlevaroAiConfig,
  listBackendSessions,
  saveFlevaroAiConfig,
  searchCrmSnapshot,
  sendBackendChat,
} from '../services/crmDataService';
import {
  DATA_SOURCE_OPTIONS,
  type AssistantSourceKey,
  type ChatMessage,
  type ChatSession,
  type CrmDataSnapshot,
  type DataSourceKey,
  type FlevaroAiConfigData,
} from '../types';
import { useVoice } from '../hooks/useVoice';
import { AiSidebar } from './AiSidebar';
import { AiMessageContent } from './AiMessageContent';
import { AiSettingsModal } from './AiSettingsModal';

const STORAGE_KEY = 'flevaro_ai_chat_sessions_v1';

const QUICK_PROMPTS: Array<{
  title: string;
  subtitle: string;
  prompt: string;
  scope: DataSourceKey;
  icon: React.ReactNode;
}> = [
    {
      title: 'Full CRM Overview',
      subtitle: 'Leads, calls, follow-ups, teams & chats',
      prompt: 'Give me a complete overview of all my CRM data right now.',
      scope: 'all',
      icon: <BarChart3 size={17} />,
    },
    {
      title: 'Hot & Unassigned Leads',
      subtitle: 'Find leads that need immediate action',
      prompt: 'Show me hot leads and unassigned leads summary.',
      scope: 'leads',
      icon: <Sparkles size={17} />,
    },
    {
      title: 'Call Analytics & Missed Calls',
      subtitle: 'Incoming, outgoing & staff breakdown',
      prompt: 'Summarize call analytics, missed calls, and staff call breakdown.',
      scope: 'calls',
      icon: <PhoneCall size={17} />,
    },
    {
      title: 'Pending Follow-ups',
      subtitle: 'Track overdue and upcoming schedules',
      prompt: 'Show all pending and overdue follow-ups.',
      scope: 'followups',
      icon: <CalendarClock size={17} />,
    },
    {
      title: 'Teams & Top Performers',
      subtitle: 'Active teams, staff directory & leaders',
      prompt: 'Show teams, staff overview, and top performers.',
      scope: 'staff',
      icon: <Users size={17} />,
    },
    {
      title: 'Ads & Inbox Chats',
      subtitle: 'Campaign leads & unread WhatsApp/IG chats',
      prompt: 'Summarize ad campaigns and unread WhatsApp/Instagram conversations.',
      scope: 'all',
      icon: <MessageCircle size={17} />,
    },
  ];

const SOURCE_PROMPT_MAP: Record<AssistantSourceKey, string> = {
  leads: 'Give me a detailed summary of leads and pipeline.',
  calls: 'Show call analytics and staff call breakdown.',
  followups: 'Show pending, completed, and overdue follow-ups.',
  teams: 'Summarize all teams and their status.',
  staff: 'List staff members and top performers.',
  ads: 'How are our ad campaigns performing?',
  eod: 'Show EOD report submission status.',
  conversations: 'Summarize recent WhatsApp and Instagram chats.',
};

function createNewSession(): ChatSession {
  const now = new Date().toISOString();
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'New Chat',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function loadSessions(): ChatSession[] {
  if (typeof window === 'undefined') return [createNewSession()];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [createNewSession()];
    const parsed = JSON.parse(raw) as ChatSession[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore storage errors
  }
  return [createNewSession()];
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export function AiAssistantWorkspace() {
  const [sessions, setSessions] = useState<ChatSession[]>([createNewSession()]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [hydrated, setHydrated] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [historySearch, setHistorySearch] = useState('');

  // Top global search bar
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Scope / Model dropdown
  const [selectedScope, setSelectedScope] = useState<DataSourceKey>('all');
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [preferLocalEngine, setPreferLocalEngine] = useState(false);
  const modelDropdownRef = useRef<HTMLDivElement>(null);

  // Live CRM data + AI provider config
  const [snapshot, setSnapshot] = useState<CrmDataSnapshot>(() => createEmptySnapshot());
  const [isSyncingData, setIsSyncingData] = useState(false);
  const [aiConfig, setAiConfig] = useState<AiConfigResponse | null>(null);
  const [flevaroConfig, setFlevaroConfig] = useState<FlevaroAiConfigData | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [backendConnected, setBackendConnected] = useState<boolean | null>(null);

  // Composer state
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const voice = useVoice();
  const { setAutoSpeak } = voice;
  const isRefreshingRef = useRef(false);
  const hasFetchedInitialRef = useRef(false);

  // Hydrate persisted chat history (prefer backend MySQL sessions, fallback to localStorage)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const serverSessions = await listBackendSessions();
      if (cancelled) return;
      if (serverSessions && serverSessions.length > 0) {
        setSessions(serverSessions);
        setActiveSessionId(serverSessions[0].id);
        setBackendConnected(true);
      } else {
        const loaded = loadSessions();
        setSessions(loaded);
        setActiveSessionId(loaded[0].id);
      }
      setHydrated(true);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Save chat sessions to localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, 40)));
    } catch {
      // ignore quota errors
    }
  }, [sessions, hydrated]);

  // Fetch all CRM data and AI config (prefer dedicated /flevaro-ai/* backend)
  const refreshAllData = useCallback(async () => {
    if (isRefreshingRef.current) return;
    isRefreshingRef.current = true;
    setIsSyncingData(true);
    setSnapshot((prev) => {
      const nextStatuses = { ...prev.sourceStatuses };
      (Object.keys(nextStatuses) as AssistantSourceKey[]).forEach((k) => {
        nextStatuses[k] = { ...nextStatuses[k], status: 'loading' };
      });
      return { ...prev, sourceStatuses: nextStatuses };
    });

    try {
      const [backendResult, backendCfg] = await Promise.all([
        fetchBackendCrmSnapshot(),
        getFlevaroAiConfig(),
      ]);

      if (backendResult.snapshot) {
        setSnapshot(backendResult.snapshot);
        setBackendConnected(true);
      } else if (backendResult.shouldFallback) {
        const clientSnapshot = await fetchAllCrmData();
        setSnapshot(clientSnapshot);
        setBackendConnected(false);
      } else {
        setSnapshot((prev) => {
          const nextStatuses = { ...prev.sourceStatuses };
          (Object.keys(nextStatuses) as AssistantSourceKey[]).forEach((k) => {
            nextStatuses[k] = { ...nextStatuses[k], status: 'error', error: 'Server unreachable' };
          });
          return { ...prev, sourceStatuses: nextStatuses };
        });
        setBackendConnected(false);
      }

          if (backendCfg) {
            setFlevaroConfig(backendCfg);
            if (backendCfg.autoSpeak) {
              setAutoSpeak(true);
            }
          } else if (backendResult.shouldFallback) {
            const fallbackCfg = await fetchAiProviderConfig();
            setAiConfig(fallbackCfg);
          }
        } finally {
          isRefreshingRef.current = false;
          setIsSyncingData(false);
        }
      }, [setAutoSpeak]);

useEffect(() => {
  if (hasFetchedInitialRef.current) return;
  hasFetchedInitialRef.current = true;
  refreshAllData();
}, [refreshAllData]);

// Click-outside handlers for search dropdown and model selector
useEffect(() => {
  const handleClickOutside = (e: MouseEvent) => {
    if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
      setSearchFocused(false);
    }
    if (modelDropdownRef.current && !modelDropdownRef.current.contains(e.target as Node)) {
      setModelDropdownOpen(false);
    }
  };
  const handleKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      searchInputRef.current?.focus();
      setSearchFocused(true);
    }
    if (e.key === 'Escape') {
      setSearchFocused(false);
      setModelDropdownOpen(false);
    }
  };
  document.addEventListener('mousedown', handleClickOutside);
  document.addEventListener('keydown', handleKeyDown);
  return () => {
    document.removeEventListener('mousedown', handleClickOutside);
    document.removeEventListener('keydown', handleKeyDown);
  };
}, []);

const activeSession = useMemo(
  () => sessions.find((s) => s.id === activeSessionId) || sessions[0],
  [sessions, activeSessionId]
);

// Auto-scroll to latest message
useEffect(() => {
  messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
}, [activeSession?.messages.length, isSending]);

// Auto-resize textarea
useEffect(() => {
  const el = textareaRef.current;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
}, [input]);

// Live global search results across CRM data
const searchResults = useMemo(
  () => searchCrmSnapshot(snapshot, globalSearch),
  [snapshot, globalSearch]
);

const handleNewChat = useCallback(async () => {
  voice.stopSpeaking();
  const backendSession = await createBackendSession('New Chat', selectedScope);
  const created = backendSession || createNewSession();
  setSessions((prev) => [created, ...prev]);
  setActiveSessionId(created.id);
  setInput('');
  textareaRef.current?.focus();
}, [voice, selectedScope]);

const handleDeleteSession = useCallback(
  (id: string) => {
    deleteBackendSession(id);
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (!remaining.length) {
        const fresh = createNewSession();
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (id === activeSessionId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  },
  [activeSessionId]
);

const handleSend = useCallback(
  async (customPrompt?: string, overrideScope?: DataSourceKey) => {
    const text = (customPrompt ?? input).trim();
    if (!text || isSending || !activeSession) return;

    if (voice.isListening) voice.stopListening();
    setInput('');
    setSearchFocused(false);

    const scopeToUse = overrideScope ?? selectedScope;
    if (overrideScope) setSelectedScope(overrideScope);

    const now = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: now,
    };

    const targetSessionId = activeSession.id;
    const previousHistory = activeSession.messages;

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== targetSessionId) return s;
        const isFirst = s.messages.length === 0;
        return {
          ...s,
          title: isFirst ? text.slice(0, 46) : s.title,
          updatedAt: now,
          messages: [...s.messages, userMsg],
        };
      })
    );

    setIsSending(true);
    try {
      // Primary path: call dedicated backend /flevaro-ai/chat (persists session in MySQL)
      const backendResult = await sendBackendChat({
        query: text,
        sessionId: targetSessionId,
        scope: scopeToUse,
        history: previousHistory,
        preferLocalEngine,
      });

      let assistantMsg: ChatMessage;

      if (backendResult?.reply) {
        setBackendConnected(true);
        assistantMsg = backendResult.reply;

        if (backendResult.snapshotMeta) {
          setSnapshot((prev) => ({
            ...prev,
            fetchedAt: backendResult.snapshotMeta?.fetchedAt || prev.fetchedAt,
            sourceStatuses: backendResult.snapshotMeta?.sourceStatuses || prev.sourceStatuses,
          }));
        }

        if (backendResult.session) {
          const savedSession = backendResult.session;
          setSessions((prev) => {
            const exists = prev.some((s) => s.id === savedSession.id || s.id === targetSessionId);
            if (!exists) return [savedSession, ...prev];
            return prev.map((s) =>
              s.id === targetSessionId || s.id === savedSession.id ? savedSession : s
            );
          });
          setActiveSessionId(savedSession.id);
        } else {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === targetSessionId
                ? { ...s, updatedAt: assistantMsg.timestamp, messages: [...s.messages, assistantMsg] }
                : s
            )
          );
        }
      } else {
        // Fallback path: client-side snapshot + smart engine
        let activeSnapshot = snapshot;
        if (!snapshot.fetchedAt && !isSyncingData) {
          activeSnapshot = await fetchAllCrmData();
          setSnapshot(activeSnapshot);
        }

        const reply = await askAiAssistant({
          query: text,
          history: [...previousHistory, userMsg],
          snapshot: activeSnapshot,
          scope: scopeToUse,
          aiConfig,
          preferLocalEngine,
        });

        assistantMsg = {
          id: `msg-a-${Date.now()}`,
          role: 'assistant',
          content: reply.content,
          timestamp: new Date().toISOString(),
          model: reply.model,
          sources: reply.sources,
          dataCards: reply.dataCards,
        };

        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? { ...s, updatedAt: assistantMsg.timestamp, messages: [...s.messages, assistantMsg] }
              : s
          )
        );
      }

      // Auto Voice-Over if enabled
      if (voice.autoSpeak) {
        voice.speak(assistantMsg.content, assistantMsg.id);
      }
    } catch (err) {
      const errorMsg: ChatMessage = {
        id: `msg-err-${Date.now()}`,
        role: 'assistant',
        content: `Sorry, I couldn't complete that request. ${err instanceof Error ? err.message : 'Please try again.'}`,
        timestamp: new Date().toISOString(),
        isError: true,
      };
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? { ...s, updatedAt: errorMsg.timestamp, messages: [...s.messages, errorMsg] }
            : s
        )
      );
    } finally {
      setIsSending(false);
    }
  },
  [input, isSending, activeSession, voice, selectedScope, snapshot, isSyncingData, aiConfig, preferLocalEngine]
);

const handleRegenerate = useCallback(
  (assistantIndex: number) => {
    if (!activeSession || isSending) return;
    // Find the preceding user message
    for (let i = assistantIndex - 1; i >= 0; i -= 1) {
      if (activeSession.messages[i].role === 'user') {
        const prompt = activeSession.messages[i].content;
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSession.id
              ? { ...s, messages: s.messages.slice(0, assistantIndex) }
              : s
          )
        );
        handleSend(prompt);
        break;
      }
    }
  },
  [activeSession, isSending, handleSend]
);

const handleCopy = useCallback(async (text: string, id: string) => {
  try {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  } catch {
    // ignore clipboard errors
  }
}, []);

const handleVoiceInputToggle = useCallback(() => {
  voice.toggleListening((finalTranscript) => {
    setInput((prev) => (prev ? `${prev} ${finalTranscript}` : finalTranscript));
  });
}, [voice]);

const currentModelLabel = useMemo(() => {
  if (!preferLocalEngine && flevaroConfig?.effectiveModel) {
    return flevaroConfig.effectiveModel;
  }
  if (!preferLocalEngine && aiConfig && aiConfig.provider !== 'none' && aiConfig.isEnabled !== false) {
    return aiConfig.model || (aiConfig.provider === 'gemini' ? 'Gemini AI' : 'OpenAI GPT');
  }
  return 'Flevaro Data AI';
}, [flevaroConfig, aiConfig, preferLocalEngine]);

const activeScopeMeta = DATA_SOURCE_OPTIONS.find((o) => o.key === selectedScope) || DATA_SOURCE_OPTIONS[0];
const hasMessages = (activeSession?.messages.length || 0) > 0;

return (
  <div
    className="flex h-full w-full overflow-hidden rounded-2xl border bg-white shadow-sm"
    style={{ borderColor: COLORS.border }}
  >
    {/* Collapsible ChatGPT-style History Sidebar */}
    <AiSidebar
      sessions={sessions}
      activeSessionId={activeSession?.id || ''}
      historySearch={historySearch}
      onHistorySearchChange={setHistorySearch}
      onSelectSession={(id) => {
        voice.stopSpeaking();
        setActiveSessionId(id);
      }}
      onNewChat={handleNewChat}
      onDeleteSession={handleDeleteSession}
      sourceStatuses={snapshot.sourceStatuses}
      isSyncingData={isSyncingData}
      onRefreshData={refreshAllData}
      onSelectSourcePrompt={(key) => handleSend(SOURCE_PROMPT_MAP[key], key)}
      isOpen={sidebarOpen}
      onClose={() => setSidebarOpen(false)}
    />

    {/* Main Chat Area */}
    <div className="flex min-w-0 flex-1 flex-col bg-white">
      {/* Top Header Bar: Sidebar Toggle + Model Selector + Global Search Bar + Voice-Over Toggle */}
      <header
        className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2.5 sm:flex-nowrap sm:px-5"
        style={{ borderColor: COLORS.border }}
      >
        {/* Left: Sidebar toggle + ChatGPT-style Model & Scope Dropdown */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-xl transition-colors hover:bg-emerald-50"
            style={{ color: COLORS.primaryDark }}
            title="Toggle chat sidebar"
          >
            <PanelLeft size={18} />
          </button>

          <div className="relative" ref={modelDropdownRef}>
            <button
              onClick={() => setModelDropdownOpen((v) => !v)}
              className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[14.5px] font-bold transition-colors hover:bg-emerald-50"
              style={{ color: COLORS.primaryDark }}
            >
              <span className="max-w-[140px] truncate sm:max-w-none">{currentModelLabel}</span>
              <span
                className="hidden rounded-full px-2 py-0.5 text-[10.5px] font-semibold sm:inline-block"
                style={{ backgroundColor: COLORS.primaryXlight, color: COLORS.secondary }}
              >
                {activeScopeMeta.shortLabel}
              </span>
              <ChevronDown size={15} className="opacity-70" />
            </button>

            {modelDropdownOpen && (
              <div
                className="absolute top-[calc(100%+6px)] left-0 z-40 w-[290px] overflow-hidden rounded-2xl border bg-white shadow-xl"
                style={{ borderColor: COLORS.border }}
              >
                <div className="border-b px-3.5 py-2.5" style={{ borderColor: '#E6F4EC', backgroundColor: COLORS.primaryXlight }}>
                  <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: COLORS.muted }}>
                    AI Engine
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      onClick={() => setPreferLocalEngine(false)}
                      disabled={!aiConfig || aiConfig.provider === 'none'}
                      className={`flex-1 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition-all disabled:opacity-40 ${!preferLocalEngine && aiConfig?.provider !== 'none' && aiConfig
                        ? 'text-white shadow-sm'
                        : 'bg-white text-slate-600'
                        }`}
                      style={
                        !preferLocalEngine && aiConfig?.provider !== 'none' && aiConfig
                          ? { backgroundColor: COLORS.primary }
                          : undefined
                      }
                    >
                      {aiConfig && aiConfig.provider !== 'none' ? aiConfig.provider.toUpperCase() : 'No API Key'}
                    </button>
                    <button
                      onClick={() => setPreferLocalEngine(true)}
                      className={`flex-1 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition-all ${preferLocalEngine || !aiConfig || aiConfig.provider === 'none'
                        ? 'text-white shadow-sm'
                        : 'bg-white text-slate-600'
                        }`}
                      style={
                        preferLocalEngine || !aiConfig || aiConfig.provider === 'none'
                          ? { backgroundColor: COLORS.primary }
                          : undefined
                      }
                    >
                      Data Engine
                    </button>
                  </div>
                </div>

                <div className="max-h-[280px] overflow-y-auto p-1.5">
                  <div className="px-2.5 pt-1.5 pb-1 text-[10.5px] font-bold uppercase tracking-wider" style={{ color: COLORS.subtle }}>
                    Data Scope
                  </div>
                  {DATA_SOURCE_OPTIONS.map((option) => {
                    const active = selectedScope === option.key;
                    return (
                      <button
                        key={option.key}
                        onClick={() => {
                          setSelectedScope(option.key);
                          setModelDropdownOpen(false);
                        }}
                        className="flex w-full items-start justify-between rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-emerald-50"
                      >
                        <div>
                          <div className="text-[13px] font-semibold" style={{ color: COLORS.text }}>
                            {option.label}
                          </div>
                          <div className="text-[11px]" style={{ color: COLORS.subtle }}>
                            {option.description}
                          </div>
                        </div>
                        {active && <Check size={15} className="mt-0.5 shrink-0 text-emerald-600" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Center: Global Search Bar across ALL CRM Data */}
        <div className="relative order-3 w-full sm:order-2 sm:max-w-[380px] sm:flex-1" ref={searchContainerRef}>
          <Search
            size={15}
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2"
            style={{ color: COLORS.subtle }}
          />
          <input
            ref={searchInputRef}
            type="text"
            value={globalSearch}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              setGlobalSearch(e.target.value);
              setSearchFocused(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && globalSearch.trim()) {
                e.preventDefault();
                const term = globalSearch.trim();
                setGlobalSearch('');
                setSearchFocused(false);
                handleSend(`Search all CRM data for "${term}"`);
              }
            }}
            placeholder="Search leads, staff, calls, ads, chats... (⌘K)"
            className="h-9 w-full rounded-full border bg-[#F3FBF7] pr-8 pl-10 text-[13px] outline-none transition-all focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
            style={{ borderColor: COLORS.border, color: COLORS.text }}
          />
          {globalSearch && (
            <button
              onClick={() => setGlobalSearch('')}
              className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}

          {/* Live CRM Search Results Dropdown */}
          {searchFocused && globalSearch.trim().length > 0 && (
            <div
              className="absolute top-[calc(100%+6px)] right-0 left-0 z-40 max-h-[340px] overflow-y-auto rounded-2xl border bg-white p-1.5 shadow-xl"
              style={{ borderColor: COLORS.border }}
            >
              {searchResults.length > 0 ? (
                <>
                  <div className="px-3 py-1 text-[10.5px] font-bold uppercase tracking-wider" style={{ color: COLORS.subtle }}>
                    Matches across CRM ({searchResults.length})
                  </div>
                  {searchResults.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        setGlobalSearch('');
                        setSearchFocused(false);
                        handleSend(item.queryPrompt, item.type);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors hover:bg-emerald-50"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-semibold" style={{ color: COLORS.text }}>
                          {item.title}
                        </div>
                        <div className="truncate text-[11.5px]" style={{ color: COLORS.subtle }}>
                          {item.subtitle}
                        </div>
                      </div>
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase"
                        style={{ backgroundColor: COLORS.primaryXlight, color: COLORS.secondary }}
                      >
                        {item.meta || item.type}
                      </span>
                    </button>
                  ))}
                </>
              ) : (
                <button
                  onClick={() => {
                    const term = globalSearch.trim();
                    setGlobalSearch('');
                    setSearchFocused(false);
                    handleSend(`Search all CRM data for "${term}"`);
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[13px] hover:bg-emerald-50"
                  style={{ color: COLORS.text }}
                >
                  <Search size={14} className="text-emerald-600" />
                  Ask AI to search for <strong>&ldquo;{globalSearch.trim()}&rdquo;</strong>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right: Voice-Over Auto-Read Toggle + Sync Button */}
        <div className="order-2 flex items-center gap-1.5 sm:order-3">
          <button
            onClick={() => {
              const next = !voice.autoSpeak;
              voice.setAutoSpeak(next);
              if (!next) voice.stopSpeaking();
            }}
            className={`flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[12px] font-semibold transition-all ${voice.autoSpeak ? 'text-white' : 'bg-white hover:bg-emerald-50'
              }`}
            style={{
              borderColor: voice.autoSpeak ? COLORS.primary : COLORS.border,
              backgroundColor: voice.autoSpeak ? COLORS.primary : undefined,
              color: voice.autoSpeak ? '#FFFFFF' : COLORS.primaryDark,
            }}
            title="Toggle automatic voice-over for AI replies"
          >
            {voice.autoSpeak ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span className="hidden md:inline">Voice-Over</span>
          </button>

          <button
            onClick={refreshAllData}
            disabled={isSyncingData}
            className="flex h-9 w-9 items-center justify-center rounded-xl border bg-white transition-colors hover:bg-emerald-50 disabled:opacity-50"
            style={{ borderColor: COLORS.border, color: COLORS.primaryDark }}
            title={
              snapshot.fetchedAt
                ? `Last synced ${formatTime(snapshot.fetchedAt)} — Click to refresh`
                : 'Sync all CRM data'
            }
          >
            <RefreshCw size={15} className={isSyncingData ? 'animate-spin' : ''} />
          </button>

          <button
            onClick={() => setSettingsOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border bg-white transition-colors hover:bg-emerald-50"
            style={{ borderColor: COLORS.border, color: COLORS.primaryDark }}
            title={
              backendConnected
                ? 'Flevaro AI Settings (Connected to backend)'
                : 'Flevaro AI Settings'
            }
          >
            <Settings2 size={15} />
          </button>
        </div>
      </header>

      {/* Scrollable Chat Thread / Empty State */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto flex max-w-3xl flex-col">
          {!hasMessages ? (
            <div className="flex min-h-[55vh] flex-col items-center justify-center py-6 text-center">
              <div
                className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border bg-white p-2.5 shadow-sm"
                style={{ borderColor: COLORS.border }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/login/flevaro-icon.png"
                  alt="Flevaro AI"
                  className="h-full w-full object-contain"
                />
              </div>
              <h1
                className="text-[24px] font-bold tracking-tight sm:text-[28px]"
                style={{ color: COLORS.primaryDark }}
              >
                What would you like to know?
              </h1>
              <p className="mt-1.5 max-w-md text-[14px]" style={{ color: COLORS.muted }}>
                Ask by typing, searching, or using voice — I&apos;m connected to your live leads, calls, follow-ups, teams, staff, ads, EOD reports, and inbox chats.
              </p>

              {/* Live Data Summary Pill */}
              <div
                className="mt-4 inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[12px] font-medium"
                style={{ borderColor: COLORS.border, backgroundColor: COLORS.primaryXlight, color: COLORS.primaryDark }}
              >
                {isSyncingData ? (
                  <>
                    <Loader2 size={13} className="animate-spin text-emerald-600" />
                    Syncing all CRM modules...
                  </>
                ) : (
                  <>
                    <Database size={13} className="text-emerald-600" />
                    {Object.values(snapshot.sourceStatuses).filter((s) => s.status === 'loaded').length}/8 modules connected
                    {snapshot.fetchedAt && (
                      <span style={{ color: COLORS.subtle }}>• Updated {formatTime(snapshot.fetchedAt)}</span>
                    )}
                  </>
                )}
              </div>

              {/* ChatGPT-style Quick Prompt Grid */}
              <div className="mt-8 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2">
                {QUICK_PROMPTS.map((item) => (
                  <button
                    key={item.title}
                    onClick={() => handleSend(item.prompt, item.scope)}
                    className="group flex items-start gap-3 rounded-2xl border bg-white p-4 transition-all hover:border-emerald-300 hover:bg-[#F3FBF7]/60 hover:shadow-sm"
                    style={{ borderColor: COLORS.border }}
                  >
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105"
                      style={{ backgroundColor: COLORS.primaryXlight, color: COLORS.primary }}
                    >
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-bold" style={{ color: COLORS.text }}>
                        {item.title}
                      </div>
                      <div className="mt-0.5 text-[12px]" style={{ color: COLORS.subtle }}>
                        {item.subtitle}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6 pb-4">
              {activeSession?.messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isThisSpeaking = voice.isSpeaking && voice.speakingMessageId === msg.id;

                if (isUser) {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div
                        className="max-w-[85%] rounded-3xl rounded-br-md px-5 py-3 text-[14.5px] leading-relaxed shadow-sm sm:max-w-[75%]"
                        style={{ backgroundColor: COLORS.primary, color: '#FFFFFF' }}
                      >
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="flex items-start gap-3 sm:gap-4">
                    {/* Assistant Avatar */}
                    <div
                      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-white p-1 shadow-sm"
                      style={{ borderColor: COLORS.border }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/login/flevaro-icon.png"
                        alt="Flevaro AI"
                        className="h-full w-full object-contain"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      {/* Model + Source Pills */}
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        <span className="text-[12px] font-bold" style={{ color: COLORS.primaryDark }}>
                          {msg.model || 'Flevaro AI'}
                        </span>
                        {msg.sources?.map((s) => (
                          <span
                            key={s}
                            className="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase"
                            style={{ backgroundColor: COLORS.primaryXlight, color: COLORS.secondary }}
                          >
                            {s}
                          </span>
                        ))}
                        <span className="text-[11px]" style={{ color: COLORS.subtle }}>
                          {formatTime(msg.timestamp)}
                        </span>
                      </div>

                      <div className={msg.isError ? 'rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-red-700' : ''}>
                        <AiMessageContent content={msg.content} dataCards={msg.dataCards} />
                      </div>

                      {/* Message Action Bar: Voice-Over / Copy / Regenerate */}
                      <div className="mt-2 flex items-center gap-1">
                        <button
                          onClick={() => voice.speak(msg.content, msg.id)}
                          className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors ${isThisSpeaking
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'text-slate-500 hover:bg-emerald-50 hover:text-emerald-800'
                            }`}
                          title={isThisSpeaking ? 'Stop voice-over' : 'Read aloud (Voice-Over)'}
                        >
                          {isThisSpeaking ? (
                            <>
                              <Square size={11} fill="currentColor" />
                              <span>Speaking... Stop</span>
                            </>
                          ) : (
                            <>
                              <Volume2 size={13} />
                              <span>Read aloud</span>
                            </>
                          )}
                        </button>

                        <button
                          onClick={() => handleCopy(msg.content, msg.id)}
                          className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium text-slate-500 transition-colors hover:bg-emerald-50 hover:text-emerald-800"
                          title="Copy response"
                        >
                          {copiedId === msg.id ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>

                        <button
                          onClick={() => handleRegenerate(idx)}
                          disabled={isSending}
                          className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-medium text-slate-500 transition-colors hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-40"
                          title="Regenerate response"
                        >
                          <RotateCcw size={12} />
                          <span>Retry</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {isSending && (
                <div className="flex items-start gap-3 sm:gap-4">
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-white p-1"
                    style={{ borderColor: COLORS.border }}
                  >
                    <Bot size={16} className="animate-pulse text-emerald-700" />
                  </div>
                  <div
                    className="flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-[13.5px]"
                    style={{ borderColor: COLORS.border, backgroundColor: COLORS.primaryXlight, color: COLORS.primaryDark }}
                  >
                    <Loader2 size={15} className="animate-spin text-emerald-600" />
                    <span>Analyzing your live CRM data...</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* Bottom Floating ChatGPT-style Composer */}
      <div className="border-t bg-white px-3 pt-2.5 pb-3 sm:px-6" style={{ borderColor: COLORS.border }}>
        <div className="mx-auto max-w-3xl">
          {/* Compact Scope Filter Pills */}
          <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden">
            {DATA_SOURCE_OPTIONS.map((opt) => {
              const active = selectedScope === opt.key;
              return (
                <button
                  key={opt.key}
                  onClick={() => setSelectedScope(opt.key)}
                  className={`shrink-0 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-all ${active ? 'text-white shadow-sm' : 'bg-white hover:bg-emerald-50'
                    }`}
                  style={{
                    borderColor: active ? COLORS.primary : COLORS.border,
                    backgroundColor: active ? COLORS.primary : undefined,
                    color: active ? '#FFFFFF' : COLORS.muted,
                  }}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Voice Status / Error Banner */}
          {(voice.isListening || voice.speechError || voice.isSpeaking) && (
            <div
              className="mb-2 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[12px]"
              style={{
                borderColor: voice.speechError ? '#FECACA' : COLORS.border,
                backgroundColor: voice.speechError ? '#FEF2F2' : COLORS.primaryXlight,
                color: voice.speechError ? '#B91C1C' : COLORS.primaryDark,
              }}
            >
              <div className="flex min-w-0 items-center gap-2">
                {voice.isListening && (
                  <>
                    <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-500" />
                    <span className="truncate font-medium">
                      {voice.interimTranscript ? `Listening: "${voice.interimTranscript}"` : 'Listening... Speak your question'}
                    </span>
                  </>
                )}
                {!voice.isListening && voice.isSpeaking && (
                  <>
                    <Volume2 size={14} className="shrink-0 animate-pulse text-emerald-600" />
                    <span className="truncate font-medium">Voice-over reading response aloud...</span>
                  </>
                )}
                {!voice.isListening && !voice.isSpeaking && voice.speechError && (
                  <span className="truncate">{voice.speechError}</span>
                )}
              </div>
              <button
                onClick={() => {
                  if (voice.isListening) voice.stopListening();
                  else if (voice.isSpeaking) voice.stopSpeaking();
                  else voice.setSpeechError(null);
                }}
                className="shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-semibold hover:bg-black/5"
              >
                {voice.isListening || voice.isSpeaking ? 'Stop' : 'Dismiss'}
              </button>
            </div>
          )}

          {/* Main Composer Box */}
          <div
            className="flex items-end gap-2 rounded-[24px] border bg-[#F3FBF7]/60 p-2 pl-4 shadow-sm transition-all focus-within:border-emerald-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-100"
            style={{ borderColor: COLORS.border }}
          >
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={`Ask anything about ${activeScopeMeta.label.toLowerCase()}...`}
              className="max-h-[160px] min-h-[38px] flex-1 resize-none bg-transparent py-2 text-[14.5px] leading-snug outline-none placeholder:text-[#6B9484]"
              style={{ color: COLORS.text }}
            />

            {/* Voice Input (Mic) Button */}
            <button
              type="button"
              onClick={handleVoiceInputToggle}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-all ${voice.isListening
                ? 'animate-pulse bg-red-500 text-white shadow-md'
                : 'bg-white text-emerald-800 hover:bg-emerald-100 border'
                }`}
              style={!voice.isListening ? { borderColor: COLORS.border } : undefined}
              title={voice.isListening ? 'Stop voice input' : 'Start voice input (Speak)'}
            >
              {voice.isListening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>

            {/* Stop Voice-Over or Send Button */}
            {voice.isSpeaking && !input.trim() ? (
              <button
                type="button"
                onClick={voice.stopSpeaking}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-white shadow-sm transition-all hover:bg-emerald-800"
                title="Stop voice-over"
              >
                <Square size={13} fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSend()}
                disabled={!input.trim() || isSending}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                style={{ backgroundColor: COLORS.primary }}
                title="Send message"
              >
                {isSending ? <Loader2 size={16} className="animate-spin" /> : <ArrowUp size={18} strokeWidth={2.5} />}
              </button>
            )}
          </div>

          <div className="mt-1.5 flex items-center justify-between px-2 text-[11px]" style={{ color: COLORS.subtle }}>
            <span className="flex items-center gap-1">
              <Megaphone size={11} />
              Click <strong>Read aloud</strong> on any reply or enable <strong>Voice-Over</strong> above.
            </span>
            <span className="hidden sm:inline">Enter to send • Shift+Enter for new line</span>
          </div>
        </div>
      </div>
    </div>
    {/* Backend Flevaro AI Settings Modal */}
    <AiSettingsModal
      open={settingsOpen}
      config={flevaroConfig}
      onClose={() => setSettingsOpen(false)}
      onSave={async (payload) => {
        const saved = await saveFlevaroAiConfig(payload);
        setFlevaroConfig(saved);
        setBackendConnected(true);
        if (payload.autoSpeak !== undefined) {
          voice.setAutoSpeak(Boolean(payload.autoSpeak));
        }
        await refreshAllData();
      }}
      onReset={async () => {
        await deleteFlevaroAiConfig();
        setFlevaroConfig(null);
        await refreshAllData();
      }}
    />
  </div>
);
}
