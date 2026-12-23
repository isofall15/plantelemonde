-- Messagerie privée (Prompt 20) : conversations, messages, blocages, signalement et anti-spam.
--
-- Comme le réseau social (20261222090000), rien ne s'écrit depuis le navigateur : toute écriture
-- passe par une fonction réservée au serveur, qui revérifie la personne annoncée (`p_actor_id`).
-- La lecture est réservée aux participants par la RLS. La modération n'a aucune politique de
-- lecture : elle ne voit que les messages signalés, par le serveur, qui le journalise.
--
-- Codes d'erreur rendus par ces fonctions : 42501 (refusé), PL404 (absent ou fermé à cette
-- personne), PL409 (identifiant déjà pris), PL423 (messagerie en pause après des signalements),
-- PL425 (texte répété), PL428 (trop de messages à la minute), PL429 (plafond du jour),
-- PL451 (blocage).
--
-- Un compte supprimé emporte ses conversations entières, messages reçus compris.

do $$ begin
  create type public.message_status as enum ('visible', 'hidden', 'removed');
exception when duplicate_object then null;
end; $$;

-- Tables ----------------------------------------------------------------------

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  -- Le couple, toujours rangé dans le même ordre : c'est ce qui rend la conversation unique.
  user_low uuid not null references public.profiles (id) on delete cascade,
  user_high uuid not null references public.profiles (id) on delete cascade,
  -- Pour la marketplace à venir : de quel produit ou de quelle boutique on parle.
  context_type text check (context_type in ('product', 'shop')),
  context_id uuid,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  check (user_low < user_high),
  check ((context_type is null) = (context_id is null))
);

create unique index if not exists conversations_pair_idx
  on public.conversations (user_low, user_high, context_type, context_id) nulls not distinct;
create index if not exists conversations_high_idx on public.conversations (user_high);
create index if not exists conversations_creator_idx on public.conversations (created_by, created_at desc);

create table if not exists public.conversation_participants (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default 'epoch',
  archived_at timestamptz,
  -- « Supprimer » de son côté : les messages d'avant ne sont plus montrés à cette personne.
  deleted_at timestamptz,
  primary key (conversation_id, user_id)
);

create index if not exists conversation_participants_user_idx
  on public.conversation_participants (user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  -- Choisi par l'appareil : un message renvoyé après une coupure n'est enregistré qu'une fois.
  client_id uuid not null,
  content text not null check (char_length(content) between 1 and 1000),
  status public.message_status not null default 'visible',
  created_at timestamptz not null default clock_timestamp()
);

create unique index if not exists messages_client_idx on public.messages (author_id, client_id);
create index if not exists messages_conversation_idx
  on public.messages (conversation_id, created_at desc, id desc);
create index if not exists messages_author_idx on public.messages (author_id, created_at desc);

create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);

-- Droits : défaut = refus ------------------------------------------------------

alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.messages enable row level security;
alter table public.user_blocks enable row level security;

revoke all on public.conversations, public.conversation_participants, public.messages, public.user_blocks
  from anon, authenticated, service_role;
grant select on public.conversations, public.conversation_participants, public.messages, public.user_blocks
  to authenticated;
grant select, insert, update, delete
  on public.conversations, public.conversation_participants, public.messages, public.user_blocks
  to service_role;

-- Sa propre ligne seulement : l'autre ne sait pas si l'on a archivé ou supprimé la conversation.
drop policy if exists conversation_participants_select_own on public.conversation_participants;
create policy conversation_participants_select_own on public.conversation_participants
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists conversations_select_participant on public.conversations;
create policy conversations_select_participant on public.conversations
  for select to authenticated using (
    exists (
      select 1 from public.conversation_participants p
       where p.conversation_id = conversations.id and p.user_id = (select auth.uid())));

-- Un participant, et seulement ce qui suit la suppression qu'il a faite de son côté.
drop policy if exists messages_select_participant on public.messages;
create policy messages_select_participant on public.messages
  for select to authenticated using (
    status = 'visible'
    and exists (
      select 1 from public.conversation_participants p
       where p.conversation_id = messages.conversation_id
         and p.user_id = (select auth.uid())
         and (p.deleted_at is null or messages.created_at > p.deleted_at)));

-- La personne bloquée ne lit pas qui l'a bloquée.
drop policy if exists user_blocks_select_own on public.user_blocks;
create policy user_blocks_select_own on public.user_blocks
  for select to authenticated using (blocker_id = (select auth.uid()));

-- Fonctions internes ----------------------------------------------------------

/** L'une des deux personnes a-t-elle bloqué l'autre ? */
create or replace function private.is_blocked(p_first uuid, p_second uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.user_blocks
     where (blocker_id = p_first and blocked_id = p_second)
        or (blocker_id = p_second and blocked_id = p_first))
$$;

/**
 * Mise en sourdine automatique : trois personnes différentes ont un signalement encore ouvert
 * contre ce compte ou l'un de ses messages. Elle tombe quand la modération a traité la file.
 */
create or replace function private.is_muted(p_user_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select count(distinct r.reporter_id) >= 3
    from public.reports r
   where r.status = 'open'
     and ((r.target_type = 'profile' and r.target_id = p_user_id)
       or (r.target_type = 'message' and r.target_id in (
             select m.id from public.messages m where m.author_id = p_user_id)))
$$;

/** Ce qui compte pour reconnaître un texte répété : ses lettres et ses chiffres, rien d'autre. */
create or replace function private.message_key(p_content text)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.regexp_replace(private.search_key(p_content), '[^[:alnum:]]+', '', 'g')
$$;

/** Un signal vide sur le canal secret de la personne : le navigateur relit ensuite par le serveur. */
create or replace function private.signal_messages(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  channel uuid;
begin
  select topic into channel from public.notification_channels where user_id = p_user_id;
  if channel is not null then
    begin
      perform realtime.send('{}'::jsonb, 'message', 'notifications:' || channel, false);
    exception when others then
      null;
    end;
  end if;
end;
$$;

/** La nouvelle « message reçu » d'une conversation est lue avec elle. */
create or replace function private.read_message_news(p_user_id uuid, p_conversation_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.notifications set is_read = true
   where user_id = p_user_id and not is_read and type = 'message.received'
     and payload ->> 'conversation_id' = p_conversation_id::text
$$;

/** Une conversation disparue (compte supprimé) n'a plus de nouvelle à annoncer. */
create or replace function private.forget_message_news()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications
   where type = 'message.received' and payload ->> 'conversation_id' = old.id::text;
  return old;
end;
$$;

drop trigger if exists conversations_forget_news on public.conversations;
create trigger conversations_forget_news after delete on public.conversations
  for each row execute function private.forget_message_news();

revoke all on function private.forget_message_news() from public;

/**
 * Les deux personnes d'une conversation peuvent supprimer leur compte au même moment : chacune
 * réserve d'abord les conversations qu'elle partage, avant de toucher à ses messages. La seconde
 * attend la première au lieu de se bloquer avec elle (« deadlock »).
 */
create or replace function private.lock_conversations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.conversations
   where user_low = old.id or user_high = old.id
   order by id
     for update;
  return old;
end;
$$;

drop trigger if exists profiles_lock_conversations on public.profiles;
create trigger profiles_lock_conversations before delete on public.profiles
  for each row execute function private.lock_conversations();

revoke all on function private.lock_conversations() from public;

revoke all on function
  private.is_blocked(uuid, uuid),
  private.is_muted(uuid),
  private.message_key(text),
  private.signal_messages(uuid),
  private.read_message_news(uuid, uuid)
  from public;
grant execute on function
  private.is_blocked(uuid, uuid),
  private.is_muted(uuid),
  private.message_key(text),
  private.signal_messages(uuid),
  private.read_message_news(uuid, uuid)
  to service_role;

-- Écritures, réservées au serveur ------------------------------------------------

/**
 * Ouvre la conversation avec quelqu'un, ou rend celle qui existe déjà. La personne d'en face ne la
 * voit qu'au premier message.
 */
create or replace function public.start_conversation(
  p_actor_id uuid,
  p_other_id uuid,
  p_context_type text default null,
  p_context_id uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  found_id uuid;
begin
  perform private.assert_active(p_actor_id);
  if p_other_id = p_actor_id or not coalesce(private.is_active_user(p_other_id), false) then
    raise exception 'personne absente ou injoignable' using errcode = 'PL404';
  end if;
  if private.is_blocked(p_actor_id, p_other_id) then
    raise exception 'blocage entre ces deux personnes' using errcode = 'PL451';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('conversation:' || p_actor_id, 0));

  select id into found_id from public.conversations
   where user_low = least(p_actor_id, p_other_id)
     and user_high = greatest(p_actor_id, p_other_id)
     and context_type is not distinct from p_context_type
     and context_id is not distinct from p_context_id;
  if found_id is not null then
    update public.conversation_participants set archived_at = null
     where conversation_id = found_id and user_id = p_actor_id;
    return found_id;
  end if;

  if private.is_muted(p_actor_id) then
    raise exception 'messagerie en pause' using errcode = 'PL423';
  end if;
  if (select count(*) from public.conversations
       where created_by = p_actor_id and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'plafond de nouvelles conversations atteint' using errcode = 'PL429';
  end if;

  -- L'autre a pu ouvrir la même conversation au même instant : on la reprend.
  insert into public.conversations (user_low, user_high, context_type, context_id, created_by)
  values (least(p_actor_id, p_other_id), greatest(p_actor_id, p_other_id),
          p_context_type, p_context_id, p_actor_id)
  on conflict (user_low, user_high, context_type, context_id) do nothing
  returning id into found_id;
  if found_id is null then
    select id into found_id from public.conversations
     where user_low = least(p_actor_id, p_other_id)
       and user_high = greatest(p_actor_id, p_other_id)
       and context_type is not distinct from p_context_type
       and context_id is not distinct from p_context_id;
    return found_id;
  end if;

  insert into public.conversation_participants (conversation_id, user_id)
  values (found_id, p_actor_id), (found_id, p_other_id);
  return found_id;
end;
$$;

/**
 * Envoie un message. Le même `p_client_id` renvoyé après une coupure rend le message déjà
 * enregistré, sans rien refaire.
 */
create or replace function public.send_message(
  p_actor_id uuid,
  p_conversation_id uuid,
  p_client_id uuid,
  p_content text
)
returns table (id uuid, created_at timestamptz)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  other uuid;
  existing record;
  sent_id uuid;
  sent_at timestamptz;
  plain constant text := private.message_key(p_content);
begin
  perform private.assert_active(p_actor_id);

  -- Une conversation dont on n'est pas n'existe pas.
  select p.user_id into other from public.conversation_participants p
   where p.conversation_id = p_conversation_id and p.user_id <> p_actor_id
     and exists (select 1 from public.conversation_participants mine
                  where mine.conversation_id = p_conversation_id and mine.user_id = p_actor_id);
  if other is null then
    raise exception 'conversation absente' using errcode = 'PL404';
  end if;

  -- Les envois d'une même personne passent un par un, puis ceux d'une même conversation : les
  -- plafonds tiennent, et les messages sont datés dans l'ordre où ils sont enregistrés.
  perform pg_advisory_xact_lock(hashtextextended('message:' || p_actor_id, 0));
  perform pg_advisory_xact_lock(hashtextextended('thread:' || p_conversation_id, 0));

  select m.id, m.created_at, m.conversation_id into existing from public.messages m
   where m.author_id = p_actor_id and m.client_id = p_client_id;
  if found then
    if existing.conversation_id <> p_conversation_id then
      raise exception 'identifiant déjà pris' using errcode = 'PL409';
    end if;
    return query select existing.id, existing.created_at;
    return;
  end if;

  if not coalesce(private.is_active_user(other), false) then
    raise exception 'personne injoignable' using errcode = 'PL404';
  end if;
  if private.is_blocked(p_actor_id, other) then
    raise exception 'blocage entre ces deux personnes' using errcode = 'PL451';
  end if;
  if private.is_muted(p_actor_id) then
    raise exception 'messagerie en pause' using errcode = 'PL423';
  end if;

  if (select count(*) from public.messages m
       where m.author_id = p_actor_id and m.created_at > clock_timestamp() - interval '1 minute') >= 10 then
    raise exception 'trop de messages' using errcode = 'PL428';
  end if;
  if (select count(*) from public.messages m
       where m.author_id = p_actor_id and m.created_at > clock_timestamp() - interval '24 hours') >= 200 then
    raise exception 'plafond de messages atteint' using errcode = 'PL429';
  end if;
  -- « merci » ou « bonjour, ça va ? » se répètent ; un texte plus long répété est du démarchage.
  if char_length(plain) >= 20 and (
       select count(*) from public.messages m
        where m.author_id = p_actor_id and m.created_at > clock_timestamp() - interval '1 hour'
          and private.message_key(m.content) = plain) >= 3 then
    raise exception 'message déjà envoyé plusieurs fois' using errcode = 'PL425';
  end if;

  insert into public.messages as m (conversation_id, author_id, client_id, content)
  values (p_conversation_id, p_actor_id, p_client_id, p_content)
  returning m.id, m.created_at into sent_id, sent_at;

  -- Envoyer ne marque rien comme lu : un message parti plus tard, depuis la file hors ligne,
  -- effacerait des non-lus que la personne n'a jamais vus. C'est l'écran qui le dit, en lisant.
  update public.conversations c set last_message_at = sent_at where c.id = p_conversation_id;
  update public.conversation_participants p set archived_at = null
   where p.conversation_id = p_conversation_id;

  -- Une seule nouvelle par conversation tant qu'elle n'est pas lue.
  if not exists (select 1 from public.notifications n
                  where n.user_id = other and not n.is_read and n.type = 'message.received'
                    and n.payload ->> 'conversation_id' = p_conversation_id::text) then
    perform private.notify(other, 'message.received',
      jsonb_build_object('conversation_id', p_conversation_id), null);
  end if;
  perform private.signal_messages(other);
  perform private.signal_messages(p_actor_id);

  return query select sent_id, sent_at;
end;
$$;

/** Marque une conversation comme lue. Rend `false` si la personne n'en est pas. */
create or replace function public.read_conversation(p_actor_id uuid, p_conversation_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform private.assert_active(p_actor_id);
  update public.conversation_participants set last_read_at = clock_timestamp()
   where conversation_id = p_conversation_id and user_id = p_actor_id;
  if not found then
    return false;
  end if;
  perform private.read_message_news(p_actor_id, p_conversation_id);
  return true;
end;
$$;

/** `p_action` : `archive`, `unarchive` ou `delete` (de son côté seulement). */
create or replace function public.file_conversation(
  p_actor_id uuid,
  p_conversation_id uuid,
  p_action text
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform private.assert_active(p_actor_id);
  if p_action is null or p_action not in ('archive', 'unarchive', 'delete') then
    raise exception 'action inconnue' using errcode = 'invalid_parameter_value';
  end if;

  update public.conversation_participants
     set archived_at = case when p_action = 'archive' then clock_timestamp() end,
         deleted_at = case when p_action = 'delete' then clock_timestamp() else deleted_at end,
         last_read_at = case when p_action = 'delete' then clock_timestamp() else last_read_at end
   where conversation_id = p_conversation_id and user_id = p_actor_id;
  if not found then
    return false;
  end if;
  if p_action = 'delete' then
    perform private.read_message_news(p_actor_id, p_conversation_id);
  end if;
  return true;
end;
$$;

/** Bloque ou débloque quelqu'un. */
create or replace function public.set_block(p_actor_id uuid, p_other_id uuid, p_blocked boolean)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform private.assert_active(p_actor_id);
  if p_other_id = p_actor_id or not exists (select 1 from public.profiles where id = p_other_id) then
    raise exception 'personne absente' using errcode = 'PL404';
  end if;
  if p_blocked then
    insert into public.user_blocks (blocker_id, blocked_id) values (p_actor_id, p_other_id)
    on conflict do nothing;
  else
    delete from public.user_blocks where blocker_id = p_actor_id and blocked_id = p_other_id;
  end if;
end;
$$;

revoke all on function
  public.start_conversation(uuid, uuid, text, uuid),
  public.send_message(uuid, uuid, uuid, text),
  public.read_conversation(uuid, uuid),
  public.file_conversation(uuid, uuid, text),
  public.set_block(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function
  public.start_conversation(uuid, uuid, text, uuid),
  public.send_message(uuid, uuid, uuid, text),
  public.read_conversation(uuid, uuid),
  public.file_conversation(uuid, uuid, text),
  public.set_block(uuid, uuid, boolean)
  to service_role;

-- Lectures de la personne connectée -----------------------------------------------
--
-- `SECURITY DEFINER` pour le nom et la photo de l'autre, que la RLS des profils ne montre pas :
-- chacune part de `auth.uid()` et ne rend que les conversations de cette personne.

/** Ses conversations, la plus récente d'abord, avec le dernier message et le nombre de non lus. */
create or replace function public.conversation_list(
  p_archived boolean default false,
  p_after_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 20
)
returns table (
  id uuid,
  other_id uuid,
  first_name text,
  last_name text,
  avatar_path text,
  last_content text,
  last_author_id uuid,
  last_at timestamptz,
  unread integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, o.id, o.first_name, o.last_name,
         case when o.status = 'active' then o.avatar_path end,
         last.content, last.author_id, c.last_message_at,
         (select count(*)::integer from (
            select 1 from public.messages m
             where m.conversation_id = c.id and m.status = 'visible' and m.author_id <> mine.user_id
               and m.created_at > greatest(mine.last_read_at, coalesce(mine.deleted_at, 'epoch'))
             limit 100) as fresh)
    from public.conversation_participants mine
    join public.conversations c on c.id = mine.conversation_id
    join public.profiles o
      on o.id = case when c.user_low = mine.user_id then c.user_high else c.user_low end
    left join lateral (
      select m.content, m.author_id from public.messages m
       where m.conversation_id = c.id and m.status = 'visible'
         and (mine.deleted_at is null or m.created_at > mine.deleted_at)
       order by m.created_at desc, m.id desc
       limit 1) as last on true
   where mine.user_id = (select auth.uid())
     and (select private.is_active_user((select auth.uid())))
     and (mine.archived_at is not null) = p_archived
     and c.last_message_at is not null
     and (mine.deleted_at is null or c.last_message_at > mine.deleted_at)
     and (p_after_at is null or p_after_id is null or (c.last_message_at, c.id) < (p_after_at, p_after_id))
   order by c.last_message_at desc, c.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 51)
$$;

/**
 * Une de ses conversations : avec qui, et si l'on peut y écrire. `null` pour toute autre, comme
 * pour une conversation qui n'existe pas.
 */
create or replace function public.conversation_view(p_conversation_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
      'id', c.id,
      'other_id', o.id,
      'first_name', o.first_name,
      'last_name', o.last_name,
      'avatar_path', case when o.status = 'active' then o.avatar_path end,
      'other_active', o.status = 'active',
      'archived', mine.archived_at is not null,
      'blocked_by_me', exists (select 1 from public.user_blocks b
                                where b.blocker_id = mine.user_id and b.blocked_id = o.id),
      'blocked_me', exists (select 1 from public.user_blocks b
                             where b.blocker_id = o.id and b.blocked_id = mine.user_id),
      'muted', private.is_muted(mine.user_id))
    from public.conversation_participants mine
    join public.conversations c on c.id = mine.conversation_id
    join public.profiles o
      on o.id = case when c.user_low = mine.user_id then c.user_high else c.user_low end
   where mine.conversation_id = p_conversation_id
     and mine.user_id = (select auth.uid())
     and (select private.is_active_user((select auth.uid())))
$$;

revoke all on function
  public.conversation_list(boolean, timestamptz, uuid, integer),
  public.conversation_view(uuid)
  from public, anon;
grant execute on function
  public.conversation_list(boolean, timestamptz, uuid, integer),
  public.conversation_view(uuid)
  to authenticated;

-- Signalement d'un message ----------------------------------------------------------

/** Signale un contenu. Signaler deux fois la même cible ne fait rien de plus. */
create or replace function public.file_report(
  p_actor_id uuid,
  p_target_type public.report_target,
  p_target_id uuid,
  p_reason public.report_reason
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  reportable boolean;
begin
  perform private.assert_active(p_actor_id);

  -- On ne signale que ce qui est public, ou un message qu'on a reçu, et jamais le sien.
  reportable := case p_target_type
    when 'plantation' then exists (
      select 1 from public.plantations
       where id = p_target_id and status = 'approved' and user_id is distinct from p_actor_id)
    when 'comment' then exists (
      select 1 from public.comments c
        join public.plantations pl on pl.id = c.plantation_id and pl.status = 'approved'
       where c.id = p_target_id and c.status = 'visible' and c.user_id <> p_actor_id)
    when 'profile' then exists (
      select 1 from public.profiles
       where id = p_target_id and status = 'active' and id <> p_actor_id)
    when 'message' then exists (
      select 1 from public.messages m
        join public.conversation_participants p
          on p.conversation_id = m.conversation_id and p.user_id = p_actor_id
       where m.id = p_target_id and m.status = 'visible' and m.author_id <> p_actor_id)
    else false
  end;
  if not reportable then
    raise exception 'contenu absent ou non signalable' using errcode = 'PL404';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report:' || p_actor_id, 0));
  if (select count(*) from public.reports
       where reporter_id = p_actor_id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'plafond de signalements atteint' using errcode = 'PL429';
  end if;

  insert into public.reports (reporter_id, target_type, target_id, reason)
  values (p_actor_id, p_target_type, p_target_id, p_reason)
  on conflict (reporter_id, target_type, target_id) where status = 'open' do nothing;
end;
$$;

/**
 * Traite d'un coup les signalements ouverts d'une cible. `p_action` :
 *   hidden    : masque (commentaire, message) ou retire de la publication (arbre), et avertit ;
 *   removed   : supprime le commentaire ou le message et avertit l'auteur. Pour un arbre, le
 *               serveur l'a déjà supprimé avec ses photos : il ne reste qu'à clore ;
 *   warned    : avertit l'auteur, sans rien retirer ;
 *   dismissed : classe sans suite.
 * Rend le nombre de signalements clos : 0 si quelqu'un d'autre les a déjà traités.
 */
create or replace function public.resolve_reports(
  p_actor_id uuid,
  p_target_type public.report_target,
  p_target_id uuid,
  p_action text
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  author uuid;
  tree uuid;
  closed integer := 0;
  report record;
begin
  if not coalesce(private.is_staff(p_actor_id), false) then
    raise exception 'réservé à la modération' using errcode = 'insufficient_privilege';
  end if;
  if p_action is null or p_action not in ('hidden', 'removed', 'warned', 'dismissed') then
    raise exception 'action inconnue' using errcode = 'invalid_parameter_value';
  end if;

  -- Verrou : deux personnes de l'équipe ne traitent pas la même cible à la fois.
  perform pg_advisory_xact_lock(hashtextextended('resolve:' || p_target_id, 0));
  if not exists (select 1 from public.reports
                  where target_type = p_target_type and target_id = p_target_id and status = 'open') then
    return 0;
  end if;

  if p_target_type = 'comment' then
    select user_id, plantation_id into author, tree from public.comments where id = p_target_id;
    if p_action in ('hidden', 'removed') then
      update public.comments
         set status = case p_action when 'hidden' then 'hidden'::public.comment_status
                                    else 'deleted'::public.comment_status end
       where id = p_target_id;
    end if;
  elsif p_target_type = 'message' then
    select author_id into author from public.messages where id = p_target_id;
    if p_action in ('hidden', 'removed') then
      update public.messages
         set status = case p_action when 'hidden' then 'hidden'::public.message_status
                                    else 'removed'::public.message_status end
       where id = p_target_id;
    end if;
  elsif p_target_type = 'plantation' then
    select user_id, id into author, tree from public.plantations where id = p_target_id;
    if p_action = 'hidden' then
      perform set_config('plantelemonde.actor_id', p_actor_id::text, true);
      update public.plantations
         set status = 'flagged', approved_at = null, approved_by = null
       where id = p_target_id and status = 'approved';
    end if;
  elsif p_target_type = 'profile' then
    author := p_target_id;
    if p_action in ('hidden', 'removed') then
      raise exception 'un compte se suspend depuis sa fiche' using errcode = 'invalid_parameter_value';
    end if;
  end if;

  if p_action <> 'dismissed' and author is not null and author <> p_actor_id then
    perform private.notify(author, 'moderation.warning',
      jsonb_strip_nulls(jsonb_build_object('plantation_id', tree, 'action', p_action, 'target', p_target_type)),
      'warning:' || p_target_id || ':' || p_action);
  end if;

  for report in
    update public.reports
       set status = case p_action when 'dismissed' then 'dismissed'::public.report_status
                                  else 'resolved'::public.report_status end,
           resolution = p_action,
           handled_by = p_actor_id,
           handled_at = now()
     where target_type = p_target_type and target_id = p_target_id and status = 'open'
    returning id, reporter_id
  loop
    closed := closed + 1;
    if report.reporter_id <> p_actor_id then
      perform private.notify(report.reporter_id, 'report.handled',
        jsonb_build_object('action', p_action), 'report:' || report.id);
    end if;
  end loop;
  return closed;
end;
$$;
