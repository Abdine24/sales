import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'blue' | 'green' | 'amber' | 'red' | 'gray';
  className?: string;
  title?: string;
}

// Étiquette d'état : un fond doux et un texte contrasté, sans bordure ni pastille.
const TEINTES = {
  blue: 'bg-accent-soft text-accent-ink',
  green: 'bg-success-soft text-success',
  amber: 'bg-warning-soft text-warning',
  red: 'bg-danger-soft text-danger',
  gray: 'bg-surface-muted text-ink-muted',
};

export const Badge: React.FC<BadgeProps> = ({ children, variant = 'gray', className = '', title }) => (
  <span
    title={title}
    className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TEINTES[variant]} ${className}`}
  >
    {children}
  </span>
);
