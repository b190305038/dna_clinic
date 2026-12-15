import { Mail, MessageCircle, MessageSquare, Pencil, Plus, RotateCw, Send, Smartphone, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Link, useSearch } from 'wouter';

import { PatientPicker } from '@/components/forms';
import { confirmDialog } from '@/components/overlays';
import { FilterSelect, Alert, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Stat, Table, Tabs, Textarea } from '@/components/ui';
import { sendMessage } from '@/store/actions';
import { currentUser, db, useDB } from '@/store/db';
import type { Message, MessageTemplate } from '@/store/types';
import { cn, fmtDateTime, uid } from '@/lib/utils';
import { STATUS } from '@/lib/status';
import type { Tone } from '@/lib/clinical';

const STATUS_TONE = Object.fromEntries(Object.entries(STATUS.message).map(([k, v]) => [k, v.tone])) as Record<keyof typeof STATUS.message, Tone>;
const CH_ICON = { sms: <Smartphone className="size-4" />, email: <Mail className="size-4" />, whatsapp: <MessageCircle className="size-4" /> };

export default function Messages() {
  const s = useDB();
  const search = useSearch();
  const [tab, setTab] = useState<'outbox' | 'portal' | 'templates'>(() => (new URLSearchParams(search).get('tab') === 'portal' ? 'portal' : 'outbox'));
  const portalUnread = s.portalMessages.filter((m) => m.from === 'patient' && !m.read).length;
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState('');
  const [compose, setCompose] = useState(false);
  const [editTpl, setEditTpl] = useState<MessageTemplate | null>(null);
  const list = s.messages.filter((m) => (!channel || m.channel === channel) && (!status || m.status === status)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const count = (st: Message['status']) => s.messages.filter((m) => m.status === st).length;

  const retry = (m: Message) => {
    const p = s.patients.find((x) => x.id === m.patientId);
    if (!p) return;
    db.remove('messages', m.id, { audit: false });
    const n = sendMessage(p, m.purpose, m.body, m.channel);
    toast[n.status === 'queued' ? 'success' : 'error'](n.status === 'queued' ? 'Retry queued' : `Still ${n.status}`);
  };

  return (
    <div>
      <PageHeader title="Messages & notifications" subtitle="SMS, email and WhatsApp delivery log. Messages are only sent with patient consent; health details are never included in previews." actions={<Button variant="primary" icon={<Send />} onClick={() => setCompose(true)}>Compose</Button>} />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Delivered" value={count('delivered')} tone="green" icon={<MessageSquare />} />
        <Stat label="Sent / queued" value={count('sent') + count('queued')} tone="blue" icon={<Send />} />
        <Stat label="Failed" value={count('failed')} tone="red" icon={<RotateCw />} onClick={() => setStatus('failed')} />
        <Stat label="Blocked (no consent)" value={count('blocked')} tone="amber" icon={<MessageSquare />} onClick={() => setStatus('blocked')} />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'outbox', label: 'Delivery log' }, { value: 'portal', label: 'Portal inbox', count: portalUnread || undefined }, { value: 'templates', label: 'Templates (EN / বাংলা)' }]} />
          {tab === 'outbox' && (
            <>
              <FilterSelect value={channel} onChange={(e) => setChannel(e.target.value)} placeholder="All channels" options={['sms', 'email', 'whatsapp']} />
              <FilterSelect value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Any status" options={['queued', 'sent', 'delivered', 'failed', 'blocked']} />
            </>
          )}
          {tab === 'templates' && <Button className="ml-auto" icon={<Plus />} onClick={() => setEditTpl({ id: '', name: '', purpose: 'custom', en: '', bn: '' })}>New template</Button>}
        </div>
        {tab === 'outbox' && (list.length ? (
          <Table>
            <thead><tr><th>Channel</th><th>Patient / recipient</th><th>Purpose</th><th>Message</th><th>Time</th><th>Status</th><th /></tr></thead>
            <tbody>
              {list.slice(0, 200).map((m) => (
                <tr key={m.id}>
                  <td><span className="flex items-center gap-1.5 uppercase">{CH_ICON[m.channel]}{m.channel}</span></td>
                  <td><Link href={`/patients/${m.patientId}`} className="font-medium hover:underline">{s.patients.find((p) => p.id === m.patientId)?.name}</Link><div className="text-xs text-muted">{m.to}</div></td>
                  <td className="capitalize">{m.purpose}</td>
                  <td className="max-w-[360px] text-xs text-muted">{m.body}</td>
                  <td className="text-xs">{fmtDateTime(m.createdAt)}</td>
                  <td><Badge tone={STATUS_TONE[m.status]} dot>{m.status}</Badge></td>
                  <td>{m.status === 'failed' && <Button size="xs" variant="ghost" icon={<RotateCw />} onClick={() => retry(m)}>Retry</Button>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <EmptyState icon={<MessageSquare />} title="No messages" />)}
        {tab === 'portal' && <PortalInbox />}
        {tab === 'templates' && (
          <div className="grid gap-4 p-4 md:grid-cols-2">
            {s.messageTemplates.map((t) => (
              <div key={t.id} className="rounded-xl border border-line p-4">
                <div className="flex items-center justify-between"><div className="font-semibold">{t.name} <Badge className="ml-1">{t.purpose}</Badge></div><div className="flex gap-1"><Button size="icon-sm" variant="ghost" aria-label="Edit" onClick={() => setEditTpl(t)}><Pencil /></Button><Button size="icon-sm" variant="ghost" aria-label="Delete" onClick={async () => { if (await confirmDialog({ title: `Delete “${t.name}”?`, danger: true, confirmLabel: 'Delete' })) db.remove('messageTemplates', t.id, { audit: `Deleted message template ${t.name}` }); }}><Trash2 className="text-danger" /></Button></div></div>
                <p className="mt-2 text-sm">{t.en}</p>
                <p className="lang-bn mt-1 text-sm text-muted">{t.bn}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
      <ComposeModal open={compose} onClose={() => setCompose(false)} />
      {editTpl && <TemplateModal key={editTpl.id || 'new'} value={editTpl} onClose={() => setEditTpl(null)} />}
    </div>
  );
}

function PortalInbox() {
  const s = useDB();
  const me = currentUser(s)!;
  const threads = [...new Set(s.portalMessages.map((m) => m.patientId))]
    .map((pid) => ({ pid, msgs: s.portalMessages.filter((m) => m.patientId === pid).sort((a, b) => a.at.localeCompare(b.at)) }))
    .sort((a, b) => b.msgs[b.msgs.length - 1].at.localeCompare(a.msgs[a.msgs.length - 1].at));
  const [sel, setSel] = useState(threads[0]?.pid ?? '');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const cur = threads.find((t) => t.pid === sel);
  const patient = s.patients.find((p) => p.id === sel);
  useEffect(() => {
    if (cur?.msgs.some((m) => m.from === 'patient' && !m.read)) db.patch((st) => ({ portalMessages: st.portalMessages.map((m) => (m.patientId === sel && m.from === 'patient' ? { ...m, read: true } : m)) }));
  }, [sel, cur?.msgs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async () => {
    if (busy || reply.trim().length < 2 || !patient) return;
    setBusy(true);
    try {
      await new Promise((r) => setTimeout(r, 300));
      db.insert('portalMessages', { id: uid('pm'), patientId: patient.id, from: 'staff', author: me.name, body: reply.trim(), at: new Date().toISOString(), read: false }, { audit: `Replied to ${patient.name} in the patient portal` });
      setReply('');
      toast.success('Reply sent to the patient portal');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not send — your reply is kept.');
    } finally {
      setBusy(false);
    }
  };
  if (!threads.length) return <EmptyState icon={<MessageSquare />} title="No portal messages" className="py-12" />;
  return (
    <div className="grid min-h-[420px] md:grid-cols-[280px_1fr]">
      <ul className="divide-y divide-line border-r border-line">
        {threads.map((t) => {
          const p = s.patients.find((x) => x.id === t.pid);
          const last = t.msgs[t.msgs.length - 1];
          const unread = t.msgs.filter((m) => m.from === 'patient' && !m.read).length;
          return (
            <li key={t.pid}>
              <button onClick={() => setSel(t.pid)} className={cn('w-full px-4 py-3 text-left hover:bg-slate-50', sel === t.pid && 'bg-brand-50')}>
                <div className="flex items-center gap-2"><span className="flex-1 truncate text-sm font-medium">{p?.name}</span>{unread > 0 && <Badge tone="red">{unread}</Badge>}</div>
                <div className="truncate text-xs text-muted">{last.from === 'staff' ? 'You: ' : ''}{last.body}</div>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-col">
        <div className="border-b border-line px-5 py-3 text-sm">{patient && <Link href={`/patients/${patient.id}`} className="font-semibold hover:underline">{patient.name}</Link>} <span className="text-muted">{patient?.mrn}</span></div>
        <div className="flex-1 space-y-3 overflow-y-auto p-5 scroll-thin">
          {cur?.msgs.map((m) => (
            <div key={m.id} className={cn('flex', m.from === 'staff' ? 'justify-end' : 'justify-start')}>
              <div className={cn('max-w-[75%] rounded-2xl px-4 py-2.5 text-sm', m.from === 'staff' ? 'bg-brand-700 text-white' : 'bg-slate-100')}>
                <div className={cn('mb-0.5 text-caption', m.from === 'staff' ? 'text-white/75' : 'text-muted')}>{m.author} • {fmtDateTime(m.at)}</div>
                {m.body}
              </div>
            </div>
          ))}
        </div>
        <form className="flex gap-2 border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <Input aria-label="Reply" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to patient (do not include sensitive results here)…" />
          <Button type="submit" variant="primary" icon={<Send />} loading={busy} disabled={reply.trim().length < 2}>Reply</Button>
        </form>
      </div>
    </div>
  );
}

function ComposeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useDB();
  const [pid, setPid] = useState('');
  const [channel, setChannel] = useState<Message['channel']>('sms');
  const [lang, setLang] = useState<'en' | 'bn'>('en');
  const [tplId, setTplId] = useState('');
  const [body, setBody] = useState('');
  const p = s.patients.find((x) => x.id === pid);
  const applyTpl = (id: string, l = lang) => {
    setTplId(id);
    const t = s.messageTemplates.find((x) => x.id === id);
    if (t && p) setBody(t[l].replace(/{{name}}/g, p.name).replace(/{{chamber}}/g, s.chambers[0].name).replace(/{{phone}}/g, s.chambers[0].phone));
    else if (t) setBody(t[l]);
  };
  const send = () => {
    if (!p) return toast.error('Choose a patient');
    if (!body.trim()) return toast.error('Message is empty');
    const m = sendMessage(p, (s.messageTemplates.find((x) => x.id === tplId)?.purpose ?? 'custom'), body, channel);
    if (m.status === 'blocked') toast.error('Blocked — the patient has not consented to this channel or has no contact on file');
    else if (m.status === 'failed') toast.error('Failed — channel integration not enabled (Settings → Integrations)');
    else toast.success('Message queued');
    setBody(''); setPid(''); onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Compose message" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" icon={<Send />} onClick={send}>Send</Button></>}>
      <div className="space-y-4">
        <Field label="Patient" required><PatientPicker value={pid} onChange={setPid} /></Field>
        <div className="grid grid-cols-3 gap-2">
          {(['sms', 'email', 'whatsapp'] as const).map((c) => (
            <button key={c} type="button" onClick={() => setChannel(c)} className={cn('flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-medium uppercase ring-1', channel === c ? 'bg-brand-50 text-brand-800 ring-brand-400' : 'ring-line')}>{CH_ICON[c]}{c}{p && <span className={cn('text-2xs', p.consent[c] ? 'text-ok' : 'text-danger')}>{p.consent[c] ? '✓' : '✗'}</span>}</button>
          ))}
        </div>
        {p && !p.consent[channel] && <Alert tone="amber">No {channel} consent — the message will be blocked.</Alert>}
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Field label="Template"><Select value={tplId} onChange={(e) => applyTpl(e.target.value)} placeholder="None" options={s.messageTemplates.map((t) => ({ value: t.id, label: t.name }))} /></Field>
          <Field label="Language"><Tabs size="sm" value={lang} onChange={(l) => { setLang(l); if (tplId) applyTpl(tplId, l); }} tabs={[{ value: 'en', label: 'EN' }, { value: 'bn', label: 'বাং' }]} /></Field>
        </div>
        <Field label="Message" hint={`${body.length} characters${channel === 'sms' ? ` • ${Math.ceil(body.length / (/[ঀ-৿]/.test(body) ? 70 : 160)) || 0} SMS part(s)` : ''}`}><Textarea className={lang === 'bn' ? 'lang-bn' : ''} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function TemplateModal({ value, onClose }: { value: MessageTemplate; onClose: () => void }) {
  const [t, setT] = useState(value);
  const save = () => {
    if (!t.name.trim() || !t.en.trim()) return toast.error('Name and English text are required');
    if (t.id) db.update('messageTemplates', t.id, t, { audit: `Edited message template ${t.name}` });
    else db.insert('messageTemplates', { ...t, id: uid('mt') }, { audit: `Created message template ${t.name}` });
    toast.success('Template saved');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={t.id ? 'Edit template' : 'New message template'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name" required><Input value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></Field>
          <Field label="Purpose"><Select value={t.purpose} onChange={(e) => setT({ ...t, purpose: e.target.value as Message['purpose'] })} options={['booking', 'reminder', 'prescription', 'follow-up', 'document', 'custom']} /></Field>
        </div>
        <Field label="English" required hint="Placeholders: {{name}} {{date}} {{time}} {{chamber}} {{serial}} {{ref}} {{link}} {{phone}}"><Textarea value={t.en} onChange={(e) => setT({ ...t, en: e.target.value })} /></Field>
        <Field label="বাংলা"><Textarea className="lang-bn" value={t.bn} onChange={(e) => setT({ ...t, bn: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
