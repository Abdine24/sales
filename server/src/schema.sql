-- Schéma initial de l'API — premier lot (zones, catégories, produits) pour valider le
-- pipeline VPS <-> app de bout en bout. Les autres tables (clients, ventes, stock...)
-- suivront au même format une fois cette base validée.
-- Exécuté au démarrage de l'API (idempotent grâce à IF NOT EXISTS).

create table if not exists zones (
  id serial primary key,
  nom text not null,
  code text not null unique,
  actif boolean not null default true
);

create table if not exists categories (
  id serial primary key,
  nom text not null unique,
  description text
);

create table if not exists produits (
  id serial primary key,
  nom text not null,
  unite text not null default 'piece',
  prix numeric(12,2) not null default 0,
  cout_achat_unitaire numeric(12,2),
  stock numeric(14,3) not null default 0,
  code_barres text,
  categorie text,
  min_stock numeric(14,3) not null default 0,
  image_url text,
  variantes jsonb,
  is_variable boolean not null default false,
  attributs jsonb,
  variantes_detaillees jsonb,
  zone_id integer references zones(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_produits_zone on produits(zone_id);
create index if not exists idx_produits_categorie on produits(categorie);
create index if not exists idx_produits_code_barres on produits(code_barres);

-- Lot 2 : reste du schéma métier (une seule boutique par déploiement pour l'instant — pas
-- encore multi-tenant ; le sous-domaine par boutique évoqué plus tard nécessitera d'ajouter
-- une colonne shop_id partout, décision à prendre quand une 2e boutique sera réellement à onboarder).

create table if not exists personnel (
  id serial primary key,
  identifiant text not null unique,
  nom text not null,
  username text not null unique,
  email text,
  supabase_user_id text unique,
  role text not null check (role in ('admin', 'gerant', 'caissier')),
  actif boolean not null default true,
  principal boolean not null default false,
  zone_id integer references zones(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_personnel_supabase_user on personnel(supabase_user_id);

create table if not exists clients (
  id serial primary key,
  nom text not null,
  telephone text,
  total_dette numeric(12,2) not null default 0,
  email text,
  adresse text,
  vendeur_id integer references personnel(id) on delete set null
);

create table if not exists fournisseurs (
  id serial primary key,
  nom text not null,
  contact text,
  email text
);

create table if not exists ventes (
  id uuid primary key,
  date timestamptz not null default now(),
  client_id integer references clients(id) on delete set null,
  client_nom text,
  total numeric(12,2) not null default 0,
  remise numeric(12,2),
  montant_paye numeric(12,2) not null default 0,
  reste_a_payer numeric(12,2) not null default 0,
  statut text not null check (statut in ('paye', 'partiel', 'credit')),
  methode_paiement text not null check (methode_paiement in ('especes', 'mobile_money', 'virement')),
  zone_id integer references zones(id) on delete set null,
  vendeur_id integer references personnel(id) on delete set null,
  vendeur_nom text,
  vendeur_identifiant text
);
create index if not exists idx_ventes_date on ventes(date);
create index if not exists idx_ventes_client on ventes(client_id);
create index if not exists idx_ventes_zone on ventes(zone_id);

create table if not exists lignes_vente (
  id serial primary key,
  vente_id uuid not null references ventes(id) on delete cascade,
  produit_id integer references produits(id) on delete set null,
  variant_id text,
  produit_nom text not null,
  variante text,
  quantite numeric(14,3) not null,
  unite text not null default 'piece',
  prix_unitaire numeric(12,2) not null,
  cout_unitaire numeric(12,2)
);
create index if not exists idx_lignes_vente_vente on lignes_vente(vente_id);
create index if not exists idx_lignes_vente_produit on lignes_vente(produit_id);

create table if not exists achats_stock (
  id serial primary key,
  date timestamptz not null default now(),
  fournisseur_id integer references fournisseurs(id) on delete set null,
  fournisseur_nom text,
  produit_id integer references produits(id) on delete set null,
  produit_nom text,
  variant_id text,
  variante text,
  quantite numeric(14,3) not null,
  unite text not null default 'piece',
  cout_total numeric(12,2) not null default 0,
  cout_unitaire numeric(12,2),
  zone_id integer references zones(id) on delete set null
);
create index if not exists idx_achats_stock_produit on achats_stock(produit_id);

create table if not exists ajustements_stock (
  id serial primary key,
  date timestamptz not null default now(),
  produit_id integer references produits(id) on delete set null,
  produit_nom text not null,
  variant_id text,
  variante text,
  unite text not null default 'piece',
  ancien_stock numeric(14,3) not null,
  nouveau_stock numeric(14,3) not null,
  delta numeric(14,3) not null,
  motif text not null check (motif in ('inventaire', 'casse', 'perte_vol', 'don_promo', 'autre')),
  commentaire text,
  zone_id integer references zones(id) on delete set null,
  auteur text
);

create table if not exists paniers_en_attente (
  id serial primary key,
  date timestamptz not null default now(),
  nom_reference text not null,
  lignes jsonb not null,
  total numeric(12,2) not null default 0,
  vendeur_id integer references personnel(id) on delete set null
);

create table if not exists retours (
  id serial primary key,
  date timestamptz not null default now(),
  vente_id uuid references ventes(id) on delete set null,
  client_id integer references clients(id) on delete set null,
  client_nom text,
  lignes jsonb not null,
  montant_total numeric(12,2) not null default 0,
  mode_remboursement text not null check (mode_remboursement in ('especes', 'mobile_money', 'virement')),
  motif text not null check (motif in ('client_insatisfait', 'defectueux', 'erreur_caisse', 'autre')),
  commentaire text,
  zone_id integer references zones(id) on delete set null,
  vendeur_id integer references personnel(id) on delete set null,
  vendeur_nom text
);
create index if not exists idx_retours_vente on retours(vente_id);

create table if not exists reglements (
  id serial primary key,
  date timestamptz not null default now(),
  client_id integer not null references clients(id) on delete cascade,
  client_nom text not null,
  montant numeric(12,2) not null,
  mode_paiement text not null check (mode_paiement in ('especes', 'mobile_money', 'virement')),
  vendeur_id integer references personnel(id) on delete set null,
  vendeur_nom text,
  vendeur_identifiant text,
  zone_id integer references zones(id) on delete set null,
  vente_id uuid references ventes(id) on delete set null,
  dette_avant numeric(12,2),
  dette_apres numeric(12,2),
  type text not null check (type in ('paiement_dette', 'acompte', 'remboursement_retour')),
  note text
);
create index if not exists idx_reglements_client on reglements(client_id);

create table if not exists settings (
  id text primary key default 'principale',
  nom_site text not null default 'iVente Pro',
  slogan text,
  logo_url text,
  email text,
  telephone text,
  ifu text,
  rrcm text,
  localite text,
  print_format_default text,
  ticket_show_logo boolean default true,
  ticket_show_vendeur boolean default true,
  ticket_show_adresse boolean default true,
  ticket_show_ifu boolean default true,
  ticket_show_qrcode boolean default true,
  ticket_footer_message text,
  sound_enabled boolean default true,
  whatsapp_enabled boolean default false,
  whatsapp_custom_message text,
  whatsapp_auto_open boolean default false,
  receipt_template_id text,
  saisie_prix_a_la_vente boolean default true,
  afficher_remise boolean default true,
  logo_data bytea,
  logo_mime text
);

create table if not exists licence (
  id text primary key default 'principale',
  cle text not null,
  activee_le timestamptz not null default now(),
  duree_jours integer,
  expire_le timestamptz,
  trial_used boolean not null default false
);
alter table licence add column if not exists trial_used boolean not null default false;
alter table settings add column if not exists receipt_template_id text;
alter table settings add column if not exists saisie_prix_a_la_vente boolean default true;
alter table settings add column if not exists afficher_remise boolean default true;
alter table settings add column if not exists logo_data bytea;
alter table settings add column if not exists logo_mime text;

-- Unités de vente (pièce, kg, litre, mètre — voir unites.js). Les quantités, entières à
-- l'origine, passent en numeric pour vendre 1,5 kg ou 2,40 m. Les produits existants restent à la
-- pièce. La conversion n'a lieu qu'une fois : changer le type verrouille la table, et ce fichier
-- est rejoué à chaque démarrage de l'API.
do $$
declare
  c record;
begin
  for c in
    select table_name, column_name from information_schema.columns
    where table_schema = current_schema() and data_type = 'integer'
      and (table_name, column_name) in (
        ('produits', 'stock'), ('produits', 'min_stock'), ('lignes_vente', 'quantite'),
        ('achats_stock', 'quantite'), ('ajustements_stock', 'ancien_stock'),
        ('ajustements_stock', 'nouveau_stock'), ('ajustements_stock', 'delta')
      )
  loop
    execute format('alter table %I alter column %I type numeric(14,3)', c.table_name, c.column_name);
  end loop;
end $$;
alter table produits add column if not exists unite text not null default 'piece';
alter table lignes_vente add column if not exists unite text not null default 'piece';
alter table achats_stock add column if not exists unite text not null default 'piece';
alter table ajustements_stock add column if not exists unite text not null default 'piece';

-- Unités saisies par l'administrateur dans Paramètres (voir unites.js). Un produit retient le nom
-- de son unité. La toute première version proposait une liste fixe, rangée dans settings.unites :
-- le bloc ci-dessous la reprend une fois, puis retire cette colonne.
create table if not exists unites (
  id serial primary key,
  nom text not null,
  fractionnable boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists idx_unites_nom on unites (lower(nom));
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = current_schema() and table_name = 'settings' and column_name = 'unites') then
    execute $reprise$
      insert into unites (nom)
      select distinct case u when 'metre' then 'mètre' else u end
      from (select jsonb_array_elements_text(case when jsonb_typeof(unites) = 'array' then unites else '[]' end) as u from settings
            union select unite from produits) anciennes
      where u in ('kg', 'litre', 'metre')
      on conflict do nothing
    $reprise$;
    update produits set unite = 'mètre' where unite = 'metre';
    update lignes_vente set unite = 'mètre' where unite = 'metre';
    update achats_stock set unite = 'mètre' where unite = 'metre';
    update ajustements_stock set unite = 'mètre' where unite = 'metre';
    alter table settings drop column unites;
  end if;
end $$;

-- Notifications in-app (cloche dans la navbar). target_role='admin' = diffusée à tous les
-- admins ; lue par n'importe lequel d'entre eux la marque lue pour tous (équipes admin
-- généralement réduites — pas besoin d'un état de lecture par personne pour l'instant).
create table if not exists notifications (
  id serial primary key,
  type text not null,
  message text not null,
  target_role text,
  target_personnel_id integer references personnel(id) on delete cascade,
  related_personnel_id integer references personnel(id) on delete set null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_target_role on notifications(target_role, read);
create index if not exists idx_notifications_target_personnel on notifications(target_personnel_id, read);

-- Numérotation légale des factures — une ligne par année, verrouillée (UPDATE ... RETURNING)
-- pour allouer le prochain numéro de façon atomique sous concurrence (voir routes/ventes.js).
-- Un rollback de vente laisse un trou dans la séquence (comportement standard, identique à une
-- séquence Postgres native) ; deux ventes ne peuvent en revanche jamais recevoir le même numéro.
create table if not exists facture_sequences (
  annee integer primary key,
  dernier_sequence integer not null default 0
);

-- Une ligne par vente ayant reçu un numéro de facture — jamais modifiée ni supprimée après
-- création (une correction se fait par avoir, pas en réécrivant une facture émise).
-- nb_impressions permet d'afficher "DUPLICATA" à partir de la 2e génération du PDF (voir
-- routes/factures.js) sans jamais stocker le PDF lui-même (régénéré à la demande).
create table if not exists factures (
  id bigserial primary key,
  vente_id uuid not null unique references ventes(id) on delete cascade,
  numero text not null unique,
  annee integer not null,
  sequence integer not null,
  emise_le timestamptz not null default now(),
  nb_impressions integer not null default 0,
  unique (annee, sequence)
);
create index if not exists idx_factures_vente on factures(vente_id);
