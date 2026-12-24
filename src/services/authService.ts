import { getSupabase, isSupabaseConfigured } from './supabase';

export interface ResultatCode {
  success: boolean;
  message: string;
}

const NON_CONFIGURE: ResultatCode = { success: false, message: "La connexion n'est pas configurée." };

// Les messages de Supabase sont en anglais : on traduit ceux que l'utilisateur peut rencontrer.
const traduire = (message: string) => {
  if (/rate limit|too many|only request this after/i.test(message)) return 'Trop de codes demandés. Réessaie dans quelques minutes.';
  if (/expired|invalid/i.test(message)) return 'Ce code est incorrect ou a expiré.';
  if (/fetch|network/i.test(message)) return 'Connexion impossible. Vérifie ta connexion internet et réessaie.';
  return message;
};

/** Envoie un code de vérification par e-mail. */
export async function sendEmailOtp(email: string): Promise<ResultatCode> {
  if (!isSupabaseConfigured()) return NON_CONFIGURE;
  const adresse = email.trim().toLowerCase();
  try {
    const supabase = await getSupabase();
    const { error } = await supabase.auth.signInWithOtp({ email: adresse, options: { shouldCreateUser: true } });
    if (error) return { success: false, message: traduire(error.message) };
    return { success: true, message: `Code envoyé à ${adresse}.` };
  } catch (err) {
    return { success: false, message: traduire(err instanceof Error ? err.message : "Le code n'a pas pu être envoyé.") };
  }
}

/** Vérifie le code reçu par e-mail et ouvre la session. */
export async function verifyEmailOtp(email: string, token: string): Promise<ResultatCode> {
  if (!isSupabaseConfigured()) return NON_CONFIGURE;
  try {
    const supabase = await getSupabase();
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: token.replace(/\s+/g, ''),
      type: 'email',
    });
    if (error) return { success: false, message: traduire(error.message) };
    return { success: true, message: '' };
  } catch (err) {
    return { success: false, message: traduire(err instanceof Error ? err.message : "Le code n'a pas pu être vérifié.") };
  }
}
