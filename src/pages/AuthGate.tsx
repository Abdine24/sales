import React, { useState, useEffect } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { authenticate, createPrincipal, completePasswordReset } from '../services/localAuth';
import { sendEmailOtp, verifyEmailOtp } from '../services/authService';
import { sendPasswordResetEmail, subscribeToAuthEvents } from '../services/supabaseAuth';
import { validateLicenseKey, requestTrialLicenseKey } from '../utils/license';
import { apiGetPublic, apiPostPublic } from '../services/api';
import { isPlatformLandingHost, buildBoutiqueUrl, isReservedBoutiqueSlug } from '../services/tenant';
import { getPlatformConfig, buildWhatsappUrl, DEFAULT_CONTACT_MESSAGE } from '../services/platformConfig';
import { Button } from '../components/ui/Button';
import { CHAMP, Champ } from '../components/ui/Champ';
import { MarcheInstallation } from '../components/InstallPrompt';
import { useModeInstallation } from '../utils/installation';
import { TermsModal } from '../components/TermsModal';
import { HelpGuideModal } from '../components/HelpGuideModal';
import { useAuth } from '../hooks/useAuth';

type AuthMode = 'create-boutique' | 'login' | 'activation' | 'forgot-password' | 'reset-password';

// Dérive une adresse de boutique valable (voir SLUG_RE côté serveur, tenantResolver.js)
// depuis le nom saisi — l'utilisateur peut ensuite l'ajuster librement.
const slugify = (nom: string) =>
  nom
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // accents (é -> e, etc.)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 31);

// Même message que le refus côté serveur (server/src/routes/boutiques.js).
const ADRESSE_RESERVEE = 'Cette adresse est réservée par Azanga — choisis-en une autre.';

// Champ mot de passe avec bouton afficher/masquer : évite les erreurs de saisie silencieuses
// (faute de frappe, clavier différent) qui ont bloqué plusieurs comptes.
const ChampMotDePasse: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  aide?: string;
  nouveau?: boolean;
}> = ({ label, value, onChange, aide, nouveau }) => {
  const [visible, setVisible] = useState(false);
  return (
    <Champ label={label} aide={aide}>
      {(id) => (
        <span className="relative block">
          <input
            id={id}
            required
            type={visible ? 'text' : 'password'}
            autoComplete={nouveau ? 'new-password' : 'current-password'}
            autoCapitalize="none"
            autoCorrect="off"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={`${CHAMP} pr-12`}
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-ink-muted"
          >
            {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
          </button>
        </span>
      )}
    </Champ>
  );
};

const ChampEmail: React.FC<{ value: string; onChange: (value: string) => void; aide?: string }> = ({ value, onChange, aide }) => (
  <Champ label="Adresse e-mail" aide={aide}>
    {(id) => (
      <input
        id={id}
        required
        type="email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={CHAMP}
      />
    )}
  </Champ>
);

const Erreur: React.FC<{ children: React.ReactNode }> = ({ children }) =>
  children ? <p role="alert" className="rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">{children}</p> : null;

const PIED = 'min-h-11 text-sm text-ink-muted active:opacity-60 md:min-h-9';
const LIEN = 'min-h-11 text-base font-medium text-accent-ink active:opacity-60 disabled:text-ink-muted md:min-h-9 md:text-sm';

export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { personnel, setPersonnel } = useAuth();

  // Détecte un lien "réinitialiser mon mot de passe" dès le tout premier rendu, en lisant
  // directement l'URL (hash ou query selon le flux) plutôt que d'attendre l'événement
  // PASSWORD_RECOVERY de Supabase : ce dernier peut être émis avant que ce composant ait eu
  // le temps de s'abonner (AuthProvider vérifie déjà la session plus haut dans l'arbre), auquel
  // cas il est perdu et on retombe silencieusement sur l'écran de connexion normal.
  const isPasswordRecoveryLink = () =>
    typeof window !== 'undefined' &&
    (window.location.hash.includes('type=recovery') || window.location.search.includes('type=recovery'));

  const [mode, setMode] = useState<AuthMode>(() => {
    if (isPasswordRecoveryLink()) return 'reset-password';
    // Uniquement sur le domaine vitrine de la plateforme (azanga.tech / app.azanga.tech) :
    // c'est le tout premier écran, pas le portail de connexion d'une boutique précise (voir
    // services/tenant.ts). Tout autre hôte non reconnu — y compris l'ancienne adresse GitHub
    // Pages pendant la bascule — affiche la connexion normale, sans perturber les
    // utilisateurs déjà habitués à cette adresse.
    if (isPlatformLandingHost()) return 'create-boutique';
    return 'login';
  });
  const [activationStep, setActivationStep] = useState<'form' | 'otp'>('form');

  // Création de boutique (self-service, avant même qu'une boutique n'existe)
  const [boutiqueNom, setBoutiqueNom] = useState('');
  const [boutiqueSlug, setBoutiqueSlug] = useState('');
  const [slugEditedManually, setSlugEditedManually] = useState(false);

  // Pied de page public (contact, CGU, guide) — visible sur tous les écrans de cette page.
  const [showTerms, setShowTerms] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  // Numéro WhatsApp de contact — configuré dynamiquement par le propriétaire (voir
  // services/platformConfig.ts), pas en dur : null tant qu'il n'a pas encore été renseigné, le
  // lien "Contact" du pied de page reste alors masqué plutôt que de pointer nulle part.
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  useEffect(() => {
    getPlatformConfig().then((config) => {
      if (config.whatsapp_number) setWhatsappUrl(buildWhatsappUrl(config.whatsapp_number, DEFAULT_CONTACT_MESSAGE));
    });
  }, []);

  // Form Fields
  const [nom, setNom] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Par défaut, la boutique s'ouvre sur l'essai gratuit : la clé n'est demandée qu'à qui en a une.
  const [cle, setCle] = useState('');
  const [avecCle, setAvecCle] = useState(false);
  const [installation, setInstallation] = useState(false);
  const modeInstallation = useModeInstallation();

  // OTP Fields
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Mot de passe oublié
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSent, setForgotSent] = useState(false);

  // Nouveau mot de passe (après clic sur le lien reçu par email)
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');

  // Status
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  // Boutique déjà activée (administrateur principal créé) ? Si oui, son lien n'affiche plus que
  // la connexion — l'activation n'a de sens qu'une seule fois, pour créer le premier admin. null
  // tant que la réponse n'est pas arrivée (ou en cas d'échec) : le lien reste alors proposé,
  // pour ne jamais bloquer l'activation d'une boutique neuve.
  const [boutiqueActivee, setBoutiqueActivee] = useState<boolean | null>(null);
  const [boutique, setBoutique] = useState('');
  useEffect(() => {
    if (isPlatformLandingHost()) return;
    apiGetPublic<{ activee: boolean; nom?: string | null }>('/licences/activation')
      .then((result) => {
        setBoutiqueActivee(result.activee);
        setBoutique(result.nom || '');
      })
      .catch(() => setBoutiqueActivee(null));
  }, []);

  // Cooldown countdown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Quand l'utilisateur revient sur l'app via le lien "réinitialiser mon mot de passe"
  // reçu par email, Supabase ouvre une session de récupération et émet cet événement.
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    subscribeToAuthEvents((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setError('');
        setInfoMessage('');
        setMode('reset-password');
      }
    }).then((unsub) => {
      unsubscribe = unsub;
    });
    return () => unsubscribe?.();
  }, []);

  if (personnel) {
    return <>{children}</>;
  }

  // 0. Création d'une nouvelle boutique (self-service) — provisionne une base dédiée côté
  // serveur puis redirige vers le sous-domaine fraîchement créé, où l'écran d'activation
  // habituel (licence + OTP + bootstrap admin) prend le relais sans aucune adaptation.
  const handleCreateBoutique = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    // Le bouton est déjà désactivé dans ce cas (message affiché sous l'adresse) : simple garde-fou.
    if (isReservedBoutiqueSlug(boutiqueSlug)) return;
    setLoading(true);
    try {
      const result = await apiPostPublic<{ slug: string; nom: string }>('/boutiques', {
        nom: boutiqueNom.trim(),
        slug: boutiqueSlug.trim().toLowerCase(),
      });
      window.location.href = buildBoutiqueUrl(result.slug);
    } catch (err) {
      setError(err instanceof Error ? err.message : "La boutique n'a pas pu être créée. Réessaie dans un instant.");
      setLoading(false);
    }
  };

  // Envoi de l'email de réinitialisation de mot de passe
  const handleSendResetEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      // L'admin gère les mots de passe de son équipe (voir Personnel.tsx) : un membre qui a
      // oublié le sien ne reçoit pas d'email de réinitialisation, ça notifie l'admin à la
      // place. Un email inconnu de notre base ne déclenche rien du tout — jamais d'appel à
      // Supabase pour une adresse qu'on ne reconnaît pas. Seul un compte admin connu passe
      // par l'email Supabase classique.
      const routing = await apiPostPublic<{ isAdmin: boolean; sendEmail: boolean }>(
        '/mot-de-passe-oublie',
        { email: forgotEmail }
      );

      if (routing.sendEmail) {
        const result = await sendPasswordResetEmail(forgotEmail);
        if (!result.success) {
          throw new Error(result.message || "Échec de l'envoi de l'email.");
        }
        setForgotSent(true);
        setInfoMessage(result.message || '');
      } else {
        // Email inconnu ou membre de l'équipe : même message dans les deux cas — on ne
        // révèle jamais si l'adresse correspond à un compte existant, mais on donne une
        // instruction claire et actionnable plutôt qu'un message vague.
        setForgotSent(true);
        setInfoMessage("Ce compte n'a pas de réinitialisation par email. Contacte l'administrateur principal de ta boutique pour obtenir un nouveau mot de passe.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'envoi de la demande de réinitialisation.");
    } finally {
      setLoading(false);
    }
  };

  // Validation du nouveau mot de passe, puis ouverture de session
  const handleSubmitNewPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (newPassword.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setLoading(true);
    try {
      const loggedIn = await completePasswordReset(newPassword);
      if (!loggedIn) {
        throw new Error(
          'Mot de passe mis à jour, mais aucun profil local ne correspond à cet email. Contacte l’administrateur.'
        );
      }
      setPersonnel(loggedIn);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour du mot de passe.');
    } finally {
      setLoading(false);
    }
  };

  // 1. Soumission du formulaire d'activation (Vérification licence + Envoi du code OTP)
  const handleInitiateActivation = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setInfoMessage('');

    if (password.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Cette adresse e-mail est incorrecte.');
      return;
    }

    setLoading(true);
    try {
      // Validation préalable de la licence
      const cleActivation = avecCle ? cle : await requestTrialLicenseKey();
      setCle(cleActivation);
      const licenseCheck = await validateLicenseKey(cleActivation);
      if (!licenseCheck.valid) {
        throw new Error(licenseCheck.reason || 'Clé de licence invalide.');
      }

      // Envoi de l'OTP par email (via Supabase ou simulation locale)
      const res = await sendEmailOtp(cleanEmail);
      if (!res.success) {
        throw new Error(res.message);
      }

      setInfoMessage(res.message);
      setResendCooldown(60);
      setActivationStep('otp');
      setOtpCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de poursuivre l’activation.');
    } finally {
      setLoading(false);
    }
  };

  // 2. Renvoi du code OTP
  const handleResendOtp = async () => {
    if (resendCooldown > 0 || loading) return;
    setError('');
    setLoading(true);
    try {
      const res = await sendEmailOtp(email.trim().toLowerCase());
      if (!res.success) {
        throw new Error(res.message);
      }
      setInfoMessage(`Nouveau code envoyé à ${email}.`);
      setResendCooldown(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec du renvoi du code.');
    } finally {
      setLoading(false);
    }
  };

  // 3. Validation de l'OTP & Création définitive du compte Admin
  const handleVerifyOtpAndCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    const cleanOtp = otpCode.trim().replace(/\s+/g, '');
    if (cleanOtp.length < 6) {
      setError('Écris les 6 chiffres du code reçu par e-mail.');
      return;
    }

    setLoading(true);
    try {
      // Vérification OTP Supabase
      const verifyRes = await verifyEmailOtp(email, cleanOtp);
      if (!verifyRes.success) {
        throw new Error(verifyRes.message || 'Code de vérification invalide.');
      }

      // Création du compte administrateur et activation de la licence
      const created = await createPrincipal(nom, email, password, cle);
      if (!created) throw new Error('Création impossible du compte admin.');

      setPersonnel(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la validation du compte.');
    } finally {
      setLoading(false);
    }
  };

  // 4. Connexion standard
  const submitLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const loggedIn = await authenticate(email, password);
      setPersonnel(loggedIn);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la connexion.');
    } finally {
      setLoading(false);
    }
  };

  const changerMode = (nouveau: AuthMode) => {
    setError('');
    setInfoMessage('');
    setActivationStep('form');
    setMode(nouveau);
  };

  const titre =
    mode === 'create-boutique' ? 'Créer ma boutique'
    : mode === 'login' ? 'Connexion'
    : mode === 'forgot-password' ? 'Mot de passe oublié'
    : mode === 'reset-password' ? 'Nouveau mot de passe'
    : activationStep === 'otp' ? "Vérifie ton adresse e-mail"
    : 'Ouvrir ma boutique';

  return (
    <div className="flex min-h-[100dvh] flex-col bg-surface px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(2.5rem+env(safe-area-inset-top))] sm:items-center sm:justify-center sm:bg-canvas sm:py-10">
      <div className="w-full sm:max-w-[420px] sm:rounded-2xl sm:border sm:border-line sm:bg-surface sm:p-8">
        <div className="mb-8 flex items-center gap-3">
          <img src="pwa-192x192.png" alt="" className="h-11 w-11 rounded-xl" />
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-ink">{boutique || 'iVente Pro'}</p>
            {boutique && <p className="text-sm text-ink-muted">iVente Pro</p>}
          </div>
        </div>
        <h1 className="mb-6 text-2xl font-semibold text-ink">{titre}</h1>

        {mode === 'create-boutique' && (
          <form onSubmit={handleCreateBoutique} className="space-y-5">
            <Champ label="Nom de la boutique">
              {(id) => (
                <input
                  id={id}
                  required
                  autoComplete="organization"
                  value={boutiqueNom}
                  onChange={(e) => {
                    const value = e.target.value;
                    setBoutiqueNom(value);
                    if (!slugEditedManually) setBoutiqueSlug(slugify(value));
                  }}
                  className={CHAMP}
                />
              )}
            </Champ>
            <Champ
              label="Adresse de la boutique"
              aide="C'est le lien que ton équipe ouvrira pour se connecter."
              erreur={isReservedBoutiqueSlug(boutiqueSlug) ? ADRESSE_RESERVEE : null}
            >
              {(id) => (
                <span className="relative block">
                  <input
                    id={id}
                    required
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    pattern="[a-z][a-z0-9-]{2,30}"
                    title="Au moins 3 caractères : lettres minuscules, chiffres et tirets, en commençant par une lettre."
                    value={boutiqueSlug}
                    onChange={(e) => {
                      setSlugEditedManually(true);
                      setBoutiqueSlug(e.target.value.toLowerCase());
                    }}
                    className={`${CHAMP} pr-28`}
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-base text-ink-muted md:text-sm">.azanga.tech</span>
                </span>
              )}
            </Champ>
            <Erreur>{error}</Erreur>
            <Button type="submit" size="lg" className="w-full" loading={loading} disabled={isReservedBoutiqueSlug(boutiqueSlug)}>
              {loading ? 'Création…' : 'Créer ma boutique'}
            </Button>
          </form>
        )}

        {mode === 'login' && (
          <form onSubmit={submitLogin} className="space-y-5">
            <ChampEmail value={email} onChange={setEmail} />
            <ChampMotDePasse label="Mot de passe" value={password} onChange={setPassword} />
            <Erreur>{error}</Erreur>
            <Button type="submit" size="lg" className="w-full" loading={loading}>{loading ? 'Connexion…' : 'Se connecter'}</Button>
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                className={LIEN}
                onClick={() => {
                  setForgotEmail(email);
                  setForgotSent(false);
                  changerMode('forgot-password');
                }}
              >
                Mot de passe oublié
              </button>
              {/* Une boutique déjà ouverte n'a plus rien à activer. */}
              {boutiqueActivee !== true && (
                <button type="button" className={LIEN} onClick={() => changerMode('activation')}>Première ouverture de la boutique</button>
              )}
            </div>
          </form>
        )}

        {mode === 'forgot-password' &&
          (forgotSent ? (
            <div role="status" className="rounded-lg bg-success-soft px-4 py-3 text-base text-success">
              {infoMessage || 'Si cette adresse est celle du compte principal, un lien vient de lui être envoyé.'}
            </div>
          ) : (
            <form onSubmit={handleSendResetEmail} className="space-y-5">
              <ChampEmail value={forgotEmail} onChange={setForgotEmail} aide="Le propriétaire de la boutique reçoit un lien pour choisir un nouveau mot de passe." />
              <Erreur>{error}</Erreur>
              <Button type="submit" size="lg" className="w-full" loading={loading}>{loading ? 'Envoi…' : 'Recevoir le lien'}</Button>
            </form>
          ))}

        {mode === 'reset-password' && (
          <form onSubmit={handleSubmitNewPassword} className="space-y-5">
            <ChampMotDePasse label="Nouveau mot de passe" value={newPassword} onChange={setNewPassword} aide="Au moins 6 caractères." nouveau />
            <ChampMotDePasse label="Répète le mot de passe" value={newPasswordConfirm} onChange={setNewPasswordConfirm} nouveau />
            <Erreur>{error}</Erreur>
            <Button type="submit" size="lg" className="w-full" loading={loading}>{loading ? 'Enregistrement…' : 'Enregistrer'}</Button>
          </form>
        )}

        {mode === 'activation' && activationStep === 'form' && (
          <form onSubmit={handleInitiateActivation} className="space-y-5">
            <Champ label="Ton nom">
              {(id) => <input id={id} required autoComplete="name" value={nom} onChange={(e) => setNom(e.target.value)} className={CHAMP} />}
            </Champ>
            <ChampEmail value={email} onChange={setEmail} aide="Un code de vérification y sera envoyé." />
            <ChampMotDePasse label="Mot de passe" value={password} onChange={setPassword} aide="Au moins 6 caractères." nouveau />
            {avecCle ? (
              <Champ label="Clé de licence">
                {(id) => (
                  <input
                    id={id}
                    required
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    value={cle}
                    onChange={(e) => setCle(e.target.value)}
                    placeholder="IVTE-0365-XXXXXXXX-XXXXXXXX"
                    className={`${CHAMP} uppercase placeholder:normal-case`}
                  />
                )}
              </Champ>
            ) : (
              <p className="text-sm text-ink-muted">Tu commences par 7 jours d'essai gratuit.</p>
            )}
            <Erreur>{error}</Erreur>
            <Button type="submit" size="lg" className="w-full" loading={loading}>{loading ? 'Envoi du code…' : 'Continuer'}</Button>
            <div className="text-center">
              <button type="button" className={LIEN} onClick={() => setAvecCle((v) => !v)}>
                {avecCle ? "Commencer par l'essai gratuit" : "J'ai une clé de licence"}
              </button>
            </div>
          </form>
        )}

        {mode === 'activation' && activationStep === 'otp' && (
          <form onSubmit={handleVerifyOtpAndCreate} className="space-y-5">
            <p className="text-base text-ink-muted">
              Écris le code envoyé à <strong className="break-all font-semibold text-ink">{email}</strong>.
            </p>
            <Champ label="Code reçu">
              {(id) => (
                <input
                  id={id}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  // Pas de longueur fixe : Supabase n'envoie pas toujours 6 chiffres pile.
                  maxLength={12}
                  required
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  className="champ-saisie h-14 w-full rounded-lg px-4 text-center !text-2xl font-semibold tracking-[0.3em]"
                />
              )}
            </Champ>
            <Erreur>{error}</Erreur>
            {infoMessage && !error && <p role="status" className="text-sm text-ink-muted">{infoMessage}</p>}
            <Button type="submit" size="lg" className="w-full" loading={loading} disabled={otpCode.length < 6}>
              {loading ? 'Vérification…' : 'Ouvrir ma boutique'}
            </Button>
            <div className="flex items-center justify-between gap-4">
              <button type="button" className={LIEN} onClick={() => { setError(''); setActivationStep('form'); }}>Modifier mes informations</button>
              <button type="button" className={LIEN} onClick={handleResendOtp} disabled={resendCooldown > 0 || loading}>
                {resendCooldown > 0 ? `Renvoyer (${resendCooldown} s)` : 'Renvoyer le code'}
              </button>
            </div>
          </form>
        )}

        {mode !== 'create-boutique' && mode !== 'login' && (
          <div className="mt-2 text-center">
            <button type="button" className={LIEN} onClick={() => changerMode('login')}>Retour à la connexion</button>
          </div>
        )}
      </div>

      <footer className="mt-auto flex flex-wrap items-center justify-center gap-x-5 pt-8 sm:mt-0 sm:pt-6">
        {modeInstallation && !isPlatformLandingHost() && (
          <button type="button" className={PIED} onClick={() => setInstallation(true)}>Installer l'application</button>
        )}
        {whatsappUrl && <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={`${PIED} inline-flex items-center`}>Contact</a>}
        <button type="button" className={PIED} onClick={() => setShowHelp(true)}>Aide</button>
        <button type="button" className={PIED} onClick={() => setShowTerms(true)}>Conditions d'utilisation</button>
      </footer>

      <MarcheInstallation isOpen={installation} onClose={() => setInstallation(false)} />
      <TermsModal isOpen={showTerms} onClose={() => setShowTerms(false)} />
      <HelpGuideModal isOpen={showHelp} onClose={() => setShowHelp(false)} />
    </div>
  );
};
