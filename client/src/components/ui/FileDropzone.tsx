import React, { useRef, useState } from "react";
import { FileSpreadsheet, UploadCloud, X } from "lucide-react";
import { cn } from "../../lib/utils";

export function FileDropzone({
  accept = ".xlsx,.csv",
  maxSizeMb = 5,
  label = "Upload Excel or CSV file",
  hint = "Drag and drop a file here, or click to browse",
  file,
  onFileChange,
  error,
}: {
  accept?: string;
  maxSizeMb?: number;
  label?: string;
  hint?: string;
  file?: File | null;
  onFileChange: (file: File | null) => void;
  error?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState("");

  const handleFile = (next?: File) => {
    if (!next) return;
    if (next.size > maxSizeMb * 1024 * 1024) {
      setLocalError(`File is larger than ${maxSizeMb} MB. Please upload a smaller file.`);
      return;
    }
    setLocalError("");
    onFileChange(next);
  };

  const shownError = error || localError;

  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="button"
        tabIndex={0}
        aria-label={label}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFile(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "rounded-lg border-2 border-dashed p-6 text-center cursor-pointer transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
          dragging
            ? "border-primary bg-primary-soft"
            : shownError
            ? "border-danger bg-danger-soft/40"
            : "border-border-strong bg-surface hover:bg-surface-hover hover:border-primary/60"
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="sr-only"
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleFile(e.target.files?.[0])}
        />
        <UploadCloud className="mx-auto h-7 w-7 text-primary mb-2" aria-hidden="true" />
        <p className="m-0 text-sm font-medium text-fg">{label}</p>
        <p className="m-0 mt-1 text-xs text-fg-muted">
          {hint} · {accept} · up to {maxSizeMb} MB
        </p>
      </div>

      {file && (
        <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-muted px-3 py-2 text-sm">
          <div className="flex items-center gap-2 min-w-0">
            <FileSpreadsheet className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            <span className="truncate font-medium text-fg">{file.name}</span>
            <span className="text-xs text-fg-muted tabular-nums shrink-0">
              ({(file.size / 1024).toFixed(1)} KB)
            </span>
          </div>
          <button
            type="button"
            aria-label="Remove selected file"
            onClick={(e) => {
              e.stopPropagation();
              onFileChange(null);
            }}
            className="h-7 w-7 p-0 rounded-sm bg-transparent border-0 text-fg-muted hover:text-fg hover:bg-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {shownError && (
        <p role="alert" className="m-0 text-xs font-medium text-danger">
          {shownError}
        </p>
      )}
    </div>
  );
}
