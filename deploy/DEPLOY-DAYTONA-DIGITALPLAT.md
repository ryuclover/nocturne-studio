# Deploy no Daytona Cloud + Domínio Grátis (DigitalPlat)

Guia rápido seguindo o mesmo padrão usado no projeto **BeeHost** (`dashboard.digitalplat.org` + Daytona Cloud).

---

## 1. Tirar o Auto-Stop no Daytona
No painel do Daytona (`app.daytona.io`) ou via API/SDK do sandbox:
- Configure **Auto-Stop Interval = `0`** (desativado) quando for deixar renderizações longas ou acesso web contínuo.
- Lembre que o gateway SSH do Daytona (`ssh <token>@ssh.app.daytona.io`) usa tokens temporários (padrão 60 min); sempre que o token expirar, gere um novo no botão **SSH** do dashboard do Daytona ou use o Web Terminal.

---

## 2. Subir o Nocturne Studio dentro do Daytona
Envie ou clone o projeto no workspace Linux do Daytona e rode:

```bash
# Se tiver um Volume Persistente montado (ex: /workspace/volume), aponte o DATA_DIR para ele:
export DATA_DIR=/workspace/nocturne-data

# Instala ffmpeg + tmux, instala dependências e gera o build de produção:
bash deploy/setup-daytona.sh

# Inicia o servidor na porta 3001 em background via tmux:
bash deploy/start-daytona.sh
```

Para acompanhar logs ao vivo:
```bash
tmux attach -t nocturne-studio
# (Pressione Ctrl+B depois D para sair sem fechar o servidor)
```

---

## 3. Expor com Domínio Grátis no DigitalPlat (`dashboard.digitalplat.org`)
Você tem duas formas simples de acessar o painel:

### Opção A: Túnel SSH Direto (mais seguro/privado, sem expor nada publicamente)
No seu PC Windows:
```powershell
ssh -L 3001:127.0.0.1:3001 <seu_alias_ou_token>@ssh.app.daytona.io
```
Depois basta abrir `http://localhost:3001` no seu navegador.

### Opção B: Subdomínio DigitalPlat + Cloudflare Tunnel
1. Acesse **[dashboard.digitalplat.org](https://dashboard.digitalplat.org/dashboard)** e use seu domínio gratuito (como no BeeHost, ex: `studio.seudominio.qd.je`).
2. Dentro do Daytona, instale e rode o `cloudflared` apontando para `http://127.0.0.1:3001`:
   ```bash
   cloudflared tunnel --url http://127.0.0.1:3001
   ```
   *(Ou configure um **Named Tunnel** no Cloudflare Zero Trust + registro `CNAME` no DNS do DigitalPlat para ter URL fixa `studio.seudominio.qd.je` com HTTPS automático e proteção por Access).*

---

## 4. Migração / Backup entre Contas Daytona
Quando for trocar de conta Daytona (igual ao playbook do BeeHost):
```bash
# Na conta antiga:
bash deploy/backup-sync.sh backup

# Copie o .tar.gz para a nova conta e restaure:
bash deploy/backup-sync.sh restore ~/nocturne-backups/nocturne_data_XXXX.tar.gz
bash deploy/start-daytona.sh
```
Tudo (`studio.db`, histórico de faixas usadas, presets, mídias e cards do Kanban) volta exatamente onde parou.
