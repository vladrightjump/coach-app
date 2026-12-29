const codeOf = (e: unknown) => (typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : '');

/** Turns an error into a sentence that says what to do next. */
export function explain(e: unknown): string {
  const code = codeOf(e);
  if (code === '23505') return 'That already exists in your library.';
  if (code === 'label_exists') return 'You already have a label with this name.';
  if (code === 'already_logged') return 'They already logged something that day, so it stays as it is for them.';
  if (code === 'logged_moves') return 'Someone already logged a section that goes to another day, so nothing is saved. Leave it on its day, or copy it instead.';
  if (code === '23514' && String((e as Error).message).includes('templates_parts_check')) return 'This is too much to save in one piece. Take out some sections or long notes, or split it in two.';
  if (code === 'phase_overlaps') return 'There is already a phase on some of these days. Change its days first.';
  if (code === 'already_started') return 'This program already starts on that day. Pick another one.';
  if (code === 'program_empty') return "This program has nothing in it yet, so it can't start.";
  if (code === 'program_started') return 'It started in the meantime. You can still stop it.';
  if (code === 'program_changed') return 'This program changed in the meantime, so nothing was saved. You see it as it is now. Try again.';
  if (code === 'day_passed') return 'That day is over. Pick today or later.';
  if (code === 'file_type') return 'Pick a picture, or a video in MP4, MOV or WebM.';
  if (code === 'file_empty') return 'This file is empty. Pick another one.';
  if (code === 'file_too_large') return 'This video is larger than 50 MB. Make it shorter, or put it on YouTube and add the link.';
  if (code === 'picture_unreadable') return "This picture can't be opened here. Save it as JPEG or PNG first.";
  if (code === 'video_unavailable') return "YouTube won't let this video play in an app. It may be private or removed, so try another one.";
  if (code === 'invalid_credentials') return "That email and password don't match. Check both and try again.";
  if (code === 'over_request_rate_limit') return 'Too many tries. Wait a few minutes, then try again.';
  if (code === 'weak_password') return 'Use a password of 10 to 72 characters that is hard to guess.';
  if (code === 'same_password') return 'That is already your password. Choose a different one.';
  if (code === '42501') return "Your account isn't allowed to do that.";
  return "That didn't work. Check your connection, then try again.";
}
