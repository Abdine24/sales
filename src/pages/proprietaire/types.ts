export interface Boutique {
  id: string;
  slug: string;
  nom: string;
  status: 'provisioning' | 'active' | 'suspended' | 'failed';
  created_at: string;
  telephone: string | null;
  zones_actives: number | null;
  personnel_count: number | null;
  produits_count: number | null;
  chiffre_affaires: number | null;
  licence: { cle: string; activee_le: string; expire_le: string | null; duree_jours: number | null } | null;
  admin_principal: { nom: string; username: string; email: string | null } | null;
}

export interface Cle {
  cle: string;
  duree_jours: number;
  preset_label: string;
  status: 'unused' | 'active' | 'expired' | 'revoked';
  client_cible: string | null;
  boutique_nom: string | null;
  boutique_slug: string | null;
  created_at: string;
  activated_at: string | null;
}

export interface Annonce {
  id: number;
  message: string;
  target_label: string;
  sent_count: number;
  failed_count: number;
  created_at: string;
}

export interface Modele {
  id: string;
  nom: string;
  description: string;
  created_at: string;
}

export interface Contact {
  whatsapp_number: string;
  contact_phone: string;
}

export const adresse = (slug: string) => `${slug}.azanga.tech`;
