import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase.ts';
import type { Color, Exercise, ExerciseDraft, Me, Role, Settings, Video } from './types.ts';
import type { VideoLink } from './youtube.ts';

type Failure = { message: string; code?: string } | null;
/** Supabase returns errors instead of throwing them. */
export function must<T>(res: { data: T; error: Failure }): NonNullable<T> {
  if (res.error) throw Object.assign(new Error(res.error.message), { code: res.error.code });
  return res.data as NonNullable<T>;
}
/** An error that a function of the database raised by name, such as `phase_overlaps`, with that name as its code. */
export const said = (error: NonNullable<Failure>) => Object.assign(new Error(error.message), { code: error.code === 'P0001' ? error.message : error.code });

const SETTINGS: Settings = { unit: 'kg', hidden: false, remind: false, cheer_notes: false, message_notes: false, team_notes: false, time_zone: '', usual_team: null, usual_person: null };
type MeRow = {
  workspace_id: string;
  role: Role;
  name: string;
  workspaces: { name: string; color: Color | null; icon: string | null; first_coach: string | null; members: { user_id: string; name: string; role: Role; joined_at: string }[] };
  settings: Settings | null;
  intake: { sent_at: string } | null;
};

export function useMe(userId: string | undefined) {
  return useQuery({
    queryKey: ['me', userId],
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
    // Someone can be removed from the group while the app is open.
    refetchInterval: 3 * 60_000,
    queryFn: async (): Promise<Me | null> => {
      const rows = must(
        await supabase
          .from('members')
          .select('workspace_id, role, name, workspaces(name, color, icon, first_coach, members(user_id, name, role, joined_at)), settings(unit, hidden, remind, cheer_notes, message_notes, team_notes, time_zone, usual_team, usual_person), intake(sent_at)')
          .eq('user_id', userId!)
          .order('joined_at')
          .limit(1),
      ) as unknown as MeRow[];
      const row = rows[0];
      if (!row) return null;
      const coaches = row.workspaces.members.filter((m) => m.role === 'coach').sort((a, b) => a.joined_at.localeCompare(b.joined_at));
      return {
        userId: userId!,
        workspaceId: row.workspace_id,
        workspace: row.workspaces.name,
        role: row.role,
        name: row.name,
        coach: row.role === 'coach' ? row.name : (coaches[0]?.name ?? 'your coach'),
        coaches: coaches.map((c) => ({ id: c.user_id, name: c.name })),
        firstCoach: row.workspaces.first_coach,
        look: row.workspaces.color && row.workspaces.icon ? { color: row.workspaces.color, icon: `${row.workspace_id}/${row.workspaces.icon}` } : null,
        settings: { ...SETTINGS, ...row.settings },
        asked: row.role === 'coach' || row.intake !== null,
      };
    },
  });
}

/** A coach by their id. One who was removed has no name any more. */
/** Yourself in a list of people. In a choice of whose plan it is "Me". */
export const withYou = (name: string) => `${name} (you)`;
export const coachName = (me: Pick<Me, 'coaches'>, id: string) => me.coaches.find((c) => c.id === id)?.name ?? 'Another coach';

/** The server sends at most 1,000 rows at a time, so longer lists are read in pages. */
export async function everyRow<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: Failure }>): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const rows = must(await page(all.length, all.length + 999)) as T[];
    all.push(...rows);
    if (rows.length < 1000) return all;
  }
}

const VIDEO = 'id, exercise_id, youtube_id, title, start_seconds, position, checked_at, unavailable';
const libraryKey = (ws: string) => ['library', ws];

export function useLibrary(ws: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: libraryKey(ws),
    staleTime: 60_000,
    queryFn: async (): Promise<Exercise[]> => {
      const [exercises, videos] = await Promise.all([
        everyRow<Omit<Exercise, 'videos' | 'hasVideo'>>((a, b) =>
          supabase
            .from('exercises')
            .select('id, name, synonyms, kind, measure, equipment, muscles')
            .eq('workspace_id', ws)
            .is('archived_at', null)
            .order('name')
            .order('id')
            .range(a, b),
        ),
        everyRow<Video>((a, b) => supabase.from('exercise_videos').select(VIDEO).eq('workspace_id', ws).order('position').order('id').range(a, b)),
      ]);
      const byExercise = new Map<string, Video[]>();
      for (const v of videos) byExercise.set(v.exercise_id, [...(byExercise.get(v.exercise_id) ?? []), v]);
      return exercises.map((e) => {
        const own = byExercise.get(e.id) ?? [];
        return { ...e, videos: own, hasVideo: own.some((v) => !v.unavailable) };
      });
    },
  });
}

export function useInstructions(id: string) {
  return useQuery({
    queryKey: ['instructions', id],
    queryFn: async () => must(await supabase.from('exercises').select('instructions').eq('id', id).single()).instructions as string,
  });
}

export function useSaveExercise(ws: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, draft }: { id: string | null; draft: ExerciseDraft }): Promise<string> => {
      if (id) {
        must(await supabase.from('exercises').update(draft).eq('id', id).select('id').single());
        return id;
      }
      return must(await supabase.from('exercises').insert({ ...draft, workspace_id: ws }).select('id').single()).id as string;
    },
    onSuccess: async (id) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: libraryKey(ws) }),
        client.invalidateQueries({ queryKey: ['instructions', id] }),
      ]);
    },
  });
}

export function useArchive(ws: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      must(await supabase.from('exercises').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id).select('id').single());
    },
    onSuccess: () => client.invalidateQueries({ queryKey: libraryKey(ws) }),
  });
}

type Info = { id: string; status: 'ok' | 'unavailable' | 'unknown'; title: string };
async function lookUp(ids: string[]): Promise<Info[]> {
  const res = await supabase.functions.invoke<{ videos: Info[] }>('video-info', { body: { ids } });
  if (res.error) throw res.error;
  return res.data!.videos;
}

export function useVideoActions(ws: string) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: libraryKey(ws) });
  const add = useMutation({
    mutationFn: async ({ exercise, link }: { exercise: Exercise; link: VideoLink }) => {
      const [info] = await lookUp([link.id]);
      if (info?.status === 'unavailable') throw Object.assign(new Error('unavailable'), { code: 'video_unavailable' });
      must(
        await supabase
          .from('exercise_videos')
          .insert({
            workspace_id: ws,
            exercise_id: exercise.id,
            youtube_id: link.id,
            title: info?.title ?? '',
            start_seconds: link.start,
            position: Math.max(-1, ...exercise.videos.map((v) => v.position)) + 1,
          })
          .select('id')
          .single(),
      );
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (video: Video) => {
      must(await supabase.from('exercise_videos').delete().eq('id', video.id).select('id').single());
    },
    onSuccess: refresh,
  });
  const makeFirst = useMutation({
    mutationFn: async ({ exercise, video }: { exercise: Exercise; video: Video }) => {
      const position = Math.min(...exercise.videos.map((v) => v.position)) - 1;
      must(await supabase.from('exercise_videos').update({ position }).eq('id', video.id).select('id').single());
    },
    onSuccess: refresh,
  });
  return { add, remove, makeFirst };
}

const STALE = 25 * 86_400_000;
/**
 * Titles must be refreshed within 30 days, and videos get deleted. When a coach
 * opens the library, the oldest ones are checked again, up to 25 at a time.
 */
export async function recheckVideos(library: Exercise[]): Promise<boolean> {
  const old = library
    .flatMap((e) => e.videos)
    .filter((v) => Date.now() - Date.parse(v.checked_at) > STALE)
    .sort((a, b) => a.checked_at.localeCompare(b.checked_at));
  const ids = [...new Set(old.map((v) => v.youtube_id))].slice(0, 25);
  if (!ids.length) return false;
  const known = (await lookUp(ids)).filter((i) => i.status !== 'unknown');
  await Promise.all(
    known.map(async (i) => {
      const patch = { checked_at: new Date().toISOString(), unavailable: i.status === 'unavailable', ...(i.title ? { title: i.title } : {}) };
      const { error } = await supabase.from('exercise_videos').update(patch).eq('youtube_id', i.id);
      if (error) throw error;
    }),
  );
  return known.length > 0;
}

export type Person = { user_id: string; name: string; role: Role; joined_at: string; level: number };
export type Invite = { id: string; name: string; role: Role; expires_at: string; /** The plan that waits for them. */ program_id: string | null; /** The team they come into. None is 1:1. */ team_id: string | null };

export function usePeople(ws: string) {
  return useQuery({
    queryKey: ['people', ws],
    queryFn: async () => {
      const [people, invites] = await Promise.all([
        supabase.from('members').select('user_id, name, role, joined_at, level').eq('workspace_id', ws).order('name'),
        supabase
          .from('invites')
          .select('id, name, role, expires_at, program_id, team_id')
          .eq('workspace_id', ws)
          .is('used_at', null)
          .order('created_at'),
      ]);
      const members = must(people) as Person[];
      const links = must(invites) as Invite[];
      return { members, clients: members.filter((p) => p.role === 'client'), coaches: members.filter((p) => p.role === 'coach').sort((a, b) => a.joined_at.localeCompare(b.joined_at)), invites: links.filter((i) => i.role === 'client'), coachInvites: links.filter((i) => i.role === 'coach') };
    },
  });
}

export function usePeopleActions(ws: string) {
  const client = useQueryClient();
  /** Someone who leaves is also gone from teams, labels and programs, and a plan only for an invite goes away with it. */
  const refresh = () => {
    for (const key of ['teams', 'team-sizes', 'labels', 'starts', 'reach', 'templates']) void client.invalidateQueries({ queryKey: [key, ws] });
    return client.invalidateQueries({ queryKey: ['people', ws] });
  };
  /** Makes a link for a client, or for another coach, who sees and does everything here. */
  const invite = useMutation({
    mutationFn: async ({ person, program = null, role = 'client', team = null }: { person: string; /** A program that waits for them. Not for a coach. */ program?: string | null; role?: Role; /** The team they come into. Not for a coach. */ team?: string | null }) => must(await supabase.rpc('create_invite', { ws, person, program, role, team })) as string,
    onSuccess: refresh,
  });
  /** A new link for the same invite, with its plan. The old link stops working. */
  const renew = useMutation({
    mutationFn: async (invite: string) => must(await supabase.rpc('renew_invite', { invite })) as string,
    onSuccess: refresh,
  });
  /** Puts them into another team when they join, or none with null. */
  const setInviteTeam = useMutation({
    mutationFn: async ({ invite, team }: { invite: string; team: string | null }) => void must(await supabase.from('invites').update({ team_id: team }).eq('id', invite).select('id').single()),
    onSettled: () => client.invalidateQueries({ queryKey: ['people', ws] }),
  });
  /** Puts a program on an invite that wasn't used yet, or takes it off with null. One written only for them is archived when its last invite lets go of it. */
  const setPlan = useMutation({
    mutationFn: async ({ invite, program }: { invite: string; program: string | null }) => void must(await supabase.from('invites').update({ program_id: program }).eq('id', invite).select('id').single()),
    onSuccess: refresh,
  });
  const cancel = useMutation({
    mutationFn: async (id: string) => {
      must(await supabase.from('invites').delete().eq('id', id).select('id').single());
    },
    onSuccess: refresh,
  });
  /** Also another coach, but never the first one. */
  const remove = useMutation({
    mutationFn: async (userId: string) => {
      must(await supabase.from('members').delete().eq('workspace_id', ws).eq('user_id', userId).select('user_id').single());
    },
    onSuccess: refresh,
  });
  const setLevel = useMutation({
    mutationFn: async ({ userId, level }: { userId: string; level: number }) => {
      must(await supabase.from('members').update({ level }).eq('workspace_id', ws).eq('user_id', userId).select('user_id').single());
    },
    onSuccess: refresh,
  });
  const newPassword = useMutation({
    mutationFn: async (person: string) => must(await supabase.rpc('create_password_reset', { ws, person })) as string,
  });
  return { invite, renew, setPlan, setInviteTeam, cancel, remove, setLevel, newPassword };
}

export type Team = { id: string; name: string; /** Its group chat is on. */ chat: boolean; people: string[] };

/** Teams with who is in them. Clients get only their own teams, and only themselves in them. */
export function useTeams(ws: string) {
  return useQuery({
    queryKey: ['teams', ws],
    staleTime: 60_000,
    queryFn: async (): Promise<Team[]> => {
      const [teams, places] = await Promise.all([
        supabase.from('teams').select('id, name, chat').eq('workspace_id', ws).is('archived_at', null).order('name'),
        supabase.from('team_members').select('team_id, user_id').eq('workspace_id', ws),
      ]);
      const all = must(places) as { team_id: string; user_id: string }[];
      return (must(teams) as Omit<Team, 'people'>[]).map((t) => ({ ...t, people: all.filter((p) => p.team_id === t.id).map((p) => p.user_id) }));
    },
  });
}

/** Who comes into a team, and who leaves it. */
export type Move = { team: string; into: string[]; out: string[] };
export function useTeamActions(ws: string) {
  const client = useQueryClient();
  const refresh = () => Promise.all(['teams', 'parts', 'reach'].map((key) => client.invalidateQueries({ queryKey: [key, ws] })));
  const save = useMutation({
    mutationFn: async ({ team, name, people }: { team: Team | null; name: string; people: string[] }) => {
      const id = team?.id ?? crypto.randomUUID();
      if (!team) must(await supabase.from('teams').insert({ id, workspace_id: ws, name }).select('id').single());
      else if (team.name !== name) must(await supabase.from('teams').update({ name }).eq('id', id).select('id').single());
      const added = people.filter((p) => !team?.people.includes(p));
      const gone = team?.people.filter((p) => !people.includes(p)) ?? [];
      if (added.length) must(await supabase.from('team_members').insert(added.map((user_id) => ({ workspace_id: ws, team_id: id, user_id }))).select('user_id'));
      if (gone.length) must(await supabase.from('team_members').delete().eq('team_id', id).in('user_id', gone).select('user_id'));
      return id;
    },
    onSettled: refresh,
  });
  /** Puts people into teams and takes them out. Someone in no team trains 1:1. */
  const move = useMutation({
    mutationFn: async (moves: Move[]) => {
      const rows = moves.flatMap(({ team, into }) => into.map((user_id) => ({ workspace_id: ws, team_id: team, user_id })));
      // In first, so nobody is left without a team when the second half doesn't arrive.
      if (rows.length) must(await supabase.from('team_members').insert(rows).select('user_id'));
      for (const { team, out } of moves) if (out.length) must(await supabase.from('team_members').delete().eq('team_id', team).in('user_id', out).select('user_id'));
    },
    onSettled: refresh,
  });
  const archive = useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      must(await supabase.from('teams').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id).select('id').single());
    },
    onSettled: refresh,
  });
  /** Off, nobody can write in it, and what was said stays to read. */
  const setChat = useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, on }: { id: string; on: boolean }) => void must(await supabase.from('teams').update({ chat: on }).eq('id', id).select('id').single()),
    onSettled: () => Promise.all([refresh(), client.invalidateQueries({ queryKey: ['team-sizes', ws] })]),
  });
  return { save, move, archive, setChat };
}
