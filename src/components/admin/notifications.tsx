"use client";

import { createContext, useContext, useState } from "react";

const NoticeContext = createContext<(message: string) => void>(() => undefined);
export function useAdminNotice() { return useContext(NoticeContext); }

export function AdminNoticeProvider({ children }: { children: React.ReactNode }) {
  const [message, setMessage] = useState("");
  return <NoticeContext.Provider value={setMessage}>
    {message && <div className="admin-toast notice notice-success" role="status"><span>{message}</span><button type="button" className="text-button" onClick={() => setMessage("")} aria-label="Fechar mensagem">×</button></div>}
    {children}
  </NoticeContext.Provider>;
}
