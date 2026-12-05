"use client";

import { Camera, Image as ImageIcon, PaperPlaneRight, X } from "@phosphor-icons/react/dist/ssr";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { DictationButton } from "./dictation-button";

const maxPhotos = 3;
const maxPhotoBytes = 10 * 1024 * 1024;
const maxMessageLength = 4000;

function AttachmentPreview({ file, disabled, remove }: { file: File; disabled: boolean; remove: () => void }) {
  const t = useTranslations("Scan");
  const preview = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const image = preview.current;
    if (!image) return;
    const url = URL.createObjectURL(file);
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <li className="relative size-20 shrink-0 overflow-hidden rounded-md border border-line bg-raised">
      {/* Browser-only object URL for a private, unsent photo. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={preview} alt={file.name} className="size-full object-cover" />
      <button type="button" disabled={disabled} onClick={remove} aria-label={t("remove")}
        className="absolute end-0 top-0 grid size-12 place-items-center rounded-bl-md bg-forest-950/80 text-forest-50">
        <X size={18} aria-hidden />
      </button>
    </li>
  );
}

export function ConversationComposer({ input, placeholder, message, files, disabled, online, dictation, onMessage, onFiles, onSend }: {
  input: RefObject<HTMLTextAreaElement | null>;
  placeholder: string;
  message: string;
  files: File[];
  disabled: boolean;
  online: boolean;
  dictation: boolean;
  onMessage: (text: string) => void;
  onFiles: (files: File[]) => void;
  onSend: (event: FormEvent) => void;
}) {
  const t = useTranslations("Assistant");
  const scan = useTranslations("Scan");
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<"photoSize" | "photoLimit">();
  const [dictating, setDictating] = useState(false);
  const blocked = disabled || dictating;
  const ready = !blocked && (!!message.trim() || files.length > 0);

  function addPhotos(list: FileList | null) {
    if (!list?.length) return;
    const picked = Array.from(list);
    const valid = picked.filter(file => file.type.startsWith("image/") && file.size <= maxPhotoBytes);
    setFileError(valid.length < picked.length ? "photoSize" : files.length + valid.length > maxPhotos ? "photoLimit" : undefined);
    if (valid.length) onFiles([...files, ...valid].slice(0, maxPhotos));
  }

  return (
    <form className="assistant-composer" onSubmit={event => {
      if (ready) { setFileError(undefined); onSend(event); }
      else event.preventDefault();
    }}>
      {files.length ? <ul className="mb-2 flex gap-2 overflow-x-auto p-1">
        {files.map((file, index) => <AttachmentPreview key={`${file.name}-${file.lastModified}-${index}`} file={file} disabled={blocked} remove={() => {
          setFileError(undefined);
          onFiles(files.filter((_, position) => position !== index));
        }} />)}
      </ul> : null}
      {fileError ? <p role="alert" className="px-2 py-1 text-sm text-subtle">{t(fileError, { count: maxPhotos })}</p> : null}
      <textarea
        ref={input}
        rows={2}
        maxLength={maxMessageLength}
        aria-label={placeholder}
        placeholder={placeholder}
        value={message}
        disabled={blocked}
        onChange={event => onMessage(event.target.value)}
        className="min-h-12 w-full resize-none rounded-md bg-transparent px-2 py-2 text-base placeholder:text-muted"
      />
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" className="assistant-tool" aria-label={t("gallery")} title={t("gallery")} disabled={disabled}
          onClick={() => gallery.current?.click()}><ImageIcon size={23} aria-hidden /></button>
        <button type="button" className="assistant-tool" aria-label={t("camera")} title={t("camera")} disabled={disabled}
          onClick={() => camera.current?.click()}><Camera size={23} aria-hidden /></button>
        <span className="flex-1" />
        {dictation ? <DictationButton active={dictating} disabled={disabled || (!online && !dictating)} onActive={setDictating}
          onTranscript={text => onMessage([message.trimEnd(), text].filter(Boolean).join(" ").slice(0, maxMessageLength))} /> : null}
        <button type="submit" aria-label={scan("send")} title={scan("send")} disabled={!ready}
          className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-on-accent hover:bg-accent-press disabled:opacity-50">
          <PaperPlaneRight size={22} aria-hidden />
        </button>
      </div>
      <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={event => { addPhotos(event.target.files); event.target.value = ""; }} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={event => { addPhotos(event.target.files); event.target.value = ""; }} />
    </form>
  );
}
