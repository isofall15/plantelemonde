-- Espace personnel (Prompt 10) : profils publics réservés aux planteurs, photos de profil écrites
-- par le serveur seul, suppression d'un compte par la personne qui le porte.

-- Profils publics --------------------------------------------------------------
-- Une personne n'a de profil public qu'à partir de son premier arbre approuvé (D-045). Si son
-- dernier arbre quitte l'état approuvé, son profil redevient privé.

create or replace view public.public_profiles
with (security_barrier = true)
as
  select
    id,
    first_name,
    last_name,
    country_code,
    continent_code,
    city,
    bio,
    avatar_path,
    approved_trees_count,
    created_at
  from public.profiles
  where status = 'active'
    and approved_trees_count > 0;

-- Photos de profil -------------------------------------------------------------
-- Le bucket `avatars` est public. Une image déposée avec le jeton d'une personne garderait ses
-- métadonnées, position GPS comprise : seul le serveur, qui ré-encode, y écrit désormais.

drop policy if exists avatars_insert_owner on storage.objects;
drop policy if exists avatars_update_owner on storage.objects;
drop policy if exists avatars_delete_owner on storage.objects;

-- Suppression d'un compte ------------------------------------------------------
-- Tout se fait dans une transaction : ou le compte est entièrement parti, ou rien n'a changé. Les
-- fichiers sont l'affaire du serveur (src/services/profile/account.ts) : avant l'appel il copie les
-- photos publiées sous des noms qui ne disent plus de qui elles sont, après il efface les dossiers
-- de la personne. Ce qui est gardé et ce qui part : docs/SECURITY.md, section 10.3.

create or replace function public.delete_account(p_user_id uuid, p_photos jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  kept uuid[];
begin
  -- Le même verrou que la déclaration d'un arbre : aucun envoi ne s'intercale.
  perform pg_advisory_xact_lock(hashtextextended('plantations:' || p_user_id::text, 0));

  -- Les arbres sont figés jusqu'à la fin : une approbation en cours attend, ou passe avant.
  perform 1 from public.plantations p where p.user_id = p_user_id for update;

  select coalesce(array_agg(p.id), '{}') into kept
    from public.plantations p
   where p.user_id = p_user_id and p.status = 'approved';

  -- Un arbre approuvé depuis que le serveur a copié les photos garderait une photo à l'ancien nom.
  if exists (
    select 1
      from public.plantations p
     where p.id = any (kept)
       and p.primary_photo_id is not null
       and p.primary_photo_id not in (
         select n.id from jsonb_to_recordset(p_photos) as n (id uuid)
       )
  ) then
    raise exception 'état incompatible' using errcode = 'PL409';
  end if;

  update public.plantation_photos f
     set storage_path = n.storage_path,
         thumbnail_path = n.thumbnail_path,
         medium_path = n.medium_path
    from jsonb_to_recordset(p_photos) as n (id uuid, storage_path text, thumbnail_path text, medium_path text)
   where f.id = n.id
     and f.plantation_id = any (kept);

  -- Les photos remplacées au fil des corrections ne sont montrées à personne.
  delete from public.plantation_photos f
   using public.plantations p
   where f.plantation_id = p.id
     and p.id = any (kept)
     and f.id is distinct from p.primary_photo_id;

  delete from public.plantations p where p.user_id = p_user_id and p.status <> 'approved';

  -- D'un arbre approuvé restent l'espèce, le pays, la date, la photo et un point à un kilomètre près.
  update public.plantations p set
    client_id = gen_random_uuid(),
    user_id = null,
    city = null,
    message = null,
    moderation_note = null,
    accuracy_m = null,
    review_reasons = '{}',
    latitude = extensions.st_y(p.public_location::extensions.geometry),
    longitude = extensions.st_x(p.public_location::extensions.geometry)
  where p.id = any (kept);

  -- Après la mise à jour, qui vient d'y recopier la ville, le message et la position exacte.
  delete from public.plantation_history h where h.plantation_id = any (kept);

  -- Emporte le profil, les rôles, les notifications et les sessions.
  delete from auth.users u where u.id = p_user_id;
  if not found then
    raise exception 'compte introuvable' using errcode = 'PL404';
  end if;
end;
$$;

revoke all on function public.delete_account(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.delete_account(uuid, jsonb) to service_role;
