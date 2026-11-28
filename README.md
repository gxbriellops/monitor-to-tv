# Monitor-to-TV

Transforme o monitor do seu PC em uma **Smart TV** controlada pelo celular via Wi-Fi.

O Monitor-to-TV abre uma interface de TV em tela cheia no navegador do computador e disponibiliza um controle remoto web (PWA) acessível pelo celular na mesma rede local.

## Recursos principais

- **Tela Smart TV (`/tv`)**: interface inicial em tela cheia com **QR Code** para conectar o celular rapidamente, além de grade de atalhos de sites.
- **Controle Remoto Mobile PWA (`/remote`)**: interface otimizada para celular que pode ser instalada na tela inicial, com:
  - **Sites**: atalhos personalizáveis (adicionar, editar e remover favoritos) e barra para abrir URLs ou pesquisar no Google.
  - **Touchpad**: controle do cursor do mouse, cliques e rolagem diretamente pela tela do celular.
  - **D-Pad / Mídia**: navegação direcional, seleção, voltar e controles de mídia.
  - **Teclado**: envio de texto e teclas especiais direto para o navegador na TV.
  - **Abas**: criação, alternância e fechamento de abas abertas no navegador.
  - **Volume do PC**: ajuste de volume (+ / -) e mudo do sistema operacional.

## Requisitos

- **Linux** com **Google Chrome** instalado
- **Node.js** (v18 ou superior)
- **`pactl`** (PulseAudio / PipeWire) para o controle de volume do PC

## Instalação e uso

1. Instale as dependências:

```bash
npm install
```

2. Inicie o servidor:

```bash
npm start
```

Ao iniciar, o Chrome será aberto automaticamente na tela da TV (`http://localhost:3456/tv`) exibindo o QR Code. Escaneie com o celular (conectado ao mesmo Wi-Fi) ou acesse o endereço exibido no terminal (`http://<IP-LOCAL>:3456/remote`).

3. Execute os testes automatizados:

```bash
npm test
```

## Variáveis de ambiente

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `PORT` | `3456` | Porta HTTP/WebSocket em que o servidor escuta. |
| `CHROME_PATH` | *(detectado automaticamente)* | Caminho personalizado para o executável do Google Chrome/Chromium. |
| `NO_BROWSER` | *(vazio)* | Defina como `1` para iniciar apenas o servidor sem abrir o Chrome automaticamente (útil para testes e desenvolvimento). |

Exemplo:

```bash
PORT=4000 NO_BROWSER=1 npm start
```

## Dica de Wi-Fi e Firewall

Certifique-se de que o computador e o celular estão conectados na **mesma rede Wi-Fi**.

Se o celular não conseguir acessar o endereço do controle remoto, o firewall do Linux pode estar bloqueando a porta. No Ubuntu/Debian com UFW, libere a porta com:

```bash
sudo ufw allow 3456/tcp
```

*(Ajuste `3456` caso esteja usando outra porta via `PORT`.)*
