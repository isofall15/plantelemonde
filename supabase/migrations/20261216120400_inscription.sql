-- À chaque nouveau compte : sa ligne de profil et le rôle `user`.
-- Les métadonnées viennent du navigateur : seuls prénom, nom et pays en sont lus, après contrôle.
-- Aucune ne peut donner un rôle, un statut ou un compteur.

/**
 * Nom tel qu'il peut être enregistré, ou NULL s'il est inutilisable. Une valeur refusée ne fait
 * pas échouer l'inscription : la personne la corrigera dans son profil.
 * Les lettres de toutes les écritures sont admises ; ce sont les chiffres, la ponctuation des
 * balises et des adresses, les caractères de contrôle et les inversions de sens qui sont refusés.
 */
create or replace function private.clean_name(value jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  name text;
begin
  if value is null or jsonb_typeof(value) <> 'string' then
    return null;
  end if;

  name := value #>> '{}';
  if octet_length(name) > 1000 then
    return null;
  end if;

  name := btrim(regexp_replace(normalize(name, NFC), '[ \t\r\n]+', ' ', 'g'));
  if char_length(name) not between 1 and 100 then
    return null;
  end if;
  if name ~ '[[:cntrl:]0-9<>{}\[\]\\/|@#$%^&*()+=~`";:!?]' then
    return null;
  end if;
  if name ~ U&'[\200B\200E\200F\202A-\202E\2066-\2069\FEFF]' then
    return null;
  end if;

  return name;
end;
$$;

revoke all on function private.clean_name(jsonb) from public;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, first_name, last_name, country_code)
  values (
    new.id,
    private.clean_name(meta -> 'first_name'),
    private.clean_name(meta -> 'last_name'),
    (select c.code from public.countries c where c.code = upper(meta ->> 'country_code'))
  );

  insert into public.user_roles (user_id, role) values (new.id, 'user');

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
