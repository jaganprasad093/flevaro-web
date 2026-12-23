'use client';

import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Database,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
  AlertCircle,
} from 'lucide-react';
import { COLORS } from '@/core/components/theme/colors';
import type { AssistantSourceKey, ChatSession, SourceStatus } from '../types';

interface AiSidebarProps {
  sessions: ChatSession[];
  activeSessionId: string;
  historySearch: string;
  onHistorySearchChange: (val: string) => void;
  onSelectSession: (id: string) => void;
  onNewChat: () => void;
  onDeleteSession: (id: string) => void;
  sourceStatuses: Record<AssistantSourceKey, SourceStatus>;
  isSyncingData: boolean;
  onRefreshData: () => void;
  onSelectSourcePrompt: (key: AssistantSourceKey) => void;
  isOpen: boolean;
  onClose: () => void;
}

function getDateGroup(isoDate: string): 'Today' | 'Yesterday' | 'Previous' {
  const date = new Date(isoDate);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86400000;
  const ts = date.getTime();
  if (ts >= startToday) return 'Today';
  if (ts >= startYesterday) return 'Yesterday';
  return 'Previous';
}

export function AiSidebar({
  sessions,
  activeSessionId,
  historySearch,
  onHistorySearchChange,
  onSelectSession,
  onNewChat,
  onDeleteSession,
  sourceStatuses,
  isSyncingData,
  onRefreshData,
  onSelectSourcePrompt,
  isOpen,
  onClose,
}: AiSidebarProps) {
  const filteredSessions = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [sessions, historySearch]);

  const grouped = useMemo(() => {
    const groups: Record<'Today' | 'Yesterday' | 'Previous', ChatSession[]> = {
      Today: [],
      Yesterday: [],
      Previous: [],
    };
    filteredSessions.forEach((s) => {
      groups[getDateGroup(s.updatedAt)].push(s);
    });
    return groups;
  }, [filteredSessions]);

  const sourceList = Object.values(sourceStatuses);

  const sidebarBody = (
    <div className="flex h-full flex-col bg-[#FAFCFB]">
      {/* Header + New Chat */}
      <div className="flex items-center gap-2 border-b p-3" style={{ borderColor: COLORS.border }}>
        <button
          onClick={() => {
            onNewChat();
            onClose();
          }}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold text-white transition-all hover:opacity-90 active:scale-[0.99]"
          style={{ backgroundColor: COLORS.primary }}
        >
          <Plus size={16} strokeWidth={2.5} />
          New Chat
        </button>
        <button
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-xl border text-slate-500 hover:bg-slate-100 lg:hidden"
          style={{ borderColor: COLORS.border }}
          aria-label="Close chat sidebar"
        >
          <X size={16} />
        </button>
      </div>

      {/* Chat History Search Bar */}
      <div className="px-3 pt-3 pb-2">
        <div className="relative">
          <Search
            size={14}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
            style={{ color: COLORS.subtle }}
          />
          <input
            type="text"
            value={historySearch}
            onChange={(e) => onHistorySearchChange(e.target.value)}
            placeholder="Search chats..."
            className="w-full rounded-xl border bg-white py-2 pr-8 pl-9 text-[13px] outline-none transition-all focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            style={{ borderColor: COLORS.border, color: COLORS.text }}
          />
          {historySearch && (
            <button
              onClick={() => onHistorySearchChange('')}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              aria-label="Clear chat search"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto px-2 py-2">
        {filteredSessions.length === 0 ? (
          <div className="px-3 py-6 text-center text-[12.5px]" style={{ color: COLORS.subtle }}>
            {historySearch ? 'No matching chats found' : 'No conversations yet'}
          </div>
        ) : (
          (['Today', 'Yesterday', 'Previous'] as const).map((groupName) => {
            const list = grouped[groupName];
            if (!list.length) return null;
            return (
              <div key={groupName} className="mb-3">
                <div
                  className="px-2.5 pb-1.5 text-[10.5px] font-bold uppercase tracking-wider"
                  style={{ color: COLORS.subtle }}
                >
                  {groupName}
                </div>
                <div className="space-y-0.5">
                  {list.map((session) => {
                    const isActive = session.id === activeSessionId;
                    return (
                      <div
                        key={session.id}
                        className={`group flex items-center gap-2 rounded-xl px-2.5 py-2 text-[13px] transition-all cursor-pointer ${
                          isActive ? 'font-semibold shadow-sm' : 'hover:bg-emerald-50/70'
                        }`}
                        style={{
                          backgroundColor: isActive ? COLORS.primaryLight : 'transparent',
                          color: isActive ? COLORS.primaryDark : COLORS.text,
                        }}
                        onClick={() => {
                          onSelectSession(session.id);
                          onClose();
                        }}
                      >
                        <MessageSquare
                          size={14}
                          className="shrink-0 opacity-70"
                          style={{ color: isActive ? COLORS.primary : COLORS.muted }}
                        />
                        <span className="min-w-0 flex-1 truncate">{session.title}</span>
                        {sessions.length > 1 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteSession(session.id);
                            }}
                            className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 group-hover:flex"
                            title="Delete chat"
                          >
                            <Trash2 size={12.5} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Connected CRM Data Sources Status */}
      <div className="border-t p-3" style={{ borderColor: COLORS.border }}>
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider" style={{ color: COLORS.muted }}>
            <Database size={12} />
            Live CRM Data
          </div>
          <button
            onClick={onRefreshData}
            disabled={isSyncingData}
            className="flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-medium transition-colors hover:bg-emerald-50 disabled:opacity-50"
            style={{ color: COLORS.secondary }}
            title="Refresh all CRM data"
          >
            <RefreshCw size={11} className={isSyncingData ? 'animate-spin' : ''} />
            Sync
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {sourceList.map((src) => (
            <button
              key={src.key}
              onClick={() => {
                onSelectSourcePrompt(src.key);
                onClose();
              }}
              className="flex items-center justify-between rounded-lg border bg-white px-2 py-1.5 text-left text-[11.5px] transition-all hover:border-emerald-300 hover:bg-emerald-50/50"
              style={{ borderColor: '#E6F4EC' }}
              title={`Ask AI about ${src.label}`}
            >
              <span className="flex min-w-0 items-center gap-1.5 truncate" style={{ color: COLORS.text }}>
                {src.status === 'loading' ? (
                  <Loader2 size={11} className="shrink-0 animate-spin text-emerald-600" />
                ) : src.status === 'loaded' ? (
                  <CheckCircle2 size={11} className="shrink-0 text-emerald-600" />
                ) : src.status === 'error' ? (
                  <AlertCircle size={11} className="shrink-0 text-amber-500" />
                ) : (
                  <span className="h-2 w-2 shrink-0 rounded-full bg-slate-300" />
                )}
                <span className="truncate">{src.label}</span>
              </span>
              <span className="ml-1 shrink-0 font-semibold" style={{ color: COLORS.muted }}>
                {src.status === 'loaded' ? src.count : '—'}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden h-full shrink-0 overflow-hidden border-r transition-all duration-200 lg:block ${
          isOpen ? 'w-[272px]' : 'w-0 border-r-0'
        }`}
        style={{ borderColor: COLORS.border }}
      >
        <div className="h-full w-[272px]">{sidebarBody}</div>
      </aside>

      {/* Mobile overlay drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[1px]" onClick={onClose} />
          <aside className="relative h-full w-[280px] max-w-[85vw] shadow-2xl">{sidebarBody}</aside>
        </div>
      )}
    </>
  );
}
