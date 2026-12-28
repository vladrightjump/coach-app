import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { must, useTeams, type Team } from './data.ts';
import { outboxFor, type Op } from './outbox.ts';
import { useOneTalk, useTalk, whenSeen, within } from './social.ts';
import { supabase } from './supabase.ts';
import type { Me } from './types.ts';

/** Written in the chat of a team. The name comes with it, because clients can't read who else is in the group. */
export type TeamMessage = { id: string; workspace_id: string; team_id: string; sender_id: string; sender_name: string; body: string; created_at: string };
export type TeamRead = { team_id: string; read_at: string };

const TEAM_MESSAGE = 'id, workspace_id, team_id, sender_id, sender_name, body, created_at';
/** The latest messages of every chat this person is in, or of all teams for a coach. Oldest first, with what waits to be sent.
 * `useTeams` says which teams have a chat that is on. */
export const useTeamMessages = (me: Me, often = false, enabled = true) => useTalk<TeamMessage>(me, 'team_messages', TEAM_MESSAGE, often, enabled);
/** The chat of one team. */
export function useMessagesIn(me: Me, teamId: string) {
  const latest = useTeamMessages(me, true);
  return { latest, ...useOneTalk(me, 'team_messages', TEAM_MESSAGE, latest, { team_id: teamId }, true) };
}
export const inChat = (messages: TeamMessage[] | undefined, teamId: string) => within(messages, { team_id: teamId });

function useChange(me: Me) {
  const client = useQueryClient();
  return (kind: Op['kind'], message: TeamMessage) => {
    void client.cancelQueries({ queryKey: ['rows', 'team_messages'] });
    client.setQueryData<TeamMessage[]>(['rows', 'team_messages', me.workspaceId], (old) => old && [...old.filter((m) => m.id !== message.id), ...(kind === 'save' ? [message] : [])]);
    outboxFor(me.userId).add({ table: 'team_messages', kind, row: message });
  };
}
/** Writes to a team. Without a signal it waits, and it can't arrive twice. */
export function useSendToTeam(me: Me) {
  const change = useChange(me);
  return (teamId: string, body: string) => change('save', { id: crypto.randomUUID(), workspace_id: me.workspaceId, team_id: teamId, sender_id: me.userId, sender_name: me.name, body: body.trim(), created_at: new Date().toISOString() });
}
/** People delete their own, coaches any. One that still waits is never sent. */
export function useDeleteTeamMessage(me: Me) {
  const change = useChange(me);
  return (message: TeamMessage) => change('remove', message);
}
export const canDelete = (message: Pick<TeamMessage, 'sender_id'>, me: Pick<Me, 'userId' | 'role'>) => me.role === 'coach' || message.sender_id === me.userId;

export function useTeamReads(me: Me, enabled = true) {
  const client = useQueryClient();
  const key = ['team-reads', me.workspaceId, me.userId];
  const query = useQuery({
    queryKey: key,
    enabled,
    staleTime: 60_000,
    queryFn: async () => must(await supabase.from('team_reads').select('team_id, read_at').eq('workspace_id', me.workspaceId)) as TeamRead[],
  });
  const mark = useMutation({
    mutationFn: async ({ teamId, at }: { teamId: string; at: string }) => {
      const { error } = await supabase.from('team_reads').upsert({ workspace_id: me.workspaceId, team_id: teamId, user_id: me.userId, read_at: at }, { onConflict: 'team_id,user_id' });
      if (error) throw error;
    },
    onMutate: ({ teamId, at }) => client.setQueryData<TeamRead[]>(key, (old) => [...(old ?? []).filter((r) => r.team_id !== teamId), { team_id: teamId, read_at: at }]),
  });
  return { reads: query.data, mark: mark.mutate };
}
/** The latest thing someone else wrote in a chat after it was last read, or null. For `useMarkTeamRead`. */
export function newestUnread(messages: TeamMessage[] | undefined, teamId: string, reads: TeamRead[] | undefined, me: Pick<Me, 'userId'>): string | null {
  if (!reads) return null;
  const seen = reads.find((r) => r.team_id === teamId)?.read_at;
  return inChat(messages, teamId).findLast((m) => m.sender_id !== me.userId && (!seen || Date.parse(m.created_at) > Date.parse(seen)))?.created_at ?? null;
}
/** The teams with something new in their chat. */
export const unreadTeams = (messages: TeamMessage[] | undefined, reads: TeamRead[] | undefined, me: Pick<Me, 'userId'>): Set<string> =>
  new Set((messages ?? []).map((m) => m.team_id).filter((t) => newestUnread(messages, t, reads, me)));
export type TeamTalk = { team: Team; last: TeamMessage | undefined; isNew: boolean };
/** The chats to show: the ones that are on, and the ones that are off with something in them, which stays to read. */
export function talksOf(teams: Team[], messages: TeamMessage[] | undefined, reads: TeamRead[] | undefined, me: Pick<Me, 'userId'>): TeamTalk[] {
  const news = unreadTeams(messages, reads, me);
  return teams.map((team) => ({ team, last: inChat(messages, team.id).at(-1), isNew: news.has(team.id) })).filter((t) => t.team.chat || t.last);
}
export function useTeamTalks(me: Me, often = false) {
  const teams = useTeams(me.workspaceId);
  // Most groups have no team, and then there is nothing to ask for.
  const any = Boolean(teams.data?.length);
  const messages = useTeamMessages(me, often, any);
  const { reads } = useTeamReads(me, any);
  return {
    talks: talksOf(teams.data ?? [], messages.data, reads, me),
    isPending: teams.isPending || (any && messages.isPending),
    isError: (teams.isError && !teams.data) || (messages.isError && !messages.data),
    refetch: () => { void teams.refetch(); if (any) void messages.refetch(); },
  };
}
/** Marks a chat as read up to a moment, but only while someone looks at it. */
export function useMarkTeamRead(me: Me, teamId: string, at: string | null) {
  const { mark } = useTeamReads(me);
  useEffect(() => (at ? whenSeen(() => mark({ teamId, at })) : undefined), [teamId, at, mark]);
}

/** How many people are in each team whose chat is on, by its id. Clients can't read who they are. Coaches aren't counted. */
export function useTeamSizes(ws: string, enabled = true) {
  return useQuery({
    queryKey: ['team-sizes', ws],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => new Map((must(await supabase.rpc('team_sizes', { ws })) as { team_id: string; people: number }[]).map((r) => [r.team_id, r.people])),
  });
}
