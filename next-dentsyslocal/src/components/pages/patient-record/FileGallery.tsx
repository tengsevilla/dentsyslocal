"use client";

import { useState } from "react";
import { FileText, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { AuthImage } from "@/components/common/AuthImage";
import { usePatientFiles } from "@/hooks/api/usePatientFiles";
import { apiBlob } from "@/lib/api/apiClient";
import {
  deleteFile,
  filePath,
  formatBytes,
  uploadFile,
  type FileKind,
  type PatientFile,
} from "@/lib/api/files";
import { explainError } from "@/lib/errors";
import { formatDate } from "@/lib/format";

const MAX_BYTES = 20 * 1024 * 1024;

export function FileGallery({ patientId }: { patientId: number }) {
  const { xrays, docs, isLoading, error, mutate } = usePatientFiles(patientId);
  const [uploading, setUploading] = useState<FileKind | null>(null);
  const [open, setOpen] = useState<PatientFile | null>(null);

  async function handleUpload(file: File | null, kind: FileKind) {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      toast.error(
        `That file is ${formatBytes(file.size)}, which is too big. The most that can be added at once is 20 MB.`,
      );
      return;
    }

    setUploading(kind);
    try {
      await uploadFile(patientId, file, kind);
      await mutate();
      toast.success(
        kind === "xray"
          ? "The x-ray was added to this patient's record."
          : "The document was added to this patient's record.",
      );
    } catch (err) {
      toast.error(explainError(err));
    } finally {
      setUploading(null);
    }
  }

  async function handleDelete(file: PatientFile) {
    try {
      await deleteFile(file.id);
      await mutate();
      toast.success(`“${file.original_name}” was removed.`);
    } catch (err) {
      toast.error(explainError(err));
    }
  }

  /** PDFs cannot render in an <img>, so they open in a new tab from a blob. */
  async function openDocument(file: PatientFile) {
    try {
      const blob = await apiBlob(filePath(file.id));
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener");
      // Give the new tab time to claim the blob before releasing it.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      toast.error(explainError(err));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">X-rays and scanned papers</CardTitle>
      </CardHeader>

      <CardContent className="space-y-6">
        {error ? (
          <p role="alert" className="text-base text-destructive">
            The files could not be loaded. {explainError(error)}
          </p>
        ) : null}

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-medium">X-rays ({xrays.length})</h3>
            <UploadButton
              label="Add an x-ray"
              accept="image/jpeg,image/png,image/webp"
              busy={uploading === "xray"}
              onPick={(file) => handleUpload(file, "xray")}
            />
          </div>

          {isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Skeleton className="aspect-square" />
              <Skeleton className="aspect-square" />
            </div>
          ) : xrays.length === 0 ? (
            <p className="text-base text-muted-foreground">
              No x-rays have been added for this patient yet.
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {xrays.map((file) => (
                <li key={file.id} className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setOpen(file)}
                    className="block w-full overflow-hidden rounded-lg border transition-colors hover:border-ring"
                  >
                    {/* Thumbnail only — a panoramic x-ray is 3–8 MB and six of
                        them at full size make this page unusable on wifi. */}
                    <AuthImage
                      fileId={file.id}
                      thumb
                      alt={`X-ray added on ${formatDate(file.created_at)}`}
                      className="aspect-square w-full object-cover"
                    />
                    <span className="sr-only">Open this x-ray larger</span>
                  </button>
                  <p className="truncate text-sm text-muted-foreground">
                    {formatDate(file.created_at)} · {formatBytes(file.size_bytes)}
                  </p>
                  <Button
                    variant="ghost"
                    className="h-10 w-full gap-2 px-2 text-sm text-destructive"
                    onClick={() => handleDelete(file)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-medium">
              Scanned papers ({docs.length})
            </h3>
            <UploadButton
              label="Add a scanned paper"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              busy={uploading === "doc"}
              onPick={(file) => handleUpload(file, "doc")}
            />
          </div>

          {docs.length === 0 && !isLoading ? (
            <p className="text-base text-muted-foreground">
              No consent forms, referrals or lab slips have been added yet.
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {docs.map((file) => (
                <li key={file.id} className="flex flex-wrap items-center gap-3 p-3">
                  <FileText
                    className="size-5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base">
                      {file.original_name}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {formatDate(file.created_at)} · {formatBytes(file.size_bytes)}
                    </span>
                  </span>
                  <Button
                    variant="outline"
                    className="h-11 px-4 text-base"
                    onClick={() => openDocument(file)}
                  >
                    Open
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-11 gap-2 px-3 text-base text-destructive"
                    onClick={() => handleDelete(file)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </CardContent>

      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate text-xl">
              {open?.original_name}
            </DialogTitle>
            <DialogDescription className="text-base">
              {open
                ? `Added on ${formatDate(open.created_at)} · ${formatBytes(open.size_bytes)}`
                : null}
            </DialogDescription>
          </DialogHeader>
          {open ? (
            // Full resolution, fetched only now that one image is actually open.
            <AuthImage
              fileId={open.id}
              thumb={false}
              alt={open.original_name}
              className="max-h-[70vh] w-full object-contain"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function UploadButton({
  label,
  accept,
  busy,
  onPick,
}: {
  label: string;
  accept: string;
  busy: boolean;
  onPick: (file: File | null) => void;
}) {
  return (
    <Button asChild variant="outline" className="h-11 cursor-pointer gap-2 px-4 text-base">
      <label>
        {busy ? (
          <Loader2 className="size-5 animate-spin" aria-hidden />
        ) : (
          <Upload className="size-5" aria-hidden />
        )}
        {busy ? "Adding…" : label}
        <input
          type="file"
          accept={accept}
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            onPick(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
      </label>
    </Button>
  );
}
