# Elo Diário

Diário pessoal em português, distribuído como PWA instalável. Escreva pelo teclado, use uma caneta/dedo para desenhar, anexe imagens e continue no aparelho em que parou. O app funciona offline; quando a conexão volta, sincroniza com a nuvem.

**Versão do pacote:** 0.3.0. O app usa Supabase para login e sincronização e IndexedDB para guardar os dados locais.

## Recursos atuais

- Páginas com título, texto formatado e escrita à mão (caneta/dedo, pressão, rejeição de palma, desfazer e borracha).
- OCR local em português para converter escrita à mão em texto.
- Imagens anexadas por Ctrl+V, galeria ou câmera, com legendas pesquisáveis.
- Busca sem acento e sem diferenciar maiúsculas, com trecho contextual e termo destacado; inclui a Lixeira.
- Sincronização incremental em lotes, com margem de segurança de relógio e conferência completa periódica.
- Mesclagem de título, corpo e desenho por carimbos próprios; versões da página e lixeira com restauração.
- Backup automático diário no aparelho (três cópias; sem imagens). Se o limite de armazenamento deixar páginas de fora, o app informa quantas.
- Exportação/restauração manual em JSON com páginas e imagens anexadas; arquivos antigos só com páginas continuam aceitos.
- Tela **“Como você está”**, bloqueio local por PIN/biometria e modo offline.
- Zoom com os dedos habilitado no celular e tablet.

## Atenção antes da atualização 0.3.0

A versão 0.3.0 adiciona ao Supabase a coluna `deleted_state_at`, que registra separadamente a última ação de apagar/restaurar. **Não altere ou apague tabelas existentes.**

Para um projeto Supabase já em uso, abra **Supabase → SQL Editor → New query**, cole e execute uma vez o arquivo [`supabase/migrations/20261127_deleted_state.sql`](supabase/migrations/20261127_deleted_state.sql). A migração é idempotente. Para criar um projeto novo, use [`supabase/schema.sql`](supabase/schema.sql).

A migração mantém dados e compatibilidade do conteúdo: versões antigas ainda podem sincronizar texto/desenho, mas mudanças de lixeira feitas por um cliente antigo sem o novo carimbo são ignoradas no servidor. Para apagar/restaurar páginas de forma confiável durante a transição, atualize os aparelhos para a versão 0.3.0 antes de usar a lixeira neles. O cliente novo compara a hora própria da ação; apagar depois de restaurar apaga, e restaurar depois de apagar restaura.

**Não faça merge nem publique a versão nova antes da migração do banco.** Enquanto isso, as versões antigas continuam funcionando.

## Segurança da sincronização

Cada aparelho mantém uma cópia local no IndexedDB. A primeira sincronização e as conferências periódicas leem todas as páginas e anexos em lotes; as demais buscam somente registros alterados desde `lastPulledAt`, com sobreposição de dois minutos. A marca d'água só avança quando as duas tabelas concluem leitura e envio. Isso cobre páginas novas, tombstones (páginas na lixeira) e imagens novas sem depender do limite padrão de linhas do Supabase.

Título, texto e desenho continuam mesclados por carimbos próprios. A leitura incremental não substitui a cópia local: alterações pendentes permanecem locais até a sincronização conseguir enviá-las.

## Configuração do Supabase

### Projeto novo

1. Crie um projeto e abra **SQL Editor → New query**.
2. Cole e execute `supabase/schema.sql`.
3. Em **Project Settings → API**, obtenha a URL do projeto e a chave publicável/anon. A chave publicável é apropriada para o app; **nunca use `service_role` ou `sb_secret_…` no app, no workflow ou neste repositório**.
4. Ative e-mail/senha em **Authentication → Providers → Email**.
5. No Elo Diário, escolha **Conectar à nuvem** e informe a URL e a chave publicável. Entre com a mesma conta em cada aparelho.

### Projeto existente

Antes de instalar/publicar a versão 0.3.0, rode apenas a migração indicada acima. Ela não apaga páginas, anexos, políticas ou tabelas.

## Backups

- **Automático:** uma vez por dia quando o app abre; fica só naquele aparelho, guarda até três cópias e não inclui imagens. A tela informa se houve corte. Cópias antigas continuam restauráveis.
- **Manual:** em **⚙ → Backup local → Exportar**, salva páginas e imagens anexadas em JSON. Esse é o arquivo completo para guardar fora do aparelho. Restaurar aceita tanto arquivos novos com anexos quanto arquivos antigos contendo apenas páginas.
- Histórico de versões e cópias automáticas são locais a cada aparelho; a sincronização da página e da lixeira usa o Supabase.

## Desenvolvimento e verificações

```bash
npm ci
npm run dev
npm run typecheck
npm test
npm run build
```

O workflow `Verificar PR` roda typecheck, testes e build em pull requests para `main` e em pushes para `main`. O workflow `Publicar no GitHub Pages` publica somente pela `main`.

## Publicação

Configure no repositório os secrets `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` em **Settings → Secrets and variables → Actions**. No GitHub, ative **Settings → Pages → Build and deployment → Source: GitHub Actions**. A publicação acontece após merge/push na `main`.

## Observações

- OCR é local; letra cursiva muito emendada pode ter menor precisão.
- Na mesma página, dois desenhos feitos offline em aparelhos diferentes continuam usando a regra existente: o desenho mais recente vence (não há mesclagem geométrica dos traços).
- O plano gratuito do Supabase pode pausar projetos inativos; a pausa interrompe sincronização, não apaga imediatamente a cópia local nem os dados guardados pelo Supabase.
