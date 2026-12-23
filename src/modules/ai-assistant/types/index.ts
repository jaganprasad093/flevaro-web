export type DataSourceKey =
  | 'all'
  | 'leads'
  | 'calls'
  | 'followups'
  | 'teams'
  | 'staff'
  | 'ads'
  | 'eod'
  | 'conversations';

export type AssistantSourceKey = Exclude<DataSourceKey, 'all'>;

export interface DataCardStat {
  label: string;
  value: string | number;
  subtext?: string;
}

export interface DataCardTable {
  title?: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}

export interface DataCard {
  type: 'stats' | 'table';
  title?: string;
  stats?: DataCardStat[];
  table?: DataCardTable;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  model?: string;
  sources?: AssistantSourceKey[];
  dataCards?: DataCard[];
  isError?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface SourceStatus {
  key: AssistantSourceKey;
  label: string;
  status: 'idle' | 'loading' | 'loaded' | 'error';
  count: number;
  error?: string;
}

export interface CrmDataSnapshot {
  fetchedAt: string | null;
  organizationId?: string;
  leadSummary: {
    totalLeads: number;
    unAssignedCount: number;
    newLeadCount: number;
    hotLeadCount: number;
    followUpCount: number;
    closedLeadCount: number;
    registerCount: number;
    rnrCount: number;
    totalAssignedCount: number;
    staffLeadCounts: Array<{ name?: string; userName?: string; count?: number; totalLeads?: number }>;
  } | null;
  leads: Array<{
    id: string;
    name: string;
    mobileNumber?: string;
    email?: string;
    status?: string;
    source?: string;
    assignedTo?: string;
    createdAt?: string;
  }>;
  topPerformers: Array<{
    name: string;
    role?: string;
    metric?: string | number;
    closedCount?: number;
    totalLeads?: number;
  }>;
  callAnalytics: {
    totalCalls: number;
    incoming: number;
    outgoing: number;
    missed: number;
    rejected: number;
    avgDuration: string;
    raw?: Record<string, unknown>;
  } | null;
  staffCallBreakdown: Array<{
    id: string;
    name: string;
    callsMade: number;
    received: number;
    missed: number;
    avgDuration: string;
  }>;
  followUpSummary: Record<string, unknown> | null;
  followUps: Array<{
    id: string | number;
    leadName: string;
    phone?: string;
    type?: string;
    status?: string;
    scheduledDate?: string;
    staffName?: string;
    remarks?: string;
  }>;
  teams: Array<{
    id: string;
    name: string;
    category?: string;
    memberCount?: number;
    isActive?: boolean;
  }>;
  staff: Array<{
    id: string;
    name: string;
    email?: string;
    role?: string;
    phone?: string;
    teamName?: string;
    status?: string;
  }>;
  ads: Array<{
    id: string;
    name: string;
    platform?: string;
    status?: string;
    leadCount?: number;
  }>;
  eodReports: Array<{
    userName: string;
    role?: string;
    submitted?: boolean;
    callStats?: Record<string, unknown>;
    leadStats?: Record<string, unknown>;
  }>;
  conversations: Array<{
    id: string;
    name: string;
    channel: string;
    phone?: string;
    lastMessage?: string;
    unreadCount?: number;
    updatedAt?: string;
  }>;
  sourceStatuses: Record<AssistantSourceKey, SourceStatus>;
}

export interface SearchResultItem {
  id: string;
  type: AssistantSourceKey;
  title: string;
  subtitle: string;
  meta?: string;
  queryPrompt: string;
}

export type FlevaroAiProvider = 'auto' | 'gemini' | 'openai' | 'none';

export interface FlevaroAiConfigData {
  id?: string | null;
  provider: FlevaroAiProvider;
  model?: string | null;
  apiKey?: string;
  hasApiKey?: boolean;
  systemPrompt?: string;
  enabledSources: AssistantSourceKey[];
  voiceEnabled: boolean;
  autoSpeak: boolean;
  isEnabled: boolean;
  effectiveProvider?: string;
  effectiveModel?: string | null;
  effectiveSource?: string;
}

export const DATA_SOURCE_OPTIONS: Array<{
  key: DataSourceKey;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  { key: 'all', label: 'All CRM Data', shortLabel: 'All Data', description: 'Search across leads, calls, follow-ups, teams, staff, ads, EOD & chats' },
  { key: 'leads', label: 'Leads & Pipeline', shortLabel: 'Leads', description: 'Counts, statuses, unassigned, hot & closed leads' },
  { key: 'calls', label: 'Call Analytics', shortLabel: 'Calls', description: 'Incoming, outgoing, missed calls & staff breakdown' },
  { key: 'followups', label: 'Follow-ups', shortLabel: 'Follow-ups', description: 'Pending, overdue, completed & scheduled follow-ups' },
  { key: 'teams', label: 'Teams', shortLabel: 'Teams', description: 'Team list, categories, members & status' },
  { key: 'staff', label: 'Staff & Performers', shortLabel: 'Staff', description: 'Team members, roles & top performers' },
  { key: 'ads', label: 'Ads Analytics', shortLabel: 'Ads', description: 'Campaigns, platforms & ad performance' },
  { key: 'eod', label: 'EOD Reports', shortLabel: 'EOD', description: 'Daily submission status & staff summaries' },
  { key: 'conversations', label: 'Inbox Chats', shortLabel: 'Chats', description: 'WhatsApp & Instagram conversations' },
];
