# Monitor-to-TV

Transforme o monitor do seu PC em uma **Smart TV** controlada pelo celular via Wi-Fi — com suporte a **múltiplos monitores**, **modo Standby com wallpaper** no monitor secundário e execução em segundo plano via `systemd`.

---

## Recursos principais

- **Tela Smart TV (`/tv`)**: interface escura em tela cheia com relógio, grade de cards dos seus sites favoritos e **QR Code** para conexão rápida pelo celular.
- **Controle Remoto Mobile PWA (`/remote`)**: instalável na tela inicial do celular ("Adicionar à tela inicial"), com reconexão automática via WebSocket:
  - **Sites Salvos**: abra, adicione, edite (nome, URL e cor do card), remova e salve o site atual com 1 toque (`★`), com prevenção de duplicatas.
  - **Barra de URL / Busca**: digite um endereço ou termo de busca no celular para abrir direto na TV.
  - **Touchpad fluido**: cursor visual na TV com throttle via `requestAnimationFrame`, toque para clicar, duplo toque, **scroll com 2 dedos** e barra lateral de rolagem.
  - **Controle TV (D-Pad e Mídia)**: setas direcionais, OK, Play/Pause, retroceder/avançar 10s, Tela Cheia (`F`), `ESC`, Legendas (`C`), Mudo do vídeo (`M`), Zoom (`Ctrl +/-`) e **Volume do PC** (`pactl`).
  - **Teclado**: digite confortavelmente no celular e envie texto/teclas especiais para o campo focado na TV.
  - **Abas**: liste, alterne, abra e feche abas do navegador pelo celular.
  - **Ligar / Desligar Modo TV**: ligue a TV a qualquer momento pelo celular e desligue (`⚙️ → ⏻ Desligar Modo TV`) quando quiser voltar ao desktop.
- **Multi-monitor e Standby (`/standby`)**:
  - Detecta automaticamente monitores conectados via `xrandr` e permite escolher qual monitor vira a TV pelo botão `⚙️` no celular.
  - Opção de deixar o outro monitor em **Standby** com 4 temas atualizáveis em tempo real: **Aurora**, **Cinema Sunset**, **Relógio Minimalista** e **Preto Puro**.
- **Perfil persistente**: logins de YouTube, Netflix, Twitch etc. ficam salvos em `data/chrome-profile/`.

---

## Arquitetura

```text
monitor-to-tv/
├── src/
│   ├── server.js      # Servidor Express + WebSocket (/ws) + API REST
│   ├── browser.js     # Controle do Google Chrome via playwright-core + multi-monitor/standby
│   ├── bookmarks.js   # Persistência e CRUD de sites salvos (data/bookmarks.json)
│   ├── monitors.js    # Detecção de monitores via xrandr e preferências (data/settings.json)
│   └── volume.js      # Controle de volume do sistema via pactl
├── public/
│   ├── tv/            # Tela inicial Smart TV (/tv)
│   ├── remote/        # Controle Remoto Mobile PWA (/remote)
│   └── standby/       # Tela de Standby com wallpapers (/standby)
└── tests/
    └── app.test.js    # Suíte de testes com node:test
```

---

## Requisitos

- **Linux (X11)** com **Google Chrome** instalado
- **Node.js** v18+
- **`pactl`** (PulseAudio / PipeWire) para controle de volume do sistema
- **`xrandr`** para detecção de múltiplos monitores

---

## Instalação e uso

```bash
git clone https://github.com/gxbriellops/monitor-to-tv.git
cd monitor-to-tv
npm install
npm start
```

O Chrome abrirá em tela cheia na tela Smart TV (`http://localhost:3456/tv`) com o QR Code. Escaneie com o celular conectado ao mesmo Wi-Fi ou acesse `http://<IP-LOCAL>:3456/remote`.

### Testes automatizados

```bash
npm test
```

---

## Rodar automaticamente em segundo plano (`systemd --user`)

Para deixar o servidor sempre disponível sem precisar abrir terminal nem rodar `npm start`, crie `~/.config/systemd/user/monitor-to-tv.service`:

```ini
[Unit]
Description=Monitor-to-TV Smart TV Remote Server
After=network-online.target graphical-session.target

[Service]
Type=simple
WorkingDirectory=/caminho/para/monitor-to-tv
ExecStart=/caminho/para/node /caminho/para/monitor-to-tv/src/server.js
Environment=PORT=3456
Environment=AUTO_LAUNCH_BROWSER=0
Environment=DISPLAY=:1
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
```

Depois habilite e inicie:

```bash
systemctl --user daemon-reload
systemctl --user enable --now monitor-to-tv.service
```

Com `AUTO_LAUNCH_BROWSER=0`, o servidor fica rodando silenciosamente e só abre a janela da TV quando você tocar em **Ligar TV** (ou abrir um site) pelo celular.

---

## Variáveis de ambiente

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `PORT` | `3456` | Porta HTTP/WebSocket do servidor. |
| `CHROME_PATH` | `/usr/bin/google-chrome` | Caminho do executável do Chrome/Chromium. |
| `AUTO_LAUNCH_BROWSER` | *(vazio)* | Defina `0` para iniciar o servidor em segundo plano sem abrir o Chrome automaticamente. |
| `NO_BROWSER` | *(vazio)* | Defina `1` para desativar completamente o lançamento do Chrome (usado em testes). |

---

## Dica de Wi-Fi e Firewall

Certifique-se de que o PC e o celular estão na **mesma rede Wi-Fi**. Se o celular não conseguir conectar, libere a porta no firewall (ex.: UFW no Ubuntu/Debian):

```bash
sudo ufw allow 3456/tcp
```
