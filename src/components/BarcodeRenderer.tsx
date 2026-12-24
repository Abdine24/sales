import React, { useMemo } from 'react';
import { generateBarcodeSVGString } from '../utils/barcode';

/** Code-barres dessiné à l'écran, toujours noir sur blanc : en thème sombre il serait illisible. */
export const BarcodeRenderer: React.FC<{ value: string; className?: string }> = ({ value, className = '' }) => {
  const svg = useMemo(() => generateBarcodeSVGString(value), [value]);
  return (
    <div className={`rounded-lg bg-white p-3 text-center text-black ${className}`}>
      <div aria-hidden dangerouslySetInnerHTML={{ __html: svg }} />
      <span className="mt-1 block text-xs">{value}</span>
    </div>
  );
};
