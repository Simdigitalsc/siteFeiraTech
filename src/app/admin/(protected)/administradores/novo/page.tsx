import Link from "next/link";
import { AdminAccountForm } from "@/components/admin/account-forms";
export default function NewAdministrator() { return <><Link className="back-link" href="/admin/administradores">← Administradores</Link><h1>Novo administrador</h1><AdminAccountForm /></>; }
