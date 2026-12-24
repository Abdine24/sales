import React, { useEffect, useRef, useState } from 'react';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { CHAMP, Champ } from './ui/Champ';
import { playScanBeep } from '../utils/barcode';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
  title?: string;
}

interface Detecteur {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue?: string }[]>;
}

// Lecture d'un code-barres par la caméra : disponible sur Android (Chrome, Samsung Internet),
// absente de l'iPhone et de la plupart des ordinateurs. Là, on ne montre pas une caméra qui ne
// lirait rien : le code se tape, ou se lit avec une douchette.
const lireDetecteur = (): Detecteur | null => {
  const Classe = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detecteur }).BarcodeDetector;
  if (!Classe || !navigator.mediaDevices?.getUserMedia) return null;
  try {
    return new Classe({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'] });
  } catch {
    return null;
  }
};

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({ isOpen, onClose, onScan, title = 'Scanner un code-barres' }) => (
  <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="sm">
    <Scanner onClose={onClose} onScan={onScan} />
  </Modal>
);

const Scanner: React.FC<Pick<BarcodeScannerModalProps, 'onClose' | 'onScan'>> = ({ onClose, onScan }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [detecteur] = useState(lireDetecteur);
  const [cameraRefusee, setCameraRefusee] = useState(false);
  const [code, setCode] = useState('');

  const lu = useRef((_code: string) => {});
  lu.current = (valeur) => {
    playScanBeep(true);
    onClose();
    onScan(valeur);
  };

  useEffect(() => {
    if (!detecteur) return;
    let actif = true;
    let flux: MediaStream | null = null;
    let minuterie = 0;

    const chercher = async () => {
      const video = videoRef.current;
      if (!actif) return;
      if (video && video.readyState >= video.HAVE_ENOUGH_DATA) {
        const [premier] = await detecteur.detect(video).catch(() => []);
        const valeur = premier?.rawValue?.trim();
        if (valeur && actif) {
          actif = false;
          lu.current(valeur);
          return;
        }
      }
      minuterie = window.setTimeout(chercher, 120);
    };

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then(async (nouveau) => {
        flux = nouveau;
        if (!actif || !videoRef.current) return nouveau.getTracks().forEach((t) => t.stop());
        videoRef.current.srcObject = nouveau;
        await videoRef.current.play().catch(() => {});
        chercher();
      })
      .catch(() => actif && setCameraRefusee(true));

    return () => {
      actif = false;
      window.clearTimeout(minuterie);
      flux?.getTracks().forEach((t) => t.stop());
    };
  }, [detecteur]);

  const camera = detecteur && !cameraRefusee;

  return (
    <div className="space-y-5">
      {camera ? (
        <div>
          <video ref={videoRef} playsInline muted autoPlay className="aspect-[4/3] w-full rounded-xl bg-black object-cover" />
          <p className="mt-2 text-sm text-ink-muted">Place le code-barres devant la caméra.</p>
        </div>
      ) : (
        <p className="text-base text-ink-muted">
          {cameraRefusee
            ? "L'accès à la caméra est refusé. Autorise-la dans les réglages du navigateur, ou tape le code."
            : 'Cet appareil ne sait pas lire un code-barres avec la caméra. Tape le code, ou utilise une douchette.'}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.trim()) lu.current(code.trim());
        }}
        className="flex items-end gap-2"
      >
        <div className="min-w-0 flex-1">
          <Champ label={camera ? 'Ou tape le code' : 'Code-barres'}>
            {(id) => (
              <input
                id={id}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                enterKeyHint="done"
                data-focus-initial={!camera || undefined}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={CHAMP}
              />
            )}
          </Champ>
        </div>
        <Button type="submit" size="lg" className="!min-h-12 md:!min-h-11" disabled={!code.trim()}>Valider</Button>
      </form>
    </div>
  );
};
