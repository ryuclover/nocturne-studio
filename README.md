# Nocturne Studio

Estação local e cloud-ready de automação para canais dark de música no YouTube, com painel Kanban multi-canal em ordem de postagem, fatiador automático de packs longos (1h–3h), banco de músicas anti-repetição e motor de renderização visual/áudio em FFmpeg.

## Principais Recursos

- **Kanban Multi-Canal (`web/`):** gestão por conta em ordem de postagem (`Fila` → `Renderizando` → `Revisão` → `Pronto p/ Postar` → `Publicado`), player com *HTTP Range seeking*, edição de SEO/capítulos/tracklist/efeitos antes de postar e limpeza automática do `.mp4` após publicação.
- **Fatiador Automático & Banco SQLite (`server/`):** divide áudios longos de IA em faixas individuais via FFmpeg (`silencedetect` + modo híbrido/fixo), cataloga no `node:sqlite` e prioriza faixas menos usadas ao montar novos mixes.
- **Motor Visual FFmpeg + 12 Presets:** pré-renderiza loops contínuos 1080p com zoom sutil, grades de cor (*Blue Hour*, *Noir 90s*, *PS2 Midnight*, *Dark Fantasy PS2*, *Vintage 1950s*), scanlines VHS/CRT, textura PS1 low-res, *film grain*, vinheta, overlays e ambiência sonora (*chuva*, *vinil*, *vento* ou arquivo próprio).
- **Autenticação opcional:** proteção do painel por senha via variável de ambiente `STUDIO_PASSWORD`.

## Stack

- **Backend:** Node.js, TypeScript, Express 5, `node:sqlite` (WAL), Multer, FFmpeg / FFprobe
- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, Lucide Icons

## Desenvolvimento e Build Local

```bash
npm run install:all
npm run dev       # API (:3001) + Vite (:5173)
npm run build     # Compila server/dist e web/dist
npm start         # Sobe API + frontend compilado na porta 3001
npm run test:e2e  # Executa suíte ponta a ponta com FFmpeg em DATA_DIR temporário
```

## Variáveis de Ambiente

- `PORT` (padrão `3001`)
- `DATA_DIR` (padrão `./data`)
- `STUDIO_PASSWORD` (opcional; quando definida, exige login no painel)
- `OPENAI_API_KEY` (opcional; aprimora geração de títulos/descrições SEO)

## Deploy na Nuvem (Daytona + DigitalPlat)

Consulte [deploy/DEPLOY-DAYTONA-DIGITALPLAT.md](./deploy/DEPLOY-DAYTONA-DIGITALPLAT.md) para instruções de bootstrap, execução em `tmux`, backup/restauração de `DATA_DIR` e configuração de domínio.
