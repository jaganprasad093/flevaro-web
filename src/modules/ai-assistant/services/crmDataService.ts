import { api } from '@/core/api/axios';
import { API_ENDPOINTS } from '@/core/api/api';
import { getUser } from '@/core/utils/auth';
import { getLeadSummary, getTopPerformers } from '@/modules/overview/api/overviewApi';
import { leadsApi } from '@/modules/leads/api/leadsApi';
import { getCallAnalytics, getStaffCallBreakdown } from '@/modules/calls/api/callsApi';
import { getFollowUps, getFollowUpSummary } from '@/modules/follow-up/api/followUpApi';
import { TeamsService } from '@/modules/teams/services/teams.service';
import { StaffService } from '@/modules/staffs/services/staff.service';
import { getAllAds } from '@/modules/ads/api/adsApi';
import { getEodStaffSummary } from '@/modules/eod/api/eodApi';
import { getAiConfig, testAiPrompt, type AiConfigResponse } from '@/modules/integration/api/aiApi';
import type {
  AssistantSourceKey,
  ChatMessage,
  ChatSession,
  CrmDataSnapshot,
  DataCard,
  DataSourceKey,
  FlevaroAiConfigData,
  SearchResultItem,
  SourceStatus,
} from '../types';

type AnyRecord = Record<string, unknown>;

const SOURCE_LABELS: Record<AssistantSourceKey, string> = {
  leads: 'Leads',
  calls: 'Calls',
  followups: 'Follow-ups',
  teams: 'Teams',
  staff: 'Staff',
  ads: 'Ads',
  eod: 'EOD Reports',
  conversations: 'Inbox Chats',
};

export function createInitialSourceStatuses(): Record<AssistantSourceKey, SourceStatus> {
  const keys: AssistantSourceKey[] = [
    'leads',
    'calls',
    'followups',
    'teams',
    'staff',
    'ads',
    'eod',
    'conversations',
  ];
  return keys.reduce((acc, key) => {
    acc[key] = { key, label: SOURCE_LABELS[key], status: 'idle', count: 0 };
    return acc;
  }, {} as Record<AssistantSourceKey, SourceStatus>);
}

export function createEmptySnapshot(): CrmDataSnapshot {
  return {
    fetchedAt: null,
    leadSummary: null,
    leads: [],
    topPerformers: [],
    callAnalytics: null,
    staffCallBreakdown: [],
    followUpSummary: null,
    followUps: [],
    teams: [],
    staff: [],
    ads: [],
    eodReports: [],
    conversations: [],
    sourceStatuses: createInitialSourceStatuses(),
  };
}

function asNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return fallback;
}

function formatDateShort(value?: string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getSessionUser(): { organizationId?: string; role?: string; userName?: string } {
  const user = getUser<{
    organizationId?: string;
    role?: string;
    userName?: string;
    organization?: { id?: string };
  }>();
  return {
    organizationId: user?.organization?.id || user?.organizationId,
    role: user?.role,
    userName: user?.userName,
  };
}

/**
 * Fetches live CRM data from all existing backend endpoints in parallel.
 * Uses Promise.allSettled so one failing module never blocks the others.
 */
export async function fetchAllCrmData(): Promise<CrmDataSnapshot> {
  const { organizationId, role } = getSessionUser();
  const statuses = createInitialSourceStatuses();
  const snapshot = createEmptySnapshot();
  snapshot.organizationId = organizationId;

  (Object.keys(statuses) as AssistantSourceKey[]).forEach((k) => {
    statuses[k] = { ...statuses[k], status: 'loading' };
  });

  const [
    leadSummaryRes,
    leadsRes,
    topPerfRes,
    callAnalyticsRes,
    staffCallRes,
    followUpSummaryRes,
    followUpsRes,
    teamsRes,
    staffRes,
    adsRes,
    eodRes,
    convRes,
  ] = await Promise.allSettled([
    getLeadSummary({ filter: 'Overall' }),
    leadsApi.fetchLeads({ limit: 50, offset: 0, filter: 'Overall' }),
    getTopPerformers(),
    getCallAnalytics(),
    getStaffCallBreakdown(),
    getFollowUpSummary({}),
    getFollowUps({ page: 1, limit: 30 }),
    organizationId ? TeamsService.getAllTeams({ organizationId }) : Promise.resolve({ status: 'failed', data: [] }),
    organizationId ? StaffService.getAllStaff(organizationId, role) : Promise.resolve({ status: 'failed', data: [] }),
    getAllAds(),
    getEodStaffSummary({}),
    api.get('/whatsapp/conversations'),
  ]);

  // ── Leads ──────────────────────────────────────────────────────────
  if (leadSummaryRes.status === 'fulfilled' && leadSummaryRes.value) {
    const ls = leadSummaryRes.value;
    const lc = (ls.leadCounts || ls.statusCounts || {}) as AnyRecord;
    snapshot.leadSummary = {
      totalLeads: asNumber(ls.totalLeads || lc.allLeadsCount),
      unAssignedCount: asNumber(ls.unAssignedCount || lc.unAssignedLeadCount),
      newLeadCount: asNumber(lc.newLeadCount ?? lc.newLead),
      hotLeadCount: asNumber(lc.hotLeadCount ?? lc.hotLead),
      followUpCount: asNumber(lc.followUpCount ?? lc.followUp),
      closedLeadCount: asNumber(lc.closedLeadCount ?? lc.totalClosedCount ?? lc.closed),
      registerCount: asNumber(lc.registerCount ?? lc.registered),
      rnrCount: asNumber(lc.rnrCount ?? lc.rnr),
      totalAssignedCount: asNumber(lc.totalAssignedCount),
      staffLeadCounts: Array.isArray(ls.staffLeadCounts)
        ? (ls.staffLeadCounts as Array<{ name?: string; userName?: string; count?: number; totalLeads?: number }>)
        : [],
    };
  }

  if (leadsRes.status === 'fulfilled' && Array.isArray(leadsRes.value?.data)) {
    snapshot.leads = leadsRes.value.data.map((raw) => {
      const l = raw as unknown as AnyRecord;
      const assignedObj = (l.assignedTo || l.staff || l.user) as AnyRecord | undefined;
      return {
        id: asString(l.id || l._id),
        name: asString(l.userName || l.name || 'Unnamed Lead'),
        mobileNumber: asString(l.mobileNumber || l.phone),
        email: asString(l.email),
        status: asString(l.status || 'Unknown'),
        source: asString(l.leadSource || l.source),
        assignedTo:
          typeof l.assignedTo === 'string'
            ? l.assignedTo
            : asString(assignedObj?.userName || assignedObj?.name),
        createdAt: asString(l.createdAt),
      };
    });
  }

  if (topPerfRes.status === 'fulfilled' && topPerfRes.value) {
    const rawTop = topPerfRes.value as unknown as AnyRecord;
    const candidates =
      (Array.isArray(rawTop.topPerformers) && rawTop.topPerformers) ||
      (Array.isArray(rawTop.performers) && rawTop.performers) ||
      (Array.isArray(rawTop) && rawTop) ||
      [];
    snapshot.topPerformers = (candidates as AnyRecord[]).slice(0, 10).map((p) => ({
      name: asString(p.userName || p.name || 'Team Member'),
      role: asString(p.role),
      metric: asNumber(p.closedCount ?? p.totalClosed ?? p.conversions ?? p.count ?? p.totalLeads),
      closedCount: asNumber(p.closedCount ?? p.totalClosed),
      totalLeads: asNumber(p.totalLeads ?? p.leadCount),
    }));
  }

  if (leadSummaryRes.status === 'fulfilled' || leadsRes.status === 'fulfilled') {
    statuses.leads = {
      key: 'leads',
      label: 'Leads',
      status: 'loaded',
      count: snapshot.leadSummary?.totalLeads || snapshot.leads.length,
    };
  } else {
    statuses.leads = { key: 'leads', label: 'Leads', status: 'error', count: 0, error: 'Unavailable' };
  }

  // ── Calls ──────────────────────────────────────────────────────────
  if (callAnalyticsRes.status === 'fulfilled' && callAnalyticsRes.value) {
    const ca = callAnalyticsRes.value as unknown as AnyRecord;
    const summary = (ca.summary || ca.counts || ca) as AnyRecord;
    snapshot.callAnalytics = {
      totalCalls: asNumber(summary.totalCalls ?? summary.total ?? summary.allCalls),
      incoming: asNumber(summary.incoming ?? summary.incomingCalls ?? summary.received),
      outgoing: asNumber(summary.outgoing ?? summary.outgoingCalls ?? summary.callsMade),
      missed: asNumber(summary.missed ?? summary.missedCalls),
      rejected: asNumber(summary.rejected ?? summary.rejectedCalls),
      avgDuration: asString(summary.avgDuration ?? summary.averageDuration ?? '—'),
      raw: ca,
    };
  }

  if (staffCallRes.status === 'fulfilled' && Array.isArray(staffCallRes.value)) {
    snapshot.staffCallBreakdown = staffCallRes.value.map((s) => ({
      id: asString(s.id),
      name: asString(s.name || 'Staff'),
      callsMade: asNumber(s.callsMade),
      received: asNumber(s.received),
      missed: asNumber(s.missed),
      avgDuration: asString(s.avgDuration || '—'),
    }));
  }

  if (callAnalyticsRes.status === 'fulfilled' || staffCallRes.status === 'fulfilled') {
    const count =
      snapshot.callAnalytics?.totalCalls ||
      snapshot.staffCallBreakdown.reduce((sum, s) => sum + s.callsMade + s.received + s.missed, 0);
    statuses.calls = { key: 'calls', label: 'Calls', status: 'loaded', count };
  } else {
    statuses.calls = { key: 'calls', label: 'Calls', status: 'error', count: 0, error: 'Unavailable' };
  }

  // ── Follow-ups ─────────────────────────────────────────────────────
  if (followUpSummaryRes.status === 'fulfilled' && followUpSummaryRes.value?.data) {
    snapshot.followUpSummary = followUpSummaryRes.value.data as unknown as AnyRecord;
  }

  if (followUpsRes.status === 'fulfilled' && Array.isArray(followUpsRes.value?.data)) {
    snapshot.followUps = followUpsRes.value.data.map((raw) => {
      const f = raw as unknown as AnyRecord;
      const lead = f.lead as AnyRecord | undefined;
      const staff = (f.staff || f.user || f.assignedUser) as AnyRecord | undefined;
      return {
        id: (f.id as string | number) ?? '',
        leadName: asString(lead?.userName || lead?.name || f.leadName || 'Lead'),
        phone: asString(lead?.mobileNumber || f.phone),
        type: asString(f.type || 'Follow-up'),
        status: asString(f.status || 'Pending'),
        scheduledDate: asString(f.followUpDate || f.scheduledDate || f.date),
        staffName: asString(staff?.userName || staff?.name || f.staffName),
        remarks: asString(f.remarks || f.notes),
      };
    });
  }

  if (followUpSummaryRes.status === 'fulfilled' || followUpsRes.status === 'fulfilled') {
    const s = snapshot.followUpSummary;
    const totalFromSummary = s
      ? asNumber(s.total ?? s.totalFollowUps ?? (asNumber(s.pending) + asNumber(s.completed) + asNumber(s.overdue)))
      : 0;
    statuses.followups = {
      key: 'followups',
      label: 'Follow-ups',
      status: 'loaded',
      count: totalFromSummary || snapshot.followUps.length,
    };
  } else {
    statuses.followups = { key: 'followups', label: 'Follow-ups', status: 'error', count: 0, error: 'Unavailable' };
  }

  // ── Teams ──────────────────────────────────────────────────────────
  if (teamsRes.status === 'fulfilled') {
    const rawData = (teamsRes.value as unknown as AnyRecord)?.data;
    const list = Array.isArray(rawData) ? rawData : [];
    snapshot.teams = list.map((raw) => {
      const t = raw as AnyRecord;
      const members = t.members || t.staffMembers || t.users;
      return {
        id: asString(t.id || t._id),
        name: asString(t.name || t.teamName || 'Unnamed Team'),
        category: asString(t.category || t.typeCategory),
        memberCount: Array.isArray(members) ? members.length : asNumber(t.memberCount ?? t.staffCount),
        isActive: t.isActive !== false && t.status !== 'inactive',
      };
    });
    statuses.teams = { key: 'teams', label: 'Teams', status: 'loaded', count: snapshot.teams.length };
  } else {
    statuses.teams = { key: 'teams', label: 'Teams', status: 'error', count: 0, error: 'Unavailable' };
  }

  // ── Staff ──────────────────────────────────────────────────────────
  if (staffRes.status === 'fulfilled') {
    const rawData = (staffRes.value as unknown as AnyRecord)?.data;
    const list = Array.isArray(rawData) ? rawData : [];
    snapshot.staff = list.map((raw) => {
      const s = raw as AnyRecord;
      const team = s.team as AnyRecord | undefined;
      return {
        id: asString(s.id || s._id),
        name: asString(s.userName || s.name || 'Staff Member'),
        email: asString(s.email),
        role: asString(s.role || 'Staff'),
        phone: asString(s.mobileNumber || s.phone),
        teamName: asString(team?.name || s.teamName),
        status: asString(s.attendanceStatus || s.status),
      };
    });
    statuses.staff = { key: 'staff', label: 'Staff', status: 'loaded', count: snapshot.staff.length };
  } else {
    statuses.staff = { key: 'staff', label: 'Staff', status: 'error', count: 0, error: 'Unavailable' };
  }

  // ── Ads ────────────────────────────────────────────────────────────
  if (adsRes.status === 'fulfilled' && Array.isArray(adsRes.value)) {
    snapshot.ads = adsRes.value.map((raw) => {
      const a = raw as unknown as AnyRecord;
      return {
        id: asString(a.adId || a.id || a._id),
        name: asString(a.adName || a.name || a.campaignName || 'Ad Campaign'),
        platform: asString(a.platform || a.source || 'Meta'),
        status: asString(a.status || (a.isActive ? 'Active' : 'Inactive')),
        leadCount: asNumber(a.leadCount ?? a.totalLeads ?? a.leadsCount),
      };
    });
    statuses.ads = { key: 'ads', label: 'Ads', status: 'loaded', count: snapshot.ads.length };
  } else {
    statuses.ads = { key: 'ads', label: 'Ads', status: 'error', count: 0, error: 'Unavailable' };
  }

  // ── EOD ────────────────────────────────────────────────────────────
  if (eodRes.status === 'fulfilled' && Array.isArray(eodRes.value)) {
    snapshot.eodReports = eodRes.value.map((item) => ({
      userName: item.userName || 'Staff',
      role: item.role,
      submitted: item.submitted,
      callStats: item.callStats as unknown as AnyRecord,
      leadStats: item.leadStats as unknown as AnyRecord,
    }));
    statuses.eod = { key: 'eod', label: 'EOD Reports', status: 'loaded', count: snapshot.eodReports.length };
  } else {
    statuses.eod = { key: 'eod', label: 'EOD Reports', status: 'error', count: 0, error: 'Unavailable' };
  }

  // ── Inbox Conversations ────────────────────────────────────────────
  if (convRes.status === 'fulfilled') {
    const payload = convRes.value.data as AnyRecord;
    const list = Array.isArray(payload?.data) ? (payload.data as AnyRecord[]) : [];
    snapshot.conversations = list.slice(0, 50).map((c) => ({
      id: asString(c.id || c.waId || c.igSenderId),
      name: asString(c.name || c.contactName || c.pushName || c.waId || 'Contact'),
      channel: asString(c.channel || 'whatsapp'),
      phone: asString(c.mobileNumber || c.phone || c.waId),
      lastMessage: asString(
        typeof c.lastMessage === 'string'
          ? c.lastMessage
          : (c.lastMessage as AnyRecord | undefined)?.text || (c.lastMessage as AnyRecord | undefined)?.body
      ),
      unreadCount: asNumber(c.unreadCount),
      updatedAt: asString(c.updatedAt || c.lastMessageTime),
    }));
    statuses.conversations = {
      key: 'conversations',
      label: 'Inbox Chats',
      status: 'loaded',
      count: snapshot.conversations.length,
    };
  } else {
    statuses.conversations = {
      key: 'conversations',
      label: 'Inbox Chats',
      status: 'error',
      count: 0,
      error: 'Unavailable',
    };
  }

  snapshot.sourceStatuses = statuses;
  snapshot.fetchedAt = new Date().toISOString();
  return snapshot;
}

/**
 * Fetches the organization's connected AI provider config if available.
 */
export async function fetchAiProviderConfig(): Promise<AiConfigResponse | null> {
  try {
    const cfg = await getAiConfig();
    if (!cfg || cfg.provider === 'none') return null;
    return cfg;
  } catch {
    return null;
  }
}

/**
 * Searches across all loaded CRM data for the quick search bar dropdown.
 */
export function searchCrmSnapshot(snapshot: CrmDataSnapshot, rawQuery: string): SearchResultItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const results: SearchResultItem[] = [];

  for (const lead of snapshot.leads) {
    if (
      lead.name.toLowerCase().includes(q) ||
      (lead.mobileNumber || '').toLowerCase().includes(q) ||
      (lead.email || '').toLowerCase().includes(q) ||
      (lead.status || '').toLowerCase().includes(q) ||
      (lead.source || '').toLowerCase().includes(q)
    ) {
      results.push({
        id: `lead-${lead.id}`,
        type: 'leads',
        title: lead.name,
        subtitle: [lead.status, lead.mobileNumber || lead.email].filter(Boolean).join(' • '),
        meta: lead.source || undefined,
        queryPrompt: `Tell me everything about the lead "${lead.name}"`,
      });
    }
    if (results.length >= 24) break;
  }

  for (const s of snapshot.staff) {
    if (
      s.name.toLowerCase().includes(q) ||
      (s.role || '').toLowerCase().includes(q) ||
      (s.email || '').toLowerCase().includes(q) ||
      (s.teamName || '').toLowerCase().includes(q)
    ) {
      results.push({
        id: `staff-${s.id}`,
        type: 'staff',
        title: s.name,
        subtitle: [s.role, s.teamName || s.email].filter(Boolean).join(' • '),
        meta: s.status || undefined,
        queryPrompt: `Show performance and details for staff member "${s.name}"`,
      });
    }
  }

  for (const t of snapshot.teams) {
    if (t.name.toLowerCase().includes(q) || (t.category || '').toLowerCase().includes(q)) {
      results.push({
        id: `team-${t.id}`,
        type: 'teams',
        title: t.name,
        subtitle: [t.category, t.memberCount ? `${t.memberCount} members` : ''].filter(Boolean).join(' • '),
        meta: t.isActive ? 'Active' : 'Inactive',
        queryPrompt: `Summarize the team "${t.name}"`,
      });
    }
  }

  for (const f of snapshot.followUps) {
    if (
      f.leadName.toLowerCase().includes(q) ||
      (f.staffName || '').toLowerCase().includes(q) ||
      (f.status || '').toLowerCase().includes(q) ||
      (f.remarks || '').toLowerCase().includes(q)
    ) {
      results.push({
        id: `fu-${f.id}`,
        type: 'followups',
        title: f.leadName,
        subtitle: [f.status, f.type, f.staffName].filter(Boolean).join(' • '),
        meta: formatDateShort(f.scheduledDate),
        queryPrompt: `Show follow-up details for "${f.leadName}"`,
      });
    }
  }

  for (const a of snapshot.ads) {
    if (a.name.toLowerCase().includes(q) || (a.platform || '').toLowerCase().includes(q)) {
      results.push({
        id: `ad-${a.id}`,
        type: 'ads',
        title: a.name,
        subtitle: [a.platform, a.status].filter(Boolean).join(' • '),
        meta: a.leadCount !== undefined ? `${a.leadCount} leads` : undefined,
        queryPrompt: `How is the ad campaign "${a.name}" performing?`,
      });
    }
  }

  for (const c of snapshot.conversations) {
    if (
      c.name.toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q) ||
      (c.lastMessage || '').toLowerCase().includes(q)
    ) {
      results.push({
        id: `conv-${c.id}`,
        type: 'conversations',
        title: c.name,
        subtitle: c.lastMessage || c.phone || c.channel,
        meta: c.channel,
        queryPrompt: `Show recent chat summary for "${c.name}"`,
      });
    }
  }

  return results.slice(0, 12);
}

/**
 * Builds a compact, accurate context prompt with live CRM data for Gemini/OpenAI.
 */
function buildCrmContextPrompt(snapshot: CrmDataSnapshot, scope: DataSourceKey): string {
  const sections: string[] = [
    'You are Flevaro AI, an intelligent CRM analytics assistant inside the Flevaro web dashboard.',
    'Answer concisely using clear markdown headings, bullet points, and tables when helpful.',
    'Use ONLY the live CRM data provided below. If a specific figure is unavailable, state it honestly.',
    `Selected data scope: ${scope}. Snapshot fetched at: ${snapshot.fetchedAt || 'just now'}.`,
  ];

  const include = (k: AssistantSourceKey) => scope === 'all' || scope === k;

  if (include('leads') && snapshot.leadSummary) {
    const ls = snapshot.leadSummary;
    sections.push(
      `## Leads Summary\nTotal: ${ls.totalLeads}, Assigned: ${ls.totalAssignedCount}, Unassigned: ${ls.unAssignedCount}, New: ${ls.newLeadCount}, Hot: ${ls.hotLeadCount}, Follow-up: ${ls.followUpCount}, Closed: ${ls.closedLeadCount}, Registered: ${ls.registerCount}, RNR: ${ls.rnrCount}.`
    );
    if (snapshot.leads.length) {
      sections.push(
        `Recent leads (${snapshot.leads.length}):\n` +
        snapshot.leads
          .slice(0, 20)
          .map((l) => `- ${l.name} | ${l.status} | ${l.mobileNumber || 'no phone'} | ${l.source || 'no source'} | ${l.assignedTo || 'unassigned'}`)
          .join('\n')
      );
    }
  }

  if (include('calls') && (snapshot.callAnalytics || snapshot.staffCallBreakdown.length)) {
    const ca = snapshot.callAnalytics;
    if (ca) {
      sections.push(
        `## Call Analytics\nTotal: ${ca.totalCalls}, Incoming: ${ca.incoming}, Outgoing: ${ca.outgoing}, Missed: ${ca.missed}, Rejected: ${ca.rejected}, Avg Duration: ${ca.avgDuration}.`
      );
    }
    if (snapshot.staffCallBreakdown.length) {
      sections.push(
        `Staff Call Breakdown:\n` +
        snapshot.staffCallBreakdown
          .slice(0, 15)
          .map((s) => `- ${s.name}: made ${s.callsMade}, received ${s.received}, missed ${s.missed}, avg ${s.avgDuration}`)
          .join('\n')
      );
    }
  }

  if (include('followups')) {
    if (snapshot.followUpSummary) {
      sections.push(`## Follow-up Summary\n${JSON.stringify(snapshot.followUpSummary)}`);
    }
    if (snapshot.followUps.length) {
      sections.push(
        `Recent follow-ups (${snapshot.followUps.length}):\n` +
        snapshot.followUps
          .slice(0, 15)
          .map((f) => `- ${f.leadName} | ${f.status} | ${f.type} | ${formatDateShort(f.scheduledDate)} | ${f.staffName || 'unassigned'}`)
          .join('\n')
      );
    }
  }

  if (include('teams') && snapshot.teams.length) {
    sections.push(
      `## Teams (${snapshot.teams.length})\n` +
      snapshot.teams
        .slice(0, 20)
        .map((t) => `- ${t.name} | ${t.category || 'General'} | ${t.memberCount || 0} members | ${t.isActive ? 'Active' : 'Inactive'}`)
        .join('\n')
    );
  }

  if (include('staff') && snapshot.staff.length) {
    sections.push(
      `## Staff (${snapshot.staff.length})\n` +
      snapshot.staff
        .slice(0, 25)
        .map((s) => `- ${s.name} | ${s.role} | ${s.teamName || 'No team'} | ${s.status || '—'}`)
        .join('\n')
    );
  }

  if (include('ads') && snapshot.ads.length) {
    sections.push(
      `## Ads (${snapshot.ads.length})\n` +
      snapshot.ads
        .slice(0, 20)
        .map((a) => `- ${a.name} | ${a.platform} | ${a.status} | ${a.leadCount || 0} leads`)
        .join('\n')
    );
  }

  if (include('eod') && snapshot.eodReports.length) {
    const submitted = snapshot.eodReports.filter((r) => r.submitted).length;
    sections.push(
      `## EOD Reports\nTotal staff: ${snapshot.eodReports.length}, Submitted: ${submitted}, Pending: ${snapshot.eodReports.length - submitted}.\n` +
      snapshot.eodReports
        .slice(0, 15)
        .map((r) => `- ${r.userName} (${r.role || 'Staff'}): ${r.submitted ? 'Submitted' : 'Pending'}`)
        .join('\n')
    );
  }

  if (include('conversations') && snapshot.conversations.length) {
    const unread = snapshot.conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
    sections.push(
      `## Inbox Conversations (${snapshot.conversations.length}, ${unread} unread)\n` +
      snapshot.conversations
        .slice(0, 15)
        .map((c) => `- ${c.name} [${c.channel}]${c.unreadCount ? ` (${c.unreadCount} unread)` : ''}: ${c.lastMessage || 'No preview'}`)
        .join('\n')
    );
  }

  return sections.join('\n\n');
}

function buildSmartCardsForScope(
  query: string,
  snapshot: CrmDataSnapshot,
  scope: DataSourceKey
): { cards: DataCard[]; sources: AssistantSourceKey[] } {
  const q = query.toLowerCase();
  const cards: DataCard[] = [];
  const sources = new Set<AssistantSourceKey>();

  const wantsLeads =
    scope === 'leads' ||
    /\b(lead|leads|unassigned|hot|closed|registered|rnr|pipeline|new lead|overview|summary|all data|everything)\b/.test(q);
  const wantsCalls =
    scope === 'calls' || /\b(call|calls|missed|incoming|outgoing|duration|dial|overview|summary|all data|everything)\b/.test(q);
  const wantsFollowups =
    scope === 'followups' || /\b(follow|followup|follow-up|pending|overdue|schedule|reminder|overview|summary|all data|everything)\b/.test(q);
  const wantsTeams =
    scope === 'teams' || /\b(team|teams|department|group|overview|summary|all data|everything)\b/.test(q);
  const wantsStaff =
    scope === 'staff' || /\b(staff|employee|agent|performer|top|member|manager|leader|overview|summary|all data|everything)\b/.test(q);
  const wantsAds =
    scope === 'ads' || /\b(ad|ads|campaign|meta|facebook|google|marketing|overview|summary|all data|everything)\b/.test(q);
  const wantsEod =
    scope === 'eod' || /\b(eod|report|reports|end of day|submitted|overview|summary|all data|everything)\b/.test(q);
  const wantsChats =
    scope === 'conversations' || /\b(chat|chats|inbox|whatsapp|instagram|message|messages|unread|conversation)\b/.test(q);

  if (wantsLeads && snapshot.leadSummary) {
    sources.add('leads');
    const ls = snapshot.leadSummary;
    cards.push({
      type: 'stats',
      title: 'Leads Snapshot',
      stats: [
        { label: 'Total Leads', value: ls.totalLeads },
        { label: 'Hot Leads', value: ls.hotLeadCount },
        { label: 'Unassigned', value: ls.unAssignedCount },
        { label: 'Closed', value: ls.closedLeadCount },
      ],
    });
  }

  if (wantsCalls && snapshot.callAnalytics) {
    sources.add('calls');
    const ca = snapshot.callAnalytics;
    cards.push({
      type: 'stats',
      title: 'Call Analytics',
      stats: [
        { label: 'Total Calls', value: ca.totalCalls },
        { label: 'Outgoing', value: ca.outgoing },
        { label: 'Incoming', value: ca.incoming },
        { label: 'Missed', value: ca.missed },
      ],
    });
  }

  if (wantsFollowups && (snapshot.followUpSummary || snapshot.followUps.length)) {
    sources.add('followups');
    const fu = snapshot.followUpSummary;
    cards.push({
      type: 'stats',
      title: 'Follow-ups',
      stats: [
        { label: 'Pending', value: asNumber(fu?.pending ?? snapshot.followUps.filter((f) => /pending/i.test(f.status || '')).length) },
        { label: 'Completed', value: asNumber(fu?.completed ?? snapshot.followUps.filter((f) => /complete/i.test(f.status || '')).length) },
        { label: 'Overdue', value: asNumber(fu?.overdue ?? 0) },
        { label: 'Loaded', value: snapshot.followUps.length },
      ],
    });
  }

  if (wantsTeams && snapshot.teams.length) sources.add('teams');
  if (wantsStaff && snapshot.staff.length) sources.add('staff');
  if (wantsAds && snapshot.ads.length) sources.add('ads');
  if (wantsEod && snapshot.eodReports.length) sources.add('eod');
  if (wantsChats && snapshot.conversations.length) sources.add('conversations');

  return { cards: cards.slice(0, 3), sources: Array.from(sources) };
}

/**
 * Intelligent local data analyzer that answers CRM queries from the real snapshot
 * whenever no external AI provider is configured (or as a seamless fallback).
 */
export function generateSmartDataAnswer(
  query: string,
  snapshot: CrmDataSnapshot,
  scope: DataSourceKey
): { content: string; dataCards: DataCard[]; sources: AssistantSourceKey[] } {
  const q = query.trim().toLowerCase();
  const isOverview =
    /\b(overview|summary|all data|everything|dashboard|status|report|brief|how are we doing|hi|hello|hey)\b/.test(q) ||
    !q;

  // Direct entity search check (e.g. from the search bar: 'Tell me everything about the lead "John"')
  const quotedMatch = query.match(/"([^"]+)"/);
  const entityTerm = quotedMatch?.[1]?.trim().toLowerCase();

  if (entityTerm) {
    const matchedLeads = snapshot.leads.filter((l) => l.name.toLowerCase().includes(entityTerm) || (l.mobileNumber || '').includes(entityTerm));
    const matchedStaff = snapshot.staff.filter((s) => s.name.toLowerCase().includes(entityTerm));
    const matchedTeams = snapshot.teams.filter((t) => t.name.toLowerCase().includes(entityTerm));
    const matchedAds = snapshot.ads.filter((a) => a.name.toLowerCase().includes(entityTerm));
    const matchedFu = snapshot.followUps.filter((f) => f.leadName.toLowerCase().includes(entityTerm));
    const matchedConv = snapshot.conversations.filter((c) => c.name.toLowerCase().includes(entityTerm));

    const lines: string[] = [`Here is what I found for **${quotedMatch?.[1]}**:`];
    const cards: DataCard[] = [];
    const sources: AssistantSourceKey[] = [];

    if (matchedLeads.length) {
      sources.push('leads');
      lines.push(`\n### Leads (${matchedLeads.length})`);
      matchedLeads.forEach((l) =>
        lines.push(`- **${l.name}** — Status: **${l.status || '—'}** • Phone: ${l.mobileNumber || '—'} • Source: ${l.source || '—'} • Assigned: ${l.assignedTo || 'Unassigned'}`)
      );
      cards.push({
        type: 'table',
        table: {
          title: 'Matching Leads',
          columns: ['Name', 'Status', 'Phone', 'Source'],
          rows: matchedLeads.slice(0, 6).map((l) => [l.name, l.status || '—', l.mobileNumber || '—', l.source || '—']),
        },
      });
    }
    if (matchedStaff.length) {
      sources.push('staff');
      lines.push(`\n### Staff (${matchedStaff.length})`);
      matchedStaff.forEach((s) =>
        lines.push(`- **${s.name}** — ${s.role || 'Staff'} • Team: ${s.teamName || '—'} • Email: ${s.email || '—'} • Phone: ${s.phone || '—'}`)
      );
    }
    if (matchedTeams.length) {
      sources.push('teams');
      lines.push(`\n### Teams (${matchedTeams.length})`);
      matchedTeams.forEach((t) =>
        lines.push(`- **${t.name}** — ${t.category || 'General'} • Members: ${t.memberCount || 0} • ${t.isActive ? 'Active' : 'Inactive'}`)
      );
    }
    if (matchedAds.length) {
      sources.push('ads');
      lines.push(`\n### Ads (${matchedAds.length})`);
      matchedAds.forEach((a) =>
        lines.push(`- **${a.name}** — ${a.platform || 'Meta'} • Status: ${a.status || '—'} • Leads: ${a.leadCount || 0}`)
      );
    }
    if (matchedFu.length) {
      sources.push('followups');
      lines.push(`\n### Follow-ups (${matchedFu.length})`);
      matchedFu.forEach((f) =>
        lines.push(`- **${f.leadName}** — ${f.status || 'Pending'} (${f.type || 'Call'}) on ${formatDateShort(f.scheduledDate)} • Staff: ${f.staffName || '—'}`)
      );
    }
    if (matchedConv.length) {
      sources.push('conversations');
      lines.push(`\n### Inbox Chats (${matchedConv.length})`);
      matchedConv.forEach((c) =>
        lines.push(`- **${c.name}** [${c.channel}] — Unread: ${c.unreadCount || 0} • Last: "${c.lastMessage || 'No preview'}"`)
      );
    }

    if (sources.length === 0) {
      return {
        content: `I searched across all loaded CRM modules for **${quotedMatch?.[1]}**, but didn't find a matching record. Try refreshing the data or searching with a different name, phone, or keyword.`,
        dataCards: [],
        sources: [],
      };
    }

    return { content: lines.join('\n'), dataCards: cards, sources };
  }

  // Leads query
  if (scope === 'leads' || /\b(lead|leads|unassigned|hot|closed|registered|rnr|pipeline)\b/.test(q)) {
    const ls = snapshot.leadSummary;
    const isHot = /\bhot\b/.test(q);
    const isUnassigned = /\bunassigned\b/.test(q);
    const isClosed = /\bclosed\b/.test(q);

    const filteredLeads = snapshot.leads.filter((l) => {
      if (isHot) return /hot/i.test(l.status || '');
      if (isUnassigned) return !l.assignedTo || /unassigned/i.test(l.status || '');
      if (isClosed) return /closed/i.test(l.status || '');
      return true;
    });

    const cards: DataCard[] = [];
    if (ls) {
      cards.push({
        type: 'stats',
        title: 'Lead Metrics',
        stats: [
          { label: 'Total', value: ls.totalLeads },
          { label: 'New', value: ls.newLeadCount },
          { label: 'Hot', value: ls.hotLeadCount },
          { label: 'Unassigned', value: ls.unAssignedCount },
          { label: 'Follow-up', value: ls.followUpCount },
          { label: 'Closed', value: ls.closedLeadCount },
        ],
      });
    }
    if (filteredLeads.length) {
      cards.push({
        type: 'table',
        table: {
          title: isHot ? 'Hot Leads' : isUnassigned ? 'Unassigned Leads' : isClosed ? 'Closed Leads' : 'Recent Leads',
          columns: ['Lead', 'Status', 'Phone', 'Source'],
          rows: filteredLeads.slice(0, 8).map((l) => [l.name, l.status || '—', l.mobileNumber || '—', l.source || '—']),
        },
      });
    }

    const lines: string[] = ['### Leads Overview'];
    if (ls) {
      lines.push(
        `You currently have **${ls.totalLeads}** total leads across your pipeline:`,
        `- **New:** ${ls.newLeadCount}`,
        `- **Hot:** ${ls.hotLeadCount}`,
        `- **Follow-up:** ${ls.followUpCount}`,
        `- **Closed:** ${ls.closedLeadCount}`,
        `- **Registered:** ${ls.registerCount}`,
        `- **RNR:** ${ls.rnrCount}`,
        `- **Unassigned:** ${ls.unAssignedCount}`
      );
    } else if (snapshot.leads.length) {
      lines.push(`Loaded **${snapshot.leads.length}** recent leads.`);
    } else {
      lines.push('No lead data was returned from the server right now. Check your permissions or click **Refresh Data**.');
    }

    return { content: lines.join('\n'), dataCards: cards, sources: ['leads'] };
  }

  // Calls query
  if (scope === 'calls' || /\b(call|calls|missed|incoming|outgoing|duration)\b/.test(q)) {
    const ca = snapshot.callAnalytics;
    const cards: DataCard[] = [];
    if (ca) {
      cards.push({
        type: 'stats',
        title: 'Call Analytics',
        stats: [
          { label: 'Total Calls', value: ca.totalCalls },
          { label: 'Outgoing', value: ca.outgoing },
          { label: 'Incoming', value: ca.incoming },
          { label: 'Missed', value: ca.missed },
          { label: 'Avg Duration', value: ca.avgDuration },
        ],
      });
    }
    if (snapshot.staffCallBreakdown.length) {
      cards.push({
        type: 'table',
        table: {
          title: 'Staff Call Breakdown',
          columns: ['Staff', 'Made', 'Received', 'Missed', 'Avg'],
          rows: snapshot.staffCallBreakdown
            .slice(0, 8)
            .map((s) => [s.name, s.callsMade, s.received, s.missed, s.avgDuration]),
        },
      });
    }

    const lines = ['### Call Analytics Summary'];
    if (ca) {
      lines.push(
        `- **Total Calls:** ${ca.totalCalls}`,
        `- **Outgoing:** ${ca.outgoing}`,
        `- **Incoming:** ${ca.incoming}`,
        `- **Missed:** ${ca.missed}`,
        `- **Average Duration:** ${ca.avgDuration}`
      );
    } else if (snapshot.staffCallBreakdown.length) {
      lines.push(`Showing call activity for **${snapshot.staffCallBreakdown.length}** staff members in the table below.`);
    } else {
      lines.push('No call analytics data is available right now.');
    }
    return { content: lines.join('\n'), dataCards: cards, sources: ['calls'] };
  }

  // Follow-ups query
  if (scope === 'followups' || /\b(follow|followup|follow-up|pending|overdue|reminder|schedule)\b/.test(q)) {
    const fu = snapshot.followUpSummary;
    const pending = asNumber(fu?.pending ?? snapshot.followUps.filter((f) => /pending/i.test(f.status || '')).length);
    const completed = asNumber(fu?.completed ?? snapshot.followUps.filter((f) => /complete/i.test(f.status || '')).length);
    const overdue = asNumber(fu?.overdue ?? 0);

    const cards: DataCard[] = [
      {
        type: 'stats',
        title: 'Follow-up Summary',
        stats: [
          { label: 'Pending', value: pending },
          { label: 'Completed', value: completed },
          { label: 'Overdue', value: overdue },
          { label: 'Fetched Items', value: snapshot.followUps.length },
        ],
      },
    ];

    if (snapshot.followUps.length) {
      cards.push({
        type: 'table',
        table: {
          title: 'Recent Follow-ups',
          columns: ['Lead', 'Status', 'Type', 'Date', 'Staff'],
          rows: snapshot.followUps
            .slice(0, 8)
            .map((f) => [f.leadName, f.status || '—', f.type || '—', formatDateShort(f.scheduledDate), f.staffName || '—']),
        },
      });
    }

    const lines = [
      '### Follow-ups Overview',
      `- **Pending:** ${pending}`,
      `- **Completed:** ${completed}`,
      `- **Overdue:** ${overdue}`,
      snapshot.followUps.length
        ? `Showing the **${Math.min(snapshot.followUps.length, 8)}** most recent follow-ups below.`
        : 'No individual follow-up records were returned.',
    ];
    return { content: lines.join('\n'), dataCards: cards, sources: ['followups'] };
  }

  // Teams & Staff query
  if (scope === 'teams' || scope === 'staff' || /\b(team|teams|staff|employee|performer|top|member|agent)\b/.test(q)) {
    const cards: DataCard[] = [
      {
        type: 'stats',
        title: 'Organization People',
        stats: [
          { label: 'Teams', value: snapshot.teams.length },
          { label: 'Active Teams', value: snapshot.teams.filter((t) => t.isActive).length },
          { label: 'Staff Members', value: snapshot.staff.length },
          { label: 'Top Performers', value: snapshot.topPerformers.length },
        ],
      },
    ];

    const sources: AssistantSourceKey[] = ['teams', 'staff'];
    const lines = ['### Teams & Staff Overview'];

    if (snapshot.topPerformers.length) {
      lines.push(
        '\n**Top Performers:**',
        ...snapshot.topPerformers.slice(0, 5).map((p, i) => `${i + 1}. **${p.name}** — ${p.metric ?? 0}`)
      );
    }

    if (scope === 'teams' && snapshot.teams.length) {
      cards.push({
        type: 'table',
        table: {
          title: 'Teams',
          columns: ['Team Name', 'Category', 'Members', 'Status'],
          rows: snapshot.teams.slice(0, 10).map((t) => [t.name, t.category || '—', t.memberCount || 0, t.isActive ? 'Active' : 'Inactive']),
        },
      });
    } else if (snapshot.staff.length) {
      cards.push({
        type: 'table',
        table: {
          title: 'Staff Directory',
          columns: ['Name', 'Role', 'Team', 'Phone'],
          rows: snapshot.staff.slice(0, 10).map((s) => [s.name, s.role || '—', s.teamName || '—', s.phone || '—']),
        },
      });
    }

    lines.push(
      `\n- **Total Teams:** ${snapshot.teams.length} (${snapshot.teams.filter((t) => t.isActive).length} active)`,
      `- **Total Staff Loaded:** ${snapshot.staff.length}`
    );

    return { content: lines.join('\n'), dataCards: cards, sources };
  }

  // Ads query
  if (scope === 'ads' || /\b(ad|ads|campaign|meta|facebook|google|marketing)\b/.test(q)) {
    const activeAds = snapshot.ads.filter((a) => /active|live|running/i.test(a.status || '')).length;
    const totalAdLeads = snapshot.ads.reduce((sum, a) => sum + (a.leadCount || 0), 0);
    const cards: DataCard[] = [
      {
        type: 'stats',
        title: 'Ads Analytics',
        stats: [
          { label: 'Total Campaigns', value: snapshot.ads.length },
          { label: 'Active', value: activeAds },
          { label: 'Attributed Leads', value: totalAdLeads },
        ],
      },
    ];
    if (snapshot.ads.length) {
      cards.push({
        type: 'table',
        table: {
          title: 'Ad Campaigns',
          columns: ['Campaign', 'Platform', 'Status', 'Leads'],
          rows: snapshot.ads.slice(0, 10).map((a) => [a.name, a.platform || '—', a.status || '—', a.leadCount || 0]),
        },
      });
    }
    const lines = [
      '### Ads Campaigns Summary',
      snapshot.ads.length
        ? `You have **${snapshot.ads.length}** campaigns (**${activeAds}** active) generating **${totalAdLeads}** attributed leads.`
        : 'No ad campaigns were returned right now.',
    ];
    return { content: lines.join('\n'), dataCards: cards, sources: ['ads'] };
  }

  // EOD query
  if (scope === 'eod' || /\b(eod|report|reports|submitted|end of day)\b/.test(q)) {
    const submitted = snapshot.eodReports.filter((r) => r.submitted).length;
    const pending = snapshot.eodReports.length - submitted;
    const cards: DataCard[] = [
      {
        type: 'stats',
        title: 'EOD Status',
        stats: [
          { label: 'Total Staff', value: snapshot.eodReports.length },
          { label: 'Submitted', value: submitted },
          { label: 'Pending', value: pending },
        ],
      },
    ];
    if (snapshot.eodReports.length) {
      cards.push({
        type: 'table',
        table: {
          title: 'Staff EOD Breakdown',
          columns: ['Staff', 'Role', 'Status'],
          rows: snapshot.eodReports.slice(0, 10).map((r) => [r.userName, r.role || 'Staff', r.submitted ? 'Submitted' : 'Pending']),
        },
      });
    }
    return {
      content: `### EOD Reports Summary\n- **Submitted:** ${submitted}\n- **Pending:** ${pending}\n- **Total Staff:** ${snapshot.eodReports.length}`,
      dataCards: cards,
      sources: ['eod'],
    };
  }

  // Conversations query
  if (scope === 'conversations' || /\b(chat|chats|inbox|whatsapp|instagram|message|messages|unread|conversation)\b/.test(q)) {
    const unread = snapshot.conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
    const waCount = snapshot.conversations.filter((c) => c.channel.toLowerCase() === 'whatsapp').length;
    const igCount = snapshot.conversations.filter((c) => c.channel.toLowerCase() === 'instagram').length;
    const cards: DataCard[] = [
      {
        type: 'stats',
        title: 'Inbox Summary',
        stats: [
          { label: 'Conversations', value: snapshot.conversations.length },
          { label: 'Unread Messages', value: unread },
          { label: 'WhatsApp', value: waCount },
          { label: 'Instagram', value: igCount },
        ],
      },
    ];
    if (snapshot.conversations.length) {
      cards.push({
        type: 'table',
        table: {
          title: 'Recent Conversations',
          columns: ['Contact', 'Channel', 'Unread', 'Last Message'],
          rows: snapshot.conversations.slice(0, 8).map((c) => [
            c.name,
            c.channel,
            c.unreadCount || 0,
            (c.lastMessage || '—').slice(0, 42),
          ]),
        },
      });
    }
    return {
      content: `### Inbox Chats Summary\nYou have **${snapshot.conversations.length}** conversations loaded (**${unread}** unread) across **WhatsApp (${waCount})** and **Instagram (${igCount})**.`,
      dataCards: cards,
      sources: ['conversations'],
    };
  }

  // Full CRM Overview (default / general question)
  const sources: AssistantSourceKey[] = [];
  const stats = [];
  if (snapshot.leadSummary) {
    sources.push('leads');
    stats.push({ label: 'Total Leads', value: snapshot.leadSummary.totalLeads, subtext: `${snapshot.leadSummary.hotLeadCount} hot` });
  }
  if (snapshot.callAnalytics) {
    sources.push('calls');
    stats.push({ label: 'Total Calls', value: snapshot.callAnalytics.totalCalls, subtext: `${snapshot.callAnalytics.missed} missed` });
  }
  if (snapshot.followUpSummary || snapshot.followUps.length) {
    sources.push('followups');
    stats.push({
      label: 'Follow-ups',
      value: snapshot.followUps.length,
      subtext: `${asNumber(snapshot.followUpSummary?.pending)} pending`,
    });
  }
  if (snapshot.staff.length) {
    sources.push('staff');
    stats.push({ label: 'Staff', value: snapshot.staff.length, subtext: `${snapshot.teams.length} teams` });
  }
  if (snapshot.ads.length) sources.push('ads');
  if (snapshot.eodReports.length) sources.push('eod');
  if (snapshot.conversations.length) sources.push('conversations');

  const lines: string[] = [
    isOverview ? '### Live CRM Data Overview' : `### Here's what I found across your CRM`,
    snapshot.leadSummary
      ? `- **Leads:** ${snapshot.leadSummary.totalLeads} total • ${snapshot.leadSummary.hotLeadCount} hot • ${snapshot.leadSummary.unAssignedCount} unassigned • ${snapshot.leadSummary.closedLeadCount} closed`
      : '- **Leads:** Waiting for data or unavailable',
    snapshot.callAnalytics
      ? `- **Calls:** ${snapshot.callAnalytics.totalCalls} total (${snapshot.callAnalytics.outgoing} outgoing, ${snapshot.callAnalytics.incoming} incoming, ${snapshot.callAnalytics.missed} missed)`
      : `- **Calls:** ${snapshot.staffCallBreakdown.length} staff records loaded`,
    `- **Follow-ups:** ${snapshot.followUps.length} loaded (${asNumber(snapshot.followUpSummary?.pending)} pending)`,
    `- **Teams & Staff:** ${snapshot.teams.length} teams • ${snapshot.staff.length} staff members`,
    `- **Ads:** ${snapshot.ads.length} campaigns`,
    `- **EOD Reports:** ${snapshot.eodReports.filter((r) => r.submitted).length}/${snapshot.eodReports.length} submitted`,
    `- **Inbox Chats:** ${snapshot.conversations.length} conversations (${snapshot.conversations.reduce((s, c) => s + (c.unreadCount || 0), 0)} unread)`,
    '',
    'Ask me about any specific area — like *"hot leads"*, *"missed calls"*, *"pending follow-ups"*, *"team performance"*, *"ads"*, *"EOD reports"*, or search for any lead or staff member in the top search bar.',
  ];

  const cards: DataCard[] = stats.length ? [{ type: 'stats', title: 'Live Snapshot', stats }] : [];
  return { content: lines.join('\n'), dataCards: cards, sources };
}

/**
 * Queries the connected AI model (Gemini/OpenAI via /ai/test-prompt) with full live CRM context,
 * and falls back seamlessly to the local Smart Data Engine if AI is unconfigured or fails.
 */
export async function askAiAssistant(params: {
  query: string;
  history: ChatMessage[];
  snapshot: CrmDataSnapshot;
  scope: DataSourceKey;
  aiConfig: AiConfigResponse | null;
  preferLocalEngine?: boolean;
}): Promise<{
  content: string;
  model: string;
  dataCards: DataCard[];
  sources: AssistantSourceKey[];
}> {
  const { query, history, snapshot, scope, aiConfig, preferLocalEngine } = params;

  const canUseRemoteAi =
    !preferLocalEngine &&
    aiConfig &&
    aiConfig.provider !== 'none' &&
    aiConfig.isEnabled !== false;

  if (canUseRemoteAi) {
    try {
      const compactHistory = history.slice(-8).map((m) => ({
        role: m.role === 'assistant' ? ('ai' as const) : ('user' as const),
        text: m.content,
      }));
      const contextPrompt = buildCrmContextPrompt(snapshot, scope);
      const reply = await testAiPrompt(query, compactHistory, {
        provider: aiConfig.provider,
        model: aiConfig.model || undefined,
        systemPrompt: contextPrompt,
      });

      if (reply && reply.trim()) {
        const { cards, sources } = buildSmartCardsForScope(query, snapshot, scope);
        const providerLabel =
          aiConfig.provider === 'gemini'
            ? aiConfig.model || 'Gemini'
            : aiConfig.model || 'OpenAI GPT';
        return {
          content: reply.trim(),
          model: providerLabel,
          dataCards: cards,
          sources: sources.length ? sources : (['leads'] as AssistantSourceKey[]),
        };
      }
    } catch {
      // Gracefully fall back to Smart Data Engine so the user still gets real live CRM answers
    }
  }

  const localResult = generateSmartDataAnswer(query, snapshot, scope);
  return {
    ...localResult,
    model: 'Flevaro Data AI',
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Backend /flevaro-ai/* API Connectors (MySQL-backed models & live DB queries)
// ─────────────────────────────────────────────────────────────────────────────

export async function getFlevaroAiConfig(): Promise<FlevaroAiConfigData | null> {
  try {
    const resp = await api.get(API_ENDPOINTS.FLEVARO_AI.CONFIG);
    return (resp.data?.data as FlevaroAiConfigData) || null;
  } catch {
    return null;
  }
}

export async function saveFlevaroAiConfig(
  payload: Partial<FlevaroAiConfigData>
): Promise<FlevaroAiConfigData> {
  const resp = await api.post(API_ENDPOINTS.FLEVARO_AI.CONFIG, payload);
  return resp.data?.data as FlevaroAiConfigData;
}

export async function deleteFlevaroAiConfig(): Promise<void> {
  await api.delete(API_ENDPOINTS.FLEVARO_AI.CONFIG);
}

  export async function fetchBackendCrmSnapshot(): Promise<{
    snapshot: CrmDataSnapshot | null;
    shouldFallback: boolean;
  }> {
    try {
      const resp = await api.get(API_ENDPOINTS.FLEVARO_AI.SNAPSHOT);
      if (resp.data?.status === 'success' && resp.data?.data) {
        return { snapshot: resp.data.data as CrmDataSnapshot, shouldFallback: false };
      }
      return { snapshot: null, shouldFallback: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isNetworkError = /cannot reach server|network error/i.test(msg);
      return { snapshot: null, shouldFallback: !isNetworkError };
    }
  }

  export async function searchBackendCrm(query: string): Promise<SearchResultItem[] | null> {
    try {
      const resp = await api.get(API_ENDPOINTS.FLEVARO_AI.SEARCH, { params: { q: query } });
      if (resp.data?.status === 'success' && Array.isArray(resp.data?.data)) {
        return resp.data.data as SearchResultItem[];
      }
      return null;
    } catch {
      return null;
    }
  }

  export async function listBackendSessions(q?: string): Promise<ChatSession[] | null> {
    try {
      const resp = await api.get(API_ENDPOINTS.FLEVARO_AI.SESSIONS, {
        params: q ? { q } : undefined,
      });
      if (resp.data?.status === 'success' && Array.isArray(resp.data?.data)) {
        return resp.data.data as ChatSession[];
      }
      return null;
    } catch {
      return null;
    }
  }

  export async function createBackendSession(
    title = 'New Chat',
    scope: DataSourceKey = 'all'
  ): Promise<ChatSession | null> {
    try {
      const resp = await api.post(API_ENDPOINTS.FLEVARO_AI.SESSIONS, { title, scope });
      if (resp.data?.status === 'success' && resp.data?.data) {
        return resp.data.data as ChatSession;
      }
      return null;
    } catch {
      return null;
    }
  }

  export async function deleteBackendSession(id: string): Promise<boolean> {
    try {
      await api.delete(API_ENDPOINTS.FLEVARO_AI.DELETE_SESSION(id));
      return true;
    } catch {
      return false;
    }
  }

  export interface BackendChatResponse {
    reply: ChatMessage;
    userMessage: ChatMessage;
    session: ChatSession | null;
    model: string;
    sources: AssistantSourceKey[];
    dataCards: DataCard[];
    snapshotMeta?: {
      fetchedAt: string;
      sourceStatuses: Record<AssistantSourceKey, SourceStatus>;
      effectiveProvider?: string;
      effectiveModel?: string | null;
    };
  }

  export async function sendBackendChat(params: {
    query: string;
    sessionId?: string;
    scope: DataSourceKey;
    history: ChatMessage[];
    preferLocalEngine?: boolean;
  }): Promise<BackendChatResponse | null> {
    try {
      const isUuid =
        typeof params.sessionId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.sessionId);

      const resp = await api.post(API_ENDPOINTS.FLEVARO_AI.CHAT, {
        query: params.query,
        sessionId: isUuid ? params.sessionId : undefined,
        scope: params.scope,
        history: params.history.slice(-8).map((m) => ({
          role: m.role,
          content: m.content,
        })),
        preferLocalEngine: params.preferLocalEngine,
      });

      if (resp.data?.status === 'success' && resp.data?.data) {
        return resp.data.data as BackendChatResponse;
      }
      return null;
    } catch {
      return null;
    }
  }
