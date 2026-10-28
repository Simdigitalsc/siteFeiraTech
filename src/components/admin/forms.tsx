"use client";

import Image from "next/image";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { categories, imageLimits, unitStatuses } from "@/lib/admin-validation";
import { type FormState, recordAction, resetPasswordAction, saveCollaboratorAction, savePersonAction, saveProductAction, saveUnitAction } from "@/app/actions/admin";
import { useAdminNotice } from "./notifications";

function Feedback({ state }: { state: FormState }) {
  return <>{state.error && <p className="notice notice-error" role="alert">{state.error}</p>}{state.success && <p className="notice notice-success" role="status">{state.success}</p>}</>;
}
function SaveButtons({ pending, back }: { pending: boolean; back: string }) {
  return <div className="form-buttons"><Link className="button button-soft" href={back}>Cancelar</Link><button className="button" disabled={pending}>{pending ? "Salvando…" : "Salvar cadastro"}</button></div>;
}
function RecordFields({ id, version }: { id?: string; version?: string }) {
  return <><input type="hidden" name="id" value={id ?? ""} /><input type="hidden" name="version" value={version ?? ""} /></>;
}
function ActiveField({ value, change }: { value: boolean; change: (value: boolean) => void }) {
  return <label className="checkbox-field"><input name="active" type="checkbox" checked={value} onChange={(event) => change(event.target.checked)} />Cadastro ativo</label>;
}
function InputField({ label, name, value, change, required = false, type = "text", maxLength = 150 }: { label: string; name: string; value: string; change: (value: string) => void; required?: boolean; type?: string; maxLength?: number }) {
  return <label>{label}{required ? " *" : ""}<input name={name} type={type} value={value} onChange={(e) => change(e.target.value)} required={required} maxLength={maxLength} /></label>;
}

type ImageDraft = { key: string; url: string; alt: string; file?: File };
export type ProductInitial = { id?: string; version?: string; name: string; category: string; brand: string; model: string; price: string; description: string; specifications: string; active: boolean; published: boolean; images: { id: string; url: string; alt: string }[] };
export function ProductForm({ initial }: { initial?: ProductInitial }) {
  const [values, setValues] = useState(initial ?? { name: "", category: "MONITOR", brand: "", model: "", price: "", description: "", specifications: "{}", active: true, published: false, images: [] });
  const [images, setImages] = useState<ImageDraft[]>((initial?.images ?? []).map((image) => ({ key: image.id, url: image.url, alt: image.alt })));
  const [localError, setLocalError] = useState("");
  const [specs, setSpecs] = useState(() => Object.entries(JSON.parse(initial?.specifications ?? "{}") as Record<string, unknown>).map(([name, value], index) => ({ id: `spec-${index}`, name, value: String(value) })));
  const objectUrls = useRef(new Set<string>());
  useEffect(() => { const urls = objectUrls.current; return () => { for (const url of urls) URL.revokeObjectURL(url); }; }, []);
  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const filledSpecs = specs.filter((row) => row.name.trim() || row.value.trim());
    if (filledSpecs.some((row) => !row.name.trim())) return { error: "Informe o nome de cada característica preenchida." };
    if (new Set(filledSpecs.map((row) => row.name.trim())).size !== filledSpecs.length) return { error: "Há características com o mesmo nome. Agrupe os valores em uma linha." };
    form.set("specifications", JSON.stringify(Object.fromEntries(filledSpecs.map((row) => [row.name.trim(), row.value.trim()]))));
    const manifest = [];
    let uploadIndex = 0;
    for (const image of images) {
      if (image.file) { form.append("files", image.file); manifest.push({ uploadIndex: uploadIndex++, alt: image.alt }); }
      else manifest.push({ id: image.key, alt: image.alt });
    }
    form.set("imageManifest", JSON.stringify(manifest));
    return saveProductAction(previous, form);
  }, {});
  const field = (name: "name" | "brand" | "model" | "price") => (value: string) => setValues((previous) => ({ ...previous, [name]: value }));
  function move(index: number, target: number) {
    if (target < 0 || target >= images.length) return;
    const copy = [...images];
    const [image] = copy.splice(index, 1); copy.splice(target, 0, image); setImages(copy);
  }
  return <form action={action} className="panel form-stack admin-form" aria-busy={pending}>
    <RecordFields id={initial?.id} version={initial?.version} />
    <fieldset disabled={pending} className="form-stack">
      <div className="form-grid"><InputField label="Nome do produto" name="name" value={values.name} change={field("name")} required /><label>Categoria *<select name="category" value={values.category} onChange={(e) => setValues({ ...values, category: e.target.value })}>{Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label></div>
      <div className="form-grid"><InputField label="Marca" name="brand" value={values.brand} change={field("brand")} required maxLength={100} /><InputField label="Modelo" name="model" value={values.model} change={field("model")} required maxLength={100} /></div>
      <label>Preço (R$) *<input name="price" inputMode="decimal" placeholder="120,00" value={values.price} onChange={(e) => field("price")(e.target.value)} required /></label>
      <label>Descrição<textarea name="description" maxLength={10000} value={values.description} onChange={(e) => setValues({ ...values, description: e.target.value })} /></label>
      <div className="spec-editor"><h2>Especificações</h2><p className="field-help">Adicione características como memória, tamanho da tela ou conexões.</p>{specs.map((row) => <div className="spec-row" key={row.id}>
        <label>Característica<input value={row.name} maxLength={100} placeholder="Ex.: Memória" onChange={(e) => setSpecs(specs.map((item) => item.id === row.id ? { ...item, name: e.target.value } : item))} /></label>
        <label>Valor<input value={row.value} maxLength={500} placeholder="Ex.: 8 GB" onChange={(e) => setSpecs(specs.map((item) => item.id === row.id ? { ...item, value: e.target.value } : item))} /></label>
        <button type="button" className="text-button danger-text" onClick={() => setSpecs(specs.filter((item) => item.id !== row.id))}>Remover</button>
      </div>)}<button type="button" className="text-button" disabled={specs.length >= 30} onClick={() => setSpecs([...specs, { id: crypto.randomUUID(), name: "", value: "" }])}>+ Adicionar característica</button></div>
      <ActiveField value={values.active} change={(active) => setValues({ ...values, active })} />
      <label className="checkbox-field"><input type="checkbox" name="published" checked={values.published} onChange={(e) => setValues({ ...values, published: e.target.checked })} />Publicado no catálogo público</label>
      <p className="field-help">O catálogo exibe apenas produtos ativos e publicados. Um rascunho permanece disponível somente para a administração.</p>
      <div className="image-manager"><h2>Fotografias do produto</h2><p className="field-help">Até 8 imagens JPG, PNG ou WebP, com no máximo 5 MB cada. A primeira imagem é a principal. As fotos só são enviadas ao salvar.</p>
        <label className="upload-zone">+ Adicionar fotografias<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (images.length + files.length > imageLimits.count || files.some((file) => file.size > imageLimits.bytes || !["image/jpeg", "image/png", "image/webp"].includes(file.type))) setLocalError("Use até 8 imagens JPG, PNG ou WebP, de até 5 MB cada.");
          else { setLocalError(""); setImages([...images, ...files.map((file) => { const url = URL.createObjectURL(file); objectUrls.current.add(url); return { key: crypto.randomUUID(), url, alt: values.name || "Fotografia do equipamento", file }; })]); }
          e.target.value = "";
        }} /></label>
        <div className="image-grid">{images.map((image, index) => <div className="image-tile" key={image.key}>
          <div className="image-preview"><Image src={image.url} alt={image.alt} fill sizes="(max-width: 600px) 100vw, 260px" unoptimized /></div><span className="badge badge-selected">{index === 0 ? "Principal" : `Imagem ${index + 1}`}</span>
          <label>Descrição da foto<input value={image.alt} maxLength={200} onChange={(e) => setImages(images.map((item) => item.key === image.key ? { ...item, alt: e.target.value } : item))} required /></label>
          <div className="image-actions"><button type="button" className="text-button" disabled={index === 0} onClick={() => move(index, 0)}>Principal</button><button type="button" className="text-button" aria-label={`Mover imagem ${index + 1} para antes`} disabled={index === 0} onClick={() => move(index, index - 1)}>←</button><button type="button" className="text-button" aria-label={`Mover imagem ${index + 1} para depois`} disabled={index === images.length - 1} onClick={() => move(index, index + 1)}>→</button><button type="button" className="text-button danger-text" onClick={() => { if (image.file) { URL.revokeObjectURL(image.url); objectUrls.current.delete(image.url); } setImages(images.filter((item) => item.key !== image.key)); }}>Remover</button></div>
        </div>)}</div>
        {!images.length && <p className="field-help">Sem fotografias. O catálogo usará a ilustração provisória.</p>}
      </div>
    </fieldset>
    {localError && <p role="alert" className="notice notice-error">{localError}</p>}<Feedback state={state} /><SaveButtons pending={pending} back={initial?.id ? `/admin/produtos/${initial.id}` : "/admin/produtos"} />
  </form>;
}

export type UnitInitial = { id?: string; version?: string; serialNumber: string | null; assetNumber: string | null; accessories: string; condition: string; operatingCondition: string; knownDefects: string; status: "AVAILABLE" | "INACTIVE" };
export function UnitForm({ productId, initial }: { productId: string; initial?: UnitInitial }) {
  const [values, setValues] = useState(initial ?? { serialNumber: "", assetNumber: "", accessories: "", condition: "", operatingCondition: "", knownDefects: "", status: "AVAILABLE" as const });
  const [state, action, pending] = useActionState(saveUnitAction, {});
  return <form action={action} className="panel form-stack admin-form" aria-busy={pending}>
    <RecordFields id={initial?.id} version={initial?.version} /><input type="hidden" name="productId" value={productId} />
    <fieldset disabled={pending} className="form-stack">
      <p className="notice">Preencha o patrimônio ou o número de série. Basta um dos dois.</p>
      <div className="form-grid"><InputField label="Patrimônio" name="assetNumber" value={values.assetNumber ?? ""} change={(assetNumber) => setValues({ ...values, assetNumber })} maxLength={150} /><InputField label="Número de série" name="serialNumber" value={values.serialNumber ?? ""} change={(serialNumber) => setValues({ ...values, serialNumber })} maxLength={150} /></div>
      {[["accessories", "Acessórios incluídos"], ["condition", "Estado de conservação"], ["operatingCondition", "Condições de funcionamento"], ["knownDefects", "Defeitos conhecidos"]].map(([key, label]) => <label key={key}>{label}{["condition", "operatingCondition"].includes(key) ? " *" : ""}<textarea name={key} value={values[key as "accessories"]} maxLength={3000} required={["condition", "operatingCondition"].includes(key)} onChange={(e) => setValues({ ...values, [key]: e.target.value })} /></label>)}
      <label>Status<select name="status" value={values.status} onChange={(e) => setValues({ ...values, status: e.target.value as "AVAILABLE" | "INACTIVE" })}>{["AVAILABLE", "INACTIVE"].map((key) => <option key={key} value={key}>{unitStatuses[key as "AVAILABLE"]}</option>)}</select></label>
    </fieldset><Feedback state={state} /><SaveButtons pending={pending} back={`/admin/produtos/${productId}/unidades`} />
  </form>;
}

export type CollaboratorInitial = { id?: string; version?: string; fullName: string; cpf: string; email: string; department: string; phone: string; active: boolean };
export function CollaboratorForm({ initial }: { initial?: CollaboratorInitial }) {
  const [values, setValues] = useState({ ...(initial ?? { fullName: "", cpf: "", email: "", department: "", phone: "", active: true }), password: "" });
  const [state, action, pending] = useActionState(saveCollaboratorAction, {});
  return <form action={action} className="panel form-stack admin-form" aria-busy={pending}>
    <RecordFields id={initial?.id} version={initial?.version} /><fieldset disabled={pending} className="form-stack">
      {[["fullName", "Nome completo", true, "text", 150], ["cpf", "CPF", true, "text", 18], ["email", "E-mail", true, "email", 254], ["department", "Setor", false, "text", 100], ["phone", "Telefone / WhatsApp", false, "tel", 22]].map(([key, label, required, type, max]) => <InputField key={key as string} label={label as string} name={key as string} value={values[key as "fullName"]} required={required as boolean} type={type as string} maxLength={max as number} change={(value) => setValues({ ...values, [key as string]: value })} />)}
      {!initial?.id && <label>Senha inicial *<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={values.password} onChange={(e) => setValues({ ...values, password: e.target.value })} /><span className="field-help">Informe ao colaborador por um canal interno seguro. Mínimo de 12 caracteres.</span></label>}
      <ActiveField value={values.active} change={(active) => setValues({ ...values, active })} />
    </fieldset><Feedback state={state} /><SaveButtons pending={pending} back={initial?.id ? `/admin/colaboradores/${initial.id}` : "/admin/colaboradores"} />
  </form>;
}

export type PersonInitial = { id?: string; version?: string; name: string; cpf: string; role: string; active: boolean };
export function PersonForm({ initial }: { initial?: PersonInitial }) {
  const [values, setValues] = useState(initial ?? { name: "", cpf: "", role: "", active: true });
  const [state, action, pending] = useActionState(savePersonAction, {});
  return <form action={action} className="panel form-stack admin-form" aria-busy={pending}><RecordFields id={initial?.id} version={initial?.version} /><fieldset disabled={pending} className="form-stack">
    <InputField label="Nome completo" name="name" value={values.name} required change={(name) => setValues({ ...values, name })} />
    <InputField label="CPF" name="cpf" value={values.cpf} maxLength={18} required change={(cpf) => setValues({ ...values, cpf })} />
    <InputField label="Cargo / Função" name="role" value={values.role} required change={(role) => setValues({ ...values, role })} />
    <p className="field-help">O cargo descreve a pessoa. Representante e testemunhas serão escolhidos a cada venda.</p>
    <ActiveField value={values.active} change={(active) => setValues({ ...values, active })} />
  </fieldset><Feedback state={state} /><SaveButtons pending={pending} back="/admin/pessoas-autorizadas" /></form>;
}

export function RecordAction({ id, kind, operation, active, label }: { id: string; kind: "product" | "unit" | "collaborator" | "person"; operation: "delete" | "active"; active?: boolean; label: string }) {
  const notify = useAdminNotice();
  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const result = await recordAction(previous, form);
    if (result.success) notify(result.success);
    return result;
  }, {});
  return <form action={action} className="inline-action" onSubmit={(event) => {
    if ((operation === "delete" || active === false) && !window.confirm(operation === "delete" ? "Excluir este cadastro definitivamente? Prefira desativar quando houver histórico." : "Desativar este cadastro?")) event.preventDefault();
  }}><input type="hidden" name="id" value={id} /><input type="hidden" name="kind" value={kind} /><input type="hidden" name="operation" value={operation} /><input type="hidden" name="targetActive" value={String(active)} />
    <button className={`text-button ${operation === "delete" ? "danger-text" : ""}`} disabled={pending}>{pending ? "Aguarde…" : label}</button><Feedback state={{ error: state.error }} />
  </form>;
}

export function PasswordResetForm({ id }: { id: string }) {
  const [password, setPassword] = useState("");
  const [state, action, pending] = useActionState(async (previous: FormState, form: FormData) => {
    const result = await resetPasswordAction(previous, form);
    if (result.success) setPassword("");
    return result;
  }, {});
  return <form action={action} className="panel form-stack admin-form" onSubmit={(e) => { if (!window.confirm("Redefinir a senha e encerrar todas as sessões deste colaborador?")) e.preventDefault(); }}><input type="hidden" name="id" value={id} /><label>Nova senha *<input type="password" name="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} /></label><p className="field-help">Mínimo de 12 caracteres. A senha atual nunca é exibida.</p><Feedback state={state} /><button className="button" disabled={pending}>{pending ? "Redefinindo…" : "Redefinir senha e encerrar sessões"}</button></form>;
}
