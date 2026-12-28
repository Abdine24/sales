import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Check } from 'lucide-react';
import { apiGet, apiPut } from '../services/api';
import { dateHeure } from '../utils/dates';
import { EtatVide } from './ui/EtatVide';
import { Modal } from './ui/Modal';
import { EASE_OUT } from './ui/useDialogBehavior';

interface NotificationItem {
  id: number;
  type: string;
  message: string;
  read: boolean;
  created_at: string;
}

const POLL_INTERVAL_MS = 60_000;

/** Cloche : ne montre que les messages à lire. Un message lu quitte la liste aussitôt. */
export const NotificationBell: React.FC = () => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  // Messages lus ici. Sans cette mémoire, une actualisation partie juste avant l'appui les
  // ferait réapparaître un instant.
  const lus = useRef(new Set<number>());

  const reload = useCallback(async () => {
    try {
      const liste = await apiGet<NotificationItem[]>('/notifications');
      setItems(liste.filter((item) => !item.read && !lus.current.has(item.id)));
    } catch {
      // Silencieux — une cloche qui échoue à charger ne doit pas bloquer le reste de l'app.
    }
  }, []);

  useEffect(() => {
    reload();
    const id = window.setInterval(reload, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [reload]);

  // Un appel par message affiché, et jamais « tout lu » côté serveur : un message arrivé depuis
  // la dernière actualisation disparaîtrait sans avoir été vu.
  const lire = async (ids: number[]) => {
    ids.forEach((id) => lus.current.add(id));
    setItems((prev) => prev.filter((item) => !ids.includes(item.id)));
    const reponses = await Promise.allSettled(ids.map((id) => apiPut(`/notifications/${id}/lu`, {})));
    const rates = ids.filter((_, i) => reponses[i].status === 'rejected');
    if (rates.length === 0) return;
    // Pas enregistré (réseau coupé) : le message revient, il n'est pas perdu.
    rates.forEach((id) => lus.current.delete(id));
    reload();
  };

  // Le bouton touché va disparaître : le clavier passe au message voisin, sinon à la fenêtre.
  const deplacerFocus = (bouton: HTMLElement) => {
    const ligne = bouton.closest('li');
    const voisin = (ligne?.nextElementSibling ?? ligne?.previousElementSibling)?.querySelector('button');
    (voisin ?? bouton.closest<HTMLElement>('[role="dialog"]'))?.focus({ preventScroll: true });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative touch-target flex items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink active:bg-surface-muted md:min-h-10 md:min-w-10"
        aria-label={items.length > 0 ? `Notifications (${items.length} à lire)` : 'Notifications'}
        title="Notifications"
      >
        <Bell className="h-6 w-6 md:h-5 md:w-5" />
        {items.length > 0 && (
          <span className="absolute right-0.5 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-semibold leading-none text-white">
            {items.length > 9 ? '9+' : items.length}
          </span>
        )}
      </button>

      <Modal isOpen={open} onClose={() => setOpen(false)} title="Notifications" maxWidth="sm">
        {items.length === 0 ? (
          <EtatVide titre="Aucun message à lire" />
        ) : (
          <>
            {items.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
                  lire(items.map((item) => item.id));
                }}
                className="min-h-11 text-sm font-medium text-accent-ink active:opacity-60"
              >
                Tout marquer comme lu
              </button>
            )}
            <ul className="-mx-4 divide-y divide-line border-t border-line sm:-mx-6">
              <AnimatePresence initial={false}>
                {items.map((item) => (
                  <motion.li
                    key={item.id}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2, ease: EASE_OUT }}
                    className="overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        deplacerFocus(e.currentTarget);
                        lire([item.id]);
                      }}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left -outline-offset-2 active:bg-surface-muted sm:px-6"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-base font-medium leading-snug text-ink [overflow-wrap:anywhere] md:text-sm">{item.message}</span>
                        <span className="mt-0.5 block text-sm text-ink-muted">{dateHeure(item.created_at)}</span>
                      </span>
                      <span className="sr-only">Marquer comme lu</span>
                      <Check aria-hidden className="h-5 w-5 shrink-0 text-accent-ink" />
                    </button>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </>
        )}
      </Modal>
    </>
  );
};
