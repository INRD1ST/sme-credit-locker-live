import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calculator,
  CheckCircle2,
  Clock,
  History,
  Landmark,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  Send,
  Sparkles,
  Umbrella,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildContactDesk,
  contactChannelLabel,
  type ContactDeskView,
} from '../lib/contacts';
import { callAnalyzeProxy, callFireworks } from '../lib/fireworks';
import { evaluateInsurance } from '../lib/insurance';
import {
  buildLocalQueryReply,
  buildQueryReplyMessages,
  buildQueryReplySnapshot,
} from '../lib/queryResponder';
import {
  formatDateTime,
  initials,
  relativeTime,
  shortHash,
} from '../lib/format';
import type { ContactActivity, ContactChannel } from '../types';
import { Badge, Button, CopyButton, cn, type BadgeTone } from '../components/ui';

interface ReplyTarget {
  id: string;
  channel: 'ca' | 'bank';
  recipientName: string;
  recipientEmail: string;
  organization: string;
  subject: string;
  detail: string;
  clarificationId?: string;
}

const CHANNEL_ORDER: ContactChannel[] = ['ca', 'bank', 'insurer'];

const CHANNEL_ICONS: Record<ContactChannel, typeof Calculator> = {
  ca: Calculator,
  bank: Landmark,
  insurer: Umbrella,
};

const CHANNEL_TONES: Record<ContactChannel, BadgeTone> = {
  ca: 'violet',
  bank: 'sky',
  insurer: 'emerald',
};

function contactDetailsText(view: ContactDeskView): string {
  return `${view.name}\n${view.role}\n${view.organization}\nEmail: ${view.email}\nPhone: ${view.phone}\nReference: ${view.reference}\n${view.meta}`;
}

export function ContactDeskPage() {
  const { profile, analytics, now, settings, sendContactMessage, resolveClarification, toast } = useApp();
  const evaluation = useMemo(() => evaluateInsurance(profile, now), [profile, now]);
  const views = useMemo(
    () => buildContactDesk(profile, analytics, evaluation),
    [profile, analytics, evaluation],
  );
  const [activeTab, setActiveTab] = useState<ContactChannel>('ca');
  const [editedBodies, setEditedBodies] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [activityFilter, setActivityFilter] = useState<'all' | ContactChannel>('all');
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [draftingId, setDraftingId] = useState<string | null>(null);
  const [replyEngine, setReplyEngine] = useState<string | null>(null);
  const [sendingReply, setSendingReply] = useState(false);
  const openQueries = useMemo(
    () =>
      [...profile.clarifications]
        .filter((item) => item.status === 'open')
        .sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime()),
    [profile.clarifications],
  );

  const handleResolveQuery = async (clarificationId: string) => {
    setResolvingId(clarificationId);
    try {
      await resolveClarification(profile.id, clarificationId);
    } finally {
      setResolvingId(null);
    }
  };

  useEffect(() => {
    setActiveTab('ca');
    setEditedBodies({});
    setSendingId(null);
    setActivityFilter('all');
    setReplyTarget(null);
    setReplyDraft('');
    setDraftingId(null);
    setReplyEngine(null);
    setSendingReply(false);
  }, [profile.id]);

  const handleDraftReply = async (target: ReplyTarget) => {
    setReplyTarget(target);
    setActiveTab(target.channel);
    setDraftingId(target.id);
    setReplyEngine(null);
    setReplyDraft('');
    const snapshot = buildQueryReplySnapshot(profile, analytics, now);
    const queryInput = {
      subject: target.subject,
      detail: target.detail,
      requestedBy: target.recipientName,
      organization: target.organization,
    };
    const messages = buildQueryReplyMessages(queryInput, snapshot);
    try {
      const result = await callAnalyzeProxy(messages, { maxTokens: 800, temperature: 0.2, timeoutMs: 35_000 });
      setReplyDraft(result.content.trim());
      setReplyEngine(`Fireworks Nexus AI via /api/analyze${result.model ? ` · ${result.model}` : ''}`);
    } catch (proxyError) {
      if (settings.fireworksApiKey.trim()) {
        try {
          const direct = await callFireworks(settings.fireworksApiKey, messages, { maxTokens: 800, temperature: 0.2, timeoutMs: 35_000 });
          setReplyDraft(direct.content.trim());
          setReplyEngine(`Fireworks Nexus AI via saved browser key${direct.model ? ` · ${direct.model}` : ''}`);
          setDraftingId(null);
          return;
        } catch {
          // fall through to deterministic fallback
        }
      }
      const fallback = buildLocalQueryReply(queryInput, snapshot);
      setReplyDraft(fallback);
      setReplyEngine(
        proxyError instanceof Error && /404|No server proxy|not available/i.test(proxyError.message)
          ? 'Smart vault-data template fallback (local /api/analyze unavailable)'
          : 'Smart vault-data template fallback',
      );
    } finally {
      setDraftingId(null);
    }
  };

  const handleSendReply = async () => {
    if (!replyTarget || !replyDraft.trim()) return;
    setSendingReply(true);
    try {
      const subject = `Re: ${replyTarget.subject.replace(/^(Clarification request|Bank query):\s*/i, '')}`;
      await sendContactMessage({
        channel: replyTarget.channel,
        recipientName: replyTarget.recipientName,
        recipientEmail: replyTarget.recipientEmail,
        organization: replyTarget.organization,
        subject,
        body: replyDraft.trim(),
      });
      setReplyTarget(null);
      setReplyDraft('');
      setReplyEngine(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not send the reply.', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  const activeView = views[activeTab];
  const ActiveIcon = CHANNEL_ICONS[activeTab];
  const activities = useMemo(
    () =>
      [...profile.contactActivity]
        .filter((item) => activityFilter === 'all' || item.channel === activityFilter)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [profile.contactActivity, activityFilter],
  );
  const channelActivityCounts = useMemo(() => {
    const counts: Record<'all' | ContactChannel, number> = { all: profile.contactActivity.length, ca: 0, bank: 0, insurer: 0 };
    profile.contactActivity.forEach((item) => {
      counts[item.channel] += 1;
    });
    return counts;
  }, [profile.contactActivity]);

  const handleSend = async (templateId: string, subject: string, body: string) => {
    setSendingId(templateId);
    try {
      await sendContactMessage({
        channel: activeView.channel,
        recipientName: activeView.name,
        recipientEmail: activeView.email,
        organization: activeView.organization,
        subject,
        body,
      });
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Intro */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">Quick Contact Desk — CA · Bank RM · Insurer.</h2>
          <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-slate-500">
            One unified view to reach your Chartered Accountant, Bank RM / BRE Partner and Insurer. Every quick-action template is pre-filled with <strong className="font-bold text-navy-950">{profile.shortName}</strong>&apos;s live figures; copy it or send a message saved to <span className="font-mono">public.locker_messages</span> with a SHA-256 hash.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="emerald">Saved to locker_messages</Badge>
          <Badge tone="sky">SHA-256 message hash</Badge>
        </div>
      </div>

      {/* Open clarification requests from CA / Bank */}
      {openQueries.length > 0 && (
        <section className="card overflow-hidden border-red-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-100 bg-red-50/70 px-5 py-3.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <div>
                <h3 className="text-[13.5px] font-extrabold tracking-tight text-red-950">
                  Open Clarification Requests from CA / Bank
                </h3>
                <p className="mt-0.5 text-[11px] font-medium leading-relaxed text-red-900/80">
                  These queries were pushed live from the CA Workbench or Bank BRE Pack. Respond with the relevant documents/messages, then mark them resolved.
                </p>
              </div>
            </div>
            <Badge tone="red" dot>{openQueries.length} open</Badge>
          </div>
          <div className="divide-y divide-slate-100">
            {openQueries.map((query) => (
              <article key={query.id} className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={query.source === 'ca' ? 'violet' : 'sky'}>
                      {query.source === 'ca' ? 'CA Workbench' : 'Bank / BRE Partner'}
                    </Badge>
                    <Badge tone="amber">{query.category.replace(/_/g, ' ')}</Badge>
                    <span className="text-[10.5px] font-medium text-slate-400">
                      {formatDateTime(query.requestedAt)} · {relativeTime(query.requestedAt, now)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] font-extrabold text-navy-950">{query.subject}</p>
                  <p className="mt-1 whitespace-pre-line text-[11.5px] leading-relaxed text-slate-600">{query.detail}</p>
                  <p className="mt-1.5 text-[10.5px] font-semibold text-slate-500">
                    Requested by {query.requestedBy} · {query.organization}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2 lg:flex-col lg:items-stretch">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={draftingId === query.id}
                    onClick={() => {
                      const channel: 'ca' | 'bank' = query.source === 'ca' ? 'ca' : 'bank';
                      const view = views[channel];
                      void handleDraftReply({
                        id: query.id,
                        channel,
                        recipientName: query.requestedBy,
                        recipientEmail: view.email,
                        organization: query.organization,
                        subject: query.subject,
                        detail: query.detail,
                        clarificationId: query.id,
                      });
                    }}
                  >
                    {draftingId === query.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                    {draftingId === query.id ? 'Drafting with vault data…' : 'Draft AI Reply with Vault Data'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveTab(query.source === 'ca' ? 'ca' : 'bank')}
                  >
                    Reply to {query.source === 'ca' ? 'CA' : 'Bank RM'}
                  </Button>
                  <Button
                    variant="emerald"
                    size="sm"
                    disabled={resolvingId === query.id}
                    onClick={() => void handleResolveQuery(query.id)}
                  >
                    {resolvingId === query.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {resolvingId === query.id ? 'Resolving…' : 'Mark Resolved'}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* AI reply composer */}
      {replyTarget && (
        <section className="card overflow-hidden border-emerald-200">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-emerald-100 bg-emerald-50/60 px-5 py-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">
                  Reply to {replyTarget.recipientName} · {replyTarget.organization}
                </h3>
                <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                  Re: {replyTarget.subject.replace(/^(Clarification request|Bank query):\s*/i, '')} · {replyTarget.recipientEmail || 'recipient email not on file'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={replyTarget.channel === 'ca' ? 'violet' : 'sky'}>{replyTarget.channel === 'ca' ? 'To CA' : 'To Bank RM'}</Badge>
              {replyEngine && (
                <Badge tone={replyEngine.startsWith('Fireworks') ? 'emerald' : 'amber'} dot>
                  {replyEngine}
                </Badge>
              )}
              <button
                type="button"
                onClick={() => {
                  setReplyTarget(null);
                  setReplyDraft('');
                  setReplyEngine(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-navy-900"
                aria-label="Close reply composer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600">
              <strong className="font-bold text-navy-950">Incoming query:</strong> {replyTarget.detail.replace(/\s+/g, ' ').slice(0, 300)}
              {replyTarget.detail.length > 300 ? '…' : ''}
            </div>

            {draftingId === replyTarget.id ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-4 text-[12px] font-semibold text-emerald-900">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Reading live vault figures (GST turnover, Bank CSV credits, Cash Bridge, Stock DP, UDINs, Insurance) and drafting a bank-grade reply…
              </div>
            ) : (
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Reply draft — review or edit before sending</span>
                <textarea
                  value={replyDraft}
                  onChange={(event) => setReplyDraft(event.target.value)}
                  rows={11}
                  placeholder="Click “Draft AI Reply with Vault Data” to generate a reply citing exact figures from the live locker, or type your reply here."
                  className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-3 font-sans text-[11.5px] leading-relaxed text-navy-950 placeholder:text-slate-400 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                />
              </label>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <Button variant="emerald" size="sm" onClick={() => void handleSendReply()} disabled={sendingReply || !replyDraft.trim() || draftingId === replyTarget.id}>
                  {sendingReply ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
                  {sendingReply ? 'Sending…' : 'Send Reply'}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDraftReply(replyTarget)}
                  disabled={draftingId === replyTarget.id}
                >
                  {draftingId === replyTarget.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                  Draft AI Reply with Vault Data
                </Button>
                {replyDraft.trim() && <CopyButton text={replyDraft} label="Copy reply" compact />}
              </div>
              <span className="text-[10px] font-medium text-slate-400">
                Sending saves to <span className="font-mono">public.locker_messages</span> with a SHA-256 <span className="font-mono">message_hash</span>.
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Tabs */}
      <div className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-card sm:flex-row">
        {CHANNEL_ORDER.map((channel) => {
          const view = views[channel];
          const Icon = CHANNEL_ICONS[channel];
          const active = activeTab === channel;
          return (
            <button
              key={channel}
              type="button"
              onClick={() => setActiveTab(channel)}
              aria-pressed={active}
              className={cn(
                'flex flex-1 items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition',
                active ? 'bg-navy-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50',
              )}
            >
              <span
                className={cn(
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                  active ? 'bg-white/10 text-emerald-300' : 'bg-slate-100 text-navy-800',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block truncate text-[12.5px] font-extrabold', active ? 'text-white' : 'text-navy-950')}>
                  {view.label}
                </span>
                <span className={cn('mt-0.5 block truncate text-[10.5px] font-semibold', active ? 'text-navy-200' : 'text-slate-400')}>
                  {view.organization} · {view.name}
                </span>
              </span>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-[10px] font-extrabold leading-none',
                  active ? 'bg-emerald-400/15 text-emerald-200' : 'bg-slate-100 text-slate-500',
                )}
              >
                {view.templates.length}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Contact card */}
        <aside className="space-y-4 xl:col-span-4">
          <section className="card overflow-hidden">
            <div className="bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] px-5 py-5 text-white">
              <div className="flex items-start gap-3.5">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-[13px] font-extrabold text-navy-950 shadow-sm">
                  {initials(activeView.name)}
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.11em] text-emerald-200">
                    <ActiveIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {contactChannelLabel(activeView.channel)}
                  </p>
                  <p className="mt-1 truncate text-[17px] font-extrabold tracking-tight">{activeView.name}</p>
                  <p className="mt-0.5 text-[11.5px] font-semibold text-navy-100">{activeView.role}</p>
                </div>
              </div>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-navy-100">
                  <Building2 className="h-3 w-3" aria-hidden="true" />
                  {activeView.organization}
                </span>
                <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 font-mono text-[10px] text-navy-100">
                  {activeView.reference}
                </span>
              </div>
            </div>
            <div className="p-5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Mail className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Email</p>
                      <p className="truncate text-[12px] font-bold text-navy-950">{activeView.email}</p>
                    </div>
                  </div>
                  <CopyButton text={activeView.email} compact />
                </div>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Phone className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Phone</p>
                      <p className="truncate text-[12px] font-bold text-navy-950">{activeView.phone}</p>
                    </div>
                  </div>
                  <CopyButton text={activeView.phone} compact />
                </div>
                <div className="rounded-xl border border-navy-100 bg-navy-50/60 px-3.5 py-3">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-navy-600">Assignment context</p>
                  <p className="mt-1 text-[11.5px] font-semibold leading-relaxed text-navy-950">{activeView.context}</p>
                  <p className="mt-1 text-[10.5px] font-medium text-slate-500">{activeView.meta}</p>
                </div>
              </div>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <CopyButton text={contactDetailsText(activeView)} label="Copy contact details" />
                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-slate-400">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  Messages are stored in Supabase · incoming queries are marked read automatically
                </span>
              </div>
            </div>
          </section>

          <section className="card p-5">
            <h3 className="text-[14px] font-extrabold tracking-tight text-navy-950">How Contact Desk works</h3>
            <ul className="mt-3 space-y-2.5">
              {[
                'Pick a recipient tab: CA, Bank RM / BRE Partner or Insurer.',
                'Each quick-action template is pre-filled with live figures from your vault, stock, insurance and compliance data.',
                'Edit any message if needed, then Copy or Send Message.',
                'Sent messages are saved to public.locker_messages with a client-side SHA-256 hash, a recipient DMail/email and an audit entry.',
              ].map((line, index) => (
                <li key={line} className="flex items-start gap-2.5 text-[12px] font-medium leading-relaxed text-slate-600">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-navy-900 text-[10px] font-extrabold text-white">
                    {index + 1}
                  </span>
                  {line}
                </li>
              ))}
            </ul>
          </section>
        </aside>

        {/* Templates */}
        <div className="space-y-4 xl:col-span-8">
          <section className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
                  <MessageSquare className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">
                    Quick-action templates — {activeView.label}
                  </h3>
                  <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                    Pre-filled for {profile.legalName} using live figures. Edit any text before copying or sending.
                  </p>
                </div>
              </div>
              <Badge tone={CHANNEL_TONES[activeView.channel]} dot>
                To: {activeView.name}
              </Badge>
            </div>

            <div className="mt-4 space-y-4">
              {activeView.templates.map((template) => {
                const body = editedBodies[template.id] ?? template.body;
                const edited = editedBodies[template.id] !== undefined && editedBodies[template.id] !== template.body;
                const isSending = sendingId === template.id;
                return (
                  <article key={template.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-extrabold text-navy-950">{template.title}</p>
                        <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                          Subject: <span className="text-navy-950">{template.subject}</span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {edited && <Badge tone="amber">Edited</Badge>}
                        <CopyButton text={body} label="Copy" compact />
                      </div>
                    </div>
                    <label className="sr-only" htmlFor={`template-${template.id}`}>
                      {template.title} message body
                    </label>
                    <textarea
                      id={`template-${template.id}`}
                      value={body}
                      onChange={(event) =>
                        setEditedBodies((prev) => ({ ...prev, [template.id]: event.target.value }))
                      }
                      rows={Math.min(14, Math.max(6, body.split('\n').length + 1))}
                      className="mt-3 w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-3 font-sans text-[11.5px] leading-relaxed text-slate-700 focus:border-navy-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-500/15"
                    />
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-[10.5px] font-medium text-slate-400">
                        To {activeView.name} &lt;{activeView.email}&gt; · {activeView.organization}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {edited && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setEditedBodies((prev) => {
                                const next = { ...prev };
                                delete next[template.id];
                                return next;
                              })
                            }
                          >
                            Reset template
                          </Button>
                        )}
                        <Button
                          variant="emerald"
                          size="sm"
                          disabled={isSending || !body.trim()}
                          onClick={() => void handleSend(template.id, template.subject, body)}
                        >
                          {isSending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {isSending ? 'Sending…' : 'Send Message'}
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Activity log */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
              <History className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Contact activity log</h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                Messages sent from this workspace and clarification queries raised by your CA / Bank are stored in <span className="font-mono">public.locker_messages</span> for {profile.shortName} and mirrored in the audit trail.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', ...CHANNEL_ORDER] as Array<'all' | ContactChannel>).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setActivityFilter(key)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11.5px] font-bold transition',
                  activityFilter === key
                    ? 'bg-navy-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70',
                )}
              >
                {key === 'all' ? 'All' : contactChannelLabel(key)}
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none',
                    activityFilter === key ? 'bg-white/15 text-emerald-200' : 'bg-white text-slate-500',
                  )}
                >
                  {channelActivityCounts[key]}
                </span>
              </button>
            ))}
          </div>
        </div>

        {activities.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
              <MessageSquare className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-[14px] font-extrabold text-navy-950">No messages in this view yet</p>
            <p className="mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
              Choose a template above and click Send Message (sandbox). It will appear here with its timestamp, recipient and SHA-256 message token.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {activities.map((activity: ContactActivity) => {
              const Icon = CHANNEL_ICONS[activity.channel];
              const incoming = activity.direction === 'incoming' || activity.status === 'received_sandbox';
              return (
                <article key={activity.id} className={cn('px-5 py-4 transition hover:bg-slate-50/60', incoming && 'bg-amber-50/30')}>
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', incoming ? 'bg-amber-100 text-amber-800' : 'bg-navy-50 text-navy-800')}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[12.5px] font-extrabold text-navy-950">
                            {incoming ? 'From' : 'To'} {activity.recipientName} · {activity.organization}
                          </p>
                          <Badge tone={CHANNEL_TONES[activity.channel]}>{contactChannelLabel(activity.channel)}</Badge>
                          <Badge tone={incoming ? 'amber' : 'emerald'} dot>
                            {incoming ? (activity.readAt ? 'Received · read' : 'Received · unread') : activity.readAt ? 'Sent · read' : 'Sent · delivered'}
                          </Badge>
                        </div>
                        <p className="mt-1 text-[12px] font-bold text-navy-950">{activity.subject}</p>
                        <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-slate-500">
                          {activity.body.replace(/\s+/g, ' ').slice(0, 220)}
                          {activity.body.length > 220 ? '…' : ''}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] font-medium text-slate-400">
                          <span>{formatDateTime(activity.timestamp)} · {relativeTime(activity.timestamp, now)}</span>
                          <span className="inline-flex items-center gap-1">
                            <Mail className="h-3 w-3" aria-hidden="true" />
                            {activity.recipientEmail}
                          </span>
                          <span className="font-mono">Token {shortHash(activity.token, 12, 8)}</span>
                          <CopyButton text={activity.token} compact />
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col gap-2 lg:w-[280px]">
                      {incoming && activity.channel !== 'insurer' && (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={draftingId === activity.id}
                          onClick={() => {
                            const channel: 'ca' | 'bank' = activity.channel === 'ca' ? 'ca' : 'bank';
                            const view = views[channel];
                            void handleDraftReply({
                              id: activity.id,
                              channel,
                              recipientName: activity.recipientName,
                              recipientEmail: view.email || activity.recipientEmail,
                              organization: activity.organization,
                              subject: activity.subject,
                              detail: activity.body,
                            });
                          }}
                        >
                          {draftingId === activity.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
                          {draftingId === activity.id ? 'Drafting…' : 'Draft AI Reply with Vault Data'}
                        </Button>
                      )}
                      <details className="w-full">
                        <summary className="cursor-pointer list-none rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-center text-[11px] font-bold text-navy-800 transition hover:border-navy-300 hover:bg-slate-50">
                          View message
                        </summary>
                        <pre className="mt-2 max-h-64 w-full overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 font-sans text-[11px] leading-relaxed text-slate-600">
                          {activity.body}
                        </pre>
                      </details>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <div className="flex flex-col gap-1 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-[11px] font-medium text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Showing <strong className="font-bold text-navy-950">{activities.length}</strong> of {profile.contactActivity.length} message{profile.contactActivity.length === 1 ? '' : 's'} for {profile.shortName}
          </span>
          <span>Messages are stored in Supabase locker_messages · incoming messages marked read via read_at</span>
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Contact details are derived from the active SME&apos;s assigned CA email, bank-insisted hypothecation requirement and active insurer policy. Messages are stored in <span className="font-mono">public.locker_messages</span> and visible to the locker owner, assigned CA and consented bank via RLS; external email delivery is not performed.
      </p>
    </div>
  );
}
