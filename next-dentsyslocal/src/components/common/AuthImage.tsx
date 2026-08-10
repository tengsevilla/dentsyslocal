"use client";

import { useEffect, useState } from "react";
import { ImageOff, Loader2 } from "lucide-react";
import { apiBlob } from "@/lib/api/apiClient";
import { filePath } from "@/lib/api/files";
import { cn } from "@/lib/utils";

type LoadState = { key: string; url: string | null; failed: boolean };

/**
 * Patient images are streamed by an authenticated route — there is no public
 * static path and no presigned URL, so the bytes only come back with an
 * `Authorization: Bearer` header on the request.
 *
 * That rules out `<img src>` and `next/image` pointing straight at the API:
 * neither can attach a header. So the blob is fetched through the same
 * credentialed client as every other call and handed to the DOM as an object
 * URL, which is revoked on unmount so a long gallery session doesn't leak.
 */
export function AuthImage({
  fileId,
  alt,
  thumb = true,
  className,
}: {
  fileId: number;
  alt: string;
  /** Galleries must stay on thumbnails — a panoramic x-ray is 3–8 MB. */
  thumb?: boolean;
  className?: string;
}) {
  const key = `${fileId}:${thumb}`;
  const [state, setState] = useState<LoadState>({ key, url: null, failed: false });

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;

    apiBlob(filePath(fileId, thumb))
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ key, url: objectUrl, failed: false });
      })
      .catch(() => {
        if (!cancelled) setState({ key, url: null, failed: true });
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [key, fileId, thumb]);

  // State left over from a previous file id reads as "still loading" rather
  // than briefly showing the wrong patient's image.
  const current = state.key === key ? state : { url: null, failed: false };

  if (current.failed) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center gap-1 bg-muted p-2 text-center text-muted-foreground",
          className,
        )}
      >
        <ImageOff className="size-6" aria-hidden />
        <span className="text-sm">Picture would not load</span>
      </div>
    );
  }

  if (!current.url) {
    return (
      <div className={cn("flex items-center justify-center bg-muted", className)}>
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Object URLs cannot go through next/image, and the bytes are already fetched.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={current.url} alt={alt} className={className} />;
}
