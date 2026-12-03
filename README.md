
## Publicação no GitHub Pages

O GitHub Pages hospeda apenas arquivos estáticos. Por isso, no build `npm run build:pages`
as rotas `/api/*` (antes atendidas pelo `server.ts`) são resolvidas no próprio navegador
pelo módulo `src/api/browserApi.ts`, que consulta diretamente ViaCEP, BrasilAPI e IBGE.

- Publicação automática: workflow `.github/workflows/deploy-pages.yml` (a cada push na `main`).
- Ativação única: *Settings → Pages → Source: Deploy from a branch → `gh-pages` / root* (a branch é gerada pelo workflow).
- Limitação: a integração Conecta gov.br (OAuth2 com client secret) não roda no modo estático;
  para usá-la, execute o servidor Express (`npm run dev`).
