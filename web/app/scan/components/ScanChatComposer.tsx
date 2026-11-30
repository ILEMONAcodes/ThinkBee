"use client";

import { useState, type FormEvent } from "react";
import { Image as ImageIcon, PaperPlane, X } from "@phosphor-icons/react/dist/ssr";
import { useTranslations } from "next-intl";

import { BrandMark } from "@/components/ui/brand-mark";

interface ScanChatComposerProps {
  placeholder?: string;
  newMessage: string;
  attachedImages: File[];
  isSending: boolean;
  onMessageChange: (message: string) => void;
  onImagesChange: (images: File[]) => void;
  onSend: (event: FormEvent) => void;
}

export function ScanChatComposer({
  newMessage, attachedImages, isSending, onMessageChange, onImagesChange, onSend, placeholder,
}: ScanChatComposerProps) {
  const t = useTranslations("Scan");
  const [showAttachMenu, setShowAttachMenu] = useState(false);

  const handleFileSelect = (files: FileList) => {
    const validFiles: File[] = [];
    for (const file of Array.from(files)) {
      if (file.type.startsWith("image/") && file.size <= 10 * 1024 * 1024) {
        validFiles.push(file);
      }
    }
    if (validFiles.length > 0) {
      onImagesChange([...attachedImages, ...validFiles].slice(0, 3));
    }
    setShowAttachMenu(false);
  };

  return (
    <form onSubmit={onSend} className="scan-chat-composer border-t border-line bg-raised">
      {/* Attached Images Preview */}
      {attachedImages.length > 0 && (
        <div className="flex gap-2 mb-3 overflow-x-auto pb-2">
          {attachedImages.map((file, idx) => (
            <div key={idx} className="relative flex-shrink-0 size-16 rounded-lg overflow-hidden border border-line">
              <img src={URL.createObjectURL(file)} alt="" className="size-full object-cover" />
              <button
                type="button"
                onClick={() => onImagesChange(attachedImages.filter((_, i) => i !== idx))}
                className="absolute top-1 right-1 size-6 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
                aria-label={t("remove")}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="scan-chat-input-row">
        <button
          type="button"
          onClick={() => setShowAttachMenu(!showAttachMenu)}
          className="shrink-0 size-12 rounded-full border border-line bg-raised flex items-center justify-center text-subtle hover:bg-sunken hover:text-text transition-colors"
          aria-label={t("attachImage")}
          aria-expanded={showAttachMenu}
        >
          <ImageIcon size={22} aria-hidden="true" />
        </button>
        <input
          type="text"
          maxLength={4000}
          value={newMessage}
          onChange={(e) => onMessageChange(e.target.value)}
          placeholder={placeholder || t("messagePlaceholder")}
          aria-label={placeholder || t("messagePlaceholder")}
          className="w-full min-w-0 min-h-12 rounded-pill border border-line bg-sunken px-4 py-2 text-text placeholder:text-muted focus:border-link focus:outline-none"
          disabled={isSending}
          autoComplete="off"
        />
        <button
          type="submit"
          disabled={(!newMessage.trim() && attachedImages.length === 0) || isSending}
          className="shrink-0 size-12 rounded-full bg-accent flex items-center justify-center text-on-accent hover:bg-accent-press disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label={t("send")}
        >
          <PaperPlane size={20} weight="fill" />
        </button>
      </div>

      {/* Attach Menu */}
      {showAttachMenu && (
        <div className="mt-3 flex flex-wrap gap-2">
          <label className="inline-flex min-h-12 items-center gap-2 rounded-pill border border-line bg-raised px-3 py-1 text-sm text-text hover:bg-sunken cursor-pointer">
            <BrandMark kind="short" width={22} />
            {t("attachPhoto")}
            <input
              type="file"
              accept="image/*"
              multiple
              capture="environment"
              onChange={(e) => e.target.files && handleFileSelect(e.target.files)}
              className="sr-only"
            />
          </label>
          <button
            type="button"
            onClick={() => setShowAttachMenu(false)}
            className="inline-flex min-h-12 items-center gap-2 rounded-pill border border-line bg-raised px-3 py-1 text-sm text-text hover:bg-sunken"
          >
            {t("cancel")}
          </button>
        </div>
      )}
    </form>
  );
}
