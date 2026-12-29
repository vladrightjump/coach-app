import { useState } from 'react';
import { explain } from '../lib/errors.ts';
import { ACCEPT, isLost, lengthText, sentText, type Media } from '../lib/media.ts';
import { uploadsOf, useAddresses, useMediaActions, useMessageMedia, useUploads } from '../lib/mediaHooks.ts';
import { look, usePreview, type Picked } from '../lib/preview.ts';
import type { Upload } from '../lib/uploads.ts';
import { Icon } from '../ui/Icon.tsx';
import { MediaView } from '../ui/MediaView.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Thumb } from '../ui/Thumb.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';
import { useLate } from './late.ts';
import './sent-media.css';

type Kind = 'picture' | 'video';
const nameOf = (kind: Media['kind'], seconds: number | null) => `${kind === 'video' ? 'Video' : 'Picture'}${seconds ? `, ${lengthText(seconds)}` : ''}`;

/** What someone picked to send with their words. `why` says why it can't be sent. */
export function usePicked() {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [why, setWhy] = useState('');
  const pick = (file: File) => {
    setWhy('');
    look(file).then(setPicked, (e: unknown) => { setPicked(null); setWhy(explain(e)); });
  };
  return { picked, why, setWhy, pick, clear: () => { setPicked(null); setWhy(''); } };
}

/** Opens the pictures of the phone, which also has its camera. */
export function PickFile({ onPick, words }: { onPick: (file: File) => void; /** Shown on it. Without them it is only an icon. */ words?: string }) {
  return (
    <label className={words ? 'btn quiet pick-file' : 'ic pick-file'}>
      <Icon name="image" />{words}
      <input type="file" className="hide" accept={ACCEPT} aria-label={words ?? 'Add a picture or video'}
        // Emptied, so the same file can be picked again.
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onPick(file); }} />
    </label>
  );
}

const Small = ({ kind, preview }: { kind: Kind; preview: string | null }) => <span className="small-pic" aria-hidden="true">{preview ? <img src={preview} alt="" /> : <Icon name={kind === 'video' ? 'play' : 'image'} size={20} />}</span>;

export function PickedFile({ picked, onDrop }: { picked: Picked; onDrop: () => void }) {
  return (
    <div className="on-its-way">
      <Small {...picked} />
      <b>{nameOf(picked.kind, picked.seconds)}</b>
      <button type="button" className="ic" aria-label="Leave it out" onClick={onDrop}><Icon name="x" size={20} /></button>
    </div>
  );
}

/** The pictures and videos of these messages, with the ones this phone is still sending. */
export function useAttached(messageIds: string[], often = false) {
  const me = useMember();
  const { data: media, isSuccess: ready } = useMessageMedia(me, often);
  const { uploads } = useUploads(me);
  const ids = new Set(uploads.map((u) => u.id));
  const sent = (messageId: string) => (media?.get(messageId) ?? []).filter((m) => !ids.has(m.id));
  const addresses = useAddresses(messageIds.flatMap(sent)).data;
  return { ready, attached: (messageId: string): Attachments => ({ sent: sent(messageId), uploads: uploadsOf(uploads, messageId), addresses }) };
}
type Attachments = { sent: Media[]; uploads: Upload[]; addresses: Map<string, string> | undefined };
/** The app writes this word itself when someone sends nothing but a file. Beside the file it says nothing. */
export const saysNothing = (body: string, { sent, uploads }: Attachments) => [...sent, ...uploads].some((m) => body === nameOf(m.kind, null));

export function Attached({ sent, uploads, addresses }: Attachments) {
  const me = useMember();
  const [open, setOpen] = useState<number | null>(null);
  const [asked, setAsked] = useState<Media | null>(null);
  const there = sent.filter((m) => m.arrived);
  return (
    <>
      {sent.map((m) => (
        <div key={m.id} className="bubble-row">
          {m.arrived ? <Thumb item={m} address={addresses?.get(m.id)} onOpen={() => setOpen(there.indexOf(m))} /> : <p className="on-its-way muted detail">{nameOf(m.kind, m.seconds)}{isLost(m, me.userId) ? ". It didn't arrive. Send it again." : ' is on its way'}</p>}
          {(me.role === 'coach' || m.made_by === me.userId) && <button type="button" className="ic drop" aria-label={`Delete the ${m.kind}`} onClick={() => setAsked(m)}><Icon name="trash" size={18} /></button>}
        </div>
      ))}
      {uploads.map((u) => <Sending key={u.id} upload={u} />)}
      {open !== null && there.length > 0 && <MediaView media={there} start={open} address={(id) => addresses?.get(id)} onClose={() => setOpen(null)} />}
      {asked && <Sheet label={`Delete this ${asked.kind}?`} onClose={() => setAsked(null)}><AskDelete item={asked} /></Sheet>}
    </>
  );
}

/** How far a file is. It goes on by itself when there is a signal. */
function Sending({ upload: u }: { upload: Upload }) {
  const { retry, drop } = useUploads(useMember());
  const preview = usePreview(u);
  const waits = useLate(u.state === 'waiting');
  const refused = u.state === 'refused';
  const name = nameOf(u.kind, u.seconds);
  return (
    <div className="on-its-way" role="group" aria-label={`${name}, not sent yet`}>
      <Small kind={u.kind} preview={preview} />
      <div>
        <b>{name}</b>
        <p className={`detail ${refused ? 'alert' : 'muted'}`} role={refused ? 'alert' : undefined}>
          {refused ? "It wasn't accepted. Try again, or remove it and pick another one." : waits ? `Waiting for a signal${u.sent ? `, ${sentText(u)} sent` : ''}` : `Sending, ${sentText(u)}`}
        </p>
        {u.kept === false && <p className="detail">Keep the app open until this is sent.</p>}
        {!refused && <span className="so-far" role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((u.sent / u.size) * 100)}><i style={{ transform: `scaleX(${u.sent / u.size})` }} /></span>}
        {(refused || waits) && <button type="button" className="see small" onClick={() => retry(u.id)}>Try again</button>}
      </div>
      <button type="button" className="ic" aria-label={`Remove the ${u.kind}`} onClick={() => void drop(u.id)}><Icon name="x" size={20} /></button>
    </div>
  );
}

function AskDelete({ item }: { item: Media }) {
  const { remove } = useMediaActions(useMember());
  const toast = useToast();
  const close = useClose();
  return (
    <>
      <SheetHead title={`Delete this ${item.kind}?`} />
      <div className="stack">
        <p className="muted">Nobody can open it after that, and you can't get it back. The words stay.</p>
        <button type="button" className="btn wide tall danger" disabled={remove.isPending}
          // Through the promise, because this sheet can be gone before the answer is here.
          onClick={() => void remove.mutateAsync(item.id).then(close, (e: unknown) => toast({ text: explain(e) }))}>Delete the {item.kind}</button>
        <button type="button" className="btn quiet wide" onClick={close}>Keep it</button>
      </div>
    </>
  );
}
