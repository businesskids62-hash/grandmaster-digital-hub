import { useCallback, useEffect, useRef, useState } from "react";

const Recognition =
  typeof window !== "undefined"
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;

const ttsSupported =
  typeof window !== "undefined" && "speechSynthesis" in window;

function cleanForSpeech(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " code block ")
    .replace(/[*_`#>~|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500); // Limit length for mobile
}

function pickMaleVoice(lang) {
  if (!ttsSupported) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  // Priority order: Urdu male > English male deep > any available
  const urduMale = voices.find(
    (v) => v.lang.startsWith("ur") && v.name.toLowerCase().includes("male")
  );
  if (urduMale) return urduMale;

  const urdu = voices.find((v) => v.lang.startsWith("ur"));
  if (urdu) return urdu;

  const engMale = voices.find(
    (v) =>
      v.lang.startsWith("en") &&
      (v.name.toLowerCase().includes("male") ||
        v.name.toLowerCase().includes("david") ||
        v.name.toLowerCase().includes("james") ||
        v.name.toLowerCase().includes("alex") ||
        v.name.toLowerCase().includes("daniel"))
  );
  if (engMale) return engMale;

  // Fallback: any English voice
  return voices.find((v) => v.lang.startsWith("en")) || voices[0] || null;
}

export function useVoice({ listenLang = "ur-PK", speakLang = "ur-PK" } = {}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(() => {
    try {
      return localStorage.getItem("gm_autoSpeak") !== "false";
    } catch {
      return true;
    }
  });
  const [voiceError, setVoiceError] = useState(null);
  const [safariUnlocked, setSafariUnlocked] = useState(false);
  const recRef = useRef(null);
  const voicesLoadedRef = useRef(false);

  // Detect iOS Safari
  const isIosSafari =
    typeof window !== "undefined" &&
    /iP(hone|ad|od)/.test(navigator.userAgent) &&
    /Safari/.test(navigator.userAgent) &&
    !/CriOS/.test(navigator.userAgent);

  // Load voices (async on some browsers)
  useEffect(() => {
    if (!ttsSupported) return;
    const loadVoices = () => {
      voicesLoadedRef.current = true;
    };
    window.speechSynthesis.onvoiceschanged = loadVoices;
    if (window.speechSynthesis.getVoices().length > 0) loadVoices();
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  // Persist autoSpeak preference
  useEffect(() => {
    try {
      localStorage.setItem("gm_autoSpeak", String(autoSpeak));
    } catch {}
  }, [autoSpeak]);

  const stopListening = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {}
  }, []);

  const startListening = useCallback(
    (onFinal) => {
      if (!Recognition || recRef.current) return;
      const rec = new Recognition();
      rec.lang = listenLang;
      rec.interimResults = true;
      rec.continuous = false;

      rec.onresult = (event) => {
        let interimText = "";
        let finalText = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalText += chunk;
          else interimText += chunk;
        }
        setInterim(interimText);
        if (finalText.trim()) onFinal?.(finalText.trim());
      };
      rec.onerror = () => {
        setListening(false);
        setInterim("");
        recRef.current = null;
      };
      rec.onend = () => {
        setListening(false);
        setInterim("");
        recRef.current = null;
      };

      recRef.current = rec;
      setListening(true);
      try {
        rec.start();
      } catch {
        recRef.current = null;
        setListening(false);
      }
    },
    [listenLang]
  );

  const stopSpeaking = useCallback(() => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  const unlockSafariAudio = useCallback(() => {
    if (!ttsSupported) return;
    // Speak a silent utterance to unlock iOS audio context
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
    setSafariUnlocked(true);
  }, []);

  const speak = useCallback(
    (text) => {
      if (!ttsSupported) {
        setVoiceError("Awaz Nahi Aayi - Browser Mein Support Nahi");
        return;
      }

      // iOS Safari requires user gesture unlock first
      if (isIosSafari && !safariUnlocked) {
        setVoiceError("iPhone Pe Pehle Voice ON Karein Button Dabayein");
        return;
      }

      const clean = cleanForSpeech(text);
      if (!clean) return;

      setVoiceError(null);
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(clean);

      // Try to get voices
      const voice = pickMaleVoice(speakLang);
      if (voice) utterance.voice = voice;
      utterance.lang = speakLang;
      utterance.rate = 0.85; // Slow - Dheema
      utterance.pitch = 0.9; // Deep - Gehra
      utterance.volume = 1.0;

      utterance.onstart = () => {
        setSpeaking(true);
        setVoiceError(null);
      };
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = (e) => {
        setSpeaking(false);
        if (e.error !== "interrupted") {
          setVoiceError("Awaz Nahi Aayi - Dobara Try Karo");
        }
      };

      try {
        window.speechSynthesis.speak(utterance);
        // Chrome bug workaround: resume if paused
        setTimeout(() => {
          if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        }, 100);
      } catch {
        setVoiceError("Awaz Nahi Aayi - Dobara Try Karo");
      }
    },
    [speakLang, isIosSafari, safariUnlocked]
  );

  useEffect(
    () => () => {
      try {
        recRef.current?.abort();
      } catch {}
      if (ttsSupported) window.speechSynthesis.cancel();
    },
    []
  );

  return {
    listening,
    interim,
    speaking,
    autoSpeak,
    setAutoSpeak,
    voiceError,
    setVoiceError,
    isIosSafari,
    safariUnlocked,
    unlockSafariAudio,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
    sttSupported: Boolean(Recognition),
    ttsSupported,
  };
}

export default useVoice;
