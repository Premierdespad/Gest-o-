// Endereço do banco Supabase usado quando o sistema roda no endereço próprio (fora do Claude).
// A "chave pública" (anon) pode ficar aqui: quem não tem login não consegue ler nem gravar nada,
// porque o banco só libera os dados para usuários logados (regras criadas pelo supabase.sql).
window.SUPABASE_CFG = { url: '', chave: '' };
