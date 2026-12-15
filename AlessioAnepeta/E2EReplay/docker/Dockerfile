# Immagine di esecuzione di E2EReplay 1.2.14 (Linux, Debian 12).
# Stessa base della prova su Quill: node:20.11.1-bookworm (contiene git, gcc, make e python3 per i moduli nativi).
# BASE: node:20.11.1-bookworm (Debian 12, predefinita) oppure node:20.11.1-bullseye (Debian 11).
# Playwright riconosce Debian 12 solo dalla 1.36: per repository con Playwright piu vecchio serve Debian 11.
ARG BASE=node:20.11.1-bookworm
FROM ${BASE}

# Librerie di sistema richieste da Chromium (il browser vero lo scarica E2EReplay per ogni repository).
RUN npx --yes playwright@1.41.2 install-deps chromium \
 && rm -rf /var/lib/apt/lists/* /root/.npm

# Le versioni recenti di Chromium richiedono librerie in piu rispetto a quelle di Playwright 1.41 (TwineJS: libwayland-client.so.0 mancante il 12 novembre):
# le dipendenze di un Playwright piu recente sono un insieme piu ampio. libwayland-client0 e comunque installata esplicitamente sotto.
RUN npx --yes playwright@1.49.1 install-deps chromium \
 && rm -rf /var/lib/apt/lists/* /root/.npm

# Display virtuale per i test con browser a finestra. install-deps porta xvfb ma installa senza i pacchetti "raccomandati":
# xvfb-run ha bisogno di xauth (errore visto il 12 novembre: "xvfb-run: error: xauth command not found"). La costruzione si ferma se non funziona.
# rsync e zip: servono ai Makefile dei progetti (DuckDuckGo: "rsync: not found" il 12 novembre).
RUN apt-get update && apt-get install -y --no-install-recommends xauth rsync zip libwayland-client0 \
 && rm -rf /var/lib/apt/lists/* \
 && xvfb-run -a -s "-screen 0 1280x1024x24" true

# pnpm: non e nell'immagine. Il comando "pnpm" per le applicazioni pnpm lo fornisce il tool (src/app.cjs, cartellaShimPnpm) con la versione del lockfile:
# "corepack enable pnpm" scaricava l'ultima versione (12.18.0), che il corepack di Node 20.11 non sa eseguire.

# Runtime Node 18 per le applicazioni che lo richiedono (engines.node ^18).
RUN set -eux; \
    a="$(dpkg --print-architecture)"; \
    case "$a" in amd64) n=x64;; arm64) n=arm64;; *) echo "architettura non supportata: $a"; exit 1;; esac; \
    mkdir -p /opt/node18; \
    curl -fsSL "https://nodejs.org/dist/v18.20.4/node-v18.20.4-linux-$n.tar.gz" | tar -xz -C /opt/node18 --strip-components=1; \
    /opt/node18/bin/node -v

ENV PLAYWRIGHT_BROWSERS_PATH=/dati/browser \
    E2EREPLAY_DOCKER=1 \
    CI=true
WORKDIR /app
