"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, MicOff, Volume2, X } from "lucide-react";
import { messages } from "@/lib/i18n";
import { voiceAnswerAction, type VoiceAnswer } from "@/lib/infra/actions";

const m = messages("ar");

const EXAMPLES = m.voice.examples;

// Push-to-talk only — no wake word, no audio retention. Recognition is the
// browser's Web Speech API (ar-EG) where available (Chrome/Edge); everywhere
// else the same commands work by tapping an example or typing. Answers are
// computed server-side from the real ledger; irreversible actions are never
// executed by voice alone.
export function VoiceButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [answer, setAnswer] = useState<VoiceAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [customerPresent, setCustomerPresent] = useState(false);
  const [typed, setTyped] = useState("");
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  async function ask(text: string) {
    if (!text.trim()) return;
    setTranscript(text);
    setError(null);
    try {
      const res = await voiceAnswerAction(text, customerPresent);
      setAnswer(res);
      speak(res.answer);
      if (res.navigateTo) {
        setOpen(false);
        router.push(res.navigateTo);
      }
    } catch {
      setError(m.errors.generic);
    }
  }

  function speak(text: string) {
    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "ar-EG";
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    } catch {
      // TTS unavailable — the answer is on screen regardless.
    }
  }

  function toggleListen() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => Record<string, unknown>;
      webkitSpeechRecognition?: new () => Record<string, unknown>;
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setError(m.voice.unsupported);
      return;
    }
    const rec = new Ctor() as {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      start: () => void;
      stop: () => void;
      onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
    };
    rec.lang = "ar-EG";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript;
      setListening(false);
      void ask(text);
    };
    rec.onerror = () => {
      setListening(false);
      setError(m.voice.notHeard);
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={m.voice.title}
        className="sys-voice no-print"
      >
        <Mic size={16} />
        {m.voice.talk}
      </button>

      {open ? (
        <div className="no-print fixed inset-0 z-[60] grid place-items-end bg-black/35 p-3 sm:place-items-center" role="dialog" aria-label={m.voice.title}>
          <div className="card w-full max-w-[560px] p-6">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-[18px] font-semibold">{m.voice.title}</h2>
              <button type="button" aria-label={m.common.close} onClick={() => setOpen(false)} className="text-ink3 hover:text-ink">
                <X size={22} />
              </button>
            </div>
            <p className="mb-4 text-[15px] leading-relaxed text-ink3">{m.voice.hint}</p>

            <label className="mb-4 flex min-h-12 cursor-pointer items-center gap-3 border-y border-line px-1 py-3 text-[15px] font-medium">
              <input
                type="checkbox"
                checked={customerPresent}
                onChange={(e) => setCustomerPresent(e.target.checked)}
                className="size-5 accent-[#2f6b4f]"
              />
              {m.voice.customerPresent}
            </label>

            <button
              type="button"
              onClick={toggleListen}
              className={`btn-primary w-full !min-h-16 text-[18px] ${listening ? "!border-warn !bg-warn" : ""}`}
            >
              {listening ? <MicOff size={24} /> : <Mic size={24} />}
              {listening ? m.voice.listening : m.voice.pressTalk}
            </button>

            <div className="mt-2 grid">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  className="min-h-12 border-b border-line px-1 text-start text-[16px] font-medium text-ink2 hover:text-primary-dark"
                  onClick={() => void ask(ex)}
                >
                  {ex}
                </button>
              ))}
            </div>

            <form
              className="mt-4 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void ask(typed);
                setTyped("");
              }}
            >
              <input className="field" placeholder={m.voice.typeHere} value={typed} onChange={(e) => setTyped(e.target.value)} />
              <button type="submit" className="btn-ghost shrink-0">
                {m.voice.ask}
              </button>
            </form>

            {error ? <p className="mt-4 border-s-2 border-warn px-3 py-2 text-[15px] font-semibold text-warn">{error}</p> : null}

            {transcript ? (
              <div className="mt-4 border-t border-line pt-4">
                <div className="text-[15px] font-medium text-ink3">{m.voice.heard}</div>
                <div className="text-[17px] font-semibold">{transcript}</div>
                {answer ? (
                  <>
                    <div className="mt-2 text-[15px] text-ink2">
                      {answer.explanation} · {m.voice.confidence}: {answer.confidence}
                    </div>
                    <div className="mt-3 flex items-start gap-2">
                      <p className="flex-1 text-[18px] font-bold leading-relaxed">{answer.answer}</p>
                      <button type="button" aria-label={m.voice.hearAnswer} className="btn-ghost !min-h-10 !px-3" onClick={() => speak(answer.answer)}>
                        <Volume2 size={24} />
                      </button>
                    </div>
                    {answer.formula ? <p className="mt-1.5 text-[15px] text-ink3">{answer.formula}</p> : null}
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
