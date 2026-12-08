"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Download, Paperclip, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { deleteAttachment, uploadAttachment } from "@/server/actions/finance";
import { listAttachments } from "@/server/actions/attachments";
import type { Attachment } from "@/types/database";

export function AttachmentsDialog({ transactionId, onClose }: { transactionId: string | null; onClose: () => void }) {
  const [items, setItems] = useState<Attachment[] | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const load = (id: string) => listAttachments(id).then(setItems);

  useEffect(() => {
    if (!transactionId) return;
    let cancelled = false;
    listAttachments(transactionId).then((r) => {
      if (!cancelled) setItems(r);
    });
    return () => {
      cancelled = true;
      setItems(null);
    };
  }, [transactionId]);

  return (
    <Dialog open={!!transactionId} onOpenChange={(o) => !o && onClose()} title="Anexos" description="Comprovantes e documentos (até 10 MB: PDF, imagens, TXT, CSV)." size="sm">
      <div className="space-y-4">
        {items === null ? (
          <p className="text-sm text-muted">Carregando…</p>
        ) : items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border py-6 text-center text-sm text-muted">Nenhum anexo.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {items.map((a) => (
              <li key={a.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <Paperclip className="h-4 w-4 shrink-0 text-muted" />
                <span className="min-w-0 flex-1 truncate">{a.file_name}</span>
                <span className="text-xs text-muted">{Math.ceil(a.size_bytes / 1024)} KB</span>
                <a href={`/api/anexos/${a.id}`} className="rounded p-1.5 text-muted hover:bg-surface-2 hover:text-foreground" aria-label={`Baixar ${a.file_name}`}>
                  <Download className="h-4 w-4" />
                </a>
                <button
                  className="rounded p-1.5 text-muted hover:bg-surface-2 hover:text-danger"
                  aria-label={`Remover ${a.file_name}`}
                  onClick={() =>
                    start(async () => {
                      const r = await deleteAttachment(a.id);
                      if (r.ok) {
                        toast.success(r.message);
                        if (transactionId) await load(transactionId);
                      } else toast.error(r.error);
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const file = fileRef.current?.files?.[0];
            if (!file || !transactionId) return;
            const fd = new FormData();
            fd.set("transaction_id", transactionId);
            fd.set("file", file);
            start(async () => {
              const r = await uploadAttachment(fd);
              if (r.ok) {
                toast.success(r.message);
                if (fileRef.current) fileRef.current.value = "";
                await load(transactionId);
              } else toast.error(r.error);
            });
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv"
            className="min-w-0 flex-1 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-surface-2 file:px-3 file:py-1.5 file:text-sm"
            aria-label="Arquivo"
          />
          <Button type="submit" loading={pending}><Upload className="h-4 w-4" /> Enviar</Button>
        </form>
      </div>
    </Dialog>
  );
}
