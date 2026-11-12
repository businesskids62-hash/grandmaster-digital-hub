import React, { useState, useEffect } from "react";
import { Smartphone, Apple, Download, QrCode, Share2, Plus, Chrome, CheckCircle } from "lucide-react";

function useInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isSafari, setIsSafari] = useState(false);

  useEffect(() => {
    // Detect platform
    const ua = navigator.userAgent;
    const ios = /iP(hone|ad|od)/.test(ua);
    const android = /Android/.test(ua);
    const safari = ios && /Safari/.test(ua) && !/CriOS/.test(ua);

    setIsIos(ios);
    setIsAndroid(android);
    setIsSafari(safari);

    // Check if already installed
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    // Android install prompt
    const handler = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (outcome === 'accepted') setIsInstalled(true);
    return outcome === 'accepted';
  };

  return { deferredPrompt, isInstalled, isIos, isAndroid, isSafari, install };
}

// Simple QR Code using Google Charts API fallback
function QRCodeDisplay({ url }) {
  const [qrSrc, setQrSrc] = useState(null);

  useEffect(() => {
    setQrSrc(`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(url)}&bgcolor=0b1220&color=f5bc4b&format=svg`);
  }, [url]);

  if (!qrSrc) return <div className="w-48 h-48 bg-white/10 rounded-xl animate-pulse" />;

  return (
    <div className="bg-white p-3 rounded-xl inline-block">
      <img
        src={qrSrc}
        alt="QR Code"
        width="168"
        height="168"
        className="block"
        onError={(e) => { e.target.style.display = 'none'; }}
      />
    </div>
  );
}

function Step({ number, text, icon: Icon }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-8 h-8 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center font-bold text-sm flex-shrink-0">
        {number}
      </div>
      <div className="pt-1 text-sm text-slate-200 flex items-center gap-2">
        {Icon && <Icon className="w-4 h-4 text-amber-400 flex-shrink-0" />}
        <span>{text}</span>
      </div>
    </div>
  );
}

export default function DownloadPage() {
  const { deferredPrompt, isInstalled, isIos, isAndroid, isSafari, install } = useInstallPrompt();
  const [installing, setInstalling] = useState(false);
  const [installed, setInstalled] = useState(false);

  const currentUrl = typeof window !== 'undefined' ? window.location.origin : 'https://grandmasterhub.com';

  const handleAndroidInstall = async () => {
    setInstalling(true);
    const success = await install();
    setInstalling(false);
    if (success) setInstalled(true);
  };

  if (isInstalled || installed) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12 text-center">
        <div className="w-20 h-20 rounded-2xl bg-emerald-500/20 flex items-center justify-center mx-auto mb-6">
          <CheckCircle className="w-10 h-10 text-emerald-400" />
        </div>
        <h1 className="text-2xl font-bold text-white mb-3">
          🎉 App Install Ho Gaya!
        </h1>
        <p className="text-slate-300 text-sm">
          Grandmaster Hub aapke home screen pe aa gaya hai. Ab bina browser ke directly khol sakte hain!
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="text-center mb-8">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-yellow-400 to-amber-600 flex items-center justify-center mx-auto mb-4">
          <Download className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-2xl font-bold text-white mb-2">
          Grandmaster Hub Download Karein
        </h1>
        <p className="text-slate-400 text-sm">
          Academy + Paper Bots — Phone pe install karein, link ki zaroorat nahi
        </p>
      </div>

      {/* iOS Safari Banner - Only show on iOS */}
      {isIos && (
        <div className="mb-6 p-4 rounded-2xl bg-blue-500/10 border border-blue-500/30">
          <div className="flex items-center gap-2 mb-3">
            <Apple className="w-5 h-5 text-blue-400" />
            <h2 className="font-bold text-blue-400">iPhone / iPad Pe Install Karein</h2>
          </div>
          <div className="space-y-3">
            <Step number="1" icon={Chrome} text="Safari browser mein yeh page khola hona chahiye" />
            <Step number="2" icon={Share2} text='Neeche Share button dabayein [⬆️] (Safari bar mein hoga)' />
            <Step number="3" icon={Plus} text='"Add to Home Screen" select karein' />
            <Step number="4" icon={CheckCircle} text='"Add" dabayein — 5 second mein install!' />
          </div>
          <div className="mt-4 p-3 rounded-xl bg-blue-500/10 border border-blue-500/20">
            <p className="text-xs text-blue-300">
              ✓ Safari browser use kar rahe hain ✓ iOS pe correctly detect kiya
            </p>
          </div>
        </div>
      )}

      {/* Android Chrome Install */}
      {!isIos && (
        <div className="mb-6 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
          <div className="flex items-center gap-2 mb-3">
            <Smartphone className="w-5 h-5 text-emerald-400" />
            <h2 className="font-bold text-emerald-400">Android Pe Install Karein</h2>
          </div>

          {deferredPrompt ? (
            <div>
              <p className="text-sm text-slate-300 mb-4">
                Chrome ne install option detect kar liya! Neeche button dabayein:
              </p>
              <button
                onClick={handleAndroidInstall}
                disabled={installing}
                className="w-full py-4 rounded-xl bg-emerald-500 text-white font-bold text-base flex items-center justify-center gap-2 hover:bg-emerald-400 transition-colors disabled:opacity-60"
              >
                {installing ? (
                  <><div className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Installing...</>
                ) : (
                  <><Download className="w-5 h-5" /> Install Karein — Android</>
                )}
              </button>
            </div>
          ) : (
            <div>
              <div className="space-y-3 mb-4">
                <Step number="1" icon={Chrome} text="Google Chrome mein yeh page kholen" />
                <Step number="2" text='Upar right corner mein 3 dots menu dabayein (⋮)' />
                <Step number="3" icon={Plus} text='"Install App" ya "Add to Home Screen" select karein' />
                <Step number="4" icon={CheckCircle} text='"Install" confirm karein — 5 second mein install!' />
              </div>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                <p className="text-xs text-amber-300">
                  💡 Agar "Install App" nahi dikh raha: Chrome latest version use karein ya yeh page Chrome mein kholen
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Two Big Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
        <a
          href={currentUrl}
          className="flex flex-col items-center gap-3 p-6 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 transition-colors text-center"
        >
          <Smartphone className="w-8 h-8 text-emerald-400" />
          <div>
            <div className="font-bold text-white text-sm">ANDROID</div>
            <div className="text-xs text-emerald-400">Chrome Me Kholo</div>
          </div>
          <div className="text-[10px] text-slate-400">Chrome → Install App → Done</div>
        </a>
        <a
          href={currentUrl}
          className="flex flex-col items-center gap-3 p-6 rounded-2xl bg-blue-500/10 border border-blue-500/30 hover:bg-blue-500/20 transition-colors text-center"
        >
          <Apple className="w-8 h-8 text-blue-400" />
          <div>
            <div className="font-bold text-white text-sm">iPHONE</div>
            <div className="text-xs text-blue-400">Safari Me Kholo</div>
          </div>
          <div className="text-[10px] text-slate-400">Safari → Share ⬆️ → Add to Home</div>
        </a>
      </div>

      {/* QR Code Section */}
      <div className="text-center p-6 rounded-2xl bg-white/5 border border-white/10">
        <div className="flex items-center justify-center gap-2 mb-4">
          <QrCode className="w-5 h-5 text-amber-400" />
          <h3 className="font-bold text-amber-400">QR Code Se Kholo</h3>
        </div>
        <p className="text-xs text-slate-400 mb-4">
          Doosre phone se scan karein ya is link pe jao:
        </p>
        <div className="flex justify-center mb-4">
          <QRCodeDisplay url={currentUrl} />
        </div>
        <code className="text-xs text-amber-400 bg-black/30 px-3 py-1 rounded-lg break-all">
          {currentUrl}
        </code>
      </div>

      {/* Features list */}
      <div className="mt-6 p-4 rounded-xl bg-white/5 border border-white/10">
        <h3 className="text-sm font-bold text-white mb-3">Hub Mein Kya Hai?</h3>
        <div className="grid grid-cols-2 gap-2">
          {[
            "📚 Academy — Roz 1 Task",
            "🤖 Grandmaster AI Dost",
            "📊 Paper Trading (REAL BANNED)",
            "🔊 Voice Messages",
            "📱 Offline Bhi Kaam Karta Hai",
            "🏆 Daily Token System",
          ].map((f, i) => (
            <div key={i} className="text-xs text-slate-300 flex items-center gap-1.5">
              <span>{f}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
