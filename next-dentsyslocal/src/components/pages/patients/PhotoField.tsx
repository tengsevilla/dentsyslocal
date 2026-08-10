"use client";

import { useEffect, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthImage } from "@/components/common/AuthImage";
import { formatBytes } from "@/lib/api/files";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/**
 * Patient photo — one per patient. The existing photo comes back through the
 * authenticated file route; a newly picked one previews from a local object URL
 * so the staff member sees it before the record is saved.
 */
export function PhotoField({
  existingFileId,
  file,
  onFileChange,
}: {
  existingFileId: number | null;
  file: File | null;
  onFileChange: (file: File | null) => void;
}) {
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Read to a data URL in the reader's callback rather than creating an object
  // URL up front: it keeps the preview state tied to the exact File it came
  // from, so clearing the picker clears the preview without a reset effect.
  useEffect(() => {
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => setPreview({ file, url: String(reader.result) });
    reader.readAsDataURL(file);

    return () => reader.abort();
  }, [file]);

  const previewUrl = preview && preview.file === file ? preview.url : null;

  function handlePick(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] ?? null;
    setError(null);

    if (picked && picked.size > MAX_PHOTO_BYTES) {
      setError(
        `That photo is ${formatBytes(picked.size)}, which is too big. Please choose one under 5 MB.`,
      );
      event.target.value = "";
      return;
    }

    onFileChange(picked);
  }

  return (
    <div className="flex items-center gap-5">
      <div className="size-28 shrink-0 overflow-hidden rounded-xl border bg-muted">
        {previewUrl ? (
          // Local preview of a file that has not been uploaded yet.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt="Selected photo" className="size-full object-cover" />
        ) : existingFileId ? (
          <AuthImage
            fileId={existingFileId}
            alt="Patient photo"
            className="size-full object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <Camera className="size-8" />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="h-12 cursor-pointer px-4 text-base">
            <label>
              {existingFileId || file ? "Change the photo" : "Add a photo"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={handlePick}
              />
            </label>
          </Button>
          {file ? (
            <Button
              type="button"
              variant="ghost"
              className="h-12 gap-2 px-4 text-base"
              onClick={() => onFileChange(null)}
            >
              <Trash2 className="size-4" aria-hidden />
              Use no photo
            </Button>
          ) : null}
        </div>
        <p className="text-base text-muted-foreground">
          {file
            ? `${file.name} · ${formatBytes(file.size)}`
            : "A photo from a phone is fine. It must be under 5 MB."}
        </p>
        {error ? (
          <p role="alert" className="text-base font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
