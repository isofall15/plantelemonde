-- Messagerie chiffrée de bout en bout (D-105).
--
-- Le texte est chiffré et déchiffré sur les appareils des deux personnes : la base ne garde que du
-- texte chiffré. Elle garde aussi les clés publiques, et la clé privée de chacun chiffrée par son
-- code de secours, qu'elle ne connaît pas. La modération ne lit un message que si la personne qui le
-- signale remet la clé de ce seul message ; la clé est effacée quand le signalement est traité.
--
-- Les messages écrits avant cette migration restent lisibles tels quels. Aucun nouveau message ne
-- s'enregistre en clair : `send_message` exige désormais le chiffrement.
--
-- Nouveau code d'erreur : PL412 (la clé d'une des deux personnes a changé, ou manque).

-- Tables ----------------------------------------------------------------------

-- Les clés publiques, anciennes comprises : elles servent à ouvrir les anciens messages.
create table if not exists public.messaging_keys (
  -- Choisi par l'appareil, qui range sa clé privée avant de l'annoncer.
  id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  public_key text not null check (char_length(public_key) = 88),
  created_at timestamptz not null default clock_timestamp(),
  retired_at timestamptz
);

create unique index if not exists messaging_keys_current_idx
  on public.messaging_keys (user_id) where retired_at is null;
create index if not exists messaging_keys_user_idx on public.messaging_keys (user_id, created_at desc);

-- La clé privée en cours, chiffrée par le code de secours.
create table if not exists public.messaging_vaults (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  key_id uuid not null references public.messaging_keys (id) on delete cascade,
  wrapped_key text not null check (char_length(wrapped_key) between 100 and 400),
  salt text not null check (char_length(salt) = 24),
  iv text not null check (char_length(iv) = 16),
  iterations integer not null check (iterations between 600000 and 2000000),
  -- La personne a dit avoir gardé son code.
  confirmed_at timestamptz
);

create index if not exists messaging_vaults_key_idx on public.messaging_vaults (key_id);

-- La clé d'un message signalé, le temps que la modération le traite. Le serveur seul y touche.
create table if not exists public.reported_message_keys (
  message_id uuid primary key references public.messages (id) on delete cascade,
  message_key text not null check (char_length(message_key) = 44),
  created_at timestamptz not null default now()
);

alter table public.messages
  add column if not exists cipher_version smallint check (cipher_version = 1),
  add column if not exists salt text check (char_length(salt) = 24),
  add column if not exists iv text check (char_length(iv) = 16),
  add column if not exists sender_key uuid references public.messaging_keys (id),
  add column if not exists recipient_key uuid references public.messaging_keys (id);

-- 1000 caractères en clair ; une fois chiffrés, au plus 4000 octets et leur sceau, en base 64.
alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages add constraint messages_content_check check (
  case when cipher_version is null then char_length(content) between 1 and 1000
       else char_length(content) between 24 and 5400 end);

alter table public.messages drop constraint if exists messages_sealed_check;
alter table public.messages add constraint messages_sealed_check check (
  num_nulls(cipher_version, salt, iv, sender_key, recipient_key) in (0, 5));

create index if not exists messages_sender_key_idx on public.messages (sender_key);
create index if not exists messages_recipient_key_idx on public.messages (recipient_key);

-- Droits : défaut = refus ------------------------------------------------------

alter table public.messaging_keys enable row level security;
alter table public.messaging_vaults enable row level security;
alter table public.reported_message_keys enable row level security;

revoke all on public.messaging_keys, public.messaging_vaults, public.reported_message_keys
  from anon, authenticated, service_role;
grant select on public.messaging_keys, public.messaging_vaults to authenticated;
grant select, insert, update, delete
  on public.messaging_keys, public.messaging_vaults, public.reported_message_keys
  to service_role;

-- Les siennes seulement : les clés publiques des autres passent par les lectures de conversation.
drop policy if exists messaging_keys_select_own on public.messaging_keys;
create policy messaging_keys_select_own on public.messaging_keys
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists messaging_vaults_select_own on public.messaging_vaults;
create policy messaging_vaults_select_own on public.messaging_vaults
  for select to authenticated using (user_id = (select auth.uid()));

-- Aucune politique pour `reported_message_keys` : personne ne la lit avec une session.

-- Écritures, réservées au serveur ------------------------------------------------

/**
 * Enregistre la clé d'une personne et son coffre. Avec `p_replace`, elle remplace la précédente :
 * c'est le recours quand le code de secours est perdu, et les anciens messages restent fermés.
 */
create or replace function public.set_messaging_key(
  p_actor_id uuid,
  p_key_id uuid,
  p_public_key text,
  p_wrapped_key text,
  p_salt text,
  p_iv text,
  p_iterations integer,
  p_replace boolean default false
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform private.assert_active(p_actor_id);
  perform pg_advisory_xact_lock(hashtextextended('key:' || p_actor_id, 0));

  if not p_replace and exists (select 1 from public.messaging_keys
                                where user_id = p_actor_id and retired_at is null) then
    raise exception 'clé déjà créée' using errcode = 'PL409';
  end if;
  if (select count(*) from public.messaging_keys
       where user_id = p_actor_id and created_at > clock_timestamp() - interval '24 hours') >= 5 then
    raise exception 'trop de clés créées' using errcode = 'PL429';
  end if;

  update public.messaging_keys set retired_at = clock_timestamp()
   where user_id = p_actor_id and retired_at is null;
  insert into public.messaging_keys (id, user_id, public_key)
  values (p_key_id, p_actor_id, p_public_key);
  insert into public.messaging_vaults (user_id, key_id, wrapped_key, salt, iv, iterations)
  values (p_actor_id, p_key_id, p_wrapped_key, p_salt, p_iv, p_iterations)
  on conflict (user_id) do update
    set key_id = excluded.key_id, wrapped_key = excluded.wrapped_key, salt = excluded.salt,
        iv = excluded.iv, iterations = excluded.iterations, confirmed_at = null;
end;
$$;

/** La personne a gardé son code. Rend `false` si cette clé n'est plus la sienne. */
create or replace function public.confirm_messaging_key(p_actor_id uuid, p_key_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform private.assert_active(p_actor_id);
  update public.messaging_vaults set confirmed_at = coalesce(confirmed_at, clock_timestamp())
   where user_id = p_actor_id and key_id = p_key_id;
  return found;
end;
$$;

-- Le serveur ne lit plus les textes : la détection des textes répétés disparaît avec l'ancienne
-- fonction d'envoi. Les plafonds, le blocage et la mise en pause demeurent.
drop function if exists public.send_message(uuid, uuid, uuid, text);
drop function if exists private.message_key(text);

/**
 * Envoie un message chiffré. Le même `p_client_id` renvoyé après une coupure rend le message déjà
 * enregistré, sans rien refaire.
 */
create or replace function public.send_message(
  p_actor_id uuid,
  p_conversation_id uuid,
  p_client_id uuid,
  p_content text,
  p_salt text,
  p_iv text,
  p_sender_key uuid,
  p_recipient_key uuid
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

  if p_salt is null or p_iv is null then
    raise exception 'message non chiffré' using errcode = 'invalid_parameter_value';
  end if;
  -- Chiffré avec une clé périmée, le message serait illisible : l'appareil relit les clés.
  if not exists (select 1 from public.messaging_keys k
                  where k.id = p_sender_key and k.user_id = p_actor_id and k.retired_at is null)
     or not exists (select 1 from public.messaging_keys k
                     where k.id = p_recipient_key and k.user_id = other and k.retired_at is null) then
    raise exception 'clé périmée ou absente' using errcode = 'PL412';
  end if;

  if (select count(*) from public.messages m
       where m.author_id = p_actor_id and m.created_at > clock_timestamp() - interval '1 minute') >= 10 then
    raise exception 'trop de messages' using errcode = 'PL428';
  end if;
  if (select count(*) from public.messages m
       where m.author_id = p_actor_id and m.created_at > clock_timestamp() - interval '24 hours') >= 200 then
    raise exception 'plafond de messages atteint' using errcode = 'PL429';
  end if;

  insert into public.messages as m
    (conversation_id, author_id, client_id, content, cipher_version, salt, iv, sender_key, recipient_key)
  values
    (p_conversation_id, p_actor_id, p_client_id, p_content, 1, p_salt, p_iv, p_sender_key, p_recipient_key)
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

revoke all on function
  public.set_messaging_key(uuid, uuid, text, text, text, text, integer, boolean),
  public.confirm_messaging_key(uuid, uuid),
  public.send_message(uuid, uuid, uuid, text, text, text, uuid, uuid)
  from public, anon, authenticated;
grant execute on function
  public.set_messaging_key(uuid, uuid, text, text, text, text, integer, boolean),
  public.confirm_messaging_key(uuid, uuid),
  public.send_message(uuid, uuid, uuid, text, text, text, uuid, uuid)
  to service_role;

-- Lectures de la personne connectée -----------------------------------------------
--
-- Elles rendent aussi les clés publiques nécessaires pour ouvrir et pour écrire.

-- Les colonnes rendues changent : la fonction est refaite.
drop function if exists public.conversation_list(boolean, timestamptz, uuid, integer);

/** Ses conversations, la plus récente d'abord, avec le dernier message et le nombre de non lus. */
create function public.conversation_list(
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
  unread integer,
  last_client_id uuid,
  last_sealed jsonb,
  last_peer_key text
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
             limit 100) as fresh),
         last.client_id,
         case when last.cipher_version is not null then jsonb_build_object(
           'version', last.cipher_version, 'salt', last.salt, 'iv', last.iv,
           'senderKey', last.sender_key, 'recipientKey', last.recipient_key) end,
         (select k.public_key from public.messaging_keys k
           where k.id = case when last.author_id = mine.user_id then last.recipient_key
                             else last.sender_key end)
    from public.conversation_participants mine
    join public.conversations c on c.id = mine.conversation_id
    join public.profiles o
      on o.id = case when c.user_low = mine.user_id then c.user_high else c.user_low end
    left join lateral (
      select m.content, m.author_id, m.client_id, m.cipher_version, m.salt, m.iv, m.sender_key,
             m.recipient_key
        from public.messages m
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
 * Une de ses conversations : avec qui, si l'on peut y écrire, et les clés des deux personnes.
 * `null` pour toute autre, comme pour une conversation qui n'existe pas.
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
      'muted', private.is_muted(mine.user_id),
      'my_key', (select k.id from public.messaging_keys k
                  where k.user_id = mine.user_id and k.retired_at is null),
      'other_key', (select k.id from public.messaging_keys k
                     where k.user_id = o.id and k.retired_at is null and o.status = 'active'),
      'keys', coalesce((select jsonb_object_agg(recent.id, recent.public_key)
                          from (select k.id, k.public_key from public.messaging_keys k
                                 where k.user_id in (mine.user_id, o.id)
                                 order by k.created_at desc limit 40) as recent), '{}'::jsonb))
    from public.conversation_participants mine
    join public.conversations c on c.id = mine.conversation_id
    join public.profiles o
      on o.id = case when c.user_low = mine.user_id then c.user_high else c.user_low end
   where mine.conversation_id = p_conversation_id
     and mine.user_id = (select auth.uid())
     and (select private.is_active_user((select auth.uid())))
$$;

revoke all on function public.conversation_list(boolean, timestamptz, uuid, integer) from public, anon;
grant execute on function public.conversation_list(boolean, timestamptz, uuid, integer) to authenticated;

-- Signalement et modération ---------------------------------------------------------

-- Un paramètre de plus, facultatif : l'ancienne signature disparaît pour ne pas en laisser deux.
drop function if exists public.file_report(uuid, public.report_target, uuid, public.report_reason);

/**
 * Signale un contenu. Signaler deux fois la même cible ne fait rien de plus. Pour un message
 * chiffré, `p_message_key` est la clé de ce seul message, que le serveur a vérifiée.
 */
create function public.file_report(
  p_actor_id uuid,
  p_target_type public.report_target,
  p_target_id uuid,
  p_reason public.report_reason,
  p_message_key text default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  reportable boolean;
  sealed boolean := false;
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

  if p_target_type = 'message' then
    select m.cipher_version is not null into sealed from public.messages m where m.id = p_target_id;
    if sealed and p_message_key is null then
      raise exception 'clé du message absente' using errcode = 'invalid_parameter_value';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report:' || p_actor_id, 0));
  if (select count(*) from public.reports
       where reporter_id = p_actor_id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'plafond de signalements atteint' using errcode = 'PL429';
  end if;

  insert into public.reports (reporter_id, target_type, target_id, reason)
  values (p_actor_id, p_target_type, p_target_id, p_reason)
  on conflict (reporter_id, target_type, target_id) where status = 'open' do nothing;

  if sealed then
    insert into public.reported_message_keys (message_id, message_key)
    values (p_target_id, p_message_key)
    on conflict (message_id) do update set message_key = excluded.message_key;
  end if;
end;
$$;

revoke all on function
  public.file_report(uuid, public.report_target, uuid, public.report_reason, text)
  from public, anon, authenticated;
grant execute on function
  public.file_report(uuid, public.report_target, uuid, public.report_reason, text)
  to service_role;

-- La modération n'a plus rien à lire une fois le signalement traité : la clé part avec lui.
create or replace function private.forget_reported_key()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.reported_message_keys k
   where k.message_id = new.target_id
     and not exists (select 1 from public.reports r
                      where r.target_type = 'message' and r.target_id = new.target_id and r.status = 'open');
  return null;
end;
$$;

revoke all on function private.forget_reported_key() from public, anon, authenticated;

drop trigger if exists reports_forget_message_key on public.reports;
create trigger reports_forget_message_key
  after update of status on public.reports
  for each row when (new.target_type = 'message' and new.status <> 'open')
  execute function private.forget_reported_key();
