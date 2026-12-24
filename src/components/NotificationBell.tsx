import React, { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { apiGet, apiPut } from '../services/api';
import { dateHeure } from '../utils/dates';
import { EtatVide } from './ui/EtatVide';
import { Modal } from './ui/Modal';

interface NotificationItem {
  id: number;
  type: string;
  message: string;
  read: boolean;
  created_at: string;
}

const POLL_INTERVAL_MS = 60_000;

export const NotificationBell: React.FC = () => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);

  const reload = useCallback(async () => {
    try {
      setItems(await apiGet<NotificationItem[]>('/notifications'));
    } catch {
      // Silencieux — une cloche qui échoue à charger ne doit pas bloquer le reste de l'app.
    }
  }, []);

  useEffect(() => {
    reload();
    const id = window.setInterval(reload, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [reload]);

  const unreadCount = items.filter((item) => !item.read).length;

  const markRead = async (id: number) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, read: true } : item)));
    try {
      await apiPut(`/notifications/${id}/lu`, {});
    } catch {
      reload();
    }
  };

  const markAllRead = async () => {
    setItems((prev) => prev.map((item) => ({ ...item, read: true })));
    try {
      await apiPut('/notifications/lu-tout', {});
    } catch {
      reload();
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative touch-target flex items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink active:bg-surface-muted md:min-h-10 md:min-w-10"
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} non lues)` : 'Notifications'}
      >
        <Bell className="h-6 w-6 md:h-5 md:w-5" />
        {unreadCount > 0 && (
          <span className="absolute right-0.5 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-semibold leading-none text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      <Modal isOpen={open} onClose={() => setOpen(false)} title="Notifications" maxWidth="sm">
        {items.length === 0 ? (
          <EtatVide titre="Aucune notification" />
        ) : (
          <>
            {unreadCount > 0 && (
              <button type="button" onClick={markAllRead} className="min-h-11 text-sm font-medium text-accent-ink active:opacity-60">
                Tout marquer comme lu
              </button>
            )}
            <ul className="-mx-4 divide-y divide-line border-t border-line sm:-mx-6">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => !item.read && markRead(item.id)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left active:bg-surface-muted sm:px-6"
                  >
                    <span aria-hidden className={`mt-2 h-2 w-2 shrink-0 rounded-full ${item.read ? '' : 'bg-accent'}`} />
                    <span className="min-w-0">
                      <span className={`block text-base leading-snug md:text-sm ${item.read ? 'text-ink-muted' : 'font-medium text-ink'}`}>{item.message}</span>
                      <span className="mt-0.5 block text-sm text-ink-muted">{dateHeure(item.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Modal>
    </>
  );
};
