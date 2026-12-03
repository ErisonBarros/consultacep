# Consulta CEP Territorial

**Acesse:** https://erisonbarros.github.io/consultacep/

Aplicação web para consulta de Códigos de Endereçamento Postal (CEP) integrada às bases territoriais oficiais do IBGE. Para cada CEP, a ferramenta reúne em uma única tela o endereço postal, o código IBGE do município, a hierarquia da divisão regional, a coordenada aproximada e a malha geográfica oficial do município e da Unidade da Federação.

Desenvolvida no Departamento de Engenharia Cartográfica (DECART/CTG) da Universidade Federal de Pernambuco (UFPE).

---

## 1. Por que esta ferramenta é importante

O CEP é a chave de endereçamento mais usada no Brasil, mas é um código **postal**, não **territorial**: ele não informa, sozinho, a qual município, região ou recorte oficial o endereço pertence. Na prática, cadastros, planilhas e sistemas usam o CEP como se fosse uma referência espacial, o que gera erros de associação ao município, à região e às estatísticas oficiais.

A Consulta CEP Territorial faz a ponte entre o endereçamento postal e a base territorial oficial:

| Necessidade | Como a ferramenta ajuda |
|---|---|
| Vincular endereços a municípios de forma inequívoca | Retorna o **código IBGE de 7 dígitos**, chave usada em censos, cadastros e bases governamentais |
| Agregar dados por recortes regionais | Informa microrregião, mesorregião, **região geográfica imediata** e **região geográfica intermediária** |
| Conferir a localização espacial | Exibe a **malha oficial do IBGE** do município e da UF e a coordenada aproximada do CEP |
| Saneamento de cadastros | Consulta **em lote** e exportação em **CSV/JSON** para integrar a planilhas, SIG e bancos de dados |
| Levantar CEPs de um município | Lista os CEPs por município e por tipo de logradouro |

### Aplicações

- **Cadastro territorial e gestão municipal:** conferência de endereços em cadastros imobiliários, bases de IPTU e cadastros sociais.
- **Geoprocessamento e SIG:** preparação de tabelas com código IBGE para junção (*join*) com malhas municipais no QGIS ou em outro SIG.
- **Pesquisa e estatística:** padronização de bases de dados para cruzamento com indicadores do IBGE e de outros órgãos.
- **Ensino:** apoio a aulas de Cartografia, Cadastro, SIG e Geodésia, mostrando a diferença entre endereçamento postal e divisão político-administrativa e o uso de APIs públicas de dados geoespaciais.
- **Planejamento de campo:** localização rápida do município e do contexto regional de um endereço antes de levantamentos.

---

## 2. Funcionalidades

| Aba | O que faz |
|---|---|
| **Consulta CEP** | Consulta um CEP (ou o nome de um município) e mostra o endereço, os dados postais (DDD, código SIAFI), a divisão territorial do IBGE, a coordenada aproximada e o mapa com a malha do município e da UF. Permite copiar o endereço e baixar o resultado em JSON. |
| **Por Município** | Seleciona UF e município e lista os CEPs encontrados, com filtro por tipo de logradouro (rua, avenida, praça etc.) ou por nome. Identifica se o município tem CEP único ou CEPs por logradouro. Exporta em CSV e JSON. |
| **Por Endereço** | Busca reversa: a partir de UF, município e nome do logradouro, retorna os CEPs correspondentes (até 50 resultados). |
| **Em Lote** | Consulta até 20 CEPs de uma vez e exporta o resultado em CSV ou JSON. |
| **Bases IND** | Descreve as bases e APIs usadas, com órgão responsável, forma de acesso e endpoint. |

---

## 3. Fontes de dados

Todas as consultas são feitas em tempo real, diretamente do navegador do usuário, a serviços públicos:

| Fonte | Uso na ferramenta |
|---|---|
| **ViaCEP** (espelho da base DNE dos Correios) | Logradouro, bairro, município, UF, código IBGE, DDD, SIAFI; busca por endereço |
| **BrasilAPI — CEP v2** | Fonte alternativa de endereço e coordenadas aproximadas |
| **IBGE — API de Localidades** | Hierarquia territorial do município (micro/mesorregião, regiões imediata e intermediária, UF e Grande Região) e lista oficial de municípios |
| **IBGE — API de Malhas Geográficas v3** | Limites oficiais do município e da UF em GeoJSON, desenhados no mapa |
| **API CEP do Conecta gov.br** (opcional) | Consulta oficial do Governo Federal; disponível apenas no modo servidor (ver seção 5) |

### Limitações e cuidados

- A **coordenada do CEP é aproximada** (ponto de referência fornecido pela BrasilAPI) e **não substitui** levantamento topográfico ou geodésico, nem o georreferenciamento de imóveis.
- A cobertura e a atualização dos dados dependem das bases de origem; CEPs muito recentes podem não constar.
- Um CEP pode abranger um trecho de logradouro, um logradouro inteiro ou todo o município (CEP único de localidade, com final `-000`).
- As APIs públicas podem ter limites de uso; a consulta em lote é restrita a 20 CEPs por vez.

---

## 4. Como usar

1. Acesse https://erisonbarros.github.io/consultacep/.
2. Digite um CEP com 8 dígitos (com ou sem hífen, por exemplo `50740-550`) ou o nome de um município.
3. Navegue pelas abas conforme a necessidade e use os botões **Exportar CSV/JSON** para levar os resultados a planilhas ou ao SIG.

Para associar os resultados a uma camada municipal no QGIS, use a coluna `ibge` do CSV como chave de junção com o campo de código do município da malha do IBGE.

---

## 5. Execução local e arquitetura

### Tecnologias

React 19, TypeScript, Vite 8 e Tailwind CSS 4. O mapa é desenhado em SVG a partir do GeoJSON do IBGE, sem dependência de bibliotecas de mapas.

### Dois modos de execução

| Modo | Comando | Onde as rotas `/api/*` são atendidas |
|---|---|---|
| **Estático (GitHub Pages)** | `npm run build:pages` | No navegador, por `src/api/browserApi.ts` |
| **Servidor (Express)** | `npm run dev` | No servidor Node, por `server.ts` |

O modo servidor é necessário apenas para usar a API CEP do Conecta gov.br, que exige credenciais OAuth 2.0 (`client_id` e `client_secret`). Essas credenciais **não podem** ficar no navegador, por isso a integração fica desativada no site publicado. No modo servidor, configure-as em um arquivo `.env` a partir de `.env.example`.

### Rodar localmente

Pré-requisito: Node.js 22 ou superior.

```bash
git clone https://github.com/ErisonBarros/consultacep.git
cd consultacep
npm install
npm run dev            # modo servidor em http://localhost:3000
```

Para testar o build estático:

```bash
npm run build:pages
npx vite preview --mode pages
```

### Publicação

O workflow `.github/workflows/deploy-pages.yml` gera o build estático a cada *push* na branch `main` e publica o resultado na branch `gh-pages`, servida pelo GitHub Pages (*Settings → Pages → Source: Deploy from a branch → `gh-pages` / root*).

### Estrutura

```
consultacep/
├── index.html
├── server.ts                  # API Express (modo servidor)
├── src/
│   ├── App.tsx                # navegação entre as abas
│   ├── api/browserApi.ts      # API executada no navegador (modo estático)
│   ├── components/            # telas: CEP, município, endereço, lote, bases, mapa
│   ├── types/territorial.ts   # tipos dos dados territoriais
│   └── utils/formatters.ts    # formatação e exportação CSV/JSON
└── .github/workflows/         # publicação no GitHub Pages
```

---

## 6. Autoria

**Prof. Dr. Erison Rosa de Oliveira Barros**
Departamento de Engenharia Cartográfica (DECART) — Centro de Tecnologia e Geociências (CTG)
Universidade Federal de Pernambuco (UFPE)
