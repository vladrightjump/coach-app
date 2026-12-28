import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { explain } from '../lib/errors.ts';
import { useLeave } from '../lib/leave.ts';
import { allowNotices, noticesAllowed, type Allowed } from '../lib/push.ts';
import { useRules } from '../lib/publish.ts';
import { useSession } from '../lib/session.ts';
import { useBody, useSettings } from '../lib/social.ts';
import { useTeamTalks } from '../lib/teamChat.ts';
import { supabase } from '../lib/supabase.ts';
import type { Settings } from '../lib/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { SettingRow } from '../ui/SettingRow.tsx';
import { InstallCard } from '../ui/InstallCard.tsx';
import { Segment, Toggle } from '../ui/Segment.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { ChangePassword } from './ChangePassword.tsx';
import { weight } from '../lib/units.ts';
import { BodySheet } from './Best.tsx';
import { Coaches } from './Coaches.tsx';
import { BestLifts } from './Results.tsx';
import { AnswersSheet } from './Questions.tsx';
import { modeName, PublishSheet, ruleNow } from './PublishSheet.tsx';
import { useMember } from './Shell.tsx';
import { UsualScores } from './UsualScore.tsx';

const WHY_NOT: Record<Exclude<Allowed, 'on'>, string> = {
  impossible: 'Put the app on your home screen and open it from there. Then switch this on.',
  blocked: "This device blocks the app's notices. Allow them in its settings, then try again.",
  failed: "That didn't work. Check your connection, then try again.",
};
type Notice = 'remind' | 'cheer_notes' | 'message_notes' | 'team_notes';

export function You() {
  const me = useMember();
  const session = useSession();
  const leave = useLeave();
  const toast = useToast();
  const settings = useSettings(me);
  const [open, setOpen] = useState<'password' | 'stop' | 'body' | 'answers' | null>(null);
  const body = useBody(me.workspaceId, me.userId);
  const [asking, setAsking] = useState(false);
  const [allowed, setAllowed] = useState(noticesAllowed);
  const email = session?.user.email;
  const client = me.role === 'client';
  const chats = useTeamTalks(me).talks.some((t) => t.team.chat);
  // Someone who only uses Google has no password here.
  const providers = session?.user.app_metadata.providers as string[] | undefined;
  const hasPassword = !providers || providers.includes('email');
  const save = (patch: Partial<Settings>) => settings.mutate(patch, { onError: (e) => toast({ text: explain(e) }) });

  async function allow(): Promise<boolean> {
    setAsking(true);
    const answer = await allowNotices();
    setAsking(false);
    setAllowed(noticesAllowed());
    if (answer !== 'on') toast({ text: WHY_NOT[answer] });
    return answer === 'on';
  }
  async function notice(key: Notice, on: boolean) {
    if (on && !(await allow())) return;
    save({ [key]: on });
  }
  const anyNotice = me.settings.remind || me.settings.cheer_notes || me.settings.message_notes || me.settings.team_notes;
  const toggle = (key: Notice, label: string, detail?: string) => <Toggle label={label} detail={detail} checked={me.settings[key]} disabled={asking} onChange={(on) => void notice(key, on)} />;
  const lifts = (
    <>
      <div className="between"><h2 className="sub">Your best lifts</h2>
        <Segment label="Weights in" options={[{ value: 'kg', name: 'kg' }, { value: 'lb', name: 'lb' }]} value={me.settings.unit} onChange={(unit) => save({ unit })} />
      </div>
      <BestLifts userId={me.userId} />
      <div className="between"><span>Body weight{body.data ? `: ${weight(body.data, me.settings.unit)}` : ''}</span><button type="button" className="see small" disabled={!body.isSuccess} onClick={() => setOpen('body')}>{body.data ? 'Change' : 'Add'}</button></div>
      {client && <SettingRow name="Your answers" value="Goal, days, what hurts" onOpen={() => setOpen('answers')} />}
    </>
  );
  const notices = (
    <>
      <h2 className="sub">Notices</h2>
      {toggle('remind', 'Remind me on training days', 'At 8 in the morning')}
      {toggle('message_notes', client ? `Tell me when ${me.coach} writes` : 'Tell me when a client writes')}
      {(!client || chats || me.settings.team_notes) && toggle('team_notes', 'Tell me when someone writes in a team chat')}
      {toggle('cheer_notes', 'Tell me when someone cheers')}
      {anyNotice && !allowed && <p className="muted detail" style={{ marginTop: 12 }}>This device doesn't get them yet. <button type="button" className="see small" disabled={asking} onClick={() => void allow()}>Allow them here</button></p>}
      <h2 className="sub" style={{ marginTop: 28 }}>The group</h2>
      <Toggle label="Hide my results from the group" detail={client ? `${me.coach} still sees them` : undefined} checked={me.settings.hidden} onChange={(hidden) => save({ hidden })} />
    </>
  );
  const account = (
    <>
      <InstallCard />
      {client && <Link to="/exercises" className="btn quiet wide">All exercises and videos</Link>}
      {!client && <Link to="/today" className="btn quiet wide">Your own training today</Link>}
      {!client && <Link to="/group" className="btn quiet wide">Results of the group</Link>}
      {email && hasPassword && <button type="button" className="btn quiet wide" onClick={() => setOpen('password')}>Change password</button>}
      <button type="button" className="btn quiet wide" onClick={() => void leave()}>Sign out</button>
      {client && <button type="button" className="btn quiet wide alert" onClick={() => setOpen('stop')}>Stop training with {me.coach}</button>}
      <p className="muted detail">{client ? 'Client' : 'Coach'} in {me.workspace}. <a href="/privacy">Privacy</a></p>
    </>
  );
  return (
    <>
      <div className="head">
        <span className="tools title">
          {client && <Link to="/today" className="ic back" aria-label="Back to today"><Icon name="left" size={26} /></Link>}
          <h1>{client ? 'You' : me.name}</h1>
        </span>
        <span className="muted detail email">{email}</span>
      </div>
      {/* A coach comes here for the plans and the people first. On a laptop those stand on the left. */}
      <div className="notes you">
        {!client && <section><UsualRule /><Coaches /></section>}
        {client ? <><section>{lifts}</section><section className="members">{notices}</section><section className="stack">{account}</section></> : <div className="own"><section>{lifts}</section><section className="members">{notices}</section><section className="stack">{account}</section></div>}
      </div>
      {open === 'password' && email && <Sheet label="Change your password" onClose={() => setOpen(null)}><ChangePassword email={email} /></Sheet>}
      {open === 'answers' && <AnswersSheet onClose={() => setOpen(null)} />}
      {open === 'body' && <BodySheet start={body.data ?? null} onClose={() => setOpen(null)} />}
      {open === 'stop' && <Sheet label={`Stop training with ${me.coach}?`} onClose={() => setOpen(null)}><Stop /></Sheet>}
    </>
  );
}

/** When people see what the coach writes, unless a team or a person has a rule of their own. */
function UsualRule() {
  const me = useMember();
  const rules = useRules(me.workspaceId);
  const [open, setOpen] = useState(false);
  const everyone = { user_id: null, team_id: null };
  return (
    <div className="usual-rule" style={{ marginBottom: 28 }}>
      <h2 className="sub">Plans</h2>
      <SettingRow name="When clients see plans" value={rules.data ? modeName(ruleNow(rules.data, everyone)) : ''} onOpen={() => setOpen(true)} />
      <UsualScores me={me} />
      {open && <PublishSheet to={everyone} onClose={() => setOpen(false)} />}
    </div>
  );
}

function Stop() {
  const me = useMember();
  const queries = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function stop() {
    setBusy(true);
    const { error: failure } = await supabase.from('members').delete().eq('workspace_id', me.workspaceId).eq('user_id', me.userId).select('user_id').single();
    setBusy(false);
    if (failure) return setError(explain(failure));
    queries.clear();
    location.assign('/');
  }
  return (
    <>
      <SheetHead title={`Stop training with ${me.coach}?`} />
      <div className="stack">
        <p>You leave {me.workspace} and can't open your workouts any more. Your messages and settings are deleted. {me.coach} keeps the results you logged until you ask to delete them. To come back, you need a new invite.</p>
        {error && <p className="alert detail" role="alert">{error}</p>}
        <button type="button" className="btn wide tall danger" disabled={busy} onClick={() => void stop()}>Stop training</button>
      </div>
    </>
  );
}
