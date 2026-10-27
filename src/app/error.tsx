"use client";
export default function ErrorPage({ reset }: { reset: () => void }) { return <main id="conteudo" className="empty-panel"><h1>Não foi possível carregar esta página</h1><p>Verifique a disponibilidade do serviço e tente novamente.</p><button className="button" onClick={reset}>Tentar novamente</button></main>; }
