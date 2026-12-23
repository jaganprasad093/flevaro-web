'use client';

import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, RotateCcw, Save, Settings2, X } from 'lucide-react';
import { COLORS } from '@/core/components/theme/colors';
import {
  DATA_SOURCE_OPTIONS,
  type AssistantSourceKey,
  type FlevaroAiConfigData,
  type FlevaroAiProvider,
} from '../types';

interface AiSettingsModalProps {
  open: boolean;
  config: FlevaroAiConfigData | null;
  onClose: () => void;
  onSave: (payload: Partial<FlevaroAiConfigData>) => Promise<void>;
  onReset: () => Promise<void>;
}

const MODEL_SUGGESTIONS: Record<'gemini' | 'openai', string[]> = {
  gemini: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-1.5-pro', 'gemini-1.5-flash'],
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4-turbo', 'gpt-3.5-turbo'],
};

const ALL_SOURCE_KEYS: AssistantSourceKey[] = [
  'leads',
  'calls',
  'followups',
  'teams',
  'staff',
  'ads',
  'eod',
  'conversations',
];

export function AiSettingsModal({ open, config, onClose, onSave, onReset }: AiSettingsModalProps) {
  const [provider, setProvider] = useState<FlevaroAiProvider>('auto');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [enabledSources, setEnabledSources] = useState<AssistantSourceKey[]>(ALL_SOURCE_KEYS);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProvider(config?.provider || 'auto');
    setModel(config?.model || '');
    setApiKey(config?.hasApiKey ? '••••••••' : '');
    setSystemPrompt(config?.systemPrompt || '');
    setEnabledSources(
      config?.enabledSources?.length ? config.enabledSources : ALL_SOURCE_KEYS
    );
    setVoiceEnabled(config?.voiceEnabled !== false);
    setAutoSpeak(Boolean(config?.autoSpeak));
    setIsEnabled(config?.isEnabled !== false);
    setError(null);
  }, [open, config]);

  if (!open) return null;

  const toggleSource = (key: AssistantSourceKey) => {
    setEnabledSources((prev) =>
      prev.includes(key)
        ? prev.length > 1
          ? prev.filter((k) => k !== key)
          : prev
        : [...prev, key]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave({
        provider,
        model: model.trim() || null,
        apiKey: apiKey.trim() || undefined,
        systemPrompt,
        enabledSources,
        voiceEnabled,
        autoSpeak,
        isEnabled,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setError(null);
    try {
      await onReset();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset configuration');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border bg-white shadow-2xl"
        style={{ borderColor: COLORS.border }}
      >
        <div
          className="flex items-center justify-between border-b px-5 py-4"
          style={{ borderColor: COLORS.border, backgroundColor: COLORS.primaryXlight }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: COLORS.primary }}
            >
              <Settings2 size={18} />
            </div>
            <div>
              <h2 className="text-[15.5px] font-bold" style={{ color: COLORS.primaryDark }}>
                Flevaro AI Backend Settings
              </h2>
              <p className="text-[12px]" style={{ color: COLORS.muted }}>
                Connected to <code>flevaro_ai_configs</code> • Active:{' '}
                <strong>{config?.effectiveModel || config?.effectiveProvider || 'Flevaro Data AI'}</strong>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">
              {error}
            </div>
          )}

          {/* Enable Toggle */}
          <label
            className="flex cursor-pointer items-center justify-between rounded-xl border p-3"
            style={{ borderColor: COLORS.border }}
          >
            <div>
              <div className="text-[13.5px] font-semibold" style={{ color: COLORS.text }}>
                Enable Flevaro AI
              </div>
              <div className="text-[11.5px]" style={{ color: COLORS.subtle }}>
                When disabled, only the local Data Engine answers queries.
              </div>
            </div>
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
              className="h-4 w-4 accent-emerald-700"
            />
          </label>

          {/* Provider */}
          <div>
            <label className="mb-1.5 block text-[12px] font-bold uppercase tracking-wider" style={{ color: COLORS.muted }}>
              AI Provider
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { key: 'auto', label: 'Auto' },
                  { key: 'gemini', label: 'Gemini' },
                  { key: 'openai', label: 'OpenAI' },
                  { key: 'none', label: 'Data Only' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setProvider(item.key)}
                  className={`rounded-xl border px-3 py-2 text-[12.5px] font-semibold transition-all ${
                    provider === item.key ? 'text-white shadow-sm' : 'bg-white hover:bg-emerald-50'
                  }`}
                  style={{
                    borderColor: provider === item.key ? COLORS.primary : COLORS.border,
                    backgroundColor: provider === item.key ? COLORS.primary : undefined,
                    color: provider === item.key ? '#FFFFFF' : COLORS.text,
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Model + API Key */}
          {(provider === 'gemini' || provider === 'openai' || provider === 'auto') && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-[12px] font-bold uppercase tracking-wider" style={{ color: COLORS.muted }}>
                  Model (Optional)
                </label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  list="flevaro-ai-models"
                  placeholder={provider === 'openai' ? 'gpt-4o-mini' : 'gemini-2.5-flash'}
                  className="w-full rounded-xl border px-3 py-2 text-[13px] outline-none focus:border-emerald-500"
                  style={{ borderColor: COLORS.border, color: COLORS.text }}
                />
                <datalist id="flevaro-ai-models">
                  {(provider === 'openai' ? MODEL_SUGGESTIONS.openai : MODEL_SUGGESTIONS.gemini).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="mb-1.5 block text-[12px] font-bold uppercase tracking-wider" style={{ color: COLORS.muted }}>
                  API Key Override
                </label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="Reuses Integrations AI key if empty"
                    className="w-full rounded-xl border py-2 pr-9 pl-3 text-[13px] outline-none focus:border-emerald-500"
                    style={{ borderColor: COLORS.border, color: COLORS.text }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* System Prompt */}
          <div>
            <label className="mb-1.5 block text-[12px] font-bold uppercase tracking-wider" style={{ color: COLORS.muted }}>
              System Prompt (Optional)
            </label>
            <textarea
              rows={3}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Customize how Flevaro AI analyzes and responds to your CRM data..."
              className="w-full resize-none rounded-xl border px-3 py-2 text-[13px] outline-none focus:border-emerald-500"
              style={{ borderColor: COLORS.border, color: COLORS.text }}
            />
          </div>

          {/* Enabled CRM Data Sources */}
          <div>
            <label className="mb-1.5 block text-[12px] font-bold uppercase tracking-wider" style={{ color: COLORS.muted }}>
              Connected CRM Data Sources
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {DATA_SOURCE_OPTIONS.filter((o) => o.key !== 'all').map((opt) => {
                const key = opt.key as AssistantSourceKey;
                const checked = enabledSources.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleSource(key)}
                    className={`rounded-xl border px-2.5 py-2 text-[12px] font-semibold transition-all ${
                      checked ? 'border-emerald-500 bg-emerald-50 text-emerald-900' : 'bg-white text-slate-500'
                    }`}
                    style={!checked ? { borderColor: COLORS.border } : undefined}
                  >
                    {opt.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voice Defaults */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label
              className="flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5"
              style={{ borderColor: COLORS.border }}
            >
              <span className="text-[12.5px] font-medium" style={{ color: COLORS.text }}>
                Voice Input Enabled
              </span>
              <input
                type="checkbox"
                checked={voiceEnabled}
                onChange={(e) => setVoiceEnabled(e.target.checked)}
                className="h-4 w-4 accent-emerald-700"
              />
            </label>
            <label
              className="flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5"
              style={{ borderColor: COLORS.border }}
            >
              <span className="text-[12.5px] font-medium" style={{ color: COLORS.text }}>
                Auto Voice-Over Replies
              </span>
              <input
                type="checkbox"
                checked={autoSpeak}
                onChange={(e) => setAutoSpeak(e.target.checked)}
                className="h-4 w-4 accent-emerald-700"
              />
            </label>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between border-t pt-4" style={{ borderColor: COLORS.border }}>
            <button
              type="button"
              onClick={handleReset}
              disabled={resetting || saving}
              className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[12.5px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
              style={{ borderColor: '#FECACA' }}
            >
              {resetting ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
              Reset
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border px-4 py-2 text-[12.5px] font-semibold hover:bg-slate-50"
                style={{ borderColor: COLORS.border, color: COLORS.text }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || resetting}
                className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-[12.5px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: COLORS.primary }}
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                Save Settings
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
