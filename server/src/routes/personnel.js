import { Router } from 'express';
import { requireAdmin } from '../auth.js';
import { getSupabaseAdmin } from '../supabaseAdmin.js';
import { recordUtilisateurBoutique } from '../personnelLookup.js';
import { sendEmail } from '../mailer.js';
import { escapeHtml } from '../receiptTemplate.js';

export const personnelRouter = Router();

// Notifié après CHAQUE activation réussie d'une nouvelle boutique (pas à la simple création —
// voir POST / ci-dessous) — l'exploitant de la plateforme, pas la boutique elle-même.
// Optionnel (voir mailer.js) : rien ne se passe si non configuré.
const PLATFORM_ADMIN_EMAIL = process.env.PLATFORM_ADMIN_EMAIL;

const RANDOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O/1/I

const generateIdentifiant = () => {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => RANDOM_ALPHABET[b % RANDOM_ALPHABET.length]).join('');
};

const generateUniqueIdentifiant = async (tenantPool) => {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const identifiant = generateIdentifiant();
    const { rows } = await tenantPool.query('select 1 from personnel where identifiant=$1', [identifiant]);
    if (rows.length === 0) return identifiant;
  }
  throw new Error("Impossible de générer un identifiant unique — réessaie.");
};

// La connexion se fait par e-mail : le nom d'utilisateur n'est plus demandé à personne. La
// colonne reste obligatoire et unique, elle est donc remplie à partir de l'e-mail ou du nom.
const usernameLibre = async (tenantPool, body) => {
  const base =
    String(body.username || body.email?.split('@')[0] || body.nom)
      .normalize('NFD')
      .replace(/[^a-zA-Z0-9._-]/g, '')
      .toLowerCase()
      .slice(0, 40) || 'membre';
  for (let n = 1; n < 200; n += 1) {
    const username = n === 1 ? base : `${base}${n}`;
    const { rows } = await tenantPool.query('select 1 from personnel where username=$1', [username]);
    if (rows.length === 0) return username;
  }
  return `${base}-${generateIdentifiant().toLowerCase()}`;
};

const ROLES = ['admin', 'gerant', 'caissier'];

personnelRouter.get('/', async (req, res) => {
  const { rows } = await req.tenantPool.query('select * from personnel order by nom asc');
  res.json(rows);
});

// Résout le profil métier (rôle, zone...) de l'utilisateur Supabase actuellement authentifié.
// Renvoie 404 si le jeton Supabase est valide mais qu'aucun profil local n'a encore été créé
// pour cet utilisateur (ex: compte tout juste activé). Monté à part dans index.js (GET
// /personnel/me), AVANT le contrôle d'accès du reste de /personnel, réservé aux admins.
export async function personnelMeHandler(req, res) {
  const { rows } = await req.tenantPool.query(
    'select * from personnel where supabase_user_id=$1 or (lower(email)=lower($2) and supabase_user_id is null)',
    [req.user.id, req.user.email]
  );
  if (rows.length === 0) return res.status(404).json({ error: 'Aucun profil personnel pour ce compte.' });
  // Rattrape les comptes créés avant la liaison supabase_user_id.
  if (!rows[0].supabase_user_id) {
    await req.tenantPool.query('update personnel set supabase_user_id=$1 where id=$2', [req.user.id, rows[0].id]);
    rows[0].supabase_user_id = req.user.id;
    await recordUtilisateurBoutique(req.user.id, req.boutique.id, rows[0].email);
  }
  res.json(rows[0]);
}

// Crée un profil personnel. Deux cas :
//  1. Bootstrap (principal=true) : le tout premier admin de la boutique, qui vient de créer
//     son propre compte Supabase (OTP, voir AuthGate) — supabase_user_id est déjà fourni,
//     pas de mot de passe à gérer ici. Autorisé uniquement s'il n'existe aucun principal.
//  2. Ajout d'un membre par un admin : celui-ci fixe directement le mot de passe (product
//     decision : c'est l'admin qui gère les identifiants de son équipe, pas chacun pour soi).
//     Le compte Supabase est alors créé ici, côté serveur, via la clé service_role.
personnelRouter.post('/', async (req, res) => {
  const body = req.body || {};
  if (typeof body.nom !== 'string' || !body.nom.trim() || !ROLES.includes(body.role)) {
    return res.status(400).json({ error: 'Le nom et le rôle sont obligatoires.' });
  }

  const isBootstrap = body.principal === true;
  if (isBootstrap) {
    const { rows: existing } = await req.tenantPool.query('select 1 from personnel where principal=true limit 1');
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Un administrateur principal existe déjà pour cette boutique.' });
    }
  } else if (req.callerPersonnel?.role !== 'admin') {
    // Normalement déjà refusé par access() (index.js) — gardé ici par sécurité.
    return res.status(403).json({ error: 'Réservé aux administrateurs.' });
  }

  // Bootstrap : le principal est TOUJOURS le compte qui fait la requête — jamais un identifiant
  // Supabase choisi par le client, qui permettrait de rattacher le compte de quelqu'un d'autre.
  // Même règle pour un membre ajouté par un admin : l'identifiant envoyé est ignoré et le compte
  // toujours créé ici. Sinon, un admin pouvait rattacher à sa boutique le compte d'une AUTRE
  // boutique, puis en changer le mot de passe (PUT /:id/mot-de-passe).
  let supabaseUserId = isBootstrap ? req.user.id : null;
  let createdSupabaseUser = false;
  if (!supabaseUserId) {
    if (typeof body.email !== 'string' || !body.email.includes('@') || typeof body.password !== 'string') {
      return res.status(400).json({ error: "L'adresse e-mail et le mot de passe sont obligatoires." });
    }
    if (body.password.length < 6) {
      return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });
    }
    try {
      const { data, error } = await getSupabaseAdmin().auth.admin.createUser({
        email: body.email.trim().toLowerCase(),
        password: body.password,
        email_confirm: true,
      });
      if (error) {
        // Le projet Supabase est partagé par toutes les boutiques de la plateforme (voir
        // plan multi-tenant) — l'unicité d'un email s'applique donc sur toute la plateforme,
        // pas juste cette boutique. Le message brut de Supabase ("A user with this email
        // address has already been registered") est en anglais et ne dit pas pourquoi —
        // on le remplace par un message clair, sans révéler à quelle boutique cet email
        // appartient (ce n'est pas notre information à divulguer).
        const alreadyRegistered = /already.*regist/i.test(error.message || '');
        const message = alreadyRegistered
          ? 'Cette adresse e-mail sert déjà à un autre compte. Choisis-en une autre.'
          : error.message || 'Impossible de créer le compte pour cet email.';
        return res.status(409).json({ error: message });
      }
      supabaseUserId = data.user.id;
      createdSupabaseUser = true;
    } catch (err) {
      return res.status(500).json({ error: err.message || "Échec de la création du compte." });
    }
  }

  const identifiant = await generateUniqueIdentifiant(req.tenantPool);
  const username = await usernameLibre(req.tenantPool, body);
  try {
    const { rows } = await req.tenantPool.query(
      `insert into personnel
        (identifiant, nom, username, email, supabase_user_id, role, actif, principal, zone_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       returning *`,
      [
        identifiant,
        body.nom.trim(),
        username,
        body.email ? body.email.trim().toLowerCase() : null,
        supabaseUserId,
        body.role,
        body.actif ?? true,
        body.principal ?? false,
        body.zone_id ?? null,
      ]
    );
    // Écrit la correspondance utilisateur Supabase -> boutique dans la base de contrôle, pour
    // que resolveTenant (tenantResolver.js) sache plus tard à quelle boutique cet utilisateur
    // appartient — que ce soit l'admin qui vient de faire son bootstrap, ou un employé que
    // l'admin vient d'ajouter (les deux passent par ici, avec un supabase_user_id à ce stade).
    if (supabaseUserId) {
      await recordUtilisateurBoutique(supabaseUserId, req.boutique.id, rows[0].email);
    }

    // Bootstrap réussi : la boutique est désormais réellement activée (compte admin créé et
    // vérifié par OTP, voir AuthGate.tsx) — le bon moment pour prévenir, dans l'ordre demandé :
    // d'abord l'utilisateur qui vient de créer son compte, puis l'exploitant de la plateforme.
    // Ni l'un ni l'autre email ne doit faire échouer la requête s'il ne part pas (sendEmail()
    // avale déjà ses propres erreurs, voir mailer.js).
    if (isBootstrap && rows[0].email) {
      const boutiqueUrl = `https://${req.boutique.slug}.azanga.tech/`;
      await sendEmail({
        to: rows[0].email,
        subject: 'Ta boutique iVente est prête',
        html: `<p>Bonjour ${escapeHtml(rows[0].nom)},</p>
               <p>Ta boutique <strong>${escapeHtml(req.boutique.nom)}</strong> est activée et prête à l'emploi.</p>
               <p>Adresse de connexion : <a href="${boutiqueUrl}">${boutiqueUrl}</a></p>
               <p>Tu te connectes avec cette adresse e-mail et le mot de passe que tu as choisi.</p>`,
      });
      if (PLATFORM_ADMIN_EMAIL) {
        await sendEmail({
          to: PLATFORM_ADMIN_EMAIL,
          subject: `Boutique activée : ${req.boutique.nom}`,
          html: `<p>Une boutique vient d'être activée sur iVente Pro.</p>
                 <ul>
                   <li><strong>Nom :</strong> ${escapeHtml(req.boutique.nom)}</li>
                   <li><strong>Adresse :</strong> ${boutiqueUrl}</li>
                   <li><strong>Admin :</strong> ${escapeHtml(rows[0].nom)} (${escapeHtml(rows[0].email)})</li>
                   <li><strong>Activée le :</strong> ${new Date().toLocaleString('fr-FR', { timeZone: 'UTC' })} UTC</li>
                 </ul>`,
        });
      }
    }

    res.status(201).json(rows[0]);
  } catch (err) {
    // Ne JAMAIS supprimer automatiquement le compte Supabase ici, même s'il vient d'être créé
    // dans cette même requête : un compte "orphelin" (sans ligne personnel) est un problème
    // mineur et récupérable, alors qu'une suppression a un rayon d'action qu'on ne maîtrise
    // pas totalement (ex: si supabaseUserId a été mal résolu, ça peut viser un tout autre
    // compte). Un compte orphelin se nettoie à la main via SQL si besoin.
    if (createdSupabaseUser) {
      console.error(
        `Compte Supabase ${supabaseUserId} créé mais profil personnel non enregistré (${err.message}). Nettoyage manuel à prévoir si besoin.`
      );
    }
    if (err.code === '23505') {
      return res.status(409).json({ error: "Ce nom d'utilisateur ou cet identifiant existe déjà." });
    }
    throw err;
  }
});

// L'administrateur principal est le propriétaire de la boutique : un autre administrateur ne
// doit pas pouvoir le rétrograder, le désactiver, le supprimer, ni changer son mot de passe
// (ce qui reviendrait à prendre le contrôle de la boutique). L'écran Personnel le bloquait
// déjà, mais seulement dans le navigateur.
async function loadPersonnel(req, id) {
  const { rows } = await req.tenantPool.query('select * from personnel where id=$1', [id]);
  return rows[0] || null;
}
const isSelf = (req, person) => req.callerPersonnel?.id === person.id;

// Change le mot de passe d'un membre — réservé aux admins (c'est l'admin qui gère les
// identifiants de son équipe, voir aussi POST / ci-dessus).
personnelRouter.put('/:id/mot-de-passe', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  const password = req.body?.password;
  if (typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });
  }

  const target = await loadPersonnel(req, id);
  if (!target) return res.status(404).json({ error: 'Introuvable.' });
  if (target.principal && !isSelf(req, target)) {
    return res.status(403).json({ error: "Seul l'administrateur principal peut changer son propre mot de passe." });
  }
  const rows = [target];
  if (!rows[0].supabase_user_id) {
    return res.status(409).json({ error: "Ce profil n'est rattaché à aucun compte de connexion." });
  }

  const { error } = await getSupabaseAdmin().auth.admin.updateUserById(rows[0].supabase_user_id, { password });
  if (error) return res.status(400).json({ error: error.message });
  res.json({ success: true });
});

personnelRouter.put('/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  const body = req.body || {};
  // `principal` n'est jamais modifiable ici : il n'y a qu'un principal, fixé à l'activation.
  // `email` non plus : c'est l'adresse de connexion, gérée par Supabase. La changer seulement ici
  // afficherait une adresse avec laquelle la personne ne peut pas se connecter.
  const columns = ['nom', 'username', 'role', 'actif', 'zone_id'];
  if (body.role !== undefined && !ROLES.includes(body.role)) return res.status(400).json({ error: 'Rôle inconnu.' });
  const provided = columns.filter((c) => body[c] !== undefined);
  const target = await loadPersonnel(req, id);
  if (!target) return res.status(404).json({ error: 'Introuvable.' });
  if (target.principal) {
    if ((body.role !== undefined && body.role !== 'admin') || body.actif === false) {
      return res.status(409).json({ error: "L'administrateur principal doit rester un administrateur actif." });
    }
    if (provided.length > 0 && !isSelf(req, target)) {
      return res.status(403).json({ error: "Seul l'administrateur principal peut modifier son propre profil." });
    }
  }
  if (provided.length === 0) return res.json(target);
  const setClause = provided.map((c, i) => `${c}=$${i + 1}`).join(',') + ', updated_at=now()';
  const { rows } = await req.tenantPool.query(
    `update personnel set ${setClause} where id=$${provided.length + 1} returning *`,
    [...provided.map((c) => body[c]), id]
  );
  if (rows.length === 0) return res.status(404).json({ error: 'Introuvable.' });
  res.json(rows[0]);
});

personnelRouter.delete('/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  const target = await loadPersonnel(req, id);
  if (!target) return res.status(404).json({ error: 'Introuvable.' });
  if (target.principal) {
    return res.status(409).json({ error: "L'administrateur principal ne peut pas être supprimé." });
  }
  await req.tenantPool.query('delete from personnel where id=$1', [id]);
  res.status(204).send();
});
