'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useSyncExternalStore,
  ReactNode,
} from 'react';
import { Download, Share, PlusSquare, WifiOff, X, Smartphone } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface PwaContextValue {
  isOnline: boolean;
  isStandalone: boolean;
  isIOS: boolean;
  canInstall: boolean;
  promptInstall: () => Promise<void>;
}

const PwaContext = createContext<PwaContextValue>({
  isOnline: true,
  isStandalone: false,
  isIOS: false,
  canInstall: false,
  promptInstall: async () => {},
});

export function usePwa() {
  return useContext(PwaContext);
}

const DISMISS_STORAGE_KEY = 'fincontrol-pwa-banner-dismissed';

function subscribeOnline(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function subscribeStandalone(callback: () => void) {
  const mq = window.matchMedia('(display-mode: standalone)');
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}

function getStandaloneSnapshot() {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || Boolean(nav.standalone);
}

function subscribeNoop() {
  return () => {};
}

function getIsIosSnapshot() {
  const ua = navigator.userAgent;
  const isIosDevice = /iPad|iPhone|iPod/.test(ua);
  const isIpadOs = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return (isIosDevice || isIpadOs) && !('MSStream' in window);
}

function getIsIosNonSafariSnapshot() {
  const ua = navigator.userAgent;
  return /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

function getBannerDismissedSnapshot() {
  try {
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const isOnline = useSyncExternalStore(subscribeOnline, getOnlineSnapshot, () => true);
  const isStandalone = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneSnapshot,
    () => false
  );
  const isIOS = useSyncExternalStore(subscribeNoop, getIsIosSnapshot, () => false);
  const isIosNonSafari = useSyncExternalStore(
    subscribeNoop,
    getIsIosNonSafariSnapshot,
    () => false
  );
  const initialDismissed = useSyncExternalStore(
    subscribeNoop,
    getBannerDismissedSnapshot,
    () => true
  );

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .catch((err) => {
          console.error('Erro ao registrar Service Worker:', err);
        });
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setShowIosGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors in private browsing
    }
  }, []);

  const promptInstall = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
      return;
    }
    if (isIOS && !isStandalone) {
      setShowIosGuide(true);
    }
  }, [deferredPrompt, isIOS, isStandalone]);

  const canInstall = !isStandalone && (deferredPrompt !== null || isIOS);
  const showInstallBanner =
    !isStandalone && !bannerDismissed && !initialDismissed && (deferredPrompt !== null || isIOS);

  return (
    <PwaContext.Provider
      value={{
        isOnline,
        isStandalone,
        isIOS,
        canInstall,
        promptInstall,
      }}
    >
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2 rounded-full bg-amber-500/15 border border-amber-500/30 backdrop-blur-md text-amber-200 text-xs font-medium shadow-lg"
        >
          <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Sem conexão com a internet</span>
        </div>
      )}

      {children}

      {showInstallBanner && (
        <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 left-4 sm:left-auto sm:w-80 z-40 bg-zinc-900/95 border border-zinc-800 backdrop-blur-xl rounded-2xl p-4 shadow-2xl shadow-black/60 animate-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 flex items-center justify-center shrink-0 shadow-md shadow-indigo-950/50">
              <Smartphone className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-zinc-100">
                  {isIOS && !deferredPrompt ? 'Instalar no iPhone' : 'Instalar FinControl'}
                </p>
                <button
                  type="button"
                  onClick={dismissBanner}
                  aria-label="Fechar aviso de instalação"
                  className="text-zinc-500 hover:text-zinc-200 p-0.5 rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                {isIOS && !deferredPrompt
                  ? 'Adicione o FinControl à Tela de Início para usar em tela cheia como aplicativo.'
                  : 'Acesse suas finanças direto da tela inicial com experiência de aplicativo.'}
              </p>
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={promptInstall}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isIOS && !deferredPrompt ? 'Como instalar' : 'Instalar App'}
                </button>
                <button
                  type="button"
                  onClick={dismissBanner}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  Depois
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showIosGuide && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
          <div
            onClick={() => setShowIosGuide(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
          />
          <div className="relative z-10 w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-400 flex items-center justify-center">
                  <Smartphone className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-100">Instalar no iPhone/iPad</h3>
                  <p className="text-[11px] text-zinc-400">Adicione o FinControl à Tela de Início</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label="Fechar instruções"
                className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIosNonSafari && (
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200 leading-relaxed">
                Para melhor compatibilidade no iOS, abra este endereço no <strong>Safari</strong> caso a opção abaixo não apareça no seu navegador atual.
              </div>
            )}

            <ol className="space-y-3 text-xs text-zinc-300">
              <li className="flex items-center gap-3 p-3 rounded-2xl bg-zinc-950/70 border border-zinc-800/80">
                <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <span className="flex items-center gap-1.5 flex-wrap">
                  Toque no botão <Share className="w-4 h-4 text-indigo-400 inline" />{' '}
                  <strong>Compartilhar</strong> na barra inferior ou superior do navegador.
                </span>
              </li>
              <li className="flex items-center gap-3 p-3 rounded-2xl bg-zinc-950/70 border border-zinc-800/80">
                <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-400 font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="flex items-center gap-1.5 flex-wrap">
                  Role para baixo e toque em{' '}
                  <PlusSquare className="w-4 h-4 text-indigo-400 inline" />{' '}
                  <strong>Adicionar à Tela de Início</strong>.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </PwaContext.Provider>
  );
}
