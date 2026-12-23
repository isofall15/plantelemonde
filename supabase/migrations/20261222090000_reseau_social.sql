-- Réseau social (Prompt 19) : commentaires, réactions, signalements et notifications.
--
-- Comme pour les décisions de modération (20261219090000), rien ne s'écrit depuis le navigateur :
-- toute écriture passe par une fonction réservée au serveur, qui revérifie la personne annoncée
-- (`p_actor_id`). Les limites anti-abus (doublons, plafond par heure, mots interdits) ne peuvent
-- donc pas être contournées en appelant l'API de la base avec son propre jeton.
--
-- Codes d'erreur rendus par ces fonctions : 42501 (refusé), PL404 (cible absente ou fermée),
-- PL409 (doublon), PL422 (mot interdit), PL429 (plafond atteint).

do $$ begin
  create type public.comment_status as enum ('visible', 'hidden', 'deleted');
exception when duplicate_object then null;
end; $$;

-- Liste courte et fixe : encouragement, bravo, graine, cœur.
do $$ begin
  create type public.reaction_type as enum ('encouragement', 'bravo', 'seedling', 'heart');
exception when duplicate_object then null;
end; $$;

do $$ begin
  create type public.report_target as enum ('plantation', 'comment', 'profile', 'product', 'message');
exception when duplicate_object then null;
end; $$;

do $$ begin
  create type public.report_reason as enum ('spam', 'insult', 'fake', 'shocking', 'other');
exception when duplicate_object then null;
end; $$;

do $$ begin
  create type public.report_status as enum ('open', 'resolved', 'dismissed');
exception when duplicate_object then null;
end; $$;

-- Tables ----------------------------------------------------------------------

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  plantation_id uuid not null references public.plantations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 500),
  status public.comment_status not null default 'visible',
  created_at timestamptz not null default now()
);

create index if not exists comments_plantation_idx
  on public.comments (plantation_id, created_at desc, id desc);
create index if not exists comments_user_idx on public.comments (user_id, created_at desc);

create table if not exists public.reactions (
  plantation_id uuid not null references public.plantations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.reaction_type not null,
  created_at timestamptz not null default now(),
  -- Une réaction par arbre, par personne et par type.
  primary key (plantation_id, user_id, type)
);

create index if not exists reactions_user_idx on public.reactions (user_id);

-- Compteurs tenus par déclencheurs : la galerie ne compte jamais de lignes.
create table if not exists public.plantation_social_counts (
  plantation_id uuid primary key references public.plantations (id) on delete cascade,
  comments_count integer not null default 0 check (comments_count >= 0),
  encouragement_count integer not null default 0 check (encouragement_count >= 0),
  bravo_count integer not null default 0 check (bravo_count >= 0),
  seedling_count integer not null default 0 check (seedling_count >= 0),
  heart_count integer not null default 0 check (heart_count >= 0)
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  target_type public.report_target not null,
  -- Sans clé étrangère : la cible change de table selon son type, et la trace lui survit.
  target_id uuid not null,
  reason public.report_reason not null,
  status public.report_status not null default 'open',
  resolution text check (resolution in ('hidden', 'removed', 'warned', 'dismissed')),
  handled_by uuid references public.profiles (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists reports_queue_idx on public.reports (status, created_at, id);
create index if not exists reports_target_idx on public.reports (target_type, target_id);
create index if not exists reports_reporter_idx on public.reports (reporter_id, created_at desc);
-- Un seul signalement ouvert par personne et par cible : insister ne remplit pas la file.
create unique index if not exists reports_open_unique
  on public.reports (reporter_id, target_type, target_id) where status = 'open';

-- Mots refusés dans un commentaire. La liste se règle ici, sans redéployer : un mot (ou une
-- expression) en minuscules et sans accents par ligne.
create table if not exists public.banned_words (
  word text primary key check (word ~ '^[a-z0-9]+( [a-z0-9]+)*$' and char_length(word) <= 40)
);

insert into public.banned_words (word) values
  ('connard'), ('connasse'), ('salope'), ('pute'), ('encule'), ('nique'),
  ('fuck'), ('bitch'), ('asshole')
on conflict do nothing;

-- Canal de la cloche : un identifiant au hasard par personne, que seul le serveur lit.
create table if not exists public.notification_channels (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  topic uuid not null unique default gen_random_uuid()
);

-- Une notification n'est créée qu'une fois pour un même événement.
alter table public.notifications
  add column if not exists dedupe_key text check (char_length(dedupe_key) <= 200);
create unique index if not exists notifications_dedupe_idx
  on public.notifications (user_id, dedupe_key) where dedupe_key is not null;

-- Droits : défaut = refus ------------------------------------------------------

alter table public.comments enable row level security;
alter table public.reactions enable row level security;
alter table public.plantation_social_counts enable row level security;
alter table public.reports enable row level security;
alter table public.banned_words enable row level security;
alter table public.notification_channels enable row level security;

revoke all on public.comments, public.reactions, public.plantation_social_counts,
  public.reports, public.banned_words, public.notification_channels
  from anon, authenticated, service_role;

grant select on public.comments, public.reactions, public.reports, public.banned_words to authenticated;
grant select, insert, update, delete on public.comments, public.reactions, public.plantation_social_counts,
  public.reports, public.banned_words, public.notification_channels to service_role;

drop policy if exists comments_select_own on public.comments;
create policy comments_select_own on public.comments
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists comments_select_staff on public.comments;
create policy comments_select_staff on public.comments
  for select to authenticated using ((select private.is_staff((select auth.uid()))));

drop policy if exists reactions_select_own on public.reactions;
create policy reactions_select_own on public.reactions
  for select to authenticated using (user_id = (select auth.uid()));

-- Un signalement ne se lit que par son auteur et par la modération.
drop policy if exists reports_select_own on public.reports;
create policy reports_select_own on public.reports
  for select to authenticated using (reporter_id = (select auth.uid()));
drop policy if exists reports_select_staff on public.reports;
create policy reports_select_staff on public.reports
  for select to authenticated using ((select private.is_staff((select auth.uid()))));

drop policy if exists banned_words_select_admin on public.banned_words;
create policy banned_words_select_admin on public.banned_words
  for select to authenticated using ((select private.is_admin((select auth.uid()))));

-- plantation_social_counts et notification_channels : aucune politique, serveur seul.

-- Compteurs ---------------------------------------------------------------------

/**
 * Recompte les commentaires visibles d'un arbre, ceux des comptes actifs seulement. La ligne est
 * d'abord verrouillée : deux commentaires simultanés sont comptés l'un après l'autre.
 */
create or replace function private.refresh_comment_count(p_plantation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.plantation_social_counts where plantation_id = p_plantation_id for update;
  update public.plantation_social_counts
     set comments_count = (
       select count(*)
         from public.comments c
         join public.profiles p on p.id = c.user_id and p.status = 'active'
        where c.plantation_id = p_plantation_id and c.status = 'visible')
   where plantation_id = p_plantation_id;
end;
$$;

create or replace function private.comments_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.plantation_social_counts (plantation_id) values (new.plantation_id)
      on conflict do nothing;
    perform private.refresh_comment_count(new.plantation_id);
  elsif tg_op = 'UPDATE' then
    perform private.refresh_comment_count(new.plantation_id);
  else
    -- Pas de création ici : l'arbre est peut-être en train d'être supprimé.
    perform private.refresh_comment_count(old.plantation_id);
  end if;
  return null;
end;
$$;

create or replace trigger comments_count
  after insert or delete or update of status on public.comments
  for each row execute function private.comments_count();

/** Un compte suspendu ou réactivé change ce que ses commentaires comptent. */
create or replace function private.profiles_recount_comments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  touched uuid;
begin
  if old.status is distinct from new.status then
    for touched in
      select distinct plantation_id from public.comments
       where user_id = new.id and status = 'visible'
       order by 1
    loop
      perform private.refresh_comment_count(touched);
    end loop;
  end if;
  return null;
end;
$$;

create or replace trigger profiles_recount_comments
  after update of status on public.profiles
  for each row execute function private.profiles_recount_comments();

create or replace function private.reactions_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  delta constant integer := case when tg_op = 'INSERT' then 1 else -1 end;
  plantation uuid;
  kind public.reaction_type;
begin
  if tg_op = 'INSERT' then
    plantation := new.plantation_id;
    kind := new.type;
    insert into public.plantation_social_counts (plantation_id) values (plantation)
      on conflict do nothing;
  else
    plantation := old.plantation_id;
    kind := old.type;
  end if;

  update public.plantation_social_counts
     set encouragement_count = encouragement_count + case when kind = 'encouragement' then delta else 0 end,
         bravo_count = bravo_count + case when kind = 'bravo' then delta else 0 end,
         seedling_count = seedling_count + case when kind = 'seedling' then delta else 0 end,
         heart_count = heart_count + case when kind = 'heart' then delta else 0 end
   where plantation_id = plantation;
  return null;
end;
$$;

create or replace trigger reactions_count
  after insert or delete on public.reactions
  for each row execute function private.reactions_count();

-- Notifications -------------------------------------------------------------------

create or replace function private.notify(p_user_id uuid, p_type text, p_payload jsonb, p_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, type, payload, dedupe_key)
  select p_user_id, p_type, p_payload, p_key
   where p_user_id is not null
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing
$$;

/** Le planteur apprend qu'on a commenté son arbre ou qu'on y a réagi, jamais pour lui-même. */
create or replace function private.notify_planter()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  planter uuid;
begin
  select user_id into planter from public.plantations where id = new.plantation_id;
  if planter is null or planter = new.user_id then
    return null;
  end if;

  if tg_table_name = 'comments' then
    perform private.notify(planter, 'comment.received',
      jsonb_build_object('plantation_id', new.plantation_id), 'comment:' || new.id);
  else
    -- Une fois par personne et par arbre : enlever puis remettre une réaction ne prévient pas de nouveau.
    perform private.notify(planter, 'reaction.received',
      jsonb_build_object('plantation_id', new.plantation_id),
      'reaction:' || new.plantation_id || ':' || new.user_id);
  end if;
  return null;
end;
$$;

create or replace trigger comments_notify
  after insert on public.comments
  for each row execute function private.notify_planter();

create or replace trigger reactions_notify
  after insert on public.reactions
  for each row execute function private.notify_planter();

/**
 * Le signal de la cloche, par Supabase Realtime : un message vide sur le canal secret de la
 * personne. Le navigateur relit ensuite ses notifications par le serveur. Si Realtime n'est pas
 * disponible, la notification est enregistrée quand même.
 */
create or replace function private.notifications_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  channel uuid;
begin
  select topic into channel from public.notification_channels where user_id = new.user_id;
  if channel is not null then
    begin
      perform realtime.send('{}'::jsonb, 'notification', 'notifications:' || channel, false);
    exception when others then
      null;
    end;
  end if;
  return null;
end;
$$;

create or replace trigger notifications_broadcast
  after insert on public.notifications
  for each row execute function private.notifications_broadcast();

revoke all on function
  private.refresh_comment_count(uuid),
  private.comments_count(),
  private.profiles_recount_comments(),
  private.reactions_count(),
  private.notify(uuid, text, jsonb, text),
  private.notify_planter(),
  private.notifications_broadcast()
  from public;
-- `resolve_reports`, exécutée par le serveur, prévient l'auteur et les personnes qui ont signalé.
grant execute on function private.notify(uuid, text, jsonb, text) to service_role;

-- Écritures, réservées au serveur ------------------------------------------------

create or replace function private.assert_active(p_actor_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(private.is_active_user(p_actor_id), false) then
    raise exception 'compte absent ou suspendu' using errcode = 'insufficient_privilege';
  end if;
end;
$$;

create or replace function private.assert_approved(p_plantation_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- Verrou partagé : l'arbre ne peut pas quitter la publication pendant l'écriture.
  perform 1 from public.plantations where id = p_plantation_id and status = 'approved' for share;
  if not found then
    raise exception 'arbre absent ou non publié' using errcode = 'PL404';
  end if;
end;
$$;

revoke all on function private.assert_active(uuid), private.assert_approved(uuid) from public;
grant execute on function private.assert_active(uuid), private.assert_approved(uuid) to service_role;

/** Ajoute un commentaire et rend son identifiant. */
create or replace function public.add_comment(p_actor_id uuid, p_plantation_id uuid, p_content text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  created uuid;
  plain constant text := private.search_key(p_content);
begin
  perform private.assert_active(p_actor_id);
  perform private.assert_approved(p_plantation_id);

  -- Les envois d'une même personne passent un par un : les deux contrôles qui suivent tiennent
  -- même quand ils arrivent ensemble.
  perform pg_advisory_xact_lock(hashtextextended('comment:' || p_actor_id, 0));

  if (select count(*) from public.comments
       where user_id = p_actor_id and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'plafond de commentaires atteint' using errcode = 'PL429';
  end if;

  if exists (select 1 from public.comments
              where user_id = p_actor_id and created_at > now() - interval '24 hours'
                and private.search_key(content) = plain) then
    raise exception 'commentaire déjà envoyé' using errcode = 'PL409';
  end if;

  if exists (select 1 from public.banned_words w
              where plain ~ ('(^|[^[:alnum:]])' || w.word || '($|[^[:alnum:]])')) then
    raise exception 'mot interdit' using errcode = 'PL422';
  end if;

  insert into public.comments (plantation_id, user_id, content)
  values (p_plantation_id, p_actor_id, p_content)
  returning id into created;
  return created;
end;
$$;

/** Retire son propre commentaire. Rend `false` s'il n'existe pas ou n'est pas à cette personne. */
create or replace function public.delete_comment(p_actor_id uuid, p_comment_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform private.assert_active(p_actor_id);
  update public.comments set status = 'deleted'
   where id = p_comment_id and user_id = p_actor_id and status <> 'deleted';
  return found;
end;
$$;

/** Pose la réaction, ou la retire si elle y est. Rend `true` si elle est posée. */
create or replace function public.toggle_reaction(
  p_actor_id uuid,
  p_plantation_id uuid,
  p_type public.reaction_type
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform private.assert_active(p_actor_id);
  perform private.assert_approved(p_plantation_id);
  perform pg_advisory_xact_lock(hashtextextended('reaction:' || p_actor_id, 0));

  delete from public.reactions
   where plantation_id = p_plantation_id and user_id = p_actor_id and type = p_type;
  if found then
    return false;
  end if;

  insert into public.reactions (plantation_id, user_id, type) values (p_plantation_id, p_actor_id, p_type);
  return true;
end;
$$;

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

  -- On ne signale que ce qui est public, et jamais le sien. Produits et messages n'existent pas encore.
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
 *   hidden    : masque (commentaire) ou retire de la publication (arbre), et avertit l'auteur ;
 *   removed   : supprime le commentaire et avertit l'auteur. Pour un arbre, le serveur l'a déjà
 *               supprimé avec ses photos (remove_plantation) : il ne reste qu'à clore ;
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

/** La file des signalements ouverts : une ligne par contenu, du plus anciennement signalé au plus récent. */
create or replace function public.report_queue(
  p_after_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 20
)
returns table (
  target_type public.report_target,
  target_id uuid,
  reports integer,
  reasons public.report_reason[],
  first_at timestamptz
)
language sql
stable
set search_path = ''
as $$
  select q.target_type, q.target_id, q.reports, q.reasons, q.first_at
    from (
      select r.target_type, r.target_id, count(*)::integer as reports,
             array_agg(distinct r.reason order by r.reason) as reasons,
             min(r.created_at) as first_at
        from public.reports r
       where r.status = 'open'
       group by r.target_type, r.target_id
    ) q
   where p_after_at is null or (q.first_at, q.target_id) > (p_after_at, p_after_id)
   order by q.first_at, q.target_id
   limit least(greatest(coalesce(p_limit, 20), 1), 51)
$$;

revoke all on function
  public.add_comment(uuid, uuid, text),
  public.delete_comment(uuid, uuid),
  public.toggle_reaction(uuid, uuid, public.reaction_type),
  public.file_report(uuid, public.report_target, uuid, public.report_reason),
  public.resolve_reports(uuid, public.report_target, uuid, text),
  public.report_queue(timestamptz, uuid, integer)
  from public, anon, authenticated;
grant execute on function
  public.add_comment(uuid, uuid, text),
  public.delete_comment(uuid, uuid),
  public.toggle_reaction(uuid, uuid, public.reaction_type),
  public.file_report(uuid, public.report_target, uuid, public.report_reason),
  public.resolve_reports(uuid, public.report_target, uuid, text),
  public.report_queue(timestamptz, uuid, integer)
  to service_role;
grant execute on function private.search_key(text) to service_role;

-- Lectures publiques --------------------------------------------------------------

/**
 * Les commentaires visibles d'un arbre publié, du plus récent au plus ancien, par pages. Ceux
 * d'un compte suspendu ne sont pas montrés. `before_at` et `before_id` : le dernier de la page
 * précédente.
 */
create or replace function public.plantation_comments(
  p_plantation_id uuid,
  before_at timestamptz default null,
  before_id uuid default null,
  page_size integer default 10
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with page as (
    select c.id, c.content, c.created_at, p.id as author_id, p.first_name, p.last_name, p.avatar_path,
           row_number() over (order by c.created_at desc, c.id desc) as place
      from public.comments c
      join public.plantations pl on pl.id = c.plantation_id and pl.status = 'approved'
      join public.profiles p on p.id = c.user_id and p.status = 'active'
     where c.plantation_id = p_plantation_id
       and c.status = 'visible'
       and (before_at is null or before_id is null or (c.created_at, c.id) < (before_at, before_id))
     order by c.created_at desc, c.id desc
     -- Une ligne de plus que la page : elle dit s'il y a une suite.
     limit least(greatest(coalesce(page_size, 10), 1), 20) + 1
  )
  select jsonb_build_object(
    'items', coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', id, 'content', content, 'created_at', created_at, 'author_id', author_id,
          'first_name', first_name, 'last_name', last_name, 'avatar_path', avatar_path)
        order by place)
      filter (where place <= least(greatest(coalesce(page_size, 10), 1), 20)),
      '[]'::jsonb),
    'more', count(*) > least(greatest(coalesce(page_size, 10), 1), 20))
  from page
$$;

/**
 * Les compteurs des arbres publiés parmi ceux demandés (une page de galerie au plus). Un arbre
 * qui n'est pas publié n'a pas de ligne.
 */
create or replace function public.social_counts(p_ids uuid[])
returns table (
  plantation_id uuid,
  comments integer,
  encouragement integer,
  bravo integer,
  seedling integer,
  heart integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select pl.id,
         coalesce(c.comments_count, 0),
         coalesce(c.encouragement_count, 0),
         coalesce(c.bravo_count, 0),
         coalesce(c.seedling_count, 0),
         coalesce(c.heart_count, 0)
    from public.plantations pl
    left join public.plantation_social_counts c on c.plantation_id = pl.id
   where pl.id = any (p_ids[1:50]) and pl.status = 'approved'
$$;

revoke all on function
  public.plantation_comments(uuid, timestamptz, uuid, integer),
  public.social_counts(uuid[])
  from public;
grant execute on function
  public.plantation_comments(uuid, timestamptz, uuid, integer),
  public.social_counts(uuid[])
  to anon, authenticated, service_role;
