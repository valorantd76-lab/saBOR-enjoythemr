"use client";

import { useState } from "react";
import { Controller } from "react-hook-form";
import { Pencil, Plus, Power, PowerOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ColorPicker } from "@/components/ui/color-picker";
import { ConfirmDialog, type ConfirmState } from "@/components/ui/confirm-dialog";
import { categorySchema, type CategoryInput } from "@/lib/validation/finance";
import { createCategory, setCategoryActive, updateCategory } from "@/server/actions/finance";
import type { Category } from "@/types/database";
import { useActionForm } from "../shared/use-action-form";
import { Segmented } from "../shared/segmented";
import { RowMenu } from "../shared/row-menu";

function CategoryForm({ initial, defaultType, onDone }: { initial?: Category; defaultType: "income" | "expense"; onDone: () => void }) {
  const { form, submit, pending, errors } = useActionForm<CategoryInput>({
    schema: categorySchema,
    defaultValues: { name: initial?.name ?? "", type: initial?.type ?? defaultType, color: initial?.color ?? "#6366f1" },
    action: (v) => (initial ? updateCategory({ ...v, id: initial.id }) : createCategory(v)),
    onSuccess: onDone,
  });
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Controller control={form.control} name="type" render={({ field }) => (
        <Segmented value={field.value as "income" | "expense"} onChange={field.onChange}
          options={[{ value: "expense", label: "Despesa" }, { value: "income", label: "Receita" }]} />
      )} />
      <Field label="Nome" htmlFor="cat-name" error={errors.name?.message}>
        <Input id="cat-name" maxLength={60} {...form.register("name")} />
      </Field>
      <Field label="Cor" htmlFor="cat-color">
        <Controller control={form.control} name="color" render={({ field }) => <ColorPicker id="cat-color" value={field.value} onChange={field.onChange} />} />
      </Field>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onDone}>Cancelar</Button>
        <Button type="submit" loading={pending}>{initial ? "Salvar" : "Criar categoria"}</Button>
      </div>
    </form>
  );
}

export function CategoriesView({ categories, usage }: { categories: Category[]; usage: Record<string, number> }) {
  const [dialog, setDialog] = useState<{ value?: Category; type: "income" | "expense" } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);

  const section = (type: "income" | "expense", title: string) => {
    const list = categories.filter((c) => c.type === type);
    return (
      <Card>
        <CardHeader title={title} description={`${list.filter((c) => c.is_active).length} ativa(s)`}
          action={<Button size="sm" variant="outline" onClick={() => setDialog({ type })}><Plus className="h-3.5 w-3.5" /> Nova</Button>} />
        <ul className="mt-3 divide-y divide-border">
          {list.map((c) => (
            <li key={c.id} className={`flex items-center gap-3 px-4 py-2.5 sm:px-5 ${c.is_active ? "" : "opacity-60"}`}>
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} />
              <span className="min-w-0 flex-1 truncate text-sm">{c.name}</span>
              <span className="text-xs text-muted">{usage[c.id] ?? 0} lanç.</span>
              {!c.is_active && <Badge>Inativa</Badge>}
              <RowMenu label={`Ações para ${c.name}`} items={[
                { label: "Editar", icon: <Pencil className="h-4 w-4" />, onSelect: () => setDialog({ value: c, type }) },
                { label: c.is_active ? "Desativar" : "Reativar", icon: c.is_active ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />, onSelect: () => setConfirm({
                  title: c.is_active ? "Desativar categoria?" : "Reativar categoria?", danger: false,
                  description: c.is_active ? "Ela deixará de aparecer em novos lançamentos. O histórico continua intacto." : "A categoria voltará a aparecer nos formulários.",
                  confirmLabel: c.is_active ? "Desativar" : "Reativar", action: () => setCategoryActive(c.id, !c.is_active),
                }) },
              ]} />
            </li>
          ))}
        </ul>
      </Card>
    );
  };

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {section("expense", "Despesas")}
        {section("income", "Receitas")}
      </div>
      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)} title={dialog?.value ? "Editar categoria" : "Nova categoria"}>
        {dialog && <CategoryForm initial={dialog.value} defaultType={dialog.type} onDone={() => setDialog(null)} />}
      </Dialog>
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
