-- Données initiales de PlanteleMonde. Rejouable sans risque : ce qui existe déjà est conservé.
--
--   1. Référentiels (continents, pays, types d'arbres) : nécessaires partout, production comprise.
--   2. Comptes de test : développement local uniquement, derrière un garde-fou.
--
-- Voir docs/SUPABASE_SETUP.md.

-- Continents ------------------------------------------------------------------

insert into public.continents (code, names) values
  ('AF', '{"fr":"Afrique","en":"Africa"}'),
  ('AN', '{"fr":"Antarctique","en":"Antarctica"}'),
  ('AS', '{"fr":"Asie","en":"Asia"}'),
  ('EU', '{"fr":"Europe","en":"Europe"}'),
  ('NA', '{"fr":"Amérique du Nord","en":"North America"}'),
  ('OC', '{"fr":"Océanie","en":"Oceania"}'),
  ('SA', '{"fr":"Amérique du Sud","en":"South America"}')
on conflict (code) do nothing;

-- Pays et territoires : les 249 codes ISO 3166-1 alpha-2. Noms : données CLDR (Intl.DisplayNames).
-- Rattachement aux continents : classification M49 des Nations unies.

insert into public.countries (code, continent_code, names) values
  ('AD', 'EU', '{"fr":"Andorre","en":"Andorra"}'),
  ('AE', 'AS', '{"fr":"Émirats arabes unis","en":"United Arab Emirates"}'),
  ('AF', 'AS', '{"fr":"Afghanistan","en":"Afghanistan"}'),
  ('AG', 'NA', '{"fr":"Antigua-et-Barbuda","en":"Antigua & Barbuda"}'),
  ('AI', 'NA', '{"fr":"Anguilla","en":"Anguilla"}'),
  ('AL', 'EU', '{"fr":"Albanie","en":"Albania"}'),
  ('AM', 'AS', '{"fr":"Arménie","en":"Armenia"}'),
  ('AO', 'AF', '{"fr":"Angola","en":"Angola"}'),
  ('AQ', 'AN', '{"fr":"Antarctique","en":"Antarctica"}'),
  ('AR', 'SA', '{"fr":"Argentine","en":"Argentina"}'),
  ('AS', 'OC', '{"fr":"Samoa américaines","en":"American Samoa"}'),
  ('AT', 'EU', '{"fr":"Autriche","en":"Austria"}'),
  ('AU', 'OC', '{"fr":"Australie","en":"Australia"}'),
  ('AW', 'NA', '{"fr":"Aruba","en":"Aruba"}'),
  ('AX', 'EU', '{"fr":"Îles Åland","en":"Åland Islands"}'),
  ('AZ', 'AS', '{"fr":"Azerbaïdjan","en":"Azerbaijan"}'),
  ('BA', 'EU', '{"fr":"Bosnie-Herzégovine","en":"Bosnia & Herzegovina"}'),
  ('BB', 'NA', '{"fr":"Barbade","en":"Barbados"}'),
  ('BD', 'AS', '{"fr":"Bangladesh","en":"Bangladesh"}'),
  ('BE', 'EU', '{"fr":"Belgique","en":"Belgium"}'),
  ('BF', 'AF', '{"fr":"Burkina Faso","en":"Burkina Faso"}'),
  ('BG', 'EU', '{"fr":"Bulgarie","en":"Bulgaria"}'),
  ('BH', 'AS', '{"fr":"Bahreïn","en":"Bahrain"}'),
  ('BI', 'AF', '{"fr":"Burundi","en":"Burundi"}'),
  ('BJ', 'AF', '{"fr":"Bénin","en":"Benin"}'),
  ('BL', 'NA', '{"fr":"Saint-Barthélemy","en":"St. Barthélemy"}'),
  ('BM', 'NA', '{"fr":"Bermudes","en":"Bermuda"}'),
  ('BN', 'AS', '{"fr":"Brunei","en":"Brunei"}'),
  ('BO', 'SA', '{"fr":"Bolivie","en":"Bolivia"}'),
  ('BQ', 'NA', '{"fr":"Pays-Bas caribéens","en":"Caribbean Netherlands"}'),
  ('BR', 'SA', '{"fr":"Brésil","en":"Brazil"}'),
  ('BS', 'NA', '{"fr":"Bahamas","en":"Bahamas"}'),
  ('BT', 'AS', '{"fr":"Bhoutan","en":"Bhutan"}'),
  ('BV', 'SA', '{"fr":"Île Bouvet","en":"Bouvet Island"}'),
  ('BW', 'AF', '{"fr":"Botswana","en":"Botswana"}'),
  ('BY', 'EU', '{"fr":"Biélorussie","en":"Belarus"}'),
  ('BZ', 'NA', '{"fr":"Belize","en":"Belize"}'),
  ('CA', 'NA', '{"fr":"Canada","en":"Canada"}'),
  ('CC', 'OC', '{"fr":"Îles Cocos","en":"Cocos (Keeling) Islands"}'),
  ('CD', 'AF', '{"fr":"Congo-Kinshasa","en":"Congo - Kinshasa"}'),
  ('CF', 'AF', '{"fr":"République centrafricaine","en":"Central African Republic"}'),
  ('CG', 'AF', '{"fr":"Congo-Brazzaville","en":"Congo - Brazzaville"}'),
  ('CH', 'EU', '{"fr":"Suisse","en":"Switzerland"}'),
  ('CI', 'AF', '{"fr":"Côte d’Ivoire","en":"Côte d’Ivoire"}'),
  ('CK', 'OC', '{"fr":"Îles Cook","en":"Cook Islands"}'),
  ('CL', 'SA', '{"fr":"Chili","en":"Chile"}'),
  ('CM', 'AF', '{"fr":"Cameroun","en":"Cameroon"}'),
  ('CN', 'AS', '{"fr":"Chine","en":"China"}'),
  ('CO', 'SA', '{"fr":"Colombie","en":"Colombia"}'),
  ('CR', 'NA', '{"fr":"Costa Rica","en":"Costa Rica"}'),
  ('CU', 'NA', '{"fr":"Cuba","en":"Cuba"}'),
  ('CV', 'AF', '{"fr":"Cap-Vert","en":"Cape Verde"}'),
  ('CW', 'NA', '{"fr":"Curaçao","en":"Curaçao"}'),
  ('CX', 'OC', '{"fr":"Île Christmas","en":"Christmas Island"}'),
  ('CY', 'AS', '{"fr":"Chypre","en":"Cyprus"}'),
  ('CZ', 'EU', '{"fr":"Tchéquie","en":"Czechia"}'),
  ('DE', 'EU', '{"fr":"Allemagne","en":"Germany"}'),
  ('DJ', 'AF', '{"fr":"Djibouti","en":"Djibouti"}'),
  ('DK', 'EU', '{"fr":"Danemark","en":"Denmark"}'),
  ('DM', 'NA', '{"fr":"Dominique","en":"Dominica"}'),
  ('DO', 'NA', '{"fr":"République dominicaine","en":"Dominican Republic"}'),
  ('DZ', 'AF', '{"fr":"Algérie","en":"Algeria"}'),
  ('EC', 'SA', '{"fr":"Équateur","en":"Ecuador"}'),
  ('EE', 'EU', '{"fr":"Estonie","en":"Estonia"}'),
  ('EG', 'AF', '{"fr":"Égypte","en":"Egypt"}'),
  ('EH', 'AF', '{"fr":"Sahara occidental","en":"Western Sahara"}'),
  ('ER', 'AF', '{"fr":"Érythrée","en":"Eritrea"}'),
  ('ES', 'EU', '{"fr":"Espagne","en":"Spain"}'),
  ('ET', 'AF', '{"fr":"Éthiopie","en":"Ethiopia"}'),
  ('FI', 'EU', '{"fr":"Finlande","en":"Finland"}'),
  ('FJ', 'OC', '{"fr":"Fidji","en":"Fiji"}'),
  ('FK', 'SA', '{"fr":"Îles Malouines","en":"Falkland Islands"}'),
  ('FM', 'OC', '{"fr":"Micronésie","en":"Micronesia"}'),
  ('FO', 'EU', '{"fr":"Îles Féroé","en":"Faroe Islands"}'),
  ('FR', 'EU', '{"fr":"France","en":"France"}'),
  ('GA', 'AF', '{"fr":"Gabon","en":"Gabon"}'),
  ('GB', 'EU', '{"fr":"Royaume-Uni","en":"United Kingdom"}'),
  ('GD', 'NA', '{"fr":"Grenade","en":"Grenada"}'),
  ('GE', 'AS', '{"fr":"Géorgie","en":"Georgia"}'),
  ('GF', 'SA', '{"fr":"Guyane française","en":"French Guiana"}'),
  ('GG', 'EU', '{"fr":"Guernesey","en":"Guernsey"}'),
  ('GH', 'AF', '{"fr":"Ghana","en":"Ghana"}'),
  ('GI', 'EU', '{"fr":"Gibraltar","en":"Gibraltar"}'),
  ('GL', 'NA', '{"fr":"Groenland","en":"Greenland"}'),
  ('GM', 'AF', '{"fr":"Gambie","en":"Gambia"}'),
  ('GN', 'AF', '{"fr":"Guinée","en":"Guinea"}'),
  ('GP', 'NA', '{"fr":"Guadeloupe","en":"Guadeloupe"}'),
  ('GQ', 'AF', '{"fr":"Guinée équatoriale","en":"Equatorial Guinea"}'),
  ('GR', 'EU', '{"fr":"Grèce","en":"Greece"}'),
  ('GS', 'SA', '{"fr":"Géorgie du Sud-et-les Îles Sandwich du Sud","en":"South Georgia & South Sandwich Islands"}'),
  ('GT', 'NA', '{"fr":"Guatemala","en":"Guatemala"}'),
  ('GU', 'OC', '{"fr":"Guam","en":"Guam"}'),
  ('GW', 'AF', '{"fr":"Guinée-Bissau","en":"Guinea-Bissau"}'),
  ('GY', 'SA', '{"fr":"Guyana","en":"Guyana"}'),
  ('HK', 'AS', '{"fr":"R.A.S. chinoise de Hong Kong","en":"Hong Kong SAR China"}'),
  ('HM', 'OC', '{"fr":"Îles Heard-et-MacDonald","en":"Heard & McDonald Islands"}'),
  ('HN', 'NA', '{"fr":"Honduras","en":"Honduras"}'),
  ('HR', 'EU', '{"fr":"Croatie","en":"Croatia"}'),
  ('HT', 'NA', '{"fr":"Haïti","en":"Haiti"}'),
  ('HU', 'EU', '{"fr":"Hongrie","en":"Hungary"}'),
  ('ID', 'AS', '{"fr":"Indonésie","en":"Indonesia"}'),
  ('IE', 'EU', '{"fr":"Irlande","en":"Ireland"}'),
  ('IL', 'AS', '{"fr":"Israël","en":"Israel"}'),
  ('IM', 'EU', '{"fr":"Île de Man","en":"Isle of Man"}'),
  ('IN', 'AS', '{"fr":"Inde","en":"India"}'),
  ('IO', 'AF', '{"fr":"Territoire britannique de l’océan Indien","en":"British Indian Ocean Territory"}'),
  ('IQ', 'AS', '{"fr":"Irak","en":"Iraq"}'),
  ('IR', 'AS', '{"fr":"Iran","en":"Iran"}'),
  ('IS', 'EU', '{"fr":"Islande","en":"Iceland"}'),
  ('IT', 'EU', '{"fr":"Italie","en":"Italy"}'),
  ('JE', 'EU', '{"fr":"Jersey","en":"Jersey"}'),
  ('JM', 'NA', '{"fr":"Jamaïque","en":"Jamaica"}'),
  ('JO', 'AS', '{"fr":"Jordanie","en":"Jordan"}'),
  ('JP', 'AS', '{"fr":"Japon","en":"Japan"}'),
  ('KE', 'AF', '{"fr":"Kenya","en":"Kenya"}'),
  ('KG', 'AS', '{"fr":"Kirghizstan","en":"Kyrgyzstan"}'),
  ('KH', 'AS', '{"fr":"Cambodge","en":"Cambodia"}'),
  ('KI', 'OC', '{"fr":"Kiribati","en":"Kiribati"}'),
  ('KM', 'AF', '{"fr":"Comores","en":"Comoros"}'),
  ('KN', 'NA', '{"fr":"Saint-Christophe-et-Niévès","en":"St. Kitts & Nevis"}'),
  ('KP', 'AS', '{"fr":"Corée du Nord","en":"North Korea"}'),
  ('KR', 'AS', '{"fr":"Corée du Sud","en":"South Korea"}'),
  ('KW', 'AS', '{"fr":"Koweït","en":"Kuwait"}'),
  ('KY', 'NA', '{"fr":"Îles Caïmans","en":"Cayman Islands"}'),
  ('KZ', 'AS', '{"fr":"Kazakhstan","en":"Kazakhstan"}'),
  ('LA', 'AS', '{"fr":"Laos","en":"Laos"}'),
  ('LB', 'AS', '{"fr":"Liban","en":"Lebanon"}'),
  ('LC', 'NA', '{"fr":"Sainte-Lucie","en":"St. Lucia"}'),
  ('LI', 'EU', '{"fr":"Liechtenstein","en":"Liechtenstein"}'),
  ('LK', 'AS', '{"fr":"Sri Lanka","en":"Sri Lanka"}'),
  ('LR', 'AF', '{"fr":"Liberia","en":"Liberia"}'),
  ('LS', 'AF', '{"fr":"Lesotho","en":"Lesotho"}'),
  ('LT', 'EU', '{"fr":"Lituanie","en":"Lithuania"}'),
  ('LU', 'EU', '{"fr":"Luxembourg","en":"Luxembourg"}'),
  ('LV', 'EU', '{"fr":"Lettonie","en":"Latvia"}'),
  ('LY', 'AF', '{"fr":"Libye","en":"Libya"}'),
  ('MA', 'AF', '{"fr":"Maroc","en":"Morocco"}'),
  ('MC', 'EU', '{"fr":"Monaco","en":"Monaco"}'),
  ('MD', 'EU', '{"fr":"Moldavie","en":"Moldova"}'),
  ('ME', 'EU', '{"fr":"Monténégro","en":"Montenegro"}'),
  ('MF', 'NA', '{"fr":"Saint-Martin","en":"St. Martin"}'),
  ('MG', 'AF', '{"fr":"Madagascar","en":"Madagascar"}'),
  ('MH', 'OC', '{"fr":"Îles Marshall","en":"Marshall Islands"}'),
  ('MK', 'EU', '{"fr":"Macédoine du Nord","en":"North Macedonia"}'),
  ('ML', 'AF', '{"fr":"Mali","en":"Mali"}'),
  ('MM', 'AS', '{"fr":"Myanmar (Birmanie)","en":"Myanmar (Burma)"}'),
  ('MN', 'AS', '{"fr":"Mongolie","en":"Mongolia"}'),
  ('MO', 'AS', '{"fr":"R.A.S. chinoise de Macao","en":"Macao SAR China"}'),
  ('MP', 'OC', '{"fr":"Îles Mariannes du Nord","en":"Northern Mariana Islands"}'),
  ('MQ', 'NA', '{"fr":"Martinique","en":"Martinique"}'),
  ('MR', 'AF', '{"fr":"Mauritanie","en":"Mauritania"}'),
  ('MS', 'NA', '{"fr":"Montserrat","en":"Montserrat"}'),
  ('MT', 'EU', '{"fr":"Malte","en":"Malta"}'),
  ('MU', 'AF', '{"fr":"Maurice","en":"Mauritius"}'),
  ('MV', 'AS', '{"fr":"Maldives","en":"Maldives"}'),
  ('MW', 'AF', '{"fr":"Malawi","en":"Malawi"}'),
  ('MX', 'NA', '{"fr":"Mexique","en":"Mexico"}'),
  ('MY', 'AS', '{"fr":"Malaisie","en":"Malaysia"}'),
  ('MZ', 'AF', '{"fr":"Mozambique","en":"Mozambique"}'),
  ('NA', 'AF', '{"fr":"Namibie","en":"Namibia"}'),
  ('NC', 'OC', '{"fr":"Nouvelle-Calédonie","en":"New Caledonia"}'),
  ('NE', 'AF', '{"fr":"Niger","en":"Niger"}'),
  ('NF', 'OC', '{"fr":"Île Norfolk","en":"Norfolk Island"}'),
  ('NG', 'AF', '{"fr":"Nigeria","en":"Nigeria"}'),
  ('NI', 'NA', '{"fr":"Nicaragua","en":"Nicaragua"}'),
  ('NL', 'EU', '{"fr":"Pays-Bas","en":"Netherlands"}'),
  ('NO', 'EU', '{"fr":"Norvège","en":"Norway"}'),
  ('NP', 'AS', '{"fr":"Népal","en":"Nepal"}'),
  ('NR', 'OC', '{"fr":"Nauru","en":"Nauru"}'),
  ('NU', 'OC', '{"fr":"Niue","en":"Niue"}'),
  ('NZ', 'OC', '{"fr":"Nouvelle-Zélande","en":"New Zealand"}'),
  ('OM', 'AS', '{"fr":"Oman","en":"Oman"}'),
  ('PA', 'NA', '{"fr":"Panama","en":"Panama"}'),
  ('PE', 'SA', '{"fr":"Pérou","en":"Peru"}'),
  ('PF', 'OC', '{"fr":"Polynésie française","en":"French Polynesia"}'),
  ('PG', 'OC', '{"fr":"Papouasie-Nouvelle-Guinée","en":"Papua New Guinea"}'),
  ('PH', 'AS', '{"fr":"Philippines","en":"Philippines"}'),
  ('PK', 'AS', '{"fr":"Pakistan","en":"Pakistan"}'),
  ('PL', 'EU', '{"fr":"Pologne","en":"Poland"}'),
  ('PM', 'NA', '{"fr":"Saint-Pierre-et-Miquelon","en":"St. Pierre & Miquelon"}'),
  ('PN', 'OC', '{"fr":"Îles Pitcairn","en":"Pitcairn Islands"}'),
  ('PR', 'NA', '{"fr":"Porto Rico","en":"Puerto Rico"}'),
  ('PS', 'AS', '{"fr":"Territoires palestiniens","en":"Palestinian Territories"}'),
  ('PT', 'EU', '{"fr":"Portugal","en":"Portugal"}'),
  ('PW', 'OC', '{"fr":"Palaos","en":"Palau"}'),
  ('PY', 'SA', '{"fr":"Paraguay","en":"Paraguay"}'),
  ('QA', 'AS', '{"fr":"Qatar","en":"Qatar"}'),
  ('RE', 'AF', '{"fr":"La Réunion","en":"Réunion"}'),
  ('RO', 'EU', '{"fr":"Roumanie","en":"Romania"}'),
  ('RS', 'EU', '{"fr":"Serbie","en":"Serbia"}'),
  ('RU', 'EU', '{"fr":"Russie","en":"Russia"}'),
  ('RW', 'AF', '{"fr":"Rwanda","en":"Rwanda"}'),
  ('SA', 'AS', '{"fr":"Arabie saoudite","en":"Saudi Arabia"}'),
  ('SB', 'OC', '{"fr":"Îles Salomon","en":"Solomon Islands"}'),
  ('SC', 'AF', '{"fr":"Seychelles","en":"Seychelles"}'),
  ('SD', 'AF', '{"fr":"Soudan","en":"Sudan"}'),
  ('SE', 'EU', '{"fr":"Suède","en":"Sweden"}'),
  ('SG', 'AS', '{"fr":"Singapour","en":"Singapore"}'),
  ('SH', 'AF', '{"fr":"Sainte-Hélène","en":"St. Helena"}'),
  ('SI', 'EU', '{"fr":"Slovénie","en":"Slovenia"}'),
  ('SJ', 'EU', '{"fr":"Svalbard et Jan Mayen","en":"Svalbard & Jan Mayen"}'),
  ('SK', 'EU', '{"fr":"Slovaquie","en":"Slovakia"}'),
  ('SL', 'AF', '{"fr":"Sierra Leone","en":"Sierra Leone"}'),
  ('SM', 'EU', '{"fr":"Saint-Marin","en":"San Marino"}'),
  ('SN', 'AF', '{"fr":"Sénégal","en":"Senegal"}'),
  ('SO', 'AF', '{"fr":"Somalie","en":"Somalia"}'),
  ('SR', 'SA', '{"fr":"Suriname","en":"Suriname"}'),
  ('SS', 'AF', '{"fr":"Soudan du Sud","en":"South Sudan"}'),
  ('ST', 'AF', '{"fr":"Sao Tomé-et-Principe","en":"São Tomé & Príncipe"}'),
  ('SV', 'NA', '{"fr":"Salvador","en":"El Salvador"}'),
  ('SX', 'NA', '{"fr":"Saint-Martin (partie néerlandaise)","en":"Sint Maarten"}'),
  ('SY', 'AS', '{"fr":"Syrie","en":"Syria"}'),
  ('SZ', 'AF', '{"fr":"Eswatini","en":"Eswatini"}'),
  ('TC', 'NA', '{"fr":"Îles Turques-et-Caïques","en":"Turks & Caicos Islands"}'),
  ('TD', 'AF', '{"fr":"Tchad","en":"Chad"}'),
  ('TF', 'AF', '{"fr":"Terres australes françaises","en":"French Southern Territories"}'),
  ('TG', 'AF', '{"fr":"Togo","en":"Togo"}'),
  ('TH', 'AS', '{"fr":"Thaïlande","en":"Thailand"}'),
  ('TJ', 'AS', '{"fr":"Tadjikistan","en":"Tajikistan"}'),
  ('TK', 'OC', '{"fr":"Tokelau","en":"Tokelau"}'),
  ('TL', 'AS', '{"fr":"Timor oriental","en":"Timor-Leste"}'),
  ('TM', 'AS', '{"fr":"Turkménistan","en":"Turkmenistan"}'),
  ('TN', 'AF', '{"fr":"Tunisie","en":"Tunisia"}'),
  ('TO', 'OC', '{"fr":"Tonga","en":"Tonga"}'),
  ('TR', 'AS', '{"fr":"Turquie","en":"Türkiye"}'),
  ('TT', 'NA', '{"fr":"Trinité-et-Tobago","en":"Trinidad & Tobago"}'),
  ('TV', 'OC', '{"fr":"Tuvalu","en":"Tuvalu"}'),
  ('TW', 'AS', '{"fr":"Taïwan","en":"Taiwan"}'),
  ('TZ', 'AF', '{"fr":"Tanzanie","en":"Tanzania"}'),
  ('UA', 'EU', '{"fr":"Ukraine","en":"Ukraine"}'),
  ('UG', 'AF', '{"fr":"Ouganda","en":"Uganda"}'),
  ('UM', 'OC', '{"fr":"Îles mineures éloignées des États-Unis","en":"U.S. Outlying Islands"}'),
  ('US', 'NA', '{"fr":"États-Unis","en":"United States"}'),
  ('UY', 'SA', '{"fr":"Uruguay","en":"Uruguay"}'),
  ('UZ', 'AS', '{"fr":"Ouzbékistan","en":"Uzbekistan"}'),
  ('VA', 'EU', '{"fr":"État de la Cité du Vatican","en":"Vatican City"}'),
  ('VC', 'NA', '{"fr":"Saint-Vincent-et-les Grenadines","en":"St. Vincent & Grenadines"}'),
  ('VE', 'SA', '{"fr":"Venezuela","en":"Venezuela"}'),
  ('VG', 'NA', '{"fr":"Îles Vierges britanniques","en":"British Virgin Islands"}'),
  ('VI', 'NA', '{"fr":"Îles Vierges des États-Unis","en":"U.S. Virgin Islands"}'),
  ('VN', 'AS', '{"fr":"Viêt Nam","en":"Vietnam"}'),
  ('VU', 'OC', '{"fr":"Vanuatu","en":"Vanuatu"}'),
  ('WF', 'OC', '{"fr":"Wallis-et-Futuna","en":"Wallis & Futuna"}'),
  ('WS', 'OC', '{"fr":"Samoa","en":"Samoa"}'),
  ('YE', 'AS', '{"fr":"Yémen","en":"Yemen"}'),
  ('YT', 'AF', '{"fr":"Mayotte","en":"Mayotte"}'),
  ('ZA', 'AF', '{"fr":"Afrique du Sud","en":"South Africa"}'),
  ('ZM', 'AF', '{"fr":"Zambie","en":"Zambia"}'),
  ('ZW', 'AF', '{"fr":"Zimbabwe","en":"Zimbabwe"}')
on conflict (code) do nothing;

-- Types d'arbres --------------------------------------------------------------

insert into public.tree_types (slug, names, is_other, sort_order) values
  ('mango', '{"fr":"Manguier","en":"Mango tree"}', false, 10),
  ('cashew', '{"fr":"Anacardier","en":"Cashew tree"}', false, 20),
  ('neem', '{"fr":"Neem","en":"Neem"}', false, 30),
  ('baobab', '{"fr":"Baobab","en":"Baobab"}', false, 40),
  ('mangrove', '{"fr":"Palétuvier","en":"Mangrove"}', false, 50),
  ('casuarina', '{"fr":"Filao","en":"Casuarina"}', false, 60),
  ('acacia', '{"fr":"Acacia","en":"Acacia"}', false, 70),
  ('moringa', '{"fr":"Moringa","en":"Moringa"}', false, 80),
  ('teak', '{"fr":"Teck","en":"Teak"}', false, 90),
  ('coconut', '{"fr":"Cocotier","en":"Coconut palm"}', false, 100),
  ('orange', '{"fr":"Oranger","en":"Orange tree"}', false, 110),
  ('lemon', '{"fr":"Citronnier","en":"Lemon tree"}', false, 120),
  ('avocado', '{"fr":"Avocatier","en":"Avocado tree"}', false, 130),
  ('olive', '{"fr":"Olivier","en":"Olive tree"}', false, 140),
  ('bamboo', '{"fr":"Bambou","en":"Bamboo"}', false, 150),
  ('oak', '{"fr":"Chêne","en":"Oak"}', false, 160),
  ('pine', '{"fr":"Pin","en":"Pine"}', false, 170),
  ('cedar', '{"fr":"Cèdre","en":"Cedar"}', false, 180),
  ('oil-palm', '{"fr":"Palmier à huile","en":"Oil palm"}', false, 190),
  ('kapok', '{"fr":"Fromager","en":"Kapok tree"}', false, 200),
  ('eucalyptus', '{"fr":"Eucalyptus","en":"Eucalyptus"}', false, 210),
  ('guava', '{"fr":"Goyavier","en":"Guava tree"}', false, 220),
  ('papaya', '{"fr":"Papayer","en":"Papaya tree"}', false, 230),
  ('tamarind', '{"fr":"Tamarinier","en":"Tamarind tree"}', false, 240),
  ('other', '{"fr":"Autre","en":"Other"}', true, 999)
on conflict (slug) do nothing;

-- DÉBUT comptes de test
-- Garde-fou, en deux temps. Ce bloc ne fait rien :
--   - si la base ne porte pas le secret JWT public du Supabase local (un projet hébergé a le sien) ;
--   - ou si elle contient déjà un compte dont l'adresse n'est pas en @plantelemonde.test.
do $seed$
declare
  account record;
begin
  if coalesce(current_setting('app.settings.jwt_secret', true), '')
     <> 'super-secret-jwt-token-with-at-least-32-characters-long' then
    raise notice 'Comptes de test ignorés : cette base n''est pas un Supabase local.';
    return;
  end if;

  if exists (select 1 from auth.users where coalesce(email, '') not like '%@plantelemonde.test') then
    raise notice 'Comptes de test ignorés : cette base contient déjà de vrais comptes.';
    return;
  end if;

  for account in
    select *
      from (values
        ('00000000-0000-4000-8000-000000000001'::uuid, 'utilisateur@plantelemonde.test', 'Awa', 'Diatta', null::public.app_role),
        ('00000000-0000-4000-8000-000000000002'::uuid, 'planteur@plantelemonde.test', 'Moussa', 'Sagna', 'planter'),
        ('00000000-0000-4000-8000-000000000003'::uuid, 'moderateur@plantelemonde.test', 'Fatou', 'Badji', 'moderator'),
        ('00000000-0000-4000-8000-000000000004'::uuid, 'admin@plantelemonde.test', 'Ibrahima', 'Coly', 'admin'),
        ('00000000-0000-4000-8000-000000000005'::uuid, 'superadmin@plantelemonde.test', 'Aminata', 'Goudiaby', 'superadmin')
      ) as t (id, email, first_name, last_name, extra_role)
  loop
    -- Les colonnes de jetons sont mises à '' : le service d'authentification ne lit pas NULL.
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token
    ) values (
      '00000000-0000-0000-0000-000000000000', account.id, 'authenticated', 'authenticated',
      account.email, extensions.crypt('Arbre2026test', extensions.gen_salt('bf')), now(),
      '{"provider": "email", "providers": ["email"]}',
      jsonb_build_object(
        'first_name', account.first_name, 'last_name', account.last_name, 'country_code', 'SN'
      ),
      now(), now(), '', '', '', '', '', '', '', ''
    )
    on conflict (id) do nothing;

    insert into auth.identities (
      id, user_id, provider_id, provider, identity_data, created_at, updated_at
    ) values (
      gen_random_uuid(), account.id, account.id::text, 'email',
      jsonb_build_object('sub', account.id::text, 'email', account.email, 'email_verified', true),
      now(), now()
    )
    on conflict do nothing;

    if account.extra_role is not null then
      insert into public.user_roles (user_id, role)
      values (account.id, account.extra_role)
      on conflict do nothing;
    end if;
  end loop;
end;
$seed$;
-- FIN comptes de test
