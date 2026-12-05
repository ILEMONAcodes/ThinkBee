"use client";

import { Microphone, Stop } from "@phosphor-icons/react/dist/ssr";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

interface BrowserRecognition {
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function browserRecognition() {
  if (typeof window === "undefined") return;
  const browser = window as Window & {
    SpeechRecognition?: new () => BrowserRecognition;
    webkitSpeechRecognition?: new () => BrowserRecognition;
  };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

export function DictationButton({ active, disabled, onActive, onTranscript }: {
  active: boolean;
  disabled: boolean;
  onActive: (active: boolean) => void;
  onTranscript: (text: string) => void;
}) {
  const t = useTranslations("Assistant");
  const recognition = useRef<BrowserRecognition | null>(null);
  const transcript = useRef(onTranscript);
  const [failed, setFailed] = useState(false);
  useEffect(() => { transcript.current = onTranscript; }, [onTranscript]);
  useEffect(() => () => {
    const current = recognition.current;
    if (!current) return;
    current.onresult = current.onerror = current.onend = null;
    current.abort();
  }, []);

  const Recognition = browserRecognition();
  if (!Recognition) return null;
  function toggle() {
    if (recognition.current) {
      recognition.current.stop();
      return;
    }
    if (!Recognition) return;
    const current = new Recognition();
    const finish = () => {
      if (recognition.current !== current) return;
      recognition.current = null;
      onActive(false);
    };
    current.lang = "en-NG";
    current.onend = finish;
    current.onerror = () => { setFailed(true); finish(); };
    current.onresult = event => {
      if (recognition.current === current) {
        transcript.current(Array.from(event.results, result => result[0].transcript).join(" "));
      }
    };
    setFailed(false);
    recognition.current = current;
    try { current.start(); onActive(true); }
    catch { setFailed(true); finish(); }
  }

  return (
    <>
      <button type="button" aria-pressed={active} aria-label={t("dictate")} title={t("dictate")} disabled={disabled}
        onClick={toggle} className="assistant-tool">
        {active ? <Stop size={21} aria-hidden /> : <Microphone size={21} aria-hidden />}
      </button>
      {active || failed ? <p role="status" className="order-last basis-full px-2 text-sm text-subtle">{t(active ? "listening" : "dictationFailed")}</p> : null}
    </>
  );
}
