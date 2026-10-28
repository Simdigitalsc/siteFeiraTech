import Link from "next/link";
import { AdminOwnPasswordForm } from "@/components/admin/account-forms";
export default function OwnPassword() { return <><Link className="back-link" href="/admin/perfil">← Meu perfil</Link><h1>Alterar senha</h1><AdminOwnPasswordForm /></>; }
